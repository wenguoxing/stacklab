import type {
  Analysis,
  Capability,
  ComponentRow,
  Distribution,
  Histogram,
  McOptions,
  McStats,
  MethodRange,
  NumericComponent,
  Sense,
  SpecLimits,
  Unit,
} from './types';

export const MAX_COMPONENTS = 40;
export const HIST_BINS = 64;
export const MIN_SAMPLES = 1000;
export const MAX_SAMPLES = 500000;
export const DEFAULT_SAMPLES = 50000;
export const DEFAULT_SEED = 42;

/* ────────────────────────────────────────────────────────────────
   Random numbers
   ──────────────────────────────────────────────────────────────── */

/** Small, fast, seedable PRNG (32-bit). Deterministic across runs and platforms. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Standard normal deviate via Box–Muller. */
export function randn(rng: () => number): number {
  let u = 0;
  let v = 0;
  while (u === 0) u = rng();
  while (v === 0) v = rng();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
}

/* ────────────────────────────────────────────────────────────────
   Parsing & per-component derivation
   ──────────────────────────────────────────────────────────────── */

/** Parses a decimal string; returns NaN for anything that is not a finite number. */
export function parseNum(s: string): number {
  const t = s.trim();
  if (t === '') return NaN; // Number('') is 0 — an empty field must never read as a real zero
  const v = Number(t);
  return Number.isFinite(v) ? v : NaN;
}

/** Standard deviation implied by a tolerance band and distribution. */
export function sigmaFor(dist: Distribution, tol: number, cp: number): number {
  if (!(tol > 0)) return 0;
  switch (dist) {
    case 'normal':
      return cp > 0 ? tol / (6 * cp) : NaN;
    case 'uniform':
      return tol / Math.sqrt(12);
    case 'triangular':
      return tol / Math.sqrt(24);
  }
}

/**
 * Converts an editable row to numbers. Returns null when the row is incomplete
 * or inconsistent (e.g. Cp ≤ 0 for a normal distribution).
 */
export function toNumeric(row: ComponentRow): NumericComponent | null {
  const nominal = parseNum(row.nominal);
  const plus = parseNum(row.plus);
  const minus = parseNum(row.minus);
  const cpRaw = parseNum(row.cp);
  if (!Number.isFinite(nominal) || !Number.isFinite(plus) || !Number.isFinite(minus)) return null;
  if (row.dist === 'normal' && !(cpRaw > 0)) return null;

  const cp = row.dist === 'normal' ? cpRaw : 1;
  const hi = Math.max(plus, minus);
  const lo = Math.min(plus, minus);
  const tol = hi - lo;
  const mean = nominal + (hi + lo) / 2;
  const sigma = sigmaFor(row.dist, tol, cp);
  if (!Number.isFinite(sigma)) return null;

  return {
    id: row.id,
    label: row.label.trim() || 'Component',
    nominal,
    plus,
    minus,
    sense: row.sense,
    dist: row.dist,
    cp,
    hi,
    lo,
    tol,
    mean,
    sigma,
  };
}

/** Number of decimals to display: at least 3, at most 6, driven by the user's input precision. */
export function inferDecimals(rows: ComponentRow[], spec: SpecLimits): number {
  let max = 0;
  const consider = (s: string) => {
    const t = s.trim();
    const i = t.indexOf('.');
    if (i < 0) return;
    const d = t.length - i - 1;
    if (d > max) max = d;
  };
  for (const r of rows) {
    consider(r.nominal);
    consider(r.plus);
    consider(r.minus);
  }
  consider(spec.lsl);
  consider(spec.usl);
  return Math.min(6, Math.max(3, max));
}

/* ────────────────────────────────────────────────────────────────
   Stack-up methods
   ──────────────────────────────────────────────────────────────── */

/** Arithmetic (worst-case) stack: every contributor at its most unfavourable extreme. */
export function worstCase(comps: NumericComponent[]): MethodRange {
  let min = 0;
  let max = 0;
  for (const c of comps) {
    if (c.sense === 1) {
      min += c.nominal + c.lo;
      max += c.nominal + c.hi;
    } else {
      min -= c.nominal + c.hi;
      max -= c.nominal + c.lo;
    }
  }
  return { min, max, tol: max - min, sigma: 0 };
}

/**
 * Root-sum-square stack. Centred on the stack's expected value (which differs
 * from the nominal stack when tolerances are asymmetric) with a ±3σ band.
 */
export function rss(comps: NumericComponent[]): MethodRange {
  let mean = 0;
  let varSum = 0;
  for (const c of comps) {
    mean += c.sense * c.mean;
    varSum += c.sigma * c.sigma;
  }
  const sigma = Math.sqrt(varSum);
  const tol = 6 * sigma;
  return { min: mean - tol / 2, max: mean + tol / 2, tol, sigma };
}

/** Draws one sample of the absolute dimension of a component. */
export function sampleComponent(c: NumericComponent, rng: () => number): number {
  if (!(c.tol > 0)) return c.mean;
  const a = c.nominal + c.lo;
  const b = c.nominal + c.hi;
  switch (c.dist) {
    case 'normal':
      return c.mean + c.sigma * randn(rng);
    case 'uniform':
      return a + rng() * (b - a);
    case 'triangular': {
      const u = rng();
      const width = b - a;
      const fc = (c.nominal - a) / width; // CDF at the mode
      // Nominal outside [a, b]: clamp the mode to the nearest band edge.
      // (a + √u·w is the triangle rising to b — the mirror of what fc ≤ 0 means.)
      if (fc <= 0) return b - Math.sqrt(1 - u) * width; // decreasing triangle, mode = a
      if (fc >= 1) return a + Math.sqrt(u) * width; // increasing triangle, mode = b
      return u < fc
        ? a + Math.sqrt(u * width * (c.nominal - a))
        : b - Math.sqrt((1 - u) * width * (b - c.nominal));
    }
  }
}

/** Linear-interpolated percentile of a sorted array. */
export function percentile(sorted: ArrayLike<number>, p: number): number {
  const n = sorted.length;
  if (n === 0) return NaN;
  if (n === 1) return sorted[0];
  const k = (n - 1) * p;
  const f = Math.floor(k);
  const c = Math.min(f + 1, n - 1);
  return sorted[f] + (sorted[c] - sorted[f]) * (k - f);
}

export function histogram(samples: Float64Array, domainMin: number, domainMax: number): Histogram {
  const counts = new Array<number>(HIST_BINS).fill(0);
  const edges = new Array<number>(HIST_BINS + 1);
  if (!(domainMax > domainMin)) {
    domainMin = domainMin - 0.5;
    domainMax = domainMax + 0.5;
  }
  const w = (domainMax - domainMin) / HIST_BINS;
  for (let i = 0; i <= HIST_BINS; i++) edges[i] = domainMin + i * w;
  for (let i = 0; i < samples.length; i++) {
    let b = Math.floor((samples[i] - domainMin) / w);
    if (b < 0) b = 0;
    if (b >= HIST_BINS) b = HIST_BINS - 1;
    counts[b]++;
  }
  return { counts, edges };
}

export interface McInput {
  comps: NumericComponent[];
  samples: number;
  seed: number;
  lsl: number | null;
  usl: number | null;
}

/** Monte Carlo simulation of the stack. Deterministic for a given seed. */
export function monteCarlo({ comps, samples, seed, lsl, usl }: McInput): McStats {
  const n = Math.max(1, Math.floor(samples));
  const rng = mulberry32(seed);
  const out = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    let s = 0;
    for (let j = 0; j < comps.length; j++) {
      const c = comps[j];
      s += c.sense === 1 ? sampleComponent(c, rng) : -sampleComponent(c, rng);
    }
    out[i] = s;
  }

  let sum = 0;
  let min = Infinity;
  let max = -Infinity;
  for (let i = 0; i < n; i++) {
    const x = out[i];
    sum += x;
    if (x < min) min = x;
    if (x > max) max = x;
  }
  const mean = sum / n;
  let ss = 0;
  for (let i = 0; i < n; i++) {
    const dx = out[i] - mean;
    ss += dx * dx;
  }
  const sigma = Math.sqrt(ss / n);

  const sorted = Float64Array.from(out).sort();
  const p5 = percentile(sorted, 0.05);
  const p95 = percentile(sorted, 0.95);

  let ppm: number | null = null;
  if (lsl !== null || usl !== null) {
    let outside = 0;
    for (let i = 0; i < n; i++) {
      const x = out[i];
      if ((lsl !== null && x < lsl) || (usl !== null && x > usl)) outside++;
    }
    ppm = (outside / n) * 1e6;
  }

  const domainMin = lsl !== null ? Math.min(min, lsl) : min;
  const domainMax = usl !== null ? Math.max(max, usl) : max;
  const hist = histogram(out, domainMin, domainMax);

  return { n, seed, mean, sigma, min, max, p5, p95, ppm, hist };
}

/* ────────────────────────────────────────────────────────────────
   Capability & top-level analysis
   ──────────────────────────────────────────────────────────────── */

export function capability(mean: number, sigma: number, lsl: number, usl: number, ppm: number | null, basis: Capability['basis']): Capability | null {
  if (!(sigma > 0) || !Number.isFinite(mean)) return null;
  const cp = (usl - lsl) / (6 * sigma);
  const cpk = Math.min(usl - mean, mean - lsl) / (3 * sigma);
  return { cp, cpk, ppm, basis };
}

export interface AnalyzeInput {
  rows: ComponentRow[];
  spec: SpecLimits;
  mc: McOptions;
  unit: Unit;
}

export function resolveSpec(spec: SpecLimits): { lsl: number | null; usl: number | null } {
  const lsl = spec.lsl.trim() === '' ? null : parseNum(spec.lsl);
  const usl = spec.usl.trim() === '' ? null : parseNum(spec.usl);
  return {
    lsl: lsl !== null && Number.isFinite(lsl) ? lsl : null,
    usl: usl !== null && Number.isFinite(usl) ? usl : null,
  };
}

export function resolveMcOptions(mc: McOptions): { samples: number; seed: number } {
  const s = Math.floor(parseNum(mc.samples));
  const samples = Number.isFinite(s) ? Math.min(MAX_SAMPLES, Math.max(MIN_SAMPLES, s)) : DEFAULT_SAMPLES;
  const r = Math.floor(parseNum(mc.seed));
  const seed = Number.isFinite(r) ? r : DEFAULT_SEED;
  return { samples, seed };
}

/** Runs every method over the current rows. Invalid rows are skipped and counted. */
export function analyze({ rows, spec, mc, unit }: AnalyzeInput): Analysis {
  const valid: NumericComponent[] = [];
  let invalidCount = 0;
  for (const r of rows) {
    const n = toNumeric(r);
    if (n) valid.push(n);
    else invalidCount++;
  }
  const components = valid;
  const nominal = valid.reduce((s, c) => s + c.sense * c.nominal, 0);
  const worst = worstCase(valid);
  const rssR = rss(valid);
  const specNum = resolveSpec(spec);
  const mcOpt = resolveMcOptions(mc);

  let mcStats: McStats | null = null;
  if (valid.length > 0) {
    mcStats = monteCarlo({
      comps: valid,
      samples: mcOpt.samples,
      seed: mcOpt.seed,
      lsl: specNum.lsl,
      usl: specNum.usl,
    });
  }

  let cap: Capability | null = null;
  if (valid.length > 0 && specNum.lsl !== null && specNum.usl !== null && specNum.usl > specNum.lsl) {
    if (mcStats) {
      cap = capability(mcStats.mean, mcStats.sigma, specNum.lsl, specNum.usl, mcStats.ppm, 'Monte Carlo');
    } else {
      const center = rssR.min + rssR.tol / 2;
      cap = capability(center, rssR.sigma, specNum.lsl, specNum.usl, null, 'RSS');
    }
  }

  return {
    unit,
    components,
    valid,
    invalidCount,
    nominal,
    worst,
    rss: rssR,
    mc: mcStats,
    spec: specNum,
    capability: cap,
    decimals: inferDecimals(rows, spec),
  };
}

/** Grade label used for Cp / Cpk chips. */
export function cpkGrade(v: number): 'good' | 'warn' | 'bad' {
  if (!Number.isFinite(v)) return 'bad';
  if (v >= 1.33) return 'good';
  if (v >= 1.0) return 'warn';
  return 'bad';
}

export function nextSense(s: Sense): Sense {
  return s === 1 ? -1 : 1;
}