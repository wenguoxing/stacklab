import { fmt, fmtInt } from '../lib/format';
import type { McStats } from '../lib/types';

interface HistogramProps {
  mc: McStats;
  decimals: number;
  unit: string;
  lsl: number | null;
  usl: number | null;
}

/* Fixed viewBox keeps the chart crisp at any container width. */
const W = 320;
const H = 130;
const L = 6;
const R = 6;
const T = 8;
const B = 24;
const PW = W - L - R;
const PH = H - T - B;
const BASE = T + PH;
const TICK_FRACTIONS = [0, 0.25, 0.5, 0.75, 1];

/**
 * Monte Carlo histogram with spec limits and the mean marker.
 * Bars are tinted red when the whole bin lies outside the spec window.
 */
export function Histogram({ mc, decimals, unit, lsl, usl }: HistogramProps) {
  const { counts, edges } = mc.hist;
  const n = counts.length;
  const x0 = edges[0];
  const x1 = edges[n];
  const span = x1 - x0 || 1;
  const sx = (v: number) => L + ((v - x0) / span) * PW;
  const maxCount = Math.max(1, ...counts);
  const bw = PW / n;
  const inDomain = (v: number | null): v is number => v !== null && v >= x0 && v <= x1;
  const ticks = TICK_FRACTIONS.map((f) => x0 + f * span);

  return (
    <div className="hist-wrap">
      <div className="hist-label">
        <span>Monte Carlo · {n} bins</span>
        <span>{unit}</span>
      </div>
      <svg
        className="hist-svg"
        viewBox={`0 0 ${W} ${H}`}
        role="img"
        aria-label={`Histogram of ${fmtInt(mc.n)} simulated stacks with mean ${fmt(mc.mean, decimals)} ${unit}.`}
      >
        {counts.map((c, i) => {
          const h = (c / maxCount) * PH;
          const binLo = edges[i];
          const binHi = edges[i + 1];
          const out = (lsl !== null && binHi < lsl) || (usl !== null && binLo > usl);
          return (
            <rect
              key={i}
              className={`hist-bar${out ? ' is-out' : ''}`}
              x={sx(binLo) + 0.4}
              y={BASE - h}
              width={Math.max(0.6, bw - 0.8)}
              height={h}
            />
          );
        })}
        <line className="hist-axis" x1={L} y1={BASE} x2={W - R} y2={BASE} />
        {ticks.map((t, i) => (
          <g key={i}>
            <line className="hist-axis" x1={sx(t)} y1={BASE} x2={sx(t)} y2={BASE + 3} />
            <text
              className="hist-tick"
              x={sx(t)}
              y={BASE + 13}
              textAnchor={i === 0 ? 'start' : i === ticks.length - 1 ? 'end' : 'middle'}
            >
              {fmt(t, decimals)}
            </text>
          </g>
        ))}
        {inDomain(lsl) && <line className="hist-limit" x1={sx(lsl)} y1={T} x2={sx(lsl)} y2={BASE} />}
        {inDomain(usl) && <line className="hist-limit" x1={sx(usl)} y1={T} x2={sx(usl)} y2={BASE} />}
        {inDomain(mc.mean) && <line className="hist-mean" x1={sx(mc.mean)} y1={T} x2={sx(mc.mean)} y2={BASE} />}
      </svg>
      <div className="hist-legend">
        <span>
          <i className="swatch" style={{ background: '#c9d7f7' }} />
          In spec
        </span>
        <span>
          <i className="swatch" style={{ background: '#f3c9c9' }} />
          Out of spec
        </span>
        <span>
          <i className="swatch" style={{ background: 'var(--accent)' }} />
          Mean {fmt(mc.mean, decimals)}
        </span>
        {lsl !== null && (
          <span>
            <i className="swatch" style={{ background: 'var(--bad)' }} />
            LSL {fmt(lsl, decimals)}
          </span>
        )}
        {usl !== null && (
          <span>
            <i className="swatch" style={{ background: 'var(--bad)' }} />
            USL {fmt(usl, decimals)}
          </span>
        )}
      </div>
    </div>
  );
}