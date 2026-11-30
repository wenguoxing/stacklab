# StackLab SEO 与内容计划

> **诚实声明**：写这份文档时**没有使用任何实时关键词工具**（没有 Ahrefs / SEMrush / Google Keyword Planner 的实测数据）。下面的搜索量与难度全部是**假设**，第 1 周用 Google Keyword Planner（免费，需要一个 Google Ads 账号，不投放也能看范围）和 Google 搜索结果页人工核对后再定稿。

## 0. SEO 策略一句话

工具页吃 "calculator" 类高意图词，`/guides/` 文章吃 "how to / formula / example" 类学习词，文章内链到工具页。新域名 3–6 个月才会有有意义的流量，前两个月几乎没有访客是正常的——所以内容节奏按"能持续 12 周"来定，不按"爆发"来定。

## 1. 关键词假设表

意图分级：**C** = 计算（来了就用工具）、**L** = 学习（读文章 → 用工具）、**T** = 模板 / 下载（Pro 的潜在付费点）。

| 关键词 | 意图 | 目标页 | 月搜索量（假设） | 难度（假设） | 备注 |
|---|---|---|---|---|---|
| tolerance stack up calculator | C | `/` | 1k–3k | 中 | 核心词，标题第一顺位 |
| tolerance stack-up analysis | L / C | `/` + `/guides/tolerance-stack-up-analysis` | 1k–2k | 中 | |
| rss tolerance calculator | C | `/` | 300–800 | 低 | |
| worst case tolerance analysis | L | `/guides/worst-case-vs-rss-vs-monte-carlo` | 500–1k | 低 | |
| monte carlo tolerance analysis | L | `/guides/worst-case-vs-rss-vs-monte-carlo` | 500–1k | 低 | 差异化卖点 |
| cp cpk calculator | C | `/`（或未来 `/cpk`） | 2k–5k | 高 | 量大但竞争激烈，先靠工具页内区块 |
| tolerance analysis excel template | T | `/guides/tolerance-stack-up-excel-template` | 500–1k | 低 | 文章讲"为什么表格不够"，导向工具 |
| how to do tolerance stack up | L | `/guides/how-to-do-tolerance-stack-up` | 500–1k | 低 | |
| tolerance stack up formula | L | `/guides/tolerance-stack-up-formula` | 500–1k | 低 | 公式 + 算例 |
| tolerance stack up example | L | `/guides/tolerance-stack-up-example` | 300–800 | 低 | 轴孔配合算例 |
| shaft bore clearance calculation | L | `/guides/shaft-bore-clearance` | 200–500 | 低 | 长尾，行业味 |
| H7 h6 fit tolerance | L | `/guides/h7-h6-fit` | 1k–3k | 中 | 搜的人多，但要和 ISO 表格站竞争 |
| assembly gap tolerance analysis | L | `/guides/assembly-gap-stack-up` | 100–300 | 低 | |
| end play tolerance | L | `/guides/end-play-stack-up` | 200–500 | 低 | |
| Toleranzkettenrechner | C | 未来 `/de/` | 500–1k | 低 | 德语，制造业密集，第二阶段 |
| 公差叠加计算器 | C | 未来 `/zh/` | 300–1k | 低 | 中文，付费意愿低，第三阶段 |

"低难度"的判断依据：这些词的结果页多为 PDF、论坛帖和老旧的 Excel 下载页，没有一个现代的、能跑 Monte Carlo 的免费工具——**这是主观判断，要用实际 SERP 核对。**

## 2. 站点结构

```
/                                   工具页（唯一，所有词的收敛点）
/guides/
  tolerance-stack-up-analysis        总览：三种方法、什么时候用哪个
  worst-case-vs-rss-vs-monte-carlo   对比文（含失败案例）
  how-to-do-tolerance-stack-up       入门教程（7 步）
  tolerance-stack-up-formula         公式页（可直接被引用）
  tolerance-stack-up-example         轴孔配合完整算例
  shaft-bore-clearance               长尾
  h7-h6-fit                          长尾
  assembly-gap-stack-up              长尾
  end-play-stack-up                  长尾
  tolerance-stack-up-excel-template  模板页（对比 + 简易下载 + 导向工具）
/about  /privacy  /terms             信任页（"无 Cookie"的隐私页本身就是卖点）
/pro                                未来定价页
```

每篇文章：1500–2500 词，至少 1 个可复算的数值算例，1 张图（直方图截图或 SVG），内链到 `/` 的锚点是具体场景（"open this example in the calculator"）。

## 3. 六周内容日历（W3–W8，每周 1 篇主文 + 2 条短帖）

| 周 | 主文 | 短帖（LinkedIn / Reddit 评论 / YouTube Short） |
|---|---|---|
| W3 | how-to-do-tolerance-stack-up | "WC vs RSS 一句话区别" / "为什么 25 +0.021/0 的均值不是 25" |
| W4 | tolerance-stack-up-formula | "RSS 公式为什么是 √Σσ²" / "三角分布 σ = T/√24 的推导" |
| W5 | tolerance-stack-up-example（轴孔） | "H7/h6 间隙算出来是多少" / "Cpk 2.15 意味着什么" |
| W6 | worst-case-vs-rss-vs-monte-carlo | "极值法什么时候坑你" / "Monte Carlo 要跑多少次" |
| W7 | shaft-bore-clearance + h7-h6-fit | "H7/h6 查表 vs 算" / "Cp 对间隙的影响" |
| W8 | assembly-gap-stack-up + end-play-stack-up | "四零件装配间隙" / "end play 为负会怎样" |

短帖原则：一条只讲一个数，结尾放工具链接；**不发"我们做了个工具"的公告帖。**

## 4. 工具页 on-page 检查清单

- [x] `<title>`：`Tolerance Stack-Up Calculator — Worst Case, RSS & Monte Carlo | StackLab`
- [x] meta description ≤ 160 字符，含 "free" "no signup"
- [x] canonical / og:url / og:image → 由 `%VITE_SITE_URL%` 注入 `index.html`，`.env` 已设为 `https://wenguoxing.github.io/stacklab`（check:site 会拦占位符）
- [x] OG / Twitter 卡片图（1200×630）→ `public/og.png`
- [x] `SoftwareApplication` schema（`index.html` 已有）
- [ ] 补充 `FAQPage` schema，对应 `Content.tsx` 里的 FAQ
- [ ] H1 只有一个；H2 按方法分节；每节都有可复算的数字
- [ ] 内链：每篇 guide → `/`；`/` → 相关 guide
- [ ] 所有图片有 alt；直方图 SVG 有 `role="img"` + `aria-label`
- [ ] 移动端 Lighthouse ≥ 90（纯静态 + 87 KB gzip JS / 5 KB gzip CSS，已上线，待实测）
- [x] `robots.txt` / `sitemap.xml` 构建时由 `vite.config.ts` 按 `VITE_SITE_URL` 生成
- [x] `/privacy`（静态页 `public/privacy/index.html`）明确写出：无 Cookie、无第三方 analytics、无账号、匿名事件计数说明——这是差异化文案，不只是合规

## 5. 分发渠道（没有人脉时的替代品）

| 渠道 | 用法 | 频率 | 注意 |
|---|---|---|---|
| Google Search Console | 提交 sitemap，看真实查询词 | 每周看一次 | 上线第一天就做 |
| Bing Webmaster Tools | 同上，顺带 | 一次性提交 | 制造业里 Bing 占比不低 |
| LinkedIn | 个人号发短帖 + 算例，不刷公司页 | 每周 2 条 | 加 #toleranceanalysis #qualityengineering 等小标签 |
| Reddit | r/EngineeringStudents r/MechanicalEngineering r/manufacturing 回答问题，**不发广告**，资料里放链接 | 每周 1–2 次参与 | 先攒 karma；新号直接发链接会被删 |
| Hacker News / Show HN | 上线时发一次 Show HN | 一次性 | 标题写清楚 "no signup, runs in browser" |
| YouTube | 3–5 分钟录屏：一个算例从输入到 PDF | 每 2 周 1 条 | 视频描述放链接；YouTube 本身是搜索引擎 |
| 行业论坛 | Practical Machinist、Eng-Tips 等回答公差问题 | 每周 1 次 | 看版规，多数允许签名链接 |
| 中文 | 知乎 / 公众号写"公差叠加"科普 | 可选 | 为未来 `/zh/` 铺路，不作为主渠道 |

## 6. 测量（不违背"无统计脚本"承诺）

- **不用 GA，不加任何第三方 analytics 脚本**——页面上承诺了 "no tracking"，加 GA 就是自打嘴巴。
- GitHub Pages 没有访客统计；不打任何第三方脚本（Cloudflare Web Analytics 的 JS 也是第三方）。搜索表现看 Search Console。
- 搜索表现：Search Console（展示、点击、平均排名、真实查询词）。
- 转化代理指标：四个匿名事件（`print` · `pro_click` · `pro_checkout` · `pro_activated`）已实现，走自建 Cloudflare Worker（`docs/METRICS.md` §5）；仓库 Variable `VITE_METRICS_ENDPOINT` 为空时什么都不发。
- 每周一记一次到 `docs/METRICS.md`。

## 7. 上线前必做（对应 `ROADMAP.md` W1–W2）

1. 改 `.env` 的 `VITE_SITE_URL`（canonical / OG / sitemap / robots / 水印链接都从它来）
2. ☑ OG 图 `public/og.png`
3. Search Console + Bing 验证域名
4. 三浏览器打印测试（Chrome / Edge / Firefox），A4 分页不切断表格
5. 隐私页、条款页上线（Paddle 审核会看）