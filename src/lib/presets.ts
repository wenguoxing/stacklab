import type { ComponentRow, Distribution, McOptions, ProjectState, Sense, SpecLimits, Unit } from './types';

export interface PresetDef {
  id: string;
  name: string;
  blurb: string;
  unit: Unit;
  rows: Omit<ComponentRow, 'id'>[];
  spec: SpecLimits;
  mc: McOptions;
}

function makeId(index: number): string {
  const g = globalThis.crypto as Crypto | undefined;
  if (g && typeof g.randomUUID === 'function') return g.randomUUID();
  return `r${Date.now().toString(36)}${index}${Math.random().toString(36).slice(2, 7)}`;
}

/** A fresh, editable contributor with sane defaults (±0.1 on a 10 mm dimension). */
export function newComponentRow(index: number): ComponentRow {
  return {
    id: makeId(index),
    label: `Component ${index}`,
    nominal: '10.000',
    plus: '0.100',
    minus: '-0.100',
    sense: 1,
    dist: 'normal',
    cp: '1.33',
  };
}

function row(
  label: string,
  nominal: string,
  plus: string,
  minus: string,
  sense: Sense,
  cp = '1.33',
  dist: Distribution = 'normal',
): Omit<ComponentRow, 'id'> {
  return { label, nominal, plus, minus, sense, dist, cp };
}

export const PRESETS: PresetDef[] = [
  {
    id: 'shaft-bore',
    name: 'Shaft in bore — clearance',
    blurb: 'A classic ISO H7/h6-style fit. Both parts are capable (Cp 1.33); the clearance is the bore minus the shaft.',
    unit: 'mm',
    rows: [
      row('Bore Ø', '25.000', '0.021', '0', 1),
      row('Shaft Ø', '24.980', '0', '-0.021', -1),
    ],
    spec: { lsl: '0.010', usl: '0.065' },
    mc: { samples: '50000', seed: '42' },
  },
  {
    id: 'assembly-gap',
    name: 'Four-part assembly gap',
    blurb: 'A housing, a bearing, a shoulder and a shim. Each part is only Cpk 1.0, yet the stack is comfortable — this is the RSS argument in one picture.',
    unit: 'mm',
    rows: [
      row('Housing depth', '42.0', '0.10', '-0.10', 1, '1.00'),
      row('Bearing width', '12.0', '0', '-0.05', -1, '1.00'),
      row('Shoulder length', '18.0', '0.05', '0', -1, '1.00'),
      row('Shim', '0.50', '0.02', '-0.02', -1, '1.00'),
    ],
    spec: { lsl: '11.20', usl: '11.80' },
    mc: { samples: '50000', seed: '42' },
  },
  {
    id: 'end-play',
    name: 'Gearbox end play (asymmetric)',
    blurb: 'The nominal gap sits in the middle of the spec, but asymmetric tolerances pull the process mean off-centre. Watch Cpk — and note that the worst case goes negative.',
    unit: 'mm',
    rows: [
      row('Case depth', '38.000', '0.10', '-0.05', 1),
      row('Gear hub', '20.000', '0.052', '-0.020', -1),
      row('Bearing', '12.000', '0', '-0.120', -1),
      row('Shim', '6.000', '0.01', '-0.01', -1),
    ],
    spec: { lsl: '0.02', usl: '0.12' },
    mc: { samples: '50000', seed: '42' },
  },
];

export function presetById(id: string): PresetDef | undefined {
  return PRESETS.find((p) => p.id === id);
}

/** Materialises a preset into an independent, editable project. */
export function instantiatePreset(p: PresetDef): ProjectState {
  return {
    version: 1,
    name: p.name,
    unit: p.unit,
    components: p.rows.map((r, i) => ({ ...r, id: makeId(i) })),
    spec: { ...p.spec },
    mc: { ...p.mc },
    company: '',
    notes: '',
  };
}