import { analyze } from '../lib/math';
import { fmt, fmtRange } from '../lib/format';
import { gradeLabel } from '../lib/labels';
import { PRESETS, instantiatePreset } from '../lib/presets';
import type { PresetDef } from '../lib/presets';
import type { Analysis } from '../lib/types';

interface ContentProps {
  onLoadPreset(id: string): void;
}

interface Example {
  p: PresetDef;
  a: Analysis;
}

/* The worked examples are computed with the very same engine as the live calculator,
   so the numbers on this page can never drift from what the tool reports. */
const EXAMPLES: Example[] = PRESETS.map((p) => {
  const s = instantiatePreset(p);
  return { p, a: analyze({ rows: s.components, spec: s.spec, mc: s.mc, unit: s.unit }) };
});

const FAQ: ReadonlyArray<readonly [string, string]> = [
  [
    'Does my data leave my browser?',
    'No. StackLab is a static page: the stack-up, the Monte Carlo run and the PDF report are all computed locally. Your project is kept in your browser’s localStorage and only leaves the machine when you click Export JSON. There are no cookies, no third-party analytics and no account — at most three things ever leave the machine, and never any project data: an anonymous event name (for example “print” or “pro_checkout”); the details you type into Paddle’s checkout when you choose to buy Pro, which go to Paddle; and, only when you click Restore or Manage purchase, the Paddle transaction id from your receipt, which goes to our own purchase-record API.',
  ],
  [
    'Worst case or RSS — which one should I report?',
    'Report worst case when the consequence of exceeding the spec is severe (interference, safety, warranty) or when fewer than three or four dimensions stack up — extremes are then not rare enough to average out. Report RSS or Monte Carlo when you have a capable, controlled process in series production and need a realistic estimate. Many companies require both: worst case for design sign-off, RSS/Cpk for process release.',
  ],
  [
    'When should I run Monte Carlo instead of RSS?',
    'RSS assumes every contributor is normal and centred on its tolerance. Use Monte Carlo when tolerances are asymmetric (the mean sits off nominal), when contributors use different distributions (uniform for a supplier’s stated limits, triangular when one end is more likely), or when you want a PPM estimate rather than a ±3σ band.',
  ],
  [
    'What Cp should I enter for a dimension?',
    'Cp converts the tolerance band into a standard deviation: σ = T / (6·Cp). If you have a controlled process, enter its Cp — commonly 1.0 to 1.67. If you only have a drawing tolerance and no process data, 1.33 is a reasonable default for machined parts and 1.0 for less controlled processes. Being consistent across contributors matters more than the exact value.',
  ],
  [
    'Which distribution should I pick?',
    'Normal for a controlled, centred machining process. Uniform when a supplier only guarantees “within ±t” with no information about where values fall. Triangular when values cluster at the nominal but the limits are hard — a common compromise when you have no Cp data at all.',
  ],
  [
    'Why is the RSS mean different from the nominal stack?',
    'Because asymmetric tolerances shift the expected value. A 10 +0.1/−0.05 dimension has an expected value of 10.025, not 10. The RSS and Monte Carlo means are the sum of the expected values (with sense), while the nominal stack uses the drawing nominal.',
  ],
  [
    'What do Cp, Cpk and PPM mean?',
    'Cp = (USL − LSL) / 6σ measures whether the process spread fits inside the spec width. Cpk also accounts for how far the mean is from the centre of the spec, so it is always ≤ Cp. PPM is the expected number of parts per million outside spec. The Monte Carlo estimate counts samples, so with n = 50,000 anything below ~20 ppm is statistical noise and is shown as a small or “<0.01” number.',
  ],
  [
    'Can I use this for GD&T — position, profile, MMC?',
    'Not yet. For a positional tolerance Øt a common linearisation is ±t/2 per axis; enter it as a symmetric ±t/2 contributor. Bonus tolerance from MMC and datum shift are not modelled. Full GD&T support is on the roadmap.',
  ],
  [
    'Does the unit selector convert my values?',
    'No — it is a label only. The numbers you type are used as-is. If your drawing is in inches, enter inches and pick “in”; the mathematics is unit-agnostic.',
  ],
  [
    'How do I get a PDF report?',
    'Click Print / PDF. A print-only report opens in your browser’s print dialog — choose “Save as PDF”. It contains the contributor table, results by method, capability, the Monte Carlo histogram and sign-off lines. Free reports carry a light watermark; Pro ($49, one-time) removes it and adds your company name and report notes to the header.',
  ],
  [
    'Is it really free? What is the catch?',
    'The calculator is free, no account and no time limit. StackLab Pro is $49 once — per engineer, no subscription — and removes the watermark from reports while adding your company name and notes. That is the whole business model: no ads, no data selling, no team tier pushed on you.',
  ],
  [
    'How does the Pro licence work?',
    'Your licence is stored only in your browser (localStorage) — there is no account. An activation key restores Pro offline, with no server-side check; or enter the transaction id (txn_…) from your Paddle receipt to restore Pro on any machine, checked against our purchase-record mirror. We rely on an honour system: one licence per engineer, please. Lost either? Forward your Paddle receipt and we will re-issue it.',
  ],
  [
    'Is there an API or a Python library?',
    'Not yet. A REST API and a Python package with the same mathematics, aimed at CI pipelines and PLM integrations, are the next items on the roadmap. Tell us if that would unblock you.',
  ],
  [
    'How do I share a stack with a colleague?',
    'Export JSON produces a small file with every contributor, the spec limits and the Monte Carlo settings. Anyone can open it with Import. The file is plain text and diff-friendly, so it also works under git.',
  ],
  [
    'Why is a row skipped?',
    'A contributor is skipped when its nominal or a deviation is not a number, or when a Normal-distributed row has Cp ≤ 0. The row is highlighted and counted in the “x/y valid” chip. Fix the field and the results update immediately.',
  ],
];

export function Content({ onLoadPreset }: ContentProps) {
  return (
    <>
      {/* ── 01 Method ─────────────────────────────────────────── */}
      <section className="section" id="method">
        <div className="wrap">
          <div className="section-head">
            <span className="section-num">01</span>
            <h2>How the math works</h2>
            <p>Every number on this page is reproducible from these four steps — no black box.</p>
          </div>

          <div className="prose">
            <h3>1 · From a dimension to a distribution</h3>
            <p>
              Each contributor is entered as a nominal with an upper and a lower deviation. The tolerance band is the
              distance between them, and the expected value sits in the middle of the band — which is <strong>not</strong>{' '}
              the nominal when the deviations are asymmetric.
            </p>
            <div className="formula">
              T = hi − lo
              <br />
              μ = N + (hi + lo) / 2
              <br />
              σ = T / (6·Cp) <span className="dim">normal</span> · T / √12 <span className="dim">uniform</span> · T / √24{' '}
              <span className="dim">triangular</span>
            </div>

            <h3>2 · Combining the contributors</h3>
            <p>
              Every row carries a <strong>sense</strong>: + adds the dimension to the stack, − subtracts it (a shaft
              inside a bore, a spacer that closes a gap). The worst case simply adds the most unfavourable extremes.
              The statistical methods combine the means and the variances instead — variances add, standard
              deviations do not.
            </p>
            <div className="formula">
              worst min = Σ sᵢ·(Nᵢ + loᵢ) · worst max = Σ sᵢ·(Nᵢ + hiᵢ)
              <br />
              μ<sub>stack</sub> = Σ sᵢ·μᵢ · σ<sub>stack</sub> = √(Σ σᵢ²) · RSS = μ<sub>stack</sub> ± 3σ
              <span className="dim">with sᵢ = +1 or −1</span>
            </div>

            <h3>3 · Capability and expected fallout</h3>
            <p>
              With a lower and an upper specification limit, the stack becomes a process: Cp compares the spec width
              with the natural ±3σ spread, Cpk penalises an off-centre mean, and PPM estimates how many parts per
              million will fall outside the limits.
            </p>
            <div className="formula">
              Cp = (USL − LSL) / 6σ
              <br />
              Cpk = min( (USL − μ) / 3σ , (μ − LSL) / 3σ )
              <br />
              PPM = 10⁶ · P( x &lt; LSL or x &gt; USL ) <span className="dim">by simulation</span>
            </div>

            <h3>4 · Monte Carlo</h3>
            <p>
              RSS assumes normal, centred contributors. When that is not true — asymmetric tolerances, mixed
              distributions, a hard yield target — StackLab draws the specified number of samples from every
              contributor with a seeded random generator, adds them with their sense, and reads the mean, σ,
              percentiles and PPM straight off the resulting distribution. Same seed, same numbers: the run is
              reproducible and can be attached to a design review.
            </p>
            <div className="formula">
              for k = 1 … n: x<sub>k</sub> = Σ sᵢ · sample<sub>i</sub>(distribution) · report μ̂, σ̂, P5, P95, PPM
              <span className="dim">n = 1,000 – 500,000 · Box–Muller normals · mulberry32</span>
            </div>
          </div>

          <div className="cmp-table-wrap">
            <table className="cmp-table">
              <thead>
                <tr>
                  <th>Method</th>
                  <th>Assumes</th>
                  <th>Gives you</th>
                  <th>Use it when</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td>Worst case</td>
                  <td>Every part at its extreme at the same time; no process data</td>
                  <td>Guaranteed bounds — nothing can exceed them</td>
                  <td>Interference fits, safety-critical stacks, fewer than 3–4 contributors</td>
                </tr>
                <tr>
                  <td>RSS · ±3σ</td>
                  <td>Independent, centred, normal processes; ±3σ covers 99.73 %</td>
                  <td>σ = √Σσᵢ², a ±3σ band and a quick Cpk</td>
                  <td>Capable processes in series production, four or more contributors</td>
                </tr>
                <tr>
                  <td>Monte Carlo</td>
                  <td>Independence; a distribution shape per contributor; Cp for normal rows</td>
                  <td>The full output distribution, P5–P95, PPM</td>
                  <td>Asymmetric tolerances, mixed distributions, a real PPM target</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="prose">
            <p>
              Rules of thumb for the capability numbers: <strong>Cpk ≥ 1.67</strong> for safety-critical or
              high-warranty characteristics, <strong>Cpk ≥ 1.33</strong> for series production,{' '}
              <strong>Cpk &lt; 1.00</strong> means you will ship bad parts. Use worst case rather than a statistical
              method for interference fits and for stacks with fewer than three contributors.
            </p>
          </div>
        </div>
      </section>

      {/* ── 02 Examples ───────────────────────────────────────── */}
      <section className="section" id="examples">
        <div className="wrap">
          <div className="section-head">
            <span className="section-num">02</span>
            <h2>Worked examples</h2>
            <p>Computed live with the same engine as the calculator — load one and edit it.</p>
          </div>
          <div className="example-grid">
            {EXAMPLES.map(({ p, a }) => {
              const d = a.decimals;
              const cap = a.capability;
              return (
                <article className="example-card" key={p.id}>
                  <h4>{p.name}</h4>
                  <p className="example-blurb">{p.blurb}</p>
                  <table className="mini-table">
                    <tbody>
                      <tr>
                        <td>Nominal stack</td>
                        <td>
                          {fmt(a.nominal, d)} {p.unit}
                        </td>
                      </tr>
                      <tr>
                        <td>Worst case</td>
                        <td>{fmtRange(a.worst.min, a.worst.max, d)}</td>
                      </tr>
                      <tr>
                        <td>RSS ±3σ</td>
                        <td>{fmtRange(a.rss.min, a.rss.max, d)}</td>
                      </tr>
                      {a.mc && (
                        <tr>
                          <td>Monte Carlo P5–P95</td>
                          <td>{fmtRange(a.mc.p5, a.mc.p95, d)}</td>
                        </tr>
                      )}
                      <tr className="is-total">
                        <td>Cpk</td>
                        <td>{cap ? `${fmt(cap.cpk, 2)} · ${gradeLabel(cap.cpk)}` : '—'}</td>
                      </tr>
                    </tbody>
                  </table>
                  <button type="button" className="btn btn-sm btn-ghost" onClick={() => onLoadPreset(p.id)}>
                    Load this example
                  </button>
                </article>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── 03 FAQ ────────────────────────────────────────────── */}
      <section className="section" id="faq">
        <div className="wrap">
          <div className="section-head">
            <span className="section-num">03</span>
            <h2>Questions engineers ask</h2>
            <p>Short answers; the math is above, the roadmap is in the repository.</p>
          </div>
          <div className="faq">
            {FAQ.map(([q, a]) => (
              <details key={q}>
                <summary>{q}</summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>
    </>
  );
}