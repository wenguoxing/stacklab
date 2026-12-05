# StackLab 12 周路线图（21 h/周 ≈ 252 h）

> 前提：这是副业，不是融资项目。目标不是"做大"，是 **12 周内验证能不能稳定月入 $200–$1,000**；验证不了就切到第 12 节的备选路径，不恋战。
> 所有费率、价格、搜索量都是**估算**；标了"待核实"的要自己查。
>
> **2026-12-03 更新**：部署平台原计划 Cloudflare Pages，决策 8-4 改为 **GitHub Pages（Actions）**；Cloudflare 只保留 Worker + KV 做匿名事件计数（`METRICS.md` §5）。Paddle 已建 live 产品 / 一次性价格，代码改为官方 `@paddle/paddle-js` 一页式 overlay，生产 Actions 配置已写入仓库。阶段 C 剩下的是 Paddle live 后台完成 onboarding / 域名审批后，用浏览器确认 overlay 展示 $49；不做真实扣款。
>
> **2026-12-04 更新**：Paddle 审核邮件反馈两点：① 说 `https://wenguoxing.github.io/` 不存在 —— 审的是裸域名（404），实际站点在 `/stacklab/`，需在 Paddle 后台把网站 URL 改掉并重新提交审核；② 要求网站能链接到 ToS / Privacy / **Refund Policy** 三份文件 → 已补独立 `/refund-policy/` 页，首页页脚、法务页页脚、Pro 面板、README 全部互链。
>
> **2026-12-05 更新**：履约层（Paddle onboarding 第 3 步）代码完成 —— `workers/api/`（Cloudflare Worker + D1）：签名 webhook 验签 → 镜像 customers / subscriptions / transactions（幂等 + 乱序容忍）→ 按 `txn_…` 重发激活码 → Paddle 客户门户；ProPanel 已接 Restore / Manage purchase，法务页与 README 已同步。待用户：创建 D1、设 secret、部署 Worker、建 Notifications destination、配置 `VITE_API_ENDPOINT`。详见 `FULFILLMENT.md`。

## 1. 总览

| 阶段 | 周 | 主题 | 产出 | 工时 | 状态（2026-11-30） |
|---|---|---|---|---|---|
| A | W1–W2 | 打磨 + 上线 | 域名、隐私页、三浏览器打印、Search Console | 42 h | 隐私 / 条款 / OG / 占位符 / GitHub 公开仓库 / Pages 上线 ✅（2026-11-30）；待：Firefox / Safari 打印、GSC、手机端走查 |
| B | W3–W5 | 内容引擎 | 3 篇主文 + 6 条短帖、OG 图、内链 | 63 h | 未开始 |
| C | W6–W8 | Pro + 支付 | 无水印 PDF、Paddle live 结账、定价入口 | 63 h | 代码完成（水印、Pro 面板、官方 Paddle SDK、条款）；Actions 配置完成；待：Paddle 后台审核、部署后 live overlay 验证；履约层代码完成，待 Cloudflare 部署 |
| D | W9–W12 | 分发 + 评估 | 3 篇主文、Show HN、YouTube、W10 go/no-go | 84 h | 未开始 |

## 2. 每周 21 小时怎么分

| 时段 | 小时 | 内容 |
|---|---|---|
| 内容写作 | 8 | 1 篇主文（或 2 篇短帖 + 1 段录屏脚本） |
| 工程 | 6 | 功能 / bug / 打印样式 / 性能 |
| 分发与社区 | 4 | LinkedIn / Reddit / 论坛回答、回复用户邮件 |
| 学习与复盘 | 3 | 看 Search Console、读 1 篇竞品或行业文、记录 METRICS |

原则：**内容 ≥ 工程**。工具已经能用了，缺的是让人找到它。

## 3. W1–W2：打磨与上线清单

- [x] ~~定域名~~ → 决策 8-4：先用 GitHub Pages 子域名 `user.github.io/stacklab/`，有收入后再买
- [x] 新建 GitHub 仓库 [`wenguoxing/stacklab`](https://github.com/wenguoxing/stacklab)（创建时 private → 2026-11-30 改为 public，GitHub Free 的 Pages 要求公开），默认分支 `main`，已推送
- [x] 仓库 Settings → Pages → Source = **GitHub Actions**（API `build_type=workflow`；`.github/workflows/deploy.yml`：test → build → check:site → deploy）；2026-11-30 API 返回 201，首个全绿部署 run #2
- [x] 替换占位符（2026-11-30）：`.env` 的 `VITE_SITE_URL=https://wenguoxing.github.io/stacklab`（驱动 canonical / OG / sitemap / robots / 水印链接）；联系邮箱 `wenguoxing@hotmail.com`（`public/privacy/index.html` ×1、`public/terms/index.html` ×2、`src/lib/site.ts` 的 `SUPPORT_EMAIL`）；terms §10 governing-law TODO 保留（香港，公司注册后确认）
- [x] `/privacy`（无 Cookie、无第三方 analytics、无账号、数据只在浏览器 localStorage、匿名计数说明）和 `/terms`（Free 水印 / Pro $49 / 14 天退款）
- [x] OG 图 1200×630 → `public/og.png`
- [x] Edge 无头打印冒烟 19/19（Free 水印 / Pro 无水印 + 公司名）
- [ ] Firefox / Safari 手动 `Ctrl+P`：A4、不切断表格、签字栏在最后一页
- [ ] Search Console + Bing Webmaster 验证，提交 `sitemap.xml`
- [ ] 手机端走一遍：加行、改偏差、打印
- [x] 把 README 的“状态”改成上线日期（2026-11-30）（注：该中文 README 现已移至 `docs/zh/README.md`，根目录 README.md 为英文产品说明）

## 4. W3–W5：内容引擎

按 `SEO.md` 第 3 节日历：

- W3 `how-to-do-tolerance-stack-up`
- W4 `tolerance-stack-up-formula`
- W5 `tolerance-stack-up-example`

每篇：1500–2500 词、1 个可复算算例、内链到 `/`、发布后发 2 条短帖。写完的判据是"一个刚入行的质量工程师能照着算出来"，不是"SEO 分数"。

## 5. W6–W8：Pro 与支付（代码已完成，待账号、审核与 Cloudflare 部署）

**Pro 功能（只做三件）：**

1. ✅ 无水印 PDF + 公司名 + 备注栏（报告抬头）——logo 上传放 backlog
2. ☐ CSV 导入 / 导出贡献表（backlog，看数据再做）
3. ☐ 保存多个项目（backlog，不上云）
4. ✅ 激活码（`src/lib/pro.ts`）+ 签发 / 补发工具 `scripts/make-key.mjs`
5. ✅ Paddle 结账封装（`src/lib/paddleConfig.ts` + `src/lib/paddle.ts`；本地未配置环境变量时显示邮箱兜底，生产 CI 配置无效则直接失败）

**支付路径（跳过沙箱，直接用 live 账号做非扣款验证）：**

1. ✅ GitHub Actions：Variable `VITE_PADDLE_ENV=production`；Secrets `PADDLE_CLIENT_TOKEN`（live client token）/ `PADDLE_PRICE_ID`（$49 一次性价格 id）→ push `main` 部署
2. ✅ Paddle 审核需要的页面：ProPanel（定价、退款、荣誉制说明）、`/privacy`、`/terms`（含 14 天退款条款）、`/refund-policy`（2026-12-04 补：独立退款政策页，审核邮件明确要求三份文件都能从网站找到）
3. ✅ 联系邮箱 `wenguoxing@hotmail.com`（隐私页、条款页、ProPanel 未配置 Paddle 时的邮件入口）
4. ☐ 部署后用浏览器确认 Buy Pro 打开 Paddle overlay 并显示 $49，不进行真实扣款
5. ☐ Paddle 后台：把网站 URL 从 `https://wenguoxing.github.io/` 改为 `https://wenguoxing.github.io/stacklab/`（审核邮件说"网站不存在"是因为审的是裸域名），重新提交审核，回复邮件附三份政策链接；审核通过后重试 `PATCH /settings/checkout-url`，再用浏览器确认 live overlay 显示 $49
6. ✅ 履约层（2026-12-05）：`workers/api/` Worker + D1（webhook 验签镜像 → `/api/licence` 重发激活码 → `/api/account/portal` 客户门户），ProPanel 接入 Restore / Manage purchase，手动 deploy workflow `deploy-worker.yml`。☐ 待：D1 创建、secret、部署、Notifications destination（见 `FULFILLMENT.md` §5）

香港公司 + Stripe 放到**有稳定收入之后**（首年固定成本约 HK$6,000–12,000，待核实），W8 时根据收入决定要不要启动。

## 6. W9–W12：分发与评估

- W9：`worst-case-vs-rss-vs-monte-carlo` + Show HN（一次性）
- W10：**go/no-go 初评**（见第 8 节，用前 4 周数据；不够就再给 4 周）
- W11：`shaft-bore-clearance` + `h7-h6-fit`，YouTube 第一条录屏
- W12：`assembly-gap-stack-up` + `end-play-stack-up`，写 12 周复盘，决定继续 / 转向 / 放弃

## 7. 指标记录模板

每周一填一次（见 `METRICS.md`）：

| 周 | 自然访客 | 展示 | 点击 | 平均排名 | 打印次数 | 打印率 | Pro 页点击 | Pro 点击率 | 收入 | 备注 |
|---|---|---|---|---|---|---|---|---|---|---|

打印率 = 打印次数 / 访客；Pro 点击率 = Pro 页点击 / 访客。

## 8. Go / No-Go（上线后 8 周）

三个数同时看（来自本目录 README.md §8）：

- 自然访客 ≥ 300 / 月
- 报告打印率 ≥ 15%
- Pro 页点击 ≥ 3%

| 结果 | 决定 |
|---|---|
| 三个都达到 | 继续：加内容、加 Pro 功能、考虑中文版 |
| 达到两个 | 再给 4 周，补短板（流量不够 → 内容；打印够但 Pro 点击低 → 定价 / 文案；都有但没收入 → 支付流程） |
| 达到 ≤ 1 个 | 转第 12 节备选路径；工具保留但不再加新功能 |

诚实的基线：新域名前 8 周达到 300 / 月已经算不错；大多数副业工具死在"没人知道"，不是"产品不好"。

## 9. 风险与对策

| 风险 | 信号 | 对策 |
|---|---|---|
| 搜索量比估计小得多 | 8 周 < 100 访客 | 转长尾行业词（end play / H7 h6），或转备选路径 |
| 免费替代品太多（Excel、其他网页计算器） | 用户说"我用 Excel 就行" | 强调 Monte Carlo + 可复现 + PDF + 隐私；做 Excel 做不了的 |
| LLM 直接回答公差问题 | 流量停滞 | 做 LLM 做不了的：数值报告、审计痕迹、批量 |
| Paddle 审核不过 / 封号 | 审核被拒 | 备选 Lemon Squeezy、Gumroad（数字产品）；再不行 HK 公司 + Stripe |
| 单人维护疲态 | 连续 2 周没产出 | 降低频率到 1 篇 / 2 周，不要断 |
| 数学错误导致信任崩塌 | 用户指出结果不对 | `npm test` 守住；报告页脚声明假设；公开 `MATH.md` |

## 10. 现金预算（前 12 周）

| 项目 | 费用 | 备注 |
|---|---|---|
| 域名 | $0 → 有收入后 $12–30 / 年 | 决策 8-4：GitHub Pages 子域名先上线 |
| GitHub Pages | $0 | 公开仓库免费，Actions 分钟数免费额度足够 |
| Cloudflare Worker + KV（匿名计数） | $0 | 免费额度内（按天聚合后每天只有几个 key 在写） |
| Paddle | 0 固定费，按笔抽成 | 沙箱免费 |
| OG 图 / 设计 | $0 | 自己用截图做 |
| **合计** | **< $30（可为 $0）** | 不买课程、不买工具、不投广告 |

香港公司放到 W8 之后再决定（首年约 HK$6,000–12,000 ≈ ¥5,500–11,000，待核实）。

## 11. 三种情景

| 情景 | 概率（主观） | 12 周后状态 | 收入 | 下一步 |
|---|---|---|---|---|
| 乐观 | 20% | 1,000+ 访客 / 月，Pro 卖出 10–30 份 | $500–1,500 / 月 | 全力做内容 + 中文版 |
| 基准 | 50% | 300–800 访客 / 月，Pro 卖出 1–10 份 | $50–500 / 月 | 继续，同时启动备选路径 |
| 悲观 | 30% | < 200 访客 / 月，Pro 0–2 份 | ≈ $0 | 第 12 周转备选路径 |

主观概率，没有数据支撑；写出来是为了让自己提前接受"悲观情景是正常的"。

## 12. 备选收入路径（没人脉也能做）

按"启动难度 / 与你背景的匹配度"排序。费率全部是**估算**，要在平台上实测。

### 12.1 制造业系统集成外包（匹配度最高）

- **平台**：Upwork、Contra、Toptal（门槛高）；LinkedIn 没有connections时效果差，先不指望
- **卖什么**：MES / QMS / SPC 仪表盘、设备数据采集（OPC UA / Modbus → 数据库 → 看板）、追溯系统、与 SAP / Oracle 的接口
- **怎么接**：先做 2 个 demo（例如：一个 SPC 控制图 Web 应用、一个 OPC UA 采集 + Grafana），放进作品集；Upwork 用 "manufacturing dashboards" "SPC" "OPC UA" "MES integration" 搜项目
- **费率（估算）**：$25–60/h 起步；有评价后 $50–100/h；国内接单 ¥300–800/h
- **优点**：单价高、行业知识直接变现；**缺点**：时差、竞标耗时、平台抽成约 10%

### 12.2 Excel / Notion / Google Sheets 模板

- **产品**：公差叠加 Excel 模板（带 VBA 跑 Monte Carlo）、SPC 控制图模板、PPAP 文件清单、FMEA 模板、8D 报告模板
- **渠道**：Gumroad、Lemon Squeezy、Etsy（数字产品）、自己的站
- **定价（估算）**：$9–49 一份
- **优点**：做一次卖多次、和 StackLab 互相导流；**缺点**：容易被复制、市场规模小

### 12.3 技术写作 / 行业内容

- **平台**：直接联系制造业媒体（Quality Digest、IndustryWeek 等）、技术博客（Hackernoon 不付费）；国内（知乎付费专栏、公众号约稿）
- **卖什么**："怎么用 Python 做 SPC" "OPC UA 入门" "MES 选型"——你有行业经验的题材
- **费率（估算）**：$0.10–0.30/词起步，资深 $0.50–1/词；一篇 2000 词 $200–2,000
- **优点**：和 StackLab 的内容复用；**缺点**：起步没作品集时很难拿到第一单

### 12.4 汽车数据咨询 / 数据分析

- **卖什么**：保修数据 / 售后工单 / 物流时效的分析，Python + SQL + 看板
- **渠道**：Upwork "automotive data analysis" "warranty analytics"；前同事、前供应商（你说没有人脉，但前同事算半个）
- **费率（估算）**：$40–100/h 或按项目 $1,000–5,000
- **优点**：单价高；**缺点**：往往要求数据能拿出来，远程难

### 12.5 教学 / 课程

- **平台**：Udemy（分成 37–97%，估算）、YouTube 会员、国内（B 站课程、腾讯课堂）
- **卖什么**："制造业工程师的 Python" "SPC 从 0 到 1" "公差分析入门"
- **收入（估算）**：Udemy 中位课程年收入 < $500；头部才赚钱
- **优点**：被动收入；**缺点**：启动慢、需要录课能力

### 12.6 远程全职 / 合同工（保底）

- **平台**：LinkedIn Remote、We Work Remotely、Remote OK、国内的远程工作社区
- **定位**：制造业背景的全栈工程师（MES / QMS / 数据平台），这是 AI 短期内替代不了的"领域 + 工程"组合
- **费率（估算）**：海外远程 $40–80/h；国内 ¥25–50k / 月
- **优点**：收入最稳；**缺点**：又是打工，但可以作为 StackLab 的现金流

### 12.7 怎么组合

- **保底**：12.6 远程合同工（稳定现金流）+ StackLab（长期资产）
- **加速**：12.1 外包（高单价）+ 12.2 模板（被动）
- **不建议**：同时做 3 个以上；12 周内只验证 StackLab，W10 不行再切
