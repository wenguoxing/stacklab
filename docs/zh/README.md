# StackLab — Tolerance Stack-Up Calculator（公差叠加计算器）

> 面向全球制造业质量 / 工艺 / 设计工程师的自助式网页工具：
> **Worst Case · RSS · Monte Carlo** 三种叠加方法，Cp/Cpk、PPM、可打印的 A4 PDF 报告。
> 纯前端（React + TypeScript），**所有计算在浏览器里完成，数据不上传、无 Cookie、无第三方 analytics、无账号**。
> Free 版报告带水印；**Pro（$49 买断）**去掉水印并在报告抬头加公司名 / 备注。

状态：**已上线** 🟢 **https://wenguoxing.github.io/stacklab/**（2026-11-30，GitHub Pages via Actions）。MVP + Pro 已实现：单元测试 76/76 ✅ · `npm run build` ✅ · `npm run check:site` ✅ · Free/Pro 打印冒烟 19/19 ✅（提交 `85d5556`）；GitHub Actions 部署 run #2 build + deploy 全绿。Pro 的 Paddle 结账已改为官方 `@paddle/paddle-js` 一页式 overlay；生产 Actions 部署前会运行 `check:paddle`，配置缺失 / token 前缀错误直接失败；本地未配置时显示邮箱兜底。

> 本文件是 StackLab 的**中文规划 / 运营笔记**（为什么做、怎么卖、路线图、SEO、指标）。面向用户的英文产品说明见仓库根目录 `README.md`；法律条款见根目录 `LICENSE` 与 `public/terms/`。`docs/zh/` 下的文档可以自由修改，不属于对外承诺。

---

## 1. 为什么选这个方向（逐条对应你的条件）

| 你的条件 | 对应的产品决策 |
|---|---|
| 全栈（后端/前端/数据/算法） | 纯前端 SPA，一个人能维护；Monte Carlo 仿真是"算法"卖点，不是纯表单工具 |
| 汽车制造：生产/物流/销售/售后 | 你懂 gap / end-play / clearance / Cp·Cpk / H7-h6 这些词背后的真实场景，**SEO 内容写得出行业味**——这是纯 web 开发者写不出来的 |
| 愿意注册香港/海外账户 | 先用 **Paddle**（Merchant of Record，个人即可）收全球信用卡验证需求；有收入后再注册香港公司 + Stripe。美元定价 |
| 每周 ≥ 21 h，**没有行业人脉** | 不走关系型外包，走 **SEO 自助式获客**：内容就是你的"人脉"，写一次、被搜多年 |
| 受 AI Coding 冲击 | 反过来用 AI 把开发成本压到接近零，把时间投到 AI 替代不了的事：行业判断、内容、信任 |

**一句话商业模式**：免费工具引流 → 工程师用顺手 → 需要无水印的正式报告时付费（Pro $49 买断）。

**我能做什么、不能做什么（诚实版）**：我不能"自己养活自己"——没有法人身份、不能开银行账户、不能签 Stripe。我能做的：把一个人公司的开发成本压到接近零，让你那 21 h/周几乎全部花在只有人能做的事上（判断、内容、与用户建立信任）。

---

## 2. 功能清单（已实现）

- **contributors 表格**：名义值 / 上偏差 / 下偏差 / 方向（+/−）/ 分布（Normal · Uniform · Triangular）/ Cp（仅正态）；最多 40 行
- **三种方法同屏**：Worst Case（极值法）、RSS（±3σ，均方根）、Monte Carlo（1,000 – 500,000 次，可设种子，可复现）
- **规格限 LSL/USL** → Cp、Cpk、PPM（基于 Monte Carlo 的 μ、σ）
- **结果可视化**：KPI 卡、直方图 + 规格限、贡献排序、各方法区间对比、Cpk 等级色标
- **三个内置案例**：轴孔配合（H7/h6 间隙）、四零件装配间隙、轴向端面间隙（end-play）
- **导入 / 导出** `.stacklab.json` 项目文件；自动保存到 localStorage
- **打印即报告**：`Ctrl+P` 输出带日期、样本数、种子、方法表、能力表、直方图、假设说明和签字栏的 A4 PDF
- **Pro（$49 买断）**：Free 报告平铺 "STACKLAB · FREE REPORT" 水印；Pro 无水印，并在抬头显示**公司名 + 报告备注**（`Calculator` 里两个输入框，Free 下不显示）。激活码存在 localStorage，同一把钥匙换机器输入即可恢复
- **Paddle 结账**：官方 `@paddle/paddle-js` 一页式 overlay（沙箱 / 正式两套环境，生产要求 `live_` client token）；`checkout.completed` 后自动把交易号 + 客户 id + 邮箱编成激活码显示给用户，成功后返回 `/welcome/`
- **隐私优先**：无 Cookie、无第三方 analytics、无账号；可选的**第一方匿名事件计数**（只发事件名，见 `METRICS.md` §5）——本身就是对制造业质量部门的卖点

## 3. 本地运行

要求：Node ≥ 20（当前验证环境 Node 22.22 / npm 10.9）。

```powershell
npm install          # 已安装
npm run dev          # http://localhost:5173
npm test             # vitest：76 个用例（math 30 · storage 7 · pro 12 · paddle 17 · paddle deploy guard 4 · metrics 6）
npm run build        # tsc --noEmit（两份 tsconfig：浏览器应用 + 测试/脚本）+ vite build → dist/
npm run preview      # 本地预览生产构建
npm run check:site   # 部署门禁：占位 URL / 邮箱、缺文件、空 canonical、绝对 /assets/ 路径 → 有问题 exit 1
```

- `check:site` 默认会拒绝 `YOUR-USERNAME` / `example.com`。只想本地看看构建结果时：`$env:ALLOW_PLACEHOLDER_URL='1'; npm run check:site`——**注意它会跳过全部占位符检查（URL 和邮箱都跳过），只限本地构建，CI 里永远不要设。**
- 签发 / 补发 Pro 激活码：`node scripts/make-key.mjs <txn_id> [customer_id] [email] [--at YYYY-MM-DD]`；也可以 `node scripts/make-key.mjs - --at 2026-11-30` 从 stdin 读交易号。输出激活码 + 许可记录，和 `src/lib/pro.ts` 的解析字节兼容（有单测守住）。

## 4. 部署（GitHub Pages via Actions，零成本；决策 8-4 暂不买域名）— 第 1–4 条已于 2026-11-30 完成

1. ✅ **建仓库并推送**：公开仓库 [`wenguoxing/stacklab`](https://github.com/wenguoxing/stacklab)（GitHub 免费版的 Pages 要求仓库公开；仓库里没有任何密钥），默认分支 `main`。仓库创建时是 private，2026-11-30 通过 API 改为 public（切回 private 会让 Pages 下线）
2. ✅ **打开 Pages**：Source = **GitHub Actions**（通过 API 设为 `build_type=workflow`；workflow 里 `configure-pages` 另带 `enablement: true` 兜底）。2026-11-30 `POST /pages` 返回 201，`has_pages=true`
3. ✅ **流水线**（`.github/workflows/deploy.yml`，push `main` 或手动触发）：
   `npm ci` → `npm test` → `npm run check:paddle`（Paddle 环境变量必须有效）→ `npm run build`（注入 Paddle / 计数的 secrets & variables）→ `npm run check:site`（严格模式，占位符直接失败）→ 发布到 **https://wenguoxing.github.io/stacklab/**
4. ✅ **占位符已全部替换**（`check:site` 在 CI 里继续拦截）：
   - `.env` 的 `VITE_SITE_URL=https://wenguoxing.github.io/stacklab`——它驱动 canonical / og:url / og:image / sitemap / robots / 水印里的升级链接。故意放在 `.env` 而不是 CI variable：空的 CI variable 会让 canonical 变成 `https:///`。
   - 联系邮箱 `wenguoxing@hotmail.com`：`public/privacy/index.html` ×1、`public/terms/index.html` ×2、`src/lib/site.ts` 的 `SUPPORT_EMAIL`（ProPanel 在 Paddle 未配置时显示邮件入口）。
   - `public/terms/index.html` §10 的 governing law 仍写香港，**公司注册地确定后再确认**（唯一保留的 TODO）。
5. **仓库设置**：Settings → Secrets and variables → Actions
   - **Secrets**（已添加）：`PADDLE_CLIENT_TOKEN` = live client token、`PADDLE_PRICE_ID` = $49 一次性价格 id（client token 本身是公开的，放 secrets 只是不想把账号信息放在公开仓库里；**永远不要把 live API key 配到 `VITE_*`**）
   - **Variables**：`VITE_PADDLE_ENV` 已设为 `production`；`VITE_METRICS_ENDPOINT` 留空（Cloudflare Worker 地址；留空 = 什么都不发）
6. **以后买域名**：改 `.env` + Pages 的 Custom domain，代码不用动（`vite.config.ts` 的 `base: './'` 对两种部署都成立）。
7. **国内网络推拉 GitHub**：全局 `http.sslBackend=schannel` 时 github.com 的 TLS 握手经常被重置（push 卡住或 `RPC failed`），`api.github.com` 不受影响。本仓库已设 `git config http.sslBackend openssl`（仓库级）；其他仓库要一样处理就 `git config --global http.sslBackend openssl`。
## 5. 商业模式（已决定，2026-11-30）

| | Free | Pro |
|---|---|---|
| 计算器全部功能（三种方法、MC、Cp/Cpk、直方图） | ✅ | ✅ |
| 项目保存 | localStorage + `.stacklab.json` 导入导出 | 同 Free |
| PDF 报告 | 平铺 "STACKLAB · FREE REPORT" 水印 + 升级链接 | **无水印 + 抬头显示公司名与报告备注** |
| 行数 / MC 样本 | 40 行 / 50 万次 | 同 Free（不拿功能做要挟，只卖"正式报告"） |
| 许可 | — | 激活码（localStorage `stacklab.pro.v1`），同一把钥匙可在多台机器激活；可"在本浏览器停用" |
| 定价 | $0 | **$49 一次性 · 每位工程师 · 无订阅 · 14 天退款** |

为什么先只卖"报告"：工程师个人可以免费算，但**交给客户 / 审核的报告**必须像正式文件——这是个人愿意掏钱、公司也报销得起的边界。

**没做的（上线后看数据再说）**：公司 logo 上传、CSV 导入 / 导出、多项目列表、云端同步。

## 6. 香港公司 + Stripe：流程与成本（**请以官方最新信息为准，以下为我的理解，可能过时**）

1. **注册香港有限公司**：1 名股东即可（你可以是唯一股东兼董事），需香港注册地址与公司秘书（持牌秘书公司代办，约 HK$ 3,000–8,000/年含地址）。
2. **注册处费用**：incorporation 约 HK$ 1,720 + 商业登记证 HK$ 2,200/年（以政府当年收费为准）。
3. **开户**：Stripe 香港支持香港公司（需 BR、公司注册证书、董事身份证明）；也可开 Airwallex / Wise 等多币种账户收 Stripe 结算。
4. **Stripe 费用**：香港账户国际卡约 3.4% + HK$2.35/笔（以 Stripe 官网为准）；支持 Apple Pay / Google Pay。
5. **税务**：香港利得税实行两级制，首 HK$ 200 万利润税率 8.25%；利润不在香港产生可申请离岸豁免。**请咨询持牌会计师。**
6. **时间与总成本**：注册 3–7 个工作日；首年固定成本约 **HK$ 6,000–12,000**（≈ ¥5,500–11,000）。

当前路径（更轻）：以个人身份用 **Paddle** 作为 Merchant of Record（替你处理税务、开票，抽成约 5% + $0.5，待核实），验证有收入后再注册公司。**先用这条路径验证需求，别一上来就花几千块注册。**

## 7. 诚实的预期与风险

- **竞争**：已有不少免费网页计算器和 Excel 模板。StackLab 的差异点只有三个：Monte Carlo + 可复现种子、正式 PDF 报告、隐私（无上传）。差异化够不够，要靠上线后数据说话。
- **SEO 周期**：新域名 3–6 个月才会有有意义的自然流量；前两个月几乎没有访客是正常的。21 h/周 ≈ 2 篇高质量文章 + 产品迭代，节奏可持续。
- **市场规模**："tolerance stack-up" 是一个小众但高意图的搜索词——搜的人就是要算。量不大，但转化意图强；这也意味着**这不是一个能快速做大的市场**，更适合做"小而稳"的副业产品（月入几百到几千美元量级），而非替代主业的大生意。
- **AI 风险**：LLM 也能"解释公差叠加"，但 LLM 做不了带审计痕迹的数值报告；这是工具的护城河，但需要持续维护专业准确性（见 `MATH.md`）。
- **国内身份注册香港公司**：需要本人证件与地址证明，流程可远程完成，但外汇结汇、税务申报需要提前问清楚。
- **Pro 是荣誉制**：激活码没有签名、没有服务器校验，技术上可以伪造；用户关掉标签页没等到 `checkout.completed` 也拿不到钥匙（需凭 Paddle 收据找你补发）。$49 的产品不值得为这两点搭账号体系——接受这个风险，FAQ 和条款里都写明了补发流程。

## 8. 已决定的事（2026-11-30）

| # | 决定 | 结论 |
|---|---|---|
| 8-1 | 定价形态 | **买断 $49 / 位工程师**，不做订阅 |
| 8-2 | 免费层限制 | **免费版 PDF 带水印**（不是"不给 PDF"——先让报告传播出去） |
| 8-3 | 语言 | **英文先行**；中文 `/zh/` 验证后再补 |
| 8-4 | 域名 / 托管 | **GitHub Pages 子域名 `user.github.io/stacklab/`**，暂不买域名；有收入后再买 |
| 8-5 | 支付 | **先 Paddle 验证**；HK 公司 + Stripe 放到有稳定收入之后 |
| 8-6 | 匿名计数 | **METRICS §5 方案 B**：自建 Cloudflare Worker + KV，只发事件名；页脚改为 "No cookies · No third-party analytics · No account" |
| — | 是否继续 | 上线 8 周后看三个数：自然访客 ≥ 300/月、报告打印率 ≥ 15%、Pro 页点击 ≥ 3%。达不到就转向 `ROADMAP.md` §12 的备选路径，不恋战 |

## 9. 项目结构

```
.env                        构建期配置（已提交；VITE_SITE_URL 已是正式地址，Paddle 三项留空、由 CI Secrets/Variables 注入；VITE_* 都会进浏览器包）
.gitignore                   node_modules / dist / output / .env.local 等
package-lock.json            锁定依赖（CI 用 npm ci）
.gitattributes              * text=auto eol=lf
.github/workflows/deploy.yml   GitHub Pages 流水线（第 4 节）
index.html                  唯一 HTML：title / meta / canonical / OG / JSON-LD，URL 用 %VITE_SITE_URL% 注入
package.json  tsconfig.json（浏览器应用）  tsconfig.test.json（+ node 类型，含测试与 vite.config）  vite.config.ts
scripts/
  check-site.mjs            部署门禁：占位符 / 缺文件 / 空 canonical / 绝对资源路径
  make-key.mjs              签发 / 补发 Pro 激活码（与 pro.ts 字节兼容，有测试守住）
src/
  App.tsx                   状态容器：加载 / 保存 / 导入导出 / 打印 / Pro 状态
  main.tsx  vite-env.d.ts
  components/
    Nav.tsx  Hero.tsx       顶部导航与首屏（含 Pro 入口）
    Calculator.tsx          左侧输入表格（行编辑、方向、分布、规格限、MC 参数、公司名 / 备注）
    Results.tsx             右侧 KPI / 贡献表 / 方法对比 / 能力表
    Histogram.tsx           SVG 直方图 + LSL/USL
    ProPanel.tsx            Pro 说明、Paddle 结账、激活码输入 / 显示、停用
    Content.tsx             方法说明、案例、FAQ（SEO 内容）
    Report.tsx              仅打印时显示的 A4 报告；Free 水印 / Pro 公司名与备注
  lib/
    types.ts  math.ts       全部计算（无 DOM 依赖，可单测）
    format.ts  labels.ts  presets.ts  storage.ts
    pro.ts                  激活码编解码 + localStorage（stacklab.pro.v1）
    paddleConfig.ts         Paddle 环境变量校验（生产 / 沙箱 token 前缀；本地缺配置时 ProPanel 显示邮箱兜底）
    paddle.ts               官方 @paddle/paddle-js 初始化、一页式 overlay 结账、事件 → 激活码
    metrics.ts              匿名事件计数（sendBeacon / fetch keepalive；端点为空则不发）
    site.ts                 SITE_URL（来自 VITE_SITE_URL）+ asset()
  styles/                   base.css（变量 / 排版）app.css（布局 / 组件 / 打印）
  __tests__/
    math.test.ts (30)  storage.test.ts (7)  pro.test.ts (12)  paddle.test.ts (11)  paddleConfig.test.ts (6)  paddleDeployConfig.test.ts (4)  metrics.test.ts (6)
README.md                    英文产品说明（功能 / 三种方法 / Free vs Pro / 截图 / 快速开始）
LICENSE                       Source-available 许可（托管版 Free 可自由使用；Pro 需购买；禁止再分发 / 托管 / 绕过）
screenshots/                  README 用截图（桌面 / 移动 / Free 与 Pro 报告）
docs/zh/                      中文规划 / 运营笔记（本目录，不是对外文档）
  README.md   为什么做、产品决策、Free/Pro、定价、运营（即本文件）
  ROADMAP.md  12 周计划（21 h/周）+ 备选收入路径
  SEO.md      关键词假设、内容日历、站内检查清单
  METRICS.md  每周指标记录表、口径、匿名计数 Worker
  MATH.md     公式、假设、已知简化、适用边界
public/
  favicon.svg  og.png（1200×630）  legal.css
  privacy/index.html  terms/index.html  refund-policy/index.html   静态法务页（Paddle 审核会看；三页页脚互链，首页页脚也链）
  （robots.txt / sitemap.xml 由 vite.config.ts 构建时按 VITE_SITE_URL 生成）
workers/counter/            已决定（方案 B）：Cloudflare Worker + KV 匿名事件计数（METRICS §5）
  src/index.js  wrangler.toml
```

## 10. 数学与合规说明

见 `MATH.md`。要点：线性尺寸链、独立贡献、不含 GD&T/MMC/补偿公差、不含温度与过程漂移；Cp/Cpk 基于 Monte Carlo 的 μ 与 σ（非解析值）。报告页脚明确列出这些假设——**这是工程工具，不是认证软件**，报告需由工程师签字负责。

合规面：`/privacy/`（localStorage 键、匿名计数说明、Paddle 作为 Merchant of Record）、`/terms/`（Free 水印 / Pro $49 / 14 天退款 / 荣誉制许可 / 管辖法律）和 `/refund-policy/`（14 天无理由退款的申请流程、重复扣款、退款后停用许可）是静态页，Paddle 审核会看，三页页脚互链（2026-12-04 Paddle 审核邮件明确要求网站能找到 ToS / Privacy / Refund 三份文件）；上线前把联系邮箱和管辖法律两处占位补上。
