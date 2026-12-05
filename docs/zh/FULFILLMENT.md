# StackLab 购买记录 API（FULFILLMENT）

> 目的：把 Paddle 的客户 / 订阅 / 交易状态可靠地镜像到 Cloudflare D1，让买家凭 `txn_…` 恢复 Pro、打开 Paddle 客户门户。Paddle onboarding 第 3 步（履约层）的架构、契约和运维都在这一页。
> 原则：只信验签通过的事件；镜像只做 `INSERT … ON CONFLICT DO UPDATE`，**永不 DELETE**；服务端密钥只进 `wrangler secret`，永不进仓库、永不进浏览器。
> 代码位置：`workers/api/`（Worker + D1 迁移）；前端 `src/lib/api.ts` + `src/components/ProPanel.tsx`。设计文档：`docs/zh/superpowers/specs/2026-12-05-paddle-fulfillment-design.md`。

## 1. 架构

```
浏览器 ProPanel ──▶ Worker stacklab-api ──▶ D1 stacklab-db（customers / subscriptions / transactions）
   Restore         POST /api/licence         {txn}   只读 D1，不调 Paddle API
   Manage purchase POST /api/account/portal  {txn}   先查 D1，再调 Paddle API 铸造门户 session ──▶ {url}
Paddle Billing ──▶ POST /webhooks/paddle     限流 ▸ 验签 ▸ 按 data 类分派 ▸ upsert ──▶ D1
                     （验签失败 400；存储失败 500 → Paddle 自动重试）
GET /healthz ──▶ SELECT 1 ──▶ {ok:true, db:"ok"}
```

| 部件 | 作用 |
|---|---|
| `workers/api/src/index.ts` | 入口与管线：`/healthz`、`/webhooks/paddle`、`/api/*`。`/api/*` 顺序：Origin 检查（带 `Origin` 头时先校验配置）→ OPTIONS → 限流 → 方法 → 大小 → JSON → 配置 → handler。所有响应 `cache-control: no-store` |
| `workers/api/src/config.ts` | 环境变量校验（fail-loud，无默认值）；Paddle SDK 客户端按配置缓存 |
| `workers/api/src/webhooks.ts` | 按 SDK 通知类 `instanceof` 分派（不按 `event_type` 字符串、不用 `constructor.name`） |
| `workers/api/src/store.ts` + `migrations/0001_init.sql` | D1 三表 upsert：幂等、乱序容忍、无 DELETE |
| `workers/api/src/access.ts` | `grantsPaidAccess(status, updatedAt, now, graceDays)` 访问判定 |
| `workers/api/src/licence.ts` | `txn_…` → 激活记录（只读 D1，不调 Paddle API） |
| `workers/api/src/portal.ts` | 用服务端解析出的 customer id 铸造 Paddle 客户门户 session |
| `workers/api/src/ratelimit.ts` | isolate 内存固定窗口限流（best-effort） |
| `src/lib/api.ts`、`src/components/ProPanel.tsx` | 前端：严格校验响应、10 s 超时；Restore 输入框 + "Manage purchase & receipts" 按钮 |

## 2. 数据流

### 2.1 Webhook：从 raw body 到 D1

`POST /webhooks/paddle` 的处理顺序：

1. 限流：每 IP 每分钟 60 次 → 超出 429 `rate_limited`（带 `retry-after`）；非 POST → 405；body > 200 KB → 413 `payload_too_large`。
2. 配置校验（在验签之前）：缺 `PADDLE_ENV` / `PADDLE_API_KEY` / `PADDLE_NOTIFICATION_WEBHOOK_SECRET`（或 key 前缀与环境不匹配）→ 500 `server_misconfigured`；`DB` 绑定在验签通过之后才检查，缺失同样 500（detail `DB`）。
3. 缺 `paddle-signature` 请求头 → 400 `invalid_signature`。
4. `unmarshal(rawBody, secret, signature)`：SDK 先验签（HMAC + 时间戳，容差 ±5 s）再 `JSON.parse`；失败 → 400 `invalid_signature`。日志只记一条固定文案，不记 body、不记签名。
5. `handleVerifiedEvent` 按 `data` 的 SDK 类分派（下表）→ upsert；存储异常 → 500 `store_failed`，让 Paddle 重试（at-least-once 由幂等吸收）。
6. 200 `{received:true, eventType, handled}`。

body 必须按原文读取（`await request.text()`）交给 `unmarshal`，**不能先 `JSON.parse`**——解析过的 body 验签必失败。验签用的是 notification destination 的 **signing secret**，不是 API key。

| `data` 的类（`instanceof`） | 处理 | 覆盖的 event_type |
|---|---|---|
| `SubscriptionCreatedNotification` 或 `SubscriptionNotification`（两者无继承关系，要分别判） | `upsertSubscription`：status / priceId / productId 取 `items[0]`（缺则保留旧值）；`scheduled_change` 只记录 action + effectiveAt；`currency_code`；created / updated 时间 | `subscription.created` `activated` `updated` `trialing` `past_due` `paused` `resumed` `canceled` `imported` |
| `TransactionNotification` | 没有 `customer_id` → `{handled:false, reason:"transaction_without_customer"}`；否则 `upsertTransaction`：status / origin / `details.totals.grand_total` / currency / invoice id & number / subscription id / 时间 | `transaction.completed` `created` `updated` `paid` `billed` `past_due` `payment_failed` … |
| `CustomerNotification` | `upsertCustomer`：email / 时间（`created_at` 保留首次值） | `customer.created` `updated` |
| 其它 | `{handled:false, reason:"unhandled_event_type"}`，仍回 2xx | — |

### 2.2 幂等与乱序

- 三张表的 upsert 都带 `WHERE excluded.updated_at >= <table>.updated_at`：同一事件重放没有副作用；旧事件晚到不会覆盖新状态。
- `subscriptions` / `transactions` 行可以先于 customer 出现：upsert 在同一个 `db.batch()` 里先 `INSERT OR IGNORE INTO customers (customer_id)` 占位（email / 时间戳为 `''`），之后的 `customer.created` 一定填入真值。
- 全库没有 `DELETE`。
- **手动改行（撤权、匿名化）必须同时把 `updated_at` 设为当前 UTC 时间**，否则之后重放的旧事件会把值改回去。

### 2.3 访问判定 `grantsPaidAccess`

| 订阅 status | 授权？ | 说明 |
|---|---|---|
| `active` | ✅ | |
| `trialing` | ✅ | |
| `past_due` | 宽限期内 ✅，之后 ❌ | `PAST_DUE_GRACE_DAYS`（默认 7，范围 0–90）从该行 `updated_at` 起算；任何更新事件都会刷新 `updated_at`，等于重置宽限期 |
| `canceled` / `paused` / 其它 / 未知 | ❌ | |
| 任何 status + `scheduled_change`（期末取消 / 暂停） | 不影响 | 计划中的变更不撤权，等 status 真的变了才算 |

### 2.4 `/api/licence`：`txn_…` 换激活记录

1. `{txn}` trim → 必须匹配 `/^txn_[A-Za-z0-9]{6,80}$/`，否则 400 `invalid_txn`。
2. 查 `transactions`：没有 → 404 `not_found`。
3. `status = completed` → 授权（即使所属订阅之后 canceled；退款撤权见 §5.6）。
4. 否则查所属订阅：`grantsPaidAccess` → 授权；不授权 → 404（与「不存在」不可区分，不泄露交易是否存在）。
5. 返回 `{ok:true, licence:{tx, customerId, email, at}}`；`at` = 行的 `updated_at` 日期 → `created_at` 日期 → 今天（UTC），严格 `YYYY-MM-DD`。`subscription_id` 不出站。
6. 整条路径只读 D1，不调 Paddle API。

### 2.5 `/api/account/portal`：铸造门户 session

1. 先走 §2.4 的 `resolveLicence`（400 / 404 原样透传）。
2. `paddle.customerPortalSessions.create(licence.customerId)`——customer id 来自 D1 镜像，浏览器永远传不进来。
3. 任何异常，或返回的 `urls.general.overview` 不是 `https://` → 502 `portal_unavailable`；上游错误文案不回显。
4. 200 `{ok:true, url}`；前端只接受 https URL 并打开。门户由 Paddle 托管：改支付方式、取消订阅、看发票都在那边，我们不经手卡数据。

### 2.6 「认证」的等价物：transaction id 即持有凭证

- 产品没有登录（README / 隐私政策写明 No account），本步也不新建登录。`txn_…` 是 Paddle 生成的不可猜测 ID，买家从收据邮件 / checkout 完成回调拿到。
- 对「先认证、再服务端解析 customer id、绝不信任客户端传来的 customer id」的等价实现：
  - **认证** = 持有 `txn_…`（bearer credential）；
  - **解析 customer id** = 服务端从 D1 镜像解析，且只对该交易所属的 customer 铸造门户 session；客户端只能传 `txn`，没有传 customer id 的入口。
- 拿到 `txn_…` 的人能做的：恢复 Pro、看自己的收据、取消自己的订阅——都只影响这一笔购买。做不到的：查别人的购买、动别人的支付方式。
- 泄露面：收据邮件被转发 / 截图。后果上限 = 这一笔购买被别人激活或被取消；不涉及卡数据（卡数据只在 Paddle）。
- 兜底：真正的持有人凭购买邮箱联系客服，在 Paddle 后台核对购买记录后取消 / 重开订阅。

## 3. HTTP 契约

所有响应带 `cache-control: no-store`。错误体统一 `{error:"<code>"}`；只有 `server_misconfigured` 多一个 `detail`——**永远是变量名**（`PADDLE_ENV` / `PADDLE_API_KEY` / `PADDLE_NOTIFICATION_WEBHOOK_SECRET` / `ALLOWED_ORIGIN` / `PAST_DUE_GRACE_DAYS` / `DB`），不含任何值，也不含原因描述（Worker **不**记录配置错误的原因——`ConfigError` 不写日志——排查时按 `detail` 逐项核对，见 §6）。

| 方法 + 路径 | 请求 | 成功 | 错误（按触发顺序） | 限流 / CORS |
|---|---|---|---|---|
| `GET /healthz` | — | 200 `{ok:true, db:"ok"}` | 503 `{ok:false, db:"error"}`（D1 不可达 / 未绑定）；非 GET → 405 `method_not_allowed` | 无限流、无 CORS |
| `POST /webhooks/paddle` | raw body + `paddle-signature` 头 | 200 `{received:true, eventType, handled}` | 429 `rate_limited` → 405 → 413 `payload_too_large`（> 200 KB）→ 500 `server_misconfigured` → 400 `invalid_signature`（缺头 / 验签失败）→ 500 `server_misconfigured`（detail `DB`，绑定缺失）→ 500 `store_failed` | 60 次/分钟/IP；无 CORS |
| `POST /api/licence` | `{txn}` | 200 `{ok:true, licence:{tx, customerId, email, at}}` | 403 `origin_not_allowed` → 429 → 405 → 413（> 16 KB）→ 400 `invalid_json` → 500 `server_misconfigured` → 400 `invalid_txn` → 404 `not_found` | 10 次/分钟/IP；CORS 白名单 |
| `POST /api/account/portal` | `{txn}` | 200 `{ok:true, url}` | 同上 → 502 `portal_unavailable` | 同上 |
| `OPTIONS /api/licence`、`/api/account/portal` | — | 204（`POST, OPTIONS` / `content-type` / `max-age=86400`） | — | 预检 |
| 其它路径 | — | — | 404 `not_found` | — |

- CORS 仅 `/api/*`：总是 `vary: Origin`；没有 `Origin` 头（curl / 同源）放行；有 `Origin` 且不在 `ALLOWED_ORIGIN` → 403，在白名单则回显 `Access-Control-Allow-Origin`。带 `Origin` 头时**先校验配置再比对白名单**（配置错误 → 500 而非 403）：配置错误的 Worker 不能发放 CORS 许可。
- 405 响应带 `allow` 头（webhook `POST`，API `POST, OPTIONS`，healthz `GET`）；429 带 `retry-after`。
- portal 的 customer id 永远不出现在请求或响应里（licence 响应里的 `customerId` 仅用于展示）。
- webhook 200 但 `handled:false` 是正常情况（见 §6）。

## 4. 配置

| 变量 | 放哪 | 说明 | 缺失 / 非法时 |
|---|---|---|---|
| `PADDLE_ENV` | `workers/api/wrangler.toml` `[vars]` | `production` 或 `sandbox`，**无默认值**；当前 `production` | 500 `server_misconfigured`，detail `PADDLE_ENV` |
| `PADDLE_API_KEY` | 线上：`npx wrangler secret put`；本地：`.dev.vars` | 服务端 API key；前缀须与 `PADDLE_ENV` 一致（`pdl_live_` ↔ production；`pdl_sandbox_` / `pdl_test_` ↔ sandbox）；未知前缀放行 | 500 `server_misconfigured`，detail 恒为 `PADDLE_API_KEY`（前缀不匹配也只回变量名；Worker 不记录原因，按 §6 核对） |
| `PADDLE_NOTIFICATION_WEBHOOK_SECRET` | 同上 | notification destination 的 **signing secret**（不是 API key） | webhook 500 `server_misconfigured` |
| `ALLOWED_ORIGIN` | `wrangler.toml` `[vars]` | 允许跨域调 `/api/*` 的裸 origin，逗号分隔；https 任意主机，http 仅 localhost / 127.0.0.1；当前 `https://wenguoxing.github.io` | 带路径 / 查询 / 片段 / 凭据 → 整列表 ConfigError；空 = 不允许跨域 |
| `PAST_DUE_GRACE_DAYS` | `wrangler.toml` `[vars]`（可选，当前注释掉） | 0–90；空 = 7 | 非 1–2 位数字或 > 90 → ConfigError |
| `DB` | `wrangler.toml` `[[d1_databases]]` | D1 绑定；`database_id` 创建后填入 | ConfigError('DB') |
| `VITE_API_ENDPOINT` | GitHub 仓库 **Variable**（非机密）；本地 `.env.local` | Worker 裸 origin（如 `https://stacklab-api.<account>.workers.dev`，无尾斜杠）；空 → 页面隐藏 Restore-by-txn / Manage | 非裸 origin → `check:paddle` 失败（Pages workflow 在构建前拦下）；本地单跑 `vite build` 不报错，只是功能隐藏 |

- 服务端密钥永远不进 `wrangler.toml`、不进 git、不进任何前端代码；`.dev.vars` 已 git-ignore。
- 改 `[vars]` 需要 `npx wrangler deploy`（或重跑 Deploy API worker）才生效；secret 用 `wrangler secret put` 单独更新。
- `.env.example`（前端）与 `workers/api/.dev.vars.example`（Worker）是两套模板，不要混。

## 5. 部署运维

以下命令都在 `workers/api/` 下执行（`wrangler` 是仓库根目录的 devDependency，子目录里 `npx wrangler` 可直接用）。

### 5.1 首次部署（Cloudflare）

```powershell
cd workers/api
npx wrangler login                                   # 打开浏览器授权
npx wrangler d1 create stacklab-db                   # 输出一段配置，取其中的 database_id
# → 把 database_id 粘进 wrangler.toml（替换 <PASTE_D1_DATABASE_ID_HERE>），提交
npx wrangler d1 migrations apply stacklab-db --remote   # CI 不跑迁移，这一步只能手动
npx wrangler deploy                                  # 输出 https://stacklab-api.<account>.workers.dev
npx wrangler secret put PADDLE_API_KEY               # 粘贴 live API key，不回显
Invoke-RestMethod https://stacklab-api.<account>.workers.dev/healthz   # 期望 ok=True, db=ok
```

- secret 未设前，`/api/*` 和 webhook 返回 500 `server_misconfigured` 是预期；`/healthz` 不受影响。
- `wrangler.toml` 里的 `database_id` 本地与 CI 共用，粘完要提交。
- 首次 deploy 若提示未开启 workers.dev 子域，按提示开启，或在 Dashboard → Workers & Pages 绑定自定义域。

### 5.2 Paddle Notifications destination

1. Paddle Dashboard → **Developer → Notifications**（旧入口 Events → Notifications）→ 新建 destination，URL = `https://stacklab-api.<account>.workers.dev/webhooks/paddle`。
2. 勾选事件：`subscription.created`、`subscription.updated`、`subscription.canceled`、`customer.created`、`customer.updated`、`transaction.completed`。
3. 保存后复制该 destination 的 **signing secret**（不是 API key）：

```powershell
npx wrangler secret put PADDLE_NOTIFICATION_WEBHOOK_SECRET
```

4. 可选加勾 `subscription.activated` / `past_due` / `paused` / `resumed`：代码已支持，走同一条 upsert 路径。
5. 在该 destination 的投递记录里看状态码：200 = 成功；400 = 验签失败；500 = 配置或存储失败（Paddle 会自动重试）。

### 5.3 GitHub（CI 部署）

| 位置 | 类型 | 名称 | 值 |
|---|---|---|---|
| Settings → Secrets and variables → Actions | Secret | `CLOUDFLARE_API_TOKEN` | Cloudflare API token，权限：Workers Scripts **Edit** + D1 **Edit** |
| 同上 | Secret | `CLOUDFLARE_ACCOUNT_ID` | Cloudflare Dashboard 右侧 Account ID |
| 同页 → Variables（仓库级） | Variable | `VITE_API_ENDPOINT` | `https://stacklab-api.<account>.workers.dev`（裸 origin） |

- Actions → **Deploy API worker** → Run workflow：`npm ci` → `npm test` → `wrangler-action` 部署（只在手动触发时跑；不跑 D1 迁移）。
- 配好 `VITE_API_ENDPOINT` 后重新触发 **Deploy to GitHub Pages**（push 到 main，或 Actions → Run workflow），页面才会出现 Restore-by-txn / Manage 按钮。
- 以后改 Worker 代码：push main 只跑测试和 Pages；Worker 要再手动跑一次 Deploy API worker。

### 5.4 本地联调

```powershell
cd workers/api
Copy-Item .dev.vars.example .dev.vars       # 填 API key + signing secret（已 git-ignore）
npx wrangler d1 migrations apply stacklab-db --local
npx wrangler dev                           # http://localhost:8787
```

- 本地用 sandbox key 时，把 `wrangler.toml` 的 `PADDLE_ENV` 临时改成 `sandbox`，**不要提交**（前缀交叉校验会拦不一致的组合）。
- 前端联调：`ALLOWED_ORIGIN` 临时追加 `http://localhost:5173`（不提交）；根目录 `.env.local` 设 `VITE_API_ENDPOINT=http://localhost:8787`。
- 本地收不到 Paddle 的真实投递（需要公网 URL）；端到端确认以部署后 Dashboard 的投递记录为准。

### 5.5 限流（best-effort）

- 固定窗口 60 s，计数在 isolate 内存里；键 = `CF-Connecting-IP` + 路径（缺头记 `unknown`），所以 licence 与 portal 各自独立计数。
- 名义上限：licence / portal 各 10 次/分钟，webhook 60 次/分钟；**有效上限 = 名义值 × isolates**，不是全局保证。
- 单 isolate 最多 10 000 个桶，满了先清过期、再淘汰最旧的键。
- 目的只是抬高暴力猜 `txn` / 重放风暴的成本；webhook 的真正防线是验签。

### 5.6 退款撤权 runbook（手动）

Paddle 是 Merchant of Record，退款在 Paddle 后台操作。退款**不会**自动撤权，要手动做：

```powershell
cd workers/api
$now = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
# 1) 交易行标记 revoked（updated_at 必须同时更新，否则之后重放的旧事件会把它改回去）
npx wrangler d1 execute stacklab-db --remote --command "UPDATE transactions SET status='revoked', updated_at='$now' WHERE transaction_id='txn_…'"
# 2) 有关联订阅的：先在 Paddle 后台取消。若只是「期末生效」的 scheduled_change（镜像里 status 仍 active），要立即撤权就同时改订阅行：
npx wrangler d1 execute stacklab-db --remote --command "UPDATE subscriptions SET status='canceled', updated_at='$now' WHERE subscription_id='sub_…'"
# 3) 验证：抛出 404 即撤权成功（Invoke-RestMethod 对 4xx 会报错，这是预期）
Invoke-RestMethod -Method Post https://stacklab-api.<account>.workers.dev/api/licence -ContentType 'application/json' -Body '{"txn":"txn_…"}'
```

- 永不 `DELETE`：customers / subscriptions / transactions 是 Paddle 真实状态的镜像（spec §5 永久实体护栏）。
- 撤权只阻止**之后**的 Restore；已激活的浏览器不会被踢——激活码没有在线校验（§7）。
- 若之后 Paddle 又推送该交易的更新事件（`updated_at` 更新），status 会被新事件覆盖回 `completed`，需要时重做第 1 步。

### 5.7 数据主体请求（删除 / 更正）

- Paddle 是购买记录的权威来源：先在 Paddle 侧处理（Customers → 按邮箱找 → 编辑 / 删除）。
- 镜像侧只匿名化，不 DELETE：

```powershell
$now = (Get-Date).ToUniversalTime().ToString('yyyy-MM-ddTHH:mm:ss.fffZ')
npx wrangler d1 execute stacklab-db --remote --command "UPDATE customers SET email='', updated_at='$now' WHERE customer_id='ctm_…'"
```

- 之后若有 `customer.updated` 事件（`updated_at` 更新），email 可能被回填——根因在 Paddle 侧处理。

## 6. 排查

两处日志：

- **Worker 日志**：Cloudflare Dashboard → Workers & Pages → `stacklab-api` → Logs（实时日志也可用 `cd workers/api; npx wrangler tail`）。Worker 只记两种日志：验签失败一条固定 `paddle webhook: signature verification failed`（`console.warn`）；未预期异常一条 `unhandled error: <Name>: <message>`（`console.error`）。**配置错误（ConfigError）不写日志**——响应里的 `detail` 变量名就是全部信息。
- **Paddle 投递记录**：Paddle Dashboard → Developer → Notifications → 点进 destination → 每次投递的状态码与响应体。200 = 成功；400 = 验签失败（Paddle 也会重试）；500 = 配置或存储失败（Paddle 自动重试）。

> Dashboard 菜单名称以 Paddle / Cloudflare 当前界面为准；入口不同版本略有差异。

| 现象 | 含义 | 处理 |
|---|---|---|
| webhook → 400 `invalid_signature`，Worker 日志有一条 `signature verification failed` | `unmarshal` 验签失败：① 用了 API key 而不是 destination 的 signing secret；② secret 轮换过但 Worker 没更新；③ secret 属于另一个 destination / 账户（live ↔ sandbox 混用）；④ 中间层重序列化了 body；⑤ 重放旧 raw body（SDK 时间戳容差 ±5 s，不可配） | 对照 ①–⑤ 逐项排除；改用 `wrangler secret put PADDLE_NOTIFICATION_WEBHOOK_SECRET` 更新 |
| webhook → 400 `invalid_signature`，**没有**日志 | 请求缺 `paddle-signature` 头（不是 Paddle 发的，或被代理剥掉了） | 确认请求直接来自 Paddle；不要在 Worker 前面放会剥头的代理 |
| webhook → 500 `server_misconfigured`，`detail` = `PADDLE_API_KEY` | `PADDLE_API_KEY` 未设 / 为空，**或** key 前缀与 `PADDLE_ENV` 不匹配（live ↔ sandbox） | `wrangler secret put PADDLE_API_KEY`；核对 `wrangler.toml` 的 `PADDLE_ENV` |
| webhook → 500 `server_misconfigured`，`detail` = `PADDLE_NOTIFICATION_WEBHOOK_SECRET` | signing secret 未设 / 为空 | `wrangler secret put PADDLE_NOTIFICATION_WEBHOOK_SECRET` |
| webhook → 500 `server_misconfigured`，`detail` = `PADDLE_ENV` | `wrangler.toml` 的 `PADDLE_ENV` 不是 `production` / `sandbox` | 改 `[vars]` 后 `wrangler deploy` |
| webhook → 500 `server_misconfigured`，`detail` = `DB` | 配置与验签都通过了，但 `DB` 绑定缺失（`wrangler.toml` 没有 `[[d1_databases]]` 或 binding 名不是 `DB`） | 修 `wrangler.toml` 后 `wrangler deploy` |
| webhook → 500 `store_failed`，日志 `unhandled error: …` | D1 写入失败：最常见是迁移没跑（`no such table`）；也可能是 D1 本身故障 | `npx wrangler d1 migrations apply stacklab-db --remote`；其它错误看日志 message |
| webhook → 200 `handled:false` | 正常：`transaction_without_customer`（交易还没关联客户）或 `unhandled_event_type`（destination 多勾了代码不镜像的事件） | 不用处理。看响应里的 `eventType` 判断 |
| `/api/*` → 403 `origin_not_allowed` | 请求带 `Origin` 头，但不在 `ALLOWED_ORIGIN` 白名单（页面域名换了 / 本地联调没加 `http://localhost:5173`） | 改 `wrangler.toml` 的 `ALLOWED_ORIGIN` + `wrangler deploy` |
| `/api/*` → 500 `server_misconfigured` | 同 webhook，按 `detail` 核对；注意带 `Origin` 头时**先**校验配置再比对白名单，所以配置错误时优先看到 500 而不是 403 | 同上 |
| `/api/licence` → 404 `not_found` | ① `txn` 不在镜像里（destination 未建 / 投递失败 / 刚付完款事件还没到——通常几秒，偶尔几分钟）；② 交易非 `completed` 且所属订阅不授权（canceled / paused / past_due 超宽限）；③ 已手动撤权（§5.6）。**404 不区分这三种**，这是有意设计 | 先到 Paddle 投递记录确认 `transaction.completed` 是否 200；再到 D1 查行（见下） |
| `/api/licence` → 400 `invalid_txn` | 粘进来的不是 `txn_…`（`ord_…` / `sub_…` / 整段 URL / 带空格的非 trim 字符） | 只要 `txn_` 开头的那一段 |
| `/api/licence` → 429 / 413 / 405 | 限流（10 次/分钟/IP）/ body > 16 KB / 不是 POST | 等 60 s；只传 `{"txn":"…"}` |
| `/api/account/portal` → 502 `portal_unavailable` | Paddle API 拒绝或报错，或返回的不是 https URL。Worker **不**记录上游报错文案。最常见原因：API key 没有 **Customer portal sessions** 写权限 | 先用同一个 txn 调 `/api/licence`：404 = 不是门户问题（先解决 licence）；200 → Dashboard → Developer → Authentication 核对 key 权限；需要原始报错时在本地用同一 key 直接调 `POST https://api.paddle.com/customers/{customer_id}/portal-sessions`（**不要把 key 贴进聊天 / 截图 / 日志**） |
| `/healthz` → 503 `{ok:false, db:"error"}` | `database_id` 仍是占位符 / D1 不可达 / 迁移未跑导致绑定异常 | 核对 `wrangler.toml` 的 `database_id`；`d1 migrations apply --remote`；`wrangler deploy` |
| 页面没有 Restore-by-txn / Manage 入口 | 构建时 `VITE_API_ENDPOINT` 为空或不是裸 origin → `getApiEndpoint()` 返回 `null`，功能静默隐藏（不报错） | GitHub 仓库 Variables 设 `VITE_API_ENDPOINT` 后重跑 **Deploy to GitHub Pages**；Manage 还要求本地已存的 `pro.tx` 以 `txn_` 开头 |
| 页面提示 "Could not reach the purchase-record service" | Worker 未部署 / 域名不对 / 10 s 超时 / CORS 预检失败（浏览器控制台会有具体原因） | `Invoke-RestMethod https://stacklab-api.<account>.workers.dev/healthz`；看浏览器 Network 面板 |

查 D1 里某一行是否存在（只读）：

```powershell
cd workers/api
npx wrangler d1 execute stacklab-db --remote --command "SELECT transaction_id, status, updated_at FROM transactions WHERE transaction_id='txn_…'"
npx wrangler d1 execute stacklab-db --remote --command "SELECT subscription_id, status, scheduled_change_action, updated_at FROM subscriptions WHERE subscription_id='sub_…'"
```

## 7. 已知限制（上线前须知）

1. **`txn_…` 即凭证**（§2.6）：泄露面 = 收据邮件被转发 / 截图；后果上限 = 这一笔购买被别人激活 Pro 或被取消订阅。没有卡数据风险。与「持收据即可办理」的线下等价。
2. **激活码没有在线校验**：激活码一旦签出（离线可用是产品卖点），之后撤权只能阻止*再次* Restore，不能让已激活的浏览器失效。退款后如需彻底失效，目前只能靠买家配合（Deactivate）+ 诚实原则；如需硬撤权要加在线校验，是另一个项目。
3. **限流是 best-effort**（§5.5）：名义值 × isolates，不是全局保证；webhook 的真正防线是验签，`/api/*` 的真正防线是 `txn` 不可猜测 + 404 不泄露存在性。
4. **退款不自动撤权**：Paddle 退款事件不会改镜像；按 §5.6 手动 `UPDATE`。同理，Paddle 后台手动改订阅 / 交易状态若不触发我们订阅的 event，镜像也不会变。
5. **API key 轮换**：凡是 key 可能出现在聊天记录、截图、日志或 git 历史里，就视为泄露——在 Paddle Dashboard → Developer → Authentication 撤销并新建，然后 `wrangler secret put PADDLE_API_KEY`。signing secret 同理（在 destination 页面轮换）。
6. **收据邮件是否含 `txn_…` 未实测**：Paddle 的收据邮件模板通常包含 transaction id，但本仓库没有验证过。首笔真实购买后确认；若没有，需要改用 Paddle 后台 / 门户里的 invoice 页面，或自定义收据模板。`/welcome` 页已经写明用收据里的 `txn_…`。
7. **`VITE_API_ENDPOINT` 为空时静默隐藏功能**（不报错）：这是有意的（功能可选），但意味着忘了配 Variable 不会在构建期发现——`check:paddle` 只在*设了*值且不是裸 origin 时才失败。上线清单 §8 第 ⑥ 步专门覆盖这一点。
8. **验签时间戳容差 ±5 s 由 SDK 决定，不可配置**：Worker 时钟与 Paddle 时钟偏差过大时会持续 400；Cloudflare 边缘时钟正常情况下不需要关心。
9. **Workers / D1 免费额度以 Cloudflare 官方 Limits 页面为准**（本仓库不写具体数字）：`/api/licence` 是恢复路径，调用频率极低；webhook 频率 = Paddle 事件频率。超出免费额度前，Cloudflare 会通知。
10. **截至本文档写成时**：Worker 尚未部署、D1 尚未创建、Paddle 账户验证与域名批准仍待完成、未做过真实 live 支付。§8 的七步就是把这些逐项变成「已做」。

## 8. 上线顺序（逐项打勾）

| # | 步骤 | 命令 / 位置 | 验证标准 |
|---|---|---|---|
| ① | **轮换 live API key**（按 §7 第 5 条：可能已暴露的 key 一律轮换） | Paddle Dashboard → Developer → Authentication → 新建 key → 撤销旧 key；新 key 只存密码管理器 | 旧 key 调 Paddle API 返回 401 |
| ② | 创建 D1 并绑定 | `cd workers/api; npx wrangler login; npx wrangler d1 create stacklab-db` → `database_id` 粘进 `wrangler.toml` → 提交 | `wrangler.toml` 里没有 `<PASTE_…>` 占位符 |
| ③ | 迁移 + 部署 Worker | `npx wrangler d1 migrations apply stacklab-db --remote; npx wrangler deploy` | `GET /healthz` → 200 `{ok:true, db:"ok"}` |
| ④ | 存 API key | `npx wrangler secret put PADDLE_API_KEY`（粘贴 ① 的新 key） | 再 `POST /api/licence` 一个不存在的 `txn_…`：从 500 `detail: PADDLE_API_KEY` 变成 **500 `detail: PADDLE_NOTIFICATION_WEBHOOK_SECRET`**（证明 key 已存入；前缀校验在 secret 检查之后，所以此时还没校验前缀） |
| ⑤ | 建 destination + 存 signing secret | Paddle Dashboard → Developer → Notifications → 新建（§5.2）→ 复制 signing secret → `npx wrangler secret put PADDLE_NOTIFICATION_WEBHOOK_SECRET` | ① 不带签名 `POST /webhooks/paddle`：从 500 变成 **400 `invalid_signature`**；② 同一个 bogus `txn_…` 调 `/api/licence` 变成 **404 `not_found`**（证明配置全部合法，含 key 前缀 ↔ `PADDLE_ENV` 一致） |
| ⑥ | GitHub CI 配置 | Settings → Secrets and variables → Actions：Secrets `CLOUDFLARE_API_TOKEN`、`CLOUDFLARE_ACCOUNT_ID`；Variable `VITE_API_ENDPOINT`（§5.3） | 跑一次 **Deploy API worker** 成功；重跑 **Deploy to GitHub Pages** 后页面出现 Restore-by-txn / Manage 入口 |
| ⑦ | 首笔真实购买 → 端到端 | 用真实卡买 Pro（金额最小档；或先在 sandbox 走一遍同样流程） | Paddle 投递记录里 `transaction.completed` → 200；`/api/licence` 用真实 `txn_…` → 200；页面 Restore 输入 `txn_…` → "Pro restored on this browser."；Manage → 打开门户 |

每一步的验证标准都**不依赖下一步**：上一步没过不要进下一步。
