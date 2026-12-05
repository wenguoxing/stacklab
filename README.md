# StackLab — Tolerance Stack-Up Calculator

**Worst case, RSS and Monte Carlo stack-up analysis with Cp/Cpk and signable PDF reports — running entirely in your browser. Free, no signup, nothing uploaded.**

[![StackLab — tolerance stack-up calculator](screenshots/hero-desktop.png)](https://wenguoxing.github.io/stacklab/)

**Live app: <https://wenguoxing.github.io/stacklab/>**

StackLab is for mechanical, manufacturing and quality engineers who need a defensible stack-up number in minutes instead of an afternoon of spreadsheet plumbing. Enter the contributors, pick a distribution for each one, and read worst case, RSS and Monte Carlo side by side — with capability, expected fallout and a report you can hand to a customer.

## Screenshots

**Calculator — contributors, spec limits, Monte Carlo settings, results and histogram**

![Calculator on a desktop screen](screenshots/calculator-desktop.png)

| Mobile — first screen | Mobile — calculator |
|---|---|
| <img src="screenshots/mobile-hero.png" alt="StackLab on a phone, first screen" width="300"> | <img src="screenshots/mobile-calculator.png" alt="Calculator on a phone" width="300"> |

**Printed A4 report — Free (watermarked) vs Pro (clean, with company line and notes)**

| Free report | Pro report |
|---|---|
| <img src="screenshots/report-free.png" alt="Free report with a light watermark" width="360"> | <img src="screenshots/report-pro.png" alt="Pro report without watermark, showing company name and notes" width="360"> |

## Features

- **Three methods, one screen** — Worst case, RSS (±3σ) and Monte Carlo (P5–P95) are computed together, so you can report whichever your sign-off requires.
- **A distribution per contributor** — Normal (from a process Cp), Uniform (only the limits are known) or Triangular (asymmetric, nominal as the mode). Asymmetric tolerances shift the mean: `10 +0.1/−0.05` is treated as 10.025, not 10.000.
- **Sense per row (+ / −)** — rows add to or subtract from the stack, which is how a shaft in a bore or a spacer closing a gap is modelled.
- **Capability and fallout** — Cp, Cpk and PPM against optional LSL/USL, graded Capable / Marginal / Not capable.
- **Seeded, reproducible Monte Carlo** — 1,000 to 500,000 samples (default 50,000), fixed seed (default 42): same seed, same numbers. Reports mean, σ, min/max, P5/P95, PPM and a 64-bin histogram.
- **Print-ready A4 report** — contributor table, results by method, capability, histogram, assumptions and Prepared by / Reviewed by / Date sign-off lines. Save it as PDF from the browser print dialog.
- **Projects that travel** — autosaved in your browser; export and import as plain-text `.stacklab.json`, which is diff-friendly under git.
- **Three worked presets** — Shaft in bore (clearance), Four-part assembly gap, Gearbox end play (asymmetric).
- **Up to 40 contributors**, display units mm / in / µm.
- **Private by architecture** — a static React page with no cookies, no account and no third-party analytics. Your dimensions never leave the browser.

### Example: the "Four-part assembly gap" preset

Housing depth, bearing width, shoulder length and a shim, each only Cpk 1.0, stacked against a spec of 11.20–11.80 mm:

| Method | Result | Tolerance |
|---|---|---|
| Worst case | 11.330 – 11.670 mm | 0.340 mm |
| RSS ±3σ | 11.392 – 11.608 mm | 0.216 mm |
| Monte Carlo P5–P95 (n = 50,000, seed 42) | 11.440 – 11.559 mm | 0.119 mm |
| Cp / Cpk (Monte Carlo) | 2.78 / 2.78 — Capable | |

## The three methods

Every contributor *i* has a nominal, an upper and a lower deviation, a sense *sᵢ* ∈ {+1, −1} and a distribution. Its mean contribution is *μᵢ* = nominal + (upper + lower) / 2 and its tolerance is *Tᵢ* = upper − lower.

| Method | Result | Assumes | Use it when |
|---|---|---|---|
| **Worst case** | Every contributor at its most unfavourable limit at once → [min, max] | Nothing about the process — purely arithmetic | Exceeding the spec is severe (interference, safety, warranty), or fewer than about four contributors stack up |
| **RSS** | μ = Σ sᵢμᵢ, σ = √Σσᵢ², band μ ± 3σ (T = 6σ) | Contributors are independent, normal and centred on their tolerance band | Capable, controlled processes in series production |
| **Monte Carlo** | Draws N samples from every contributor, sums them with sense, then reads μ̂, σ̂, min/max, P5/P95, PPM and a histogram off the result | Only the distribution you chose per row, and independence | Asymmetric tolerances, mixed distributions, or you need a PPM estimate rather than a ±3σ band |

Standard deviation by distribution:

- **Normal** — you enter the process Cp and σ = T / (6·Cp). Cp is required and must be > 0; 1.33 is a sensible default for machined parts, 1.0 for less controlled processes. Consistency across contributors matters more than the exact value.
- **Uniform** — σ = T / √12. Use it when only the limits are known.
- **Triangular** — σ = T / √24 for RSS. Monte Carlo samples a triangular distribution with the nominal as its mode, so asymmetric tolerances are modelled asymmetrically; RSS always uses the symmetric formula.

Capability comes from the Monte Carlo mean and σ against the spec limits (both LSL and USL are required): Cp = (USL − LSL) / 6σ̂ and Cpk = min(USL − μ̂, μ̂ − LSL) / 3σ̂. Cpk ≥ 1.33 is graded **Capable**, ≥ 1.00 **Marginal**, below that **Not capable**. PPM counts the samples outside spec, so with n = 50,000 anything under about 20 ppm is statistical noise.

## Free vs Pro

The calculator is identical in both tiers — every method and every feature is free. Pro is for engineers who hand the report to a customer.

| | Free | Pro — $49 one-time |
|---|---|---|
| Worst case, RSS, Monte Carlo | ✓ | ✓ |
| Cp / Cpk / PPM, histogram | ✓ | ✓ |
| Import / export `.stacklab.json`, autosave | ✓ | ✓ |
| A4 PDF report with sign-off lines | ✓, with a light "STACKLAB · FREE REPORT" watermark | ✓, clean |
| Company name and report notes on the report | — | ✓ |
| Price | $0 | $49, one-time, per engineer — no subscription |
| Refund | — | 14 days, email us — [policy](https://wenguoxing.github.io/stacklab/refund-policy/) |

**Pro licence.** One licence per engineer. You may activate it on the machines and browsers you personally use, including a work and a home computer; it may not be shared with colleagues, resold, sublicensed, transferred or published — teams buy one per engineer. There is no account and no activation check: activation is an honour-system key stored in your browser, and **Deactivate** frees it for another machine. If you lose the key, **Restore** accepts the `txn_…` transaction id from your Paddle receipt and re-issues the licence through an optional purchase-record API (Cloudflare Worker + D1 in `workers/api/`, filled from Paddle's signed webhooks), and **Manage purchase & receipts** opens the Paddle customer portal; both are hidden until `VITE_API_ENDPOINT` is configured. Payment is processed by Paddle (merchant of record). When Paddle's build-time variables are configured, the Buy button opens Paddle's one-page overlay checkout and returns to `/welcome/`. Unconfigured local development shows an email fallback; production deployment fails `check:paddle` instead of shipping a broken checkout. Full terms: [Terms of Service](https://wenguoxing.github.io/stacklab/terms/) · refunds: [Refund Policy](https://wenguoxing.github.io/stacklab/refund-policy/).

## Quick start

### Use it online

Open <https://wenguoxing.github.io/stacklab/>. Nothing to install, no signup.

### Run it locally

Requires Node.js 20 or later (CI uses 22).

```bash
npm install
npm run dev        # http://localhost:5173
npm test           # vitest — unit tests for math, storage, Pro, Paddle and metrics
npm run build      # type-check + production build to dist/
npm run preview    # serve the production build locally
npm run check:site # pre-deploy guard: no placeholder URLs or emails in dist/
```

### Build-time configuration

All settings are Vite environment variables and end up in the browser bundle — never put a secret in a `VITE_*` variable. Copy `.env.example` to `.env.local` for local development; GitHub Actions overrides them from repository variables and secrets.

| Variable | Purpose |
|---|---|
| `VITE_SITE_URL` | Public origin without a trailing slash — canonical URL, `og:image`, sitemap and the watermark link |
| `VITE_PADDLE_ENV` | `sandbox` or `production`; unset disables online checkout locally, but production CI requires it |
| `VITE_PADDLE_CLIENT_TOKEN` | Paddle client token (public by design). Production requires a `live_` token; sandbox requires a `test_` token |
| `VITE_PADDLE_PRICE_ID` | Paddle price id for the Pro licence |
| `VITE_METRICS_ENDPOINT` | Optional first-party anonymous event counter (Cloudflare Worker in `workers/counter/`); empty means nothing is sent |
| `VITE_API_ENDPOINT` | Optional purchase-record API (Cloudflare Worker + D1 in `workers/api/`): lets Pro buyers restore by Paddle transaction id and open the customer portal. Bare origin only; empty hides both features |

Pushing to `main` runs `.github/workflows/deploy.yml`: `npm ci` → tests → `check:paddle` → build → `check:site` → GitHub Pages. The API worker is deployed separately, on demand, by `.github/workflows/deploy-worker.yml` (manual; needs `CLOUDFLARE_API_TOKEN` + `CLOUDFLARE_ACCOUNT_ID`); see [docs/zh/FULFILLMENT.md](docs/zh/FULFILLMENT.md). Copy `.env.example` to `.env.local` for local checkout testing; its site URL points at localhost.

## Privacy

StackLab is a static page. The stack-up, the Monte Carlo run and the report are computed in your browser; the project lives in `localStorage` and leaves the machine only when you click Export JSON. There are no cookies, no third-party analytics and no account. If the optional counter is configured, the only thing ever sent is an anonymous event name (for example `print`), never a project value. If the optional purchase-record API is configured, one more value can be sent: the Paddle transaction id from your receipt, and only when you click **Restore** or **Manage purchase**; purchase records (no card data) are mirrored from Paddle's signed webhooks into Cloudflare D1. Details: [Privacy Policy](https://wenguoxing.github.io/stacklab/privacy/).

## Assumptions & limitations

Read this before quoting a number:

- One-dimensional, **linear** dimension chains only; contributors are **independent** (no correlation, no common lot effects).
- Worst case puts every contributor at its worst limit at the same time — conservative by design.
- RSS assumes normal, centred contributors. Asymmetric tolerances shift the mean, but RSS still uses the symmetric σ; Monte Carlo models the asymmetry properly.
- Normal contributors derive σ from the Cp you supply; StackLab does not infer process capability from measurement data.
- Not modelled: GD&T / geometric tolerances, bonus tolerance (MMC), datum shift, form effects, thermal growth, measurement uncertainty.
- The unit selector (mm / in / µm) is a label only — values are never converted. Pick one unit per project.
- Cp/Cpk need both LSL and USL; PPM below roughly 20 ppm at n = 50,000 is noise.
- StackLab is an engineering estimation tool for design review. It is not validated or certified software and does not replace a process study, a GD&T analysis or your company's sign-off procedure.

## License

**Source available — not open source.** Copyright © 2026 wenguoxing.

- The hosted app at <https://wenguoxing.github.io/stacklab/> is free to use under the [Terms of Service](https://wenguoxing.github.io/stacklab/terms/); refunds follow the [Refund Policy](https://wenguoxing.github.io/stacklab/refund-policy/).
- The source is published for review, transparency and personal evaluation. You may not redistribute, re-host, sell or rebrand it, and you may not circumvent the Pro licensing.
- Pro is a paid licence: one per engineer, not for sharing, resale, sublicensing or transfer.

The full text is in [LICENSE](LICENSE).

## Documentation

| Document | Language | Purpose |
|---|---|---|
| This README | English | Product overview: features, methods, tiers, quick start |
| [`docs/zh/`](docs/zh/) | 中文 | Planning and operations notes — why StackLab exists, product decisions, pricing, roadmap, SEO, metrics and the math behind the three methods. Working documents, not commitments. |
| [`docs/zh/FULFILLMENT.md`](docs/zh/FULFILLMENT.md) | 中文 | Purchase-record API (webhook → D1 → licence / portal): architecture, contracts, runbook |
