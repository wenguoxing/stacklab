import { describe, it, expect } from 'vitest';
import {
  analyze,
  cpkGrade,
  histogram,
  inferDecimals,
  resolveMcOptions,
  mulberry32,
  sampleComponent,
  toNumeric,
} from '../lib/math';
import { fmt, fmtInt, fmtPpm, fmtRange, fmtSigned, slug } from '../lib/format';
import { instantiatePreset, PRESETS, presetById } from '../lib/presets';
import { parseProject } from '../lib/storage';
import type { Analysis, ComponentRow, SpecLimits } from '../lib/types';

const BASE: ComponentRow = {
  id: 'r1',
  label: 'Part',
  nominal: '10.000',
  plus: '0.100',
  minus: '-0.100',
  sense: 1,
  dist: 'normal',
  cp: '1.33',
};

function row(o: Partial<ComponentRow>): ComponentRow {
  return { ...BASE, id: o.id ?? `r-${Math.random().toString(36).slice(2, 8)}`, ...o };
}

function run(rows: ComponentRow[], spec: SpecLimits = { lsl: '', usl: '' }): Analysis {
  return analyze({ rows, spec, mc: { samples: '100000', seed: '42' }, unit: 'mm' });
}

const near = (v: number, t: number, tol: number) => expect(Math.abs(v - t)).toBeLessThanOrEqual(tol);

describe('shaft-in-bore preset (reference case)', () => {
  const a = run(instantiatePreset(presetById('shaft-bore')!).components, presetById('shaft-bore')!.spec);

  it('has nominal clearance 0.020', () => expect(a.nominal).toBeCloseTo(0.02, 6));
  it('has worst case 0.020 – 0.062 (T = 0.042)', () => {
    expect(a.worst.min).toBeCloseTo(0.02, 6);
    expect(a.worst.max).toBeCloseTo(0.062, 6);
    expect(a.worst.tol).toBeCloseTo(0.042, 6);
  });
  it('centres RSS on 0.041 with σ ≈ 0.003722', () => {
    expect(a.rss.min + a.rss.tol / 2).toBeCloseTo(0.041, 6);
    // T / (6·Cp) per part, combined in quadrature: 0.021 / (6 × 1.33) × √2 = 0.003721614…
    expect(a.rss.sigma).toBeCloseTo((0.021 / (6 * 1.33)) * Math.SQRT2, 9);
  });
  it('reports Cp ≈ 2.46 and Cpk ≈ 2.15 on a Monte Carlo basis', () => {
    expect(a.capability).not.toBeNull();
    const cap = a.capability!;
    near(cap.cp, 2.46, 0.15);
    near(cap.cpk, 2.15, 0.15);
    expect(cap.basis).toBe('Monte Carlo');
  });
});

describe('RSS closed-form checks', () => {
  it('two identical 0.021 bands with Cp 1 → RSS tolerance = 0.021·√2', () => {
    const a = run([
      row({ plus: '0.0105', minus: '-0.0105', cp: '1' }),
      row({ plus: '0.0105', minus: '-0.0105', cp: '1' }),
    ]);
    expect(a.rss.tol).toBeCloseTo(0.021 * Math.SQRT2, 6);
  });
  it('single ±0.1 uniform → RSS tolerance = 6·T/√12', () => {
    const a = run([row({ dist: 'uniform' })]);
    expect(a.rss.tol).toBeCloseTo(1.2 / Math.sqrt(12), 6);
  });
  it('single ±0.1 triangular → RSS tolerance = 6·T/√24', () => {
    const a = run([row({ dist: 'triangular' })]);
    expect(a.rss.tol).toBeCloseTo(1.2 / Math.sqrt(24), 6);
  });
});

describe('Monte Carlo', () => {
  const rows = [row({ nominal: '10', plus: '0.1', minus: '-0.1', cp: '1' })];

  it('reproduces the analytic mean and σ of a single normal contributor', () => {
    const a = run(rows);
    expect(a.mc).not.toBeNull();
    near(a.mc!.mean, 10, 0.002);
    near(a.mc!.sigma, 0.2 / 6, 0.002);
  });
  it('is deterministic for a given seed', () => {
    const x = run(rows).mc!;
    const y = run(rows).mc!;
    expect(y.mean).toBe(x.mean);
    expect(y.sigma).toBe(x.sigma);
    expect(y.min).toBe(x.min);
    expect(y.max).toBe(x.max);
  });
  it('keeps uniform samples inside the tolerance band', () => {
    const a = run([row({ nominal: '10', plus: '0.1', minus: '-0.1', dist: 'uniform' })]);
    expect(a.mc!.min).toBeGreaterThanOrEqual(9.9);
    expect(a.mc!.max).toBeLessThanOrEqual(10.1);
  });
  it('histogram counts sum to the sample count', () => {
    const samples = Float64Array.from({ length: 5000 }, (_, i) => Math.sin(i) * 3);
    const h = histogram(samples, -3.5, 3.5);
    expect(h.counts.reduce((s, c) => s + c, 0)).toBe(5000);
    expect(h.edges.length).toBe(h.counts.length + 1);
  });
});

describe('triangular sampling edge cases (mode clamped to a band limit)', () => {
  // Triangular on [a, b] with mode m: mean = (a + m + b) / 3,
  // variance = (a² + b² + m² − ab − am − bm) / 18.
  const stats = (r: ComponentRow) => {
    const n = toNumeric(r)!;
    const rng = mulberry32(7);
    const N = 200_000;
    let s = 0;
    let lo = Infinity;
    let hi = -Infinity;
    const out = new Float64Array(N);
    for (let i = 0; i < N; i++) {
      const x = sampleComponent(n, rng);
      out[i] = x;
      s += x;
      if (x < lo) lo = x;
      if (x > hi) hi = x;
    }
    const mean = s / N;
    let ss = 0;
    for (let i = 0; i < N; i++) ss += (out[i] - mean) ** 2;
    return { mean, sigma: Math.sqrt(ss / N), lo, hi, a: n.nominal + n.lo, b: n.nominal + n.hi };
  };

  it('nominal at the lower limit (e.g. 25.000 +0.021/0) → mode = a, mean = 1/3', () => {
    const s = stats(row({ nominal: '0', plus: '1', minus: '0', dist: 'triangular' }));
    near(s.mean, 1 / 3, 0.005);
    near(s.sigma, Math.sqrt(1 / 18), 0.005);
    expect(s.lo).toBeGreaterThanOrEqual(s.a - 1e-9);
    expect(s.hi).toBeLessThanOrEqual(s.b + 1e-9);
  });

  it('nominal at the upper limit → mode = b, mean = 2/3 (not uniform 0.5)', () => {
    const s = stats(row({ nominal: '1', plus: '0', minus: '-1', dist: 'triangular' }));
    near(s.mean, 2 / 3, 0.005);
    near(s.sigma, Math.sqrt(1 / 18), 0.005);
  });

  it('nominal below the band (both deviations positive) → mode clamped to a', () => {
    const s = stats(row({ nominal: '0', plus: '1', minus: '0.2', dist: 'triangular' }));
    near(s.mean, (2 * 0.2 + 1) / 3, 0.005);
    expect(s.lo).toBeGreaterThanOrEqual(0.2 - 1e-9);
  });

  it('nominal above the band (both deviations negative) → mode clamped to b', () => {
    const s = stats(row({ nominal: '1', plus: '-0.2', minus: '-1', dist: 'triangular' }));
    near(s.mean, (0 + 2 * 0.8) / 3, 0.005);
    expect(s.hi).toBeLessThanOrEqual(0.8 + 1e-9);
  });
});
describe('built-in presets', () => {
  it('all produce valid rows and a Monte Carlo run', () => {
    for (const p of PRESETS) {
      const a = run(instantiatePreset(p).components, p.spec);
      expect(a.invalidCount, p.id).toBe(0);
      expect(a.mc, p.id).not.toBeNull();
    }
  });
  it('assembly gap: nominal 11.5, worst 11.33–11.67, RSS T ≈ 0.216', () => {
    const p = presetById('assembly-gap')!;
    const a = run(instantiatePreset(p).components, p.spec);
    expect(a.nominal).toBeCloseTo(11.5, 9);
    expect(a.worst.min).toBeCloseTo(11.33, 6);
    expect(a.worst.max).toBeCloseTo(11.67, 6);
    expect(a.rss.tol).toBeCloseTo(0.21587, 4);
  });
  it('end play: mean ≈ 0.069, σ ≈ 0.0258, Cpk < 1, worst −0.112 … 0.250', () => {
    const p = presetById('end-play')!;
    const a = run(instantiatePreset(p).components, p.spec);
    expect(a.mc!.mean).toBeCloseTo(0.069, 2);
    expect(a.mc!.sigma).toBeCloseTo(0.02583, 4);
    expect(a.capability!.cpk).toBeLessThan(1);
    expect(a.worst.min).toBeCloseTo(-0.112, 6);
    expect(a.worst.max).toBeCloseTo(0.25, 6);
  });
});

describe('invalid rows', () => {
  it('skips a row with an empty nominal and disables MC and capability', () => {
    const a = run([row({ nominal: '' })], { lsl: '0', usl: '1' });
    expect(a.invalidCount).toBe(1);
    expect(a.mc).toBeNull();
    expect(a.capability).toBeNull();
  });
  it('rejects a normal row with Cp = 0', () => {
    expect(toNumeric(row({ cp: '0' }))).toBeNull();
    expect(toNumeric(row({ cp: '' }))).toBeNull();
  });
  it('swapped deviations are normalised; blank label falls back', () => {
    const c = toNumeric(row({ plus: '-0.1', minus: '0.1', label: '   ' }))!;
    expect(c.hi).toBe(0.1);
    expect(c.lo).toBe(-0.1);
    expect(c.label).toBe('Component');
  });
});

describe('project file parsing', () => {
  it('round-trips a preset through JSON', () => {
    const p = instantiatePreset(PRESETS[1]);
    const back = parseProject(JSON.stringify(p));
    expect(back).toEqual(p);
  });
  it('rejects garbage, wrong versions and empty component lists', () => {
    expect(() => parseProject('{not json')).toThrow();
    expect(() => parseProject(JSON.stringify({ version: 2, components: [] }))).toThrow(/version/i);
    expect(() => parseProject(JSON.stringify({ version: 1, components: [] }))).toThrow(/no components/i);
  });
  it('caps the component list at 40', () => {
    const many = Array.from({ length: 45 }, (_, i) => ({ label: `P${i}`, nominal: '1', plus: '0.1', minus: '-0.1' }));
    const p = parseProject(JSON.stringify({ version: 1, components: many }));
    expect(p.components).toHaveLength(40);
  });
});

describe('helpers', () => {
  it('infers display decimals from input precision (3…6)', () => {
    const spec = { lsl: '', usl: '' };
    expect(inferDecimals([row({ nominal: '25.000' })], spec)).toBe(3);
    expect(inferDecimals([row({ plus: '0.0210' })], spec)).toBe(4);
    expect(inferDecimals([row({ nominal: '1' })], spec)).toBe(3);
    expect(inferDecimals([row({ nominal: '1.12345678' })], spec)).toBe(6);
  });
  it('resolves Monte Carlo options with clamps and defaults', () => {
    expect(resolveMcOptions({ samples: '10', seed: '1' }).samples).toBe(1000);
    expect(resolveMcOptions({ samples: '1e9', seed: '1' }).samples).toBe(500000);
    expect(resolveMcOptions({ samples: '', seed: 'abc' })).toEqual({ samples: 50000, seed: 42 });
  });
  it('grades Cpk', () => {
    expect(cpkGrade(1.5)).toBe('good');
    expect(cpkGrade(1.2)).toBe('warn');
    expect(cpkGrade(0.9)).toBe('bad');
    expect(cpkGrade(NaN)).toBe('bad');
  });
});

describe('formatting', () => {
  it('numbers, signs, ranges, integers', () => {
    expect(fmt(NaN)).toBe('—');
    expect(fmt(-0.0001, 3)).toBe('0.000');
    expect(fmt(0.02, 3)).toBe('0.020');
    expect(fmtSigned(0.0123)).toBe('+0.012');
    expect(fmtSigned(-0.0123)).toBe('-0.012');
    expect(fmtRange(1, 2)).toBe('1.000 – 2.000');
    expect(fmtInt(50000)).toBe('50,000');
    expect(fmtInt(NaN)).toBe('—');
  });
  it('PPM buckets', () => {
    expect(fmtPpm(null)).toBe('—');
    expect(fmtPpm(0)).toBe('0');
    expect(fmtPpm(0.004)).toBe('<0.01');
    expect(fmtPpm(0.5)).toBe('0.50');
    expect(fmtPpm(12.3)).toBe('12.3');
    expect(fmtPpm(12345)).toBe('12,345');
  });
  it('slugs project names for file names', () => {
    expect(slug('Shaft in bore — clearance')).toBe('shaft-in-bore-clearance');
    expect(slug('   ')).toBe('stack');
  });
});