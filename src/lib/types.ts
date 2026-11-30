export type Distribution = 'normal' | 'uniform' | 'triangular';
export type Sense = 1 | -1;
export type Unit = 'mm' | 'in' | 'um';

/**
 * Editable row model. Every numeric field is a string so the user can type
 * freely ("", "-", "0.", "1e-3") without the input being re-formatted mid-keystroke.
 */
export interface ComponentRow {
  id: string;
  label: string;
  nominal: string;
  plus: string;
  minus: string;
  sense: Sense;
  dist: Distribution;
  cp: string;
}

/** Parsed, derived numbers for one contributor. */
export interface NumericComponent {
  id: string;
  label: string;
  nominal: number;
  plus: number;
  minus: number;
  sense: Sense;
  dist: Distribution;
  cp: number;
  /** upper deviation = max(plus, minus) */
  hi: number;
  /** lower deviation = min(plus, minus) */
  lo: number;
  /** total tolerance = hi - lo */
  tol: number;
  /** expected value = nominal + (hi + lo) / 2 */
  mean: number;
  /** standard deviation implied by the chosen distribution */
  sigma: number;
}

export interface SpecLimits {
  lsl: string;
  usl: string;
}

export interface McOptions {
  samples: string;
  seed: string;
}

export interface Histogram {
  counts: number[];
  edges: number[];
}

export interface McStats {
  n: number;
  seed: number;
  mean: number;
  sigma: number;
  min: number;
  max: number;
  p5: number;
  p95: number;
  /** parts per million outside [LSL, USL]; null when no complete spec */
  ppm: number | null;
  hist: Histogram;
}

export interface MethodRange {
  min: number;
  max: number;
  tol: number;
  sigma: number;
}

export interface Capability {
  cp: number;
  cpk: number;
  ppm: number | null;
  basis: 'Monte Carlo' | 'RSS';
}

export interface Analysis {
  unit: Unit;
  components: NumericComponent[];
  valid: NumericComponent[];
  invalidCount: number;
  /** Σ sense_i · nominal_i */
  nominal: number;
  worst: MethodRange;
  rss: MethodRange;
  mc: McStats | null;
  spec: { lsl: number | null; usl: number | null };
  capability: Capability | null;
  decimals: number;
}

export interface ProjectState {
  version: 1;
  name: string;
  unit: Unit;
  components: ComponentRow[];
  spec: SpecLimits;
  mc: McOptions;
  /** Report header fields — shown on Pro reports only. */
  company?: string;
  notes?: string;
}