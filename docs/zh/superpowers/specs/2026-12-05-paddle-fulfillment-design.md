# StackLab × Paddle 履约层设计（第 3 步）

日期：2026-12-05 · 状态：待用户否决（默认按此实施）

## 1. 目标

Paddle onboarding 第 3 步要求三件事，全部 **server-side only**，对接 **live** 账户：

1. Webhook 处理器：raw body + notification signing secret 验签；失败不回 2xx；按 Paddle ID upsert 幂等；容忍乱序到达。
2. 把 customer / subscription / transaction 状态镜像进数据库，并提供「订阅是否授予付费访问」的判定函数。
3. 客户门户：已认证用户在服务端铸造 Paddle customer portal session 并跳转。

## 2. 架构决定

### 2.1 运行时：Cloudflare Worker + D1（`workers/api/`）

- 仓库已有 `workers/counter`（Worker + KV，匿名计数器），同一套 `wrangler` 工具链，零新增账号类型。
- D1 是 SQLite，直接满足用户示例里的表结构（TEXT 主键、外键、时间戳）。
- 官方 `@paddle/paddle-node-sdk@3.13.0` 已在依赖中；其 `exports` 带 `workerd` 条件 → Worker 内自动走 WebCrypto 版本（`index.esm.edge.js`），vitest 走 Node 版本 → **测试里用真实 `unmarshal` 验签**。
- 用户没有数据库 MCP、没有现成表 → 按示例新建三张表。

### 2.2 「认证」的等价物：transaction id 即持有凭证

- 产品没有登录系统（README/隐私政策明确 "No account"），本步也不新建登录。
- 买家在 Paddle 收据邮件 / checkout 完成回调里拿到 `txn_…`（Paddle 生成的不可猜测 ID）。它既是激活凭证（恢复 Pro），也是打开客户门户的凭证。
- 服务端只接受 `txn`，**customer id 永远由服务端从数据库解析**，客户端无法传入。
- 风险与边界：拿到 `txn_…` 的人可以恢复 Pro、查看自己的收据、取消自己的订阅——这些都只影响这一笔购买。写进 FULFILLMENT.md。

### 2.3 事件分派：按 `data` 的类做 `instanceof`（用户要求的 6 类的超集）

`unmarshal()` 已按 `event_type` 把 `data` 构造成具体通知类：

| `data` 类型 | 写入表 | 覆盖的事件 |
| --- | --- | --- |
| `SubscriptionCreatedNotification` ∪ `SubscriptionNotification`（前者是独立类、不继承后者，必须显式列出） | `subscriptions` | `subscription.created / activated / updated / trialing / past_due / paused / resumed / canceled / imported` |
| `TransactionNotification` | `transactions`（`customerId` 为 null 则忽略） | `transaction.completed / created / updated / paid / billed / past_due / payment_failed / …` |
| `CustomerNotification` | `customers` | `customer.created / updated / imported` |
| 其他（`GenericEvent`） | 忽略，`handled:false` | `product.*`、`payout.*` 等 |

这样 `subscription.activated`、`subscription.past_due` 这类会改变访问判定的事件不会漏掉。

### 2.4 幂等 + 乱序

- 所有写入都是 `INSERT … ON CONFLICT(pk) DO UPDATE SET … WHERE excluded.updated_at >= <table>.updated_at`。
  - 重放：同一条事件再到达，值相同 → 无副作用。
  - 乱序：旧事件（`updated_at` 更小）晚到 → `WHERE` 不成立 → 不覆盖新状态。
- 外键：`subscriptions.customer_id` / `transactions.customer_id` 引用 `customers`，而事件常先于 `customer.created` 到达 → 同一事件内先 `INSERT OR IGNORE` 一个占位 customer（`email=''`，时间戳 `''`，空串 < 任何 ISO 日期，后到的真实 `customer.created` 一定能填入），再 upsert，两步放进 `db.batch()`（D1 事务）。
- 时间戳统一 ISO-8601 文本（字典序 = 时间序）。

### 2.5 访问判定 `grantsPaidAccess(status, updatedAt, now, graceDays)`

- `active`、`trialing` → true
- `past_due` → 宽限期内 true（`PAST_DUE_GRACE_DAYS`，默认 7 天，从 `updated_at` 起算）
- `paused`、`canceled`、其他 → false
- `scheduled_change`（到期取消/暂停）**不参与**判定——只有 `status` 真的变了才撤权。

### 2.6 配置：fail-loud（`workers/api/src/config.ts`）

- `PADDLE_ENV` 只接受 `production` / `sandbox`，**无默认值**。
- `PADDLE_API_KEY`、`PADDLE_NOTIFICATION_WEBHOOK_SECRET` 非空。
- 密钥前缀交叉校验：`pdl_live_` + `sandbox` → 抛错；`pdl_sandbox_` / `pdl_test_` + `production` → 抛错；无法识别的前缀放行（live key 实际形如 `pdl_live_apikey_…`）。
- `ALLOWED_ORIGIN`：逗号分隔的裸 origin —— `https://` 任意主机，或仅限本地开发的 `http://localhost[:port]` / `http://127.0.0.1[:port]`；不允许路径 / 查询 / 片段 / 凭据；任一条非法则整列表失败；重复项去重；空值合法（= 不允许任何跨域调用者）。
- 错误信息只含变量名，**永不回显值**。

### 2.7 路由（`workers/api/src/index.ts`）

| 方法 + 路径 | 作用 | 备注 |
| --- | --- | --- |
| `POST /webhooks/paddle` | 验签 + 分派 | 无 CORS；`paddle-signature` 缺失/验签失败 → 400；配置缺失 → 500；body > 200 KB → 413 |
| `POST /api/licence` `{txn}` | 用 transaction id 换激活记录 | 仅 completed 交易，或未完成但所属订阅仍授予访问；未知 → 404 |
| `POST /api/account/portal` `{txn}` | 铸造 portal session → `{url}` | Paddle 出错 → 502 |
| `GET /healthz` | `SELECT 1` | `{"ok":true,"db":"ok"}` |
| 其他 | 404 / 405 | |

- CORS 仅 `/api/*`：无 `Origin` 放行（curl / 同源）；有 `Origin` 且不在白名单 → 403；`OPTIONS` → 204。
- 内存限流（best-effort，按 isolate）：licence/portal 10 次/分钟，webhook 60 次/分钟，键 = `CF-Connecting-IP` + 路径。
- `txn` 格式 `/^txn_[A-Za-z0-9]{6,80}$/`，否则 400。

### 2.8 前端（最小改动）

- 新建 `src/lib/api.ts`：`getApiEndpoint()`（`VITE_API_ENDPOINT`，空 → null；非 https 且非 localhost → null）、`fetchLicence(txn)`、`createPortalUrl(txn)`、`ApiError`。
- `ProPanel`：「Already bought? Restore Pro」输入框支持 `txn_…`（走 `/api/licence`），原激活码逻辑保留；Pro 态新增「Manage purchase & receipts」按钮（配置了 API 才显示）。
- `.env.example` / `.env` / `deploy.yml` 增加 `VITE_API_ENDPOINT`。

### 2.9 明确不做

- 不建登录系统（见 2.2）。
- 不做真实 live 支付测试（Paddle 验证通过前无法完成）。
- 退款不自动撤权（Paddle 的 `transaction.completed` 不会因退款改写；需要时用 D1 控制台手动把该交易 `status` 改成 `revoked`）。写进已知限制。

## 3. 数据表（`workers/api/migrations/0001_init.sql`）

```sql
CREATE TABLE customers (
  customer_id TEXT PRIMARY KEY,
  email       TEXT NOT NULL DEFAULT '',
  created_at  TEXT NOT NULL DEFAULT '',
  updated_at  TEXT NOT NULL DEFAULT ''
);
CREATE TABLE subscriptions (
  subscription_id         TEXT PRIMARY KEY,
  customer_id             TEXT NOT NULL REFERENCES customers(customer_id),
  status                  TEXT NOT NULL,
  price_id                TEXT NOT NULL DEFAULT '',
  product_id              TEXT NOT NULL DEFAULT '',
  scheduled_change_action TEXT,
  scheduled_change_at     TEXT,
  currency_code           TEXT NOT NULL DEFAULT '',
  created_at              TEXT NOT NULL DEFAULT '',
  updated_at              TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_subscriptions_customer ON subscriptions(customer_id);
CREATE TABLE transactions (
  transaction_id TEXT PRIMARY KEY,
  customer_id    TEXT NOT NULL REFERENCES customers(customer_id),
  status         TEXT NOT NULL,
  origin         TEXT NOT NULL DEFAULT '',
  grand_total    TEXT,
  currency_code  TEXT NOT NULL DEFAULT '',
  invoice_id     TEXT,
  invoice_number TEXT,
  subscription_id TEXT,
  created_at     TEXT NOT NULL DEFAULT '',
  updated_at     TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_transactions_customer     ON transactions(customer_id);
CREATE INDEX idx_transactions_subscription ON transactions(subscription_id);
```

## 4. 已知风险 / 需要用户知晓

1. **签名时间容差 5 秒**：SDK `WebhooksValidator.MAX_VALID_TIME_DIFFERENCE = 5`（秒）。Paddle 重试会带新的时间戳；若 Dashboard 里看到大量 400，优先怀疑此项。
2. **限流是单 isolate 内存计数**，不是全局保证；防误用够用，防恶意不够（Paddle 验签才是 webhook 的真正防线）。
3. **退款不自动撤权**（见 2.9）。
4. **用户曾把 live API key 贴进聊天** → 完成后提醒轮换。

## 5. 永久实体护栏

webhook destination 与 signing secret、三档 products/prices、所有 customers / subscriptions / transactions（Paddle 与 D1）都是运行中系统的一部分：**不删除、不建议删除**。唯一例外是自己刚建且无任何依赖的纯测试产物，清理前先点名询问。
