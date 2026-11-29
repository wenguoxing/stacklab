/* Display helpers. All numeric output goes through these so that every panel,
   the examples and the printed report agree on formatting. */

/** Fixed decimals; non-finite → em dash; never prints "-0.000". */
export function fmt(v: number, d = 3): string {
  if (!Number.isFinite(v)) return '—';
  const s = v.toFixed(d);
  return /^-0(\.0+)?$/.test(s) ? s.slice(1) : s;
}

/** Explicit sign for deviations and deltas: "+0.021", "-0.021", "0.000". */
export function fmtSigned(v: number, d = 3): string {
  if (!Number.isFinite(v)) return '—';
  return v > 0 ? `+${fmt(v, d)}` : fmt(v, d);
}

/** "0.020 – 0.062" (en dash with spaces, engineering convention). */
export function fmtRange(min: number, max: number, d = 3): string {
  return `${fmt(min, d)} – ${fmt(max, d)}`;
}

/** Integer with thousands separators: "50,000". */
export function fmtInt(v: number): string {
  if (!Number.isFinite(v)) return '—';
  return Math.round(v).toLocaleString('en-US');
}

/**
 * Parts per million. Monte Carlo PPM is a ratio of counts, so very small
 * values are noise — show them as "<0.01" rather than a misleading number.
 */
export function fmtPpm(ppm: number | null): string {
  if (ppm === null || !Number.isFinite(ppm)) return '—';
  if (ppm === 0) return '0';
  if (ppm < 0.01) return '<0.01';
  if (ppm < 1) return ppm.toFixed(2);
  if (ppm < 100) return ppm.toFixed(1);
  return Math.round(ppm).toLocaleString('en-US');
}

/** File-name-safe slug for exports. */
export function slug(s: string): string {
  return (
    s
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 48) || 'stack'
  );
}