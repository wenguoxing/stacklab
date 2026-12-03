import { Histogram } from './Histogram';
import { fmt, fmtInt, fmtPpm, fmtRange, fmtSigned } from '../lib/format';
import { DIST_LABEL, gradeLabel } from '../lib/labels';
import { resolveMcOptions } from '../lib/math';
import { SITE_URL } from '../lib/site';
import type { Analysis, ProjectState } from '../lib/types';

interface ReportProps {
  state: ProjectState;
  analysis: Analysis;
  /** Pro licence active → no watermark, company + notes shown. */
  pro: boolean;
}

/**
 * Print-only document. Hidden on screen (`.report { display:none }`) and shown
 * by the `@media print` block, so "Print / PDF" produces a clean, signable
 * engineering report instead of the marketing page.
 */
export function Report({ state, analysis, pro }: ReportProps) {
  const { valid, invalidCount, nominal, worst, rss, mc, spec, capability: cap, decimals: d } = analysis;
  const { unit } = state;
  const company = state.company?.trim() ?? '';
  const notes = state.notes?.trim() ?? '';
  const dd = d + 1;
  const mcOpt = resolveMcOptions(state.mc);
  const today = new Date().toISOString().slice(0, 10);
  const ppm = cap ? cap.ppm : (mc?.ppm ?? null);
  const anyNormal = valid.some((c) => c.dist === 'normal');
  const promoUrl = SITE_URL.replace(/^https?:\/\//, '');

  return (
    <div className="report">
      {!pro && (
        <div className="watermark" aria-hidden="true">
          {Array.from({ length: 12 }, (_, i) => (
            <span key={i}>STACKLAB · FREE REPORT</span>
          ))}
        </div>
      )}
      <div className="report-head">
        <div>
          <div className="report-title">Tolerance Stack-Up Report</div>
          <div className="report-sub">
            {state.name.trim() || 'Untitled stack'} · {unit}
          </div>
          {pro && company && <div className="report-company">{company}</div>}
        </div>
        <div className="report-meta">
          <div>Date {today}</div>
          <div>
            Monte Carlo n = {fmtInt(mcOpt.samples)}, seed {mcOpt.seed}
          </div>
          {pro ? (
            <div>Generated with StackLab Pro</div>
          ) : (
            <div>
              StackLab free · Remove watermark: {promoUrl}/#pro
            </div>
          )}
        </div>
      </div>

      {pro && notes && <p className="report-notes">{notes}</p>}

      {valid.length === 0 ? (
        <p>No valid contributors — nothing to report.</p>
      ) : (
        <>
          <div className="kpi-row">
            <div className="kpi">
              <div className="kpi-k">Nominal stack</div>
              <div className="kpi-v">
                {fmt(nominal, d)} {unit}
              </div>
            </div>
            <div className="kpi">
              <div className="kpi-k">Worst case</div>
              <div className="kpi-v">{fmtRange(worst.min, worst.max, d)}</div>
            </div>
            <div className="kpi">
              <div className="kpi-k">RSS ±3σ</div>
              <div className="kpi-v">{fmtRange(rss.min, rss.max, d)}</div>
            </div>
            <div className="kpi">
              <div className="kpi-k">Monte Carlo μ ± σ</div>
              <div className="kpi-v">{mc ? `${fmt(mc.mean, d)} ± ${fmt(mc.sigma, dd)}` : '—'}</div>
            </div>
            <div className="kpi">
              <div className="kpi-k">Cpk</div>
              <div className="kpi-v">{cap ? `${fmt(cap.cpk, 2)} · ${gradeLabel(cap.cpk)}` : '—'}</div>
            </div>
            <div className="kpi">
              <div className="kpi-k">PPM out of spec</div>
              <div className="kpi-v">{fmtPpm(ppm)}</div>
            </div>
          </div>

          <h3>Contributors</h3>
          <table>
            <thead>
              <tr>
                <th>#</th>
                <th>Component</th>
                <th>Nominal</th>
                <th>+</th>
                <th>−</th>
                <th>Sense</th>
                <th>Dist.</th>
                {anyNormal && <th>Cp</th>}
                <th>Mean</th>
                <th>σ</th>
                <th>T</th>
              </tr>
            </thead>
            <tbody>
              {valid.map((c, i) => (
                <tr key={c.id}>
                  <td>{i + 1}</td>
                  <td>{c.label.trim() || `Component ${i + 1}`}</td>
                  <td>{fmt(c.nominal, d)}</td>
                  <td>{fmtSigned(c.hi, dd)}</td>
                  <td>{fmtSigned(c.lo, dd)}</td>
                  <td>{c.sense === 1 ? '+' : '−'}</td>
                  <td>{DIST_LABEL[c.dist]}</td>
                  {anyNormal && <td>{c.dist === 'normal' ? fmt(c.cp, 2) : '—'}</td>}
                  <td>{fmt(c.mean, d)}</td>
                  <td>{fmt(c.sigma, dd)}</td>
                  <td>{fmt(c.tol, dd)}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {invalidCount > 0 && (
            <p className="fine">
              {invalidCount} row{invalidCount > 1 ? 's' : ''} excluded because the nominal, a deviation or Cp was
              not valid.
            </p>
          )}

          <h3>Results by method</h3>
          <table>
            <thead>
              <tr>
                <th>Method</th>
                <th>Min</th>
                <th>Max</th>
                <th>Tolerance</th>
                <th>σ</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Worst case</td>
                <td>{fmt(worst.min, d)}</td>
                <td>{fmt(worst.max, d)}</td>
                <td>{fmt(worst.tol, dd)}</td>
                <td>—</td>
              </tr>
              <tr>
                <td>RSS ±3σ</td>
                <td>{fmt(rss.min, d)}</td>
                <td>{fmt(rss.max, d)}</td>
                <td>{fmt(rss.tol, dd)}</td>
                <td>{fmt(rss.sigma, dd)}</td>
              </tr>
              {mc && (
                <tr>
                  <td>Monte Carlo P5–P95</td>
                  <td>{fmt(mc.p5, d)}</td>
                  <td>{fmt(mc.p95, d)}</td>
                  <td>{fmt(mc.p95 - mc.p5, dd)}</td>
                  <td>{fmt(mc.sigma, dd)}</td>
                </tr>
              )}
            </tbody>
          </table>

          {cap && (
            <>
              <h3>Capability</h3>
              <table>
                <thead>
                  <tr>
                    <th>Cp</th>
                    <th>Cpk</th>
                    <th>Grade</th>
                    <th>PPM</th>
                    <th>Basis</th>
                    <th>LSL</th>
                    <th>USL</th>
                  </tr>
                </thead>
                <tbody>
                  <tr>
                    <td>{fmt(cap.cp, 2)}</td>
                    <td>{fmt(cap.cpk, 2)}</td>
                    <td>{gradeLabel(cap.cpk)}</td>
                    <td>{fmtPpm(cap.ppm)}</td>
                    <td>{cap.basis}</td>
                    <td>{fmt(spec.lsl ?? NaN, d)}</td>
                    <td>{fmt(spec.usl ?? NaN, d)}</td>
                  </tr>
                </tbody>
              </table>
            </>
          )}

          {mc && <Histogram mc={mc} decimals={d} unit={unit} lsl={spec.lsl} usl={spec.usl} />}

          <p className="fine">
            Assumptions: contributors are independent; Normal rows use σ = T / (6·Cp) and are centred on the
            tolerance band; Uniform rows use σ = T / √12; Triangular rows use σ = T / √24. The RSS band is
            mean ± 3σ. Monte Carlo uses {fmtInt(mcOpt.samples)} samples with seed {mcOpt.seed}. Results
            are an estimate for design review — not a substitute for a validated process study or a GD&T
            analysis.
          </p>

          <div className="sign">
            <div>Prepared by</div>
            <div>Reviewed by</div>
            <div>Date</div>
          </div>
        </>
      )}
    </div>
  );
}
