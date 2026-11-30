import type { ComponentRow, Distribution, ProjectState, Sense, Unit } from './types';
import { MAX_COMPONENTS } from './math';

export const STORAGE_KEY = 'stacklab.project.v1';

const DISTRIBUTIONS: readonly Distribution[] = ['normal', 'uniform', 'triangular'];
const UNITS: readonly Unit[] = ['mm', 'in', 'um'];

function str(v: unknown, fallback = ''): string {
  if (typeof v === 'string') return v;
  if (typeof v === 'number' && Number.isFinite(v)) return String(v);
  return fallback;
}

function nested(v: unknown): Record<string, unknown> {
  return v && typeof v === 'object' ? (v as Record<string, unknown>) : {};
}

/** Coerces an unknown value into a safe editable row, or null if it is unusable. */
function sanitizeRow(v: unknown, index: number): ComponentRow | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null;
  const o = v as Record<string, unknown>;
  const dist = DISTRIBUTIONS.includes(o.dist as Distribution) ? (o.dist as Distribution) : 'normal';
  return {
    id: typeof o.id === 'string' && o.id ? o.id : `row-${index}-${Math.random().toString(36).slice(2, 8)}`,
    label: str(o.label),
    nominal: str(o.nominal),
    plus: str(o.plus),
    minus: str(o.minus),
    sense: (o.sense === -1 ? -1 : 1) as Sense,
    dist,
    cp: str(o.cp),
  };
}

/**
 * Parses the JSON of an exported project (or of localStorage). Throws an
 * Error with a human-readable message when the document is not a StackLab
 * project, so callers can show it directly.
 */
export function parseProject(raw: string): ProjectState {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    throw new Error('The file is not valid JSON.');
  }
  if (!data || typeof data !== 'object' || Array.isArray(data)) {
    throw new Error('Not a StackLab project file.');
  }
  const o = data as Record<string, unknown>;
  if (o.version !== 1) throw new Error('Unsupported project version (expected 1).');

  const rowsRaw = Array.isArray(o.components) ? o.components : [];
  const components = rowsRaw
    .slice(0, MAX_COMPONENTS)
    .map(sanitizeRow)
    .filter((r): r is ComponentRow => r !== null);
  if (components.length === 0) throw new Error('The project contains no components.');

  const spec = nested(o.spec);
  const mc = nested(o.mc);
  return {
    version: 1,
    name: str(o.name, 'Untitled stack'),
    unit: UNITS.includes(o.unit as Unit) ? (o.unit as Unit) : 'mm',
    components,
    spec: { lsl: str(spec.lsl), usl: str(spec.usl) },
    mc: { samples: str(mc.samples, '50000'), seed: str(mc.seed, '42') },
    company: str(o.company),
    notes: str(o.notes),
  };
}

/** Returns the saved project or null. Never throws, even in private mode. */
export function loadProject(): ProjectState | null {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    return parseProject(raw);
  } catch {
    return null;
  }
}

export function saveProject(p: ProjectState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(p));
  } catch {
    /* quota exceeded or storage disabled — the tool still works, it just won't persist */
  }
}

export function clearProject(): void {
  try {
    localStorage.removeItem(STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
