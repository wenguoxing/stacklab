# StackLab 指标记录（METRICS）

> 目的：每周花 10 分钟，把"有没有人用、用了会不会打印、会不会点 Pro"三个问题用数字回答。
> 原则：口径固定、不美化、不补数。数字难看本身就是决策依据（见 ROADMAP §8 Go / No-Go）。

## 1. 每个数字从哪里来

| 指标 | 来源 | 怎么取 | 现状 |
|---|---|---|---|
| 自然访客 | GitHub Pages **不提供访客统计**；也不打第三方统计脚本（Cloudflare Web Analytics 的 JS 同样是第三方脚本，违背页脚承诺） | 上线初期「自然访客」一栏填 **GSC 点击**。要页面浏览数可在同一个 Worker 加 `pageview` 事件（每日 PV，不是 Unique Visitors）；改口径时记入 §7 | 部署 + GSC 验证后即有（GSC 口径） |
| 展示 / 点击 / 平均排名 | Google Search Console | 「效果」→ 日期范围 7 天 → 按网页筛选；GSC 数据有 2–3 天延迟，周一看到的是上周四之前的 | 域名验证并提交 sitemap 后即有 |
| 打印次数 | 匿名计数 Worker（Cloudflare Worker + KV，方案 B，`src/lib/metrics.ts`） | 点 Print 按钮时 POST `{"event":"print"}`；**不上传公差数据** | **已实现**（events：`print` · `pro_click` · `pro_checkout` · `pro_activated`）；仓库 Variable `VITE_METRICS_ENDPOINT` 未配置前什么都不发 |
| Pro 页点击 | 同上 | `pro_click` = 点 "Buy Pro"；`pro_checkout` = Paddle 弹窗打开；`pro_activated` = 页面拿到激活码 | **已实现**，同上 |
| 收入 | Paddle 后台 | 当月净收入 = 总额 − 平台抽成，税前 | Paddle 沙箱 / 正式账号开通后才有 |

> Bing Webmaster Tools 也看一眼（Bing / DuckDuckGo 的流量），但不用每周记。

## 2. 每周记录表

周 = 周一 00:00 → 周日 24:00（Asia/Shanghai）。上线前的周次填「—」。

| 周 | 日期 | 自然访客 | 展示 | 点击 | 平均排名 | 打印次数 | 打印率 | Pro 页点击 | Pro 点击率 | 收入 | 备注 |
|---|---|---|---|---|---|---|---|---|---|---|---|
| W1 |  |  |  |  |  |  |  |  |  |  |  |
| W2 |  |  |  |  |  |  |  |  |  |  |  |
| W3 |  |  |  |  |  |  |  |  |  |  |  |
| W4 |  |  |  |  |  |  |  |  |  |  |  |
| W5 |  |  |  |  |  |  |  |  |  |  |  |
| W6 |  |  |  |  |  |  |  |  |  |  |  |
| W7 |  |  |  |  |  |  |  |  |  |  |  |
| W8 |  |  |  |  |  |  |  |  |  |  |  |
| W9 |  |  |  |  |  |  |  |  |  |  |  |
| W10 |  |  |  |  |  |  |  |  |  |  | ← Go / No-Go 复盘周 |
| W11 |  |  |  |  |  |  |  |  |  |  |  |
| W12 |  |  |  |  |  |  |  |  |  |  |  |

## 3. 派生指标口径（不要换口径）

- **打印率** = 打印次数 ÷ 自然访客（初期自然访客 = **GSC 点击**；以后若改成 Worker 的 `pageview`，要在 §7 记一笔，不能两种口径混着比）。
- **Pro 点击率** = `pro_click` 次数 ÷ 自然访客。
- 两者都是「代理指标」：打印 ≠ 付费，点 Pro 页 ≠ 付费。真正的转化只有 Paddle 的订单数。
- 新域名前 4 周数据噪音极大（1 次点击就能让点击率从 0% 变 50%），先记录、别下结论。

## 4. Go / No-Go 阈值（上线后 8 周，即 W10 复盘）

三个数同时看，取最近 28 天：

| 指标 | 门槛 |
|---|---|
| 自然访客 | ≥ 300 / 月 |
| 报告打印率 | ≥ 15% |
| Pro 页点击 | ≥ 3% |

| 结果 | 决定（与 ROADMAP §8 一致） |
|---|---|
| 三个都达到 | 继续：加内容、加 Pro 功能、评估中文版 |
| 达到两个 | 再给 4 周，补短板 |
| 达到 ≤ 1 个 | 转 ROADMAP §12 备选路径；工具保留但不再加新功能 |

诚实的基线：新域名 8 周内到 300 / 月已经算不错；大多数副业工具死于「没人知道」，而不是「产品不好」。

## 5. 匿名事件计数：已决定方案 B（2026-11-30）

| 方案 | 做法 | 对承诺的影响 |
|---|---|---|
| A. 纯页面统计 | 只看页面浏览、来源、国家；不做按钮级事件 | 承诺可以原样保留；但**拿不到打印率**，Go / No-Go 只能看访客 + Pro 页浏览 |
| **B. 自建匿名事件计数（已选）** | Cloudflare Worker + KV，按钮点击时 POST 一个 `{"event":"print"}`，不带 Cookie、不存 IP、不带任何公差数据 | 严格说这是「第一方 analytics」。页脚已改成 **"No cookies · No third-party analytics · No account"**，隐私页 §3 写清楚 |

理由：没有打印率，W10 的决策就少一条腿；而「第一方、无 Cookie、不存 IP」对制造业质量部门来说仍然是可以接受的承诺。

### 5.1 客户端做什么（`src/lib/metrics.ts`）

- 只有 `VITE_METRICS_ENDPOINT` 是 http(s) 地址时才工作；为空 = 整个模块是空操作（有单测）。
- 四个事件：`print`（点 Print）、`pro_click`（点 Buy Pro）、`pro_checkout`（Paddle 弹窗打开）、`pro_activated`（拿到激活码）。
- 请求体**只有** `{"event":"<name>"}`，没有页面 URL、没有 referrer、没有公差数据、没有用户标识。
- 先 `navigator.sendBeacon(url, '{"event":"…"}')`（字符串 → `text/plain`，无预检），不支持时 `fetch(url, {method:'POST', body, keepalive:true, mode:'no-cors'})`；任何异常都吞掉，不影响计算器。

### 5.2 Worker（`workers/counter/`）

`src/index.js`：只接受 `POST`（`OPTIONS` 返回 204 给 CORS 预检用，其他方法 405）；body > 256 字节直接丢弃；事件名必须匹配 `/^[a-z_]{1,32}$/`；KV key = `<event>:<UTC 日期>`（例如 `print:2026-12-01`），值 = 当日计数；**不读 IP、不写日志、不设 Cookie**，响应 `204` + `Cache-Control: no-store`。

部署：

```powershell
cd workers/counter
npx wrangler login                                   # 浏览器里授权一次
npx wrangler kv namespace create COUNTER             # 把输出的 id 填进 wrangler.toml
npx wrangler deploy                                  # 得到 https://stacklab-counter.<子域>.workers.dev
```

然后把地址填进仓库 **Settings → Secrets and variables → Actions → Variables → `VITE_METRICS_ENDPOINT`**（不要带尾部斜杠），下一次 Actions 部署生效。本地 `.env` 里也可以填（会进浏览器包，这个地址本来就是公开的）。

### 5.3 怎么读数

```powershell
npx wrangler kv key list --binding=COUNTER                        # 列出所有 <event>:<date> key
npx wrangler kv key get "print:2026-12-01" --binding=COUNTER      # 某天某事件的次数
```

或者 Cloudflare Dashboard → Storage & Databases → KV → `stacklab-counter` → 直接看 key / value。周一时把 7 天的 `print` 加起来填 §2。

**已知误差**：Worker 用 KV 做读-改-写（get → +1 → put），同一时刻两次点击可能互相覆盖少计一两次。对周报没有影响，不值得为它上 Durable Objects。

### 5.4 以后要加的

- `pageview` 事件（如果 GSC 点击不够用，想看每日 PV）——加一个事件名即可，但要记进 §7 口径变更。
- `export`（`.stacklab.json` 导出次数）——目前没有发，想看再加。

## 6. 每月看一次（不用每周记）

- GSC「查询词」报告：哪些词有展示没点击 → 改 title / description；哪些词意外有流量 → 加内容。
- 来源：GitHub Pages 没有来源统计，不打第三方脚本；初期来源只有搜索（GSC）+ 自己发的帖子（帖子里带 `?ref=reddit` 之类的参数也看不出来，因为没有页面统计）。想归因就老实在帖子里问一句"从哪来的"，或者以后在 Worker 加 `pageview` 带 referrer host（要改隐私页）。
- 退款、客服邮件、用户提的功能建议 → 记到 ROADMAP 的 backlog。

## 7. 口径变更记录

| 日期 | 变更 | 原因 |
|---|---|---|
| 2026-11-30 | 决定方案 B；实现 `src/lib/metrics.ts`（4 个事件）+ `workers/counter/`；页脚改为 "No cookies · No third-party analytics · No account"，隐私页 §3 写明匿名计数；部署平台改为 GitHub Pages，自然访客初期用 GSC 点击 | 没有打印率，W10 决策少一条腿；第一方、无 Cookie、不存 IP 对目标用户仍是可接受的承诺；GitHub Pages 不买域名零成本 |