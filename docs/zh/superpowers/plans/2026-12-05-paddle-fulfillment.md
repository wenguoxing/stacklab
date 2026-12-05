# StackLab × Paddle 履约层 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [x]`) syntax for tracking.

**Goal:** 为 StackLab 建成 Paddle live 的履约层：验签 webhook → D1 镜像 → 按 transaction id 恢复 Pro / 打开客户门户，并同步前端与法律文案。

**Architecture:** Cloudflare Worker + D1（`workers/api/`，TypeScript），官方 `@paddle/paddle-node-sdk` 验签与铸造门户会话。没有登录系统：Paddle 的 `txn_…` 就是持有凭证，customer id 永远由服务端从 D1 解析。前端只在 `src/lib/api.ts` 增加两个调用，`ProPanel` 的恢复框同时接受激活码与 `txn_…`。

**Tech Stack:** TypeScript 5.8 · Cloudflare Workers / D1 / wrangler 4 · `@paddle/paddle-node-sdk@3.13.0` · vitest 3（测试用 `node:sqlite` 做真实 SQLite 的 D1 桩）· React 19。

**Spec:** `docs/zh/superpowers/specs/2026-12-05-paddle-fulfillment-design.md`

## Global Constraints

- 对接 **live**；`PADDLE_ENV` 只接受 `production` / `sandbox`，无默认值，缺失即抛错（fail loud）。
- 服务端密钥只存在 env / wrangler secret；错误信息只含变量名，永不回显值；任何 `VITE_*` 变量不得含密钥。
- Webhook：raw body → `await paddle.webhooks.unmarshal(raw, secret, signature)`；验签失败不回 2xx；按 Paddle 主键 upsert，`WHERE excluded.updated_at >= <table>.updated_at` 容忍乱序。
- 访问判定：`active` / `trialing` 授权；`past_due` 在 `PAST_DUE_GRACE_DAYS`（默认 7）内授权；`canceled` / `paused` 撤权；`scheduled_change` 不参与判定。
- 永久实体护栏：webhook destination / secret、products / prices、所有 customers / subscriptions / transactions（Paddle 与 D1）永不删除、永不建议删除。
- 不做：真实 live 支付、登录系统、退款自动撤权（写进 FULFILLMENT.md 已知限制）。
- 事件分派用 `instanceof`（SDK 导出 `SubscriptionNotification` / `TransactionNotification` / `CustomerNotification`），不用 `constructor.name`——wrangler 压缩可能改写类名。
- 不动 `workers/counter/`、`vite.config.ts` 的 `siteFilesPlugin`。

---

### Task 1: 测试基建 + 配置模块

**Files:**
- Modify: `vite.config.ts`（test.include 加 `workers/api/**/*.test.ts`）、`tsconfig.json`（include 加 `workers/api/src`，exclude 加 `workers/**/*.test.ts`）、`tsconfig.test.json`（include 加 `workers/api`）
- Create: `workers/api/migrations/0001_init.sql`（spec §3 原文）
- Create: `workers/api/src/types.ts`、`workers/api/src/config.ts`
- Create: `workers/api/test/fakeD1.ts`、`workers/api/test/helpers.ts`、`workers/api/test/config.test.ts`

**Interfaces:**
- Produces: `D1Database/D1PreparedStatement/D1Result/Env/PaddleEvent/PaddleClient`（types.ts）；`ConfigError(variable)`、`Config`、`getConfig(env)`、`getPaddle(env)`（config.ts）；`FakeD1`（test/fakeD1.ts）。

- [x] 写 `config.test.ts`：缺 `PADDLE_ENV` → `ConfigError('PADDLE_ENV')`；非 production/sandbox 抛错；缺 API key / webhook secret 抛错；`pdl_live_`+sandbox 抛错、`pdl_test_`+production 抛错；ALLOWED_ORIGIN 只收 `https://` origin 或 `http://localhost[:port]`/`http://127.0.0.1[:port]`；`PAST_DUE_GRACE_DAYS` 默认 7、非 0–90 抛错；错误 message 不含密钥值。
- [x] 跑 `npx vitest run workers/api` → FAIL（模块不存在）
- [x] 实现 types.ts / config.ts / 0001_init.sql / fakeD1.ts / helpers.ts
- [x] 跑测试 → PASS；提交

### Task 2: 访问判定

**Files:** `workers/api/src/access.ts`、`workers/api/test/access.test.ts`
- [x] 测试：active/trialing true；past_due 第 7 天 true、第 8 天 false；canceled/paused/未知 false；`updatedAt` 不可解析 false
- [x] 红 → 实现 `grantsPaidAccess(status, updatedAt, now = new Date(), graceDays = 7)` → 绿 → 提交

### Task 3: D1 镜像

**Files:** `workers/api/src/store.ts`、`workers/api/test/store.test.ts`
**Interfaces:** `upsertCustomer/upsertSubscription/upsertTransaction(db, record)`、`getTransaction/getSubscription/getCustomer(db, id)`
- [x] 测试：首次写入；重放无变化；旧事件晚到不覆盖；subscription 先于 customer 到达 → 占位 customer 行 + 外键满足；之后 `customer.created` 把 email 填入占位行
- [x] 红 → 实现（`INSERT … ON CONFLICT DO UPDATE … WHERE excluded.updated_at >= t.updated_at`，占位 `INSERT OR IGNORE`，`db.batch()`）→ 绿 → 提交

### Task 4: Webhook 分派

**Files:** `workers/api/src/webhooks.ts`、`workers/api/test/webhooks.test.ts`
**Interfaces:** `handleVerifiedEvent(event, {db}) → {handled, reason?}`
- [x] 测试（真实 SDK `unmarshal` + WebCrypto HMAC 签名）：`subscription.created` 写 subscriptions；`subscription.activated` / `subscription.canceled` 更新状态且 `scheduled_change_action` 落库；`transaction.completed` 写 transactions（grand_total 来自 `details.totals.grand_total`）；`customer_id:null` 的 transaction → `handled:false`；`customer.updated` 写 customers；`product.updated` → `handled:false`
- [x] 红 → 实现 instanceof 分派 → 绿 → 提交

### Task 5: Licence + Portal

**Files:** `workers/api/src/licence.ts`、`workers/api/src/portal.ts`、`workers/api/test/licence.test.ts`、`workers/api/test/portal.test.ts`
**Interfaces:** `ApiError(status, message)`；`resolveLicence(db, txn, {now, graceDays}) → {tx, customerId, email, at, subscriptionId}`；`createPortalUrl(paddle, db, txn, opts) → string`
- [x] 测试：txn 格式错 → 400；未知 → 404；completed → `at` 取 `updated_at` 日期；非 completed 但订阅 active/past_due 宽限内 → 通过，canceled → 404；portal 用服务端解析的 customerId 调 `customerPortalSessions.create`，Paddle 抛错或返回非 https → 502
- [x] 红 → 实现 → 绿 → 提交

### Task 6: 限流 + 路由

**Files:** `workers/api/src/ratelimit.ts`、`workers/api/src/index.ts`、`workers/api/test/ratelimit.test.ts`、`workers/api/test/index.test.ts`
- [x] 测试：`rateLimit` 超限返回 `retryAfter`、窗口过期恢复、`resetRateLimiter`
- [x] 测试路由：`GET /healthz`；webhook 无签名 / 坏签名 → 400，合法签名 → 200 且落库，缺配置 → 500 `server_misconfigured` 只含变量名；`/api/*` CORS：无 Origin 放行、非白名单 403、OPTIONS 204 带回显 Origin；`POST /api/licence` 端到端（先 webhook 再换 licence）；portal 502；404 / 405(Allow)；第 11 次 licence 请求 429 + `Retry-After`
- [x] 红 → 实现 → 绿 → 提交

### Task 7: 部署骨架

**Files:** `workers/api/wrangler.toml`、`workers/api/.dev.vars.example`、`.gitignore`（`.dev.vars`）、`.github/workflows/deploy-worker.yml`
- [x] 写配置与 workflow（`workflow_dispatch`，`cloudflare/wrangler-action@v3`，secrets `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID`）
- [x] `npx wrangler deploy --dry-run --outdir ../../.smoke/worker`（在 `workers/api/`）→ 产物存在 → 提交

### Task 8: 前端 API 客户端

**Files:** `src/lib/api.ts`、`src/__tests__/api.test.ts`、`src/vite-env.d.ts`
**Interfaces:** `getApiEndpoint()`、`fetchLicence(txn) → ProLicense`、`createPortalUrl(txn) → string`、`ApiError{status}`
- [x] 测试：endpoint 空 / 非 https 非本地 / 带路径 → null；`fetchLicence` 校验响应形状（`at` 必须 `YYYY-MM-DD`）、非 2xx 抛 `ApiError(status)`、网络错误抛 `ApiError(0)`；`createPortalUrl` 只接受 `https://`
- [x] 红 → 实现 → 绿 → 提交

### Task 9: ProPanel 接入

**Files:** `src/components/ProPanel.tsx`、`src/lib/pro.ts`（头注释）
- [x] `restore` 改 async：`txn_` 开头走 `fetchLicence`，否则原激活码；busy 态；Pro 态新增 "Manage purchase & receipts"（仅 API 已配置且 `pro.tx` 为 `txn_`）；去掉 "no server check / no data collection" 文案
- [x] `npm run build` 通过 → 提交

### Task 10: 环境变量与 CI

**Files:** `.env.example`、`.env`、`.github/workflows/deploy.yml`（Build env 加 `VITE_API_ENDPOINT: ${{ vars.VITE_API_ENDPOINT }}`）、`scripts/check-paddle-config.mjs`
- [x] 更新 → `npm run check:paddle`（用 `.env.local` 的值）/ `npm run build` → 提交
- [x] 计划外补充：`check:paddle` 守卫 `VITE_API_ENDPOINT`——非空时必须是裸 origin（https，或 loopback http；无凭据/路径/查询/片段），否则构建失败；此前 `getApiEndpoint()` 对拼错的值会静默返回 null，功能悄悄消失。已验证 8 种取值 + CI 空值（`""` 覆盖 `.env`）下 `vite build` 产物为 `"".trim()` → `return null`

### Task 11: 法律文案与文档

**Files:** `public/privacy/index.html`、`public/terms/index.html`、`public/refund-policy/index.html`、`public/welcome/index.html`、`README.md`、`docs/zh/ROADMAP.md`、新建 `docs/zh/FULFILLMENT.md`、spec §2.3/§2.6
- [x] 文案：购买记录（transaction id / customer id / email / 金额 / 状态）经签名 webhook 镜像到 Cloudflare D1；不存卡数据；"Last updated" 改 5 December 2026
- [x] `npm run build && npm run check:site` → 提交
- [x] 计划外补充：FAQ 文案与购买记录 API 同步（Content.tsx L27/L71）+ 三处 spec 章节号注释修正 + FULFILLMENT 草稿顺序/日志说明修正

### Task 12: 全量验证 + 推送

- [ ] `npm test`、`npm run build`、`npm run check:paddle`、`npm run check:site`
- [ ] `git push origin main`；回复用户：手动步骤（D1 创建、secret、deploy、Notifications destination、域名）、密钥轮换提醒
