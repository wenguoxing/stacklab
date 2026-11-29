import { Histogram } from './Histogram';
import { fmt, fmtInt, fmtPpm, fmtRange } from '../lib/format';
import { GRADE_LABEL } from '../lib/labels';
import { cpkGrade } from '../lib/math';
import type { Analysis } from '../lib/types';

interface ResultsProps {
  analysis: Analysis;
}

/* Right-hand panel: nominal, three methods, capability chips and the Monte Carlo histogram. */
export function Results({ analysis }: ResultsProps) {
  const { valid, invalidCount, nominal, worst, rss, mc, spec, capability: cap, decimals: d, unit } = analysis;
  const dd = d + 1;
  const oneSided = (spec.lsl === null) !== (spec.usl === null);
  const badSpec = spec.lsl !== null && spec.usl !== null && spec.usl <= spec.lsl;
  const ppm = cap ? cap.ppm : (mc?.ppm ?? null);

  return (
    <div className="results-sticky">
      <div className="panel">
        <div className="panel-head">
          <span className="panel-title">Results</span>
          <span className={`chip ${invalidCount > 0 ? 'chip-warn' : 'chip-none'}`}>
            {valid.length}/{valid.length + invalidCount} valid
          </span>
        </div>

        {valid.length === 0 ? (
          <div className="empty">
            <strong>No valid contributors yet</strong>
            Enter a nominal and both deviations — or load an example above.
          </div>
        ) : (
          <>
            <div className="nominal-block">
              <div className="nominal-k">Nominal stack</div>
              <div className="nominal-v">
                {fmt(nominal, d)}
                <small>{unit}</small>
              </div>
              <div className="nominal-range">
                Worst case {fmtRange(worst.min, worst.max, d)} {unit}
              </div>
            </div>

            <div className="method-list">
              <div className="method">
                <span className="method-k">Worst case</span>
                <span className="method-v">{fmtRange(worst.min, worst.max, d)}</span>
                <span className="method-tol">
                  T <b>{fmt(worst.tol, dd)}</b>
                </span>
              </div>
              <div className="method">
                <span className="method-k">RSS · ±3σ</span>
                <span className="method-v">{fmtRange(rss.min, rss.max, d)}</span>
                <span className="method-tol">
                  T <b>{fmt(rss.tol, dd)}</b> · σ <b>{fmt(rss.sigma, dd)}</b>
                </span>
              </div>
              {mc && (
                <div className="method">
                  <span className="method-k">Monte Carlo · P5–P95</span>
                  <span className="method-v">{fmtRange(mc.p5, mc.p95, d)}</span>
                  <span className="method-tol">
                    σ <b>{fmt(mc.sigma, dd)}</b> · n <b>{fmtInt(mc.n)}</b>
                  </span>
                </div>
              )}
            </div>

            <div className="cap-block">
              <div className="cap-cell">
                <div className="cap-k">Cp</div>
                <div className="cap-v">{cap ? fmt(cap.cp, 2) : '—'}</div>
              </div>
              <div className="cap-cell">
                <div className="cap-k">Cpk</div>
                <div className="cap-v">{cap ? fmt(cap.cpk, 2) : '—'}</div>
                {cap ? (
                  <span className={`chip chip-${cpkGrade(cap.cpk)}`}>{GRADE_LABEL[cpkGrade(cap.cpk)]}</span>
                ) : (
                  <span className="chip chip-none">{oneSided ? '1-sided' : 'No spec'}</span>
                )}
              </div>
              <div className="cap-cell">
                <div className="cap-k">PPM out of spec</div>
                <div className="cap-v">
                  {fmtPpm(ppm)}
                  <small> ppm</small>
                </div>
              </div>
            </div>

            {mc && <Histogram mc={mc} decimals={d} unit={unit} lsl={spec.lsl} usl={spec.usl} />}

            {invalidCount > 0 && (
              <div className="warnbox">
                {invalidCount} row{invalidCount > 1 ? 's are' : ' is'} skipped — check nominal, deviations and Cp in
                the highlighted row{invalidCount > 1 ? 's' : ''}.
              </div>
            )}
            {oneSided && (
              <div className="warnbox">
                Only one spec limit is set. Cp and Cpk need both LSL and USL; PPM still counts the side you gave.
              </div>
            )}
            {badSpec && (
              <div className="warnbox">
                USL must be greater than LSL — capability is not computed until this is fixed.
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}