import { useRef } from 'react';
import { Results } from './Results';
import { fmt, fmtSigned } from '../lib/format';
import { MAX_COMPONENTS, nextSense, parseNum } from '../lib/math';
import { PRESETS } from '../lib/presets';
import type { Analysis, ComponentRow, Distribution, ProjectState, Unit } from '../lib/types';

interface CalculatorProps {
  state: ProjectState;
  analysis: Analysis;
  update(patch: Partial<ProjectState>): void;
  updateRow(id: string, patch: Partial<ComponentRow>): void;
  addRow(): void;
  removeRow(id: string): void;
  loadPreset(id: string): void;
  reset(): void;
  importFile(file: File): void;
  exportJson(): void;
  print(): void;
  pro: boolean;
}

const UNIT_LABEL: Record<Unit, string> = { mm: 'mm', in: 'in', um: 'µm' };

/** Non-empty text that is not a finite number (empty is allowed = "not set"). */
function isBadNumber(s: string): boolean {
  return s.trim() !== '' && !Number.isFinite(parseNum(s));
}

/** Normal-distributed rows need a positive Cp; other distributions ignore it. */
function isBadCp(row: ComponentRow): boolean {
  return row.dist === 'normal' && row.cp.trim() !== '' && !(parseNum(row.cp) > 0);
}

export function Calculator({
  state,
  analysis,
  update,
  updateRow,
  addRow,
  removeRow,
  loadPreset,
  reset,
  importFile,
  exportJson,
  print,
  pro,
}: CalculatorProps) {
  const fileRef = useRef<HTMLInputElement>(null);
  const { components: rows, spec, mc } = state;
  const n = rows.length;
  const d = analysis.decimals;
  const dd = d + 1;
  const byId = new Map(analysis.components.map((c) => [c.id, c] as const));

  const lsl = parseNum(spec.lsl);
  const usl = parseNum(spec.usl);
  const specCross = Number.isFinite(lsl) && Number.isFinite(usl) && usl <= lsl;
  const lslBad = isBadNumber(spec.lsl) || specCross;
  const uslBad = isBadNumber(spec.usl) || specCross;

  return (
    <div className="section" id="calculator">
      <div className="wrap">
        <div className="section-head">
          <span className="section-num">00</span>
          <h2>Stack calculator</h2>
          <p>Enter each contributing dimension with its tolerance. Everything runs in your browser — nothing is uploaded.</p>
        </div>

        <div className="tool">
          {/* ── Left: inputs ─────────────────────────────────────── */}
          <div className="panel">
            <div className="panel-head">
              <span className="panel-title">Stack definition</span>
              <span className="chip chip-none">
                {n} row{n === 1 ? '' : 's'}
              </span>
              <span className="spacer" />
              <label className="field field-name">
                <span>Name</span>
                <input value={state.name} onChange={(e) => update({ name: e.target.value })} aria-label="Project name" />
              </label>
              <label className="field">
                <span>Example</span>
                <select
                  value=""
                  onChange={(e) => {
                    if (e.target.value) loadPreset(e.target.value);
                  }}
                  aria-label="Load an example into the calculator"
                >
                  <option value="">Load…</option>
                  {PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.name}
                    </option>
                  ))}
                </select>
              </label>
              <button type="button" className="btn btn-sm btn-ghost" onClick={reset} title="Clear every row and start a blank stack">
                Reset
              </button>
            </div>

            <div className="table-scroll">
              <table className="ctable">
                <thead>
                  <tr>
                    <th className="c-idx">#</th>
                    <th className="c-label">Component</th>
                    <th className="c-num">Nominal</th>
                    <th className="c-num">+Dev</th>
                    <th className="c-num">−Dev</th>
                    <th className="c-sense">Sense</th>
                    <th className="c-dist">Dist.</th>
                    <th className="c-cp">Cp</th>
                    <th className="c-der">Mean</th>
                    <th className="c-der">T</th>
                    <th className="c-del">
                      <span className="sr-only">Remove</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((row, i) => {
                    const c = byId.get(row.id);
                    const k = i + 1;
                    return (
                      <tr key={row.id} className={c ? undefined : 'row-invalid'}>
                        <td className="c-idx">{k}</td>
                        <td className="c-label">
                          <input
                            className="cell-input is-label"
                            value={row.label}
                            onChange={(e) => updateRow(row.id, { label: e.target.value })}
                            aria-label={`Component ${k} name`}
                          />
                        </td>
                        <td className="c-num">
                          <input
                            className={`cell-input${isBadNumber(row.nominal) ? ' is-invalid' : ''}`}
                            inputMode="decimal"
                            value={row.nominal}
                            onChange={(e) => updateRow(row.id, { nominal: e.target.value })}
                            aria-label={`Component ${k} nominal`}
                          />
                        </td>
                        <td className="c-num">
                          <input
                            className={`cell-input${isBadNumber(row.plus) ? ' is-invalid' : ''}`}
                            inputMode="decimal"
                            value={row.plus}
                            onChange={(e) => updateRow(row.id, { plus: e.target.value })}
                            aria-label={`Component ${k} upper deviation`}
                          />
                        </td>
                        <td className="c-num">
                          <input
                            className={`cell-input${isBadNumber(row.minus) ? ' is-invalid' : ''}`}
                            inputMode="decimal"
                            value={row.minus}
                            onChange={(e) => updateRow(row.id, { minus: e.target.value })}
                            aria-label={`Component ${k} lower deviation`}
                          />
                        </td>
                        <td className="c-sense">
                          <button
                            type="button"
                            className="sense-btn"
                            data-sense={row.sense}
                            onClick={() => updateRow(row.id, { sense: nextSense(row.sense) })}
                            aria-label={`Component ${k} sense ${row.sense === 1 ? 'positive — click to subtract' : 'negative — click to add'}`}
                            title="+ adds to the stack · − subtracts from it"
                          >
                            {row.sense === 1 ? '+' : '−'}
                          </button>
                        </td>
                        <td className="c-dist">
                          <select
                            className="dist-select"
                            value={row.dist}
                            onChange={(e) => updateRow(row.id, { dist: e.target.value as Distribution })}
                            aria-label={`Component ${k} distribution`}
                          >
                            <option value="normal">Normal</option>
                            <option value="uniform">Uniform</option>
                            <option value="triangular">Triangular</option>
                          </select>
                        </td>
                        <td className="c-cp">
                          {row.dist === 'normal' ? (
                            <input
                              className={`cell-input${isBadCp(row) ? ' is-invalid' : ''}`}
                              inputMode="decimal"
                              value={row.cp}
                              onChange={(e) => updateRow(row.id, { cp: e.target.value })}
                              aria-label={`Component ${k} Cp`}
                              title="Process capability of this dimension · σ = T / (6·Cp)"
                            />
                          ) : (
                            <input className="cell-input is-readonly" value="—" readOnly tabIndex={-1} aria-hidden="true" />
                          )}
                        </td>
                        <td className="c-der">
                          {c ? (
                            <div className="derived">
                              {fmt(c.mean, d)}
                              <small>σ {fmt(c.sigma, dd)}</small>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="c-der">
                          {c ? (
                            <div className="derived">
                              {fmt(c.tol, dd)}
                              <small>
                                {fmtSigned(c.lo, dd)} / {fmtSigned(c.hi, dd)}
                              </small>
                            </div>
                          ) : (
                            '—'
                          )}
                        </td>
                        <td className="c-del">
                          <button
                            type="button"
                            className="del-btn"
                            onClick={() => removeRow(row.id)}
                            disabled={n === 1}
                            aria-label={`Remove ${row.label.trim() || `component ${k}`}`}
                            title="Remove contributor"
                          >
                            ×
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            <div className="add-row">
              <button type="button" className="btn btn-sm btn-ghost" onClick={addRow} disabled={n >= MAX_COMPONENTS}>
                + Add contributor
              </button>
              <span className="add-hint">
                {n} / {MAX_COMPONENTS} contributors · CSV import coming soon
              </span>
            </div>

            <div className="report-settings">
              <span className="report-settings-title">Report</span>
              <label className="field field-company">
                <span>Company</span>
                <input
                  aria-label="Report company"
                  placeholder="Company / plant"
                  value={state.company ?? ''}
                  onChange={(e) => update({ company: e.target.value })}
                />
              </label>
              <label className="field field-notes">
                <span>Notes</span>
                <input
                  aria-label="Report notes"
                  placeholder="Report number, revision, part…"
                  value={state.notes ?? ''}
                  onChange={(e) => update({ notes: e.target.value })}
                />
              </label>
              {!pro && <span className="add-hint">Company & notes appear on Pro reports only</span>}
            </div>

            <div className="toolbar">
              <label className={`field${lslBad ? ' is-invalid' : ''}`} title="Lower specification limit of the stack result">
                <span>LSL</span>
                <input
                  inputMode="decimal"
                  placeholder="—"
                  value={spec.lsl}
                  onChange={(e) => update({ spec: { ...spec, lsl: e.target.value } })}
                  aria-label="Lower specification limit"
                />
              </label>
              <label className={`field${uslBad ? ' is-invalid' : ''}`} title="Upper specification limit of the stack result">
                <span>USL</span>
                <input
                  inputMode="decimal"
                  placeholder="—"
                  value={spec.usl}
                  onChange={(e) => update({ spec: { ...spec, usl: e.target.value } })}
                  aria-label="Upper specification limit"
                />
              </label>
              <span className="spacer" />
              <label className="field" title="Monte Carlo sample count (1,000 – 500,000)">
                <span>Samples</span>
                <input
                  inputMode="numeric"
                  value={mc.samples}
                  onChange={(e) => update({ mc: { ...mc, samples: e.target.value } })}
                  aria-label="Monte Carlo sample count"
                />
              </label>
              <label className="field" title="Random seed — same seed, same numbers">
                <span>Seed</span>
                <input
                  inputMode="numeric"
                  value={mc.seed}
                  onChange={(e) => update({ mc: { ...mc, seed: e.target.value } })}
                  aria-label="Monte Carlo random seed"
                />
              </label>
              <label className="field" title="Display unit only — values are not converted.">
                <span>Unit</span>
                <select value={state.unit} onChange={(e) => update({ unit: e.target.value as Unit })} aria-label="Display unit">
                  {(['mm', 'in', 'um'] as Unit[]).map((u) => (
                    <option key={u} value={u}>
                      {UNIT_LABEL[u]}
                    </option>
                  ))}
                </select>
              </label>
              <input
                ref={fileRef}
                type="file"
                accept=".json,application/json"
                hidden
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) importFile(f);
                  e.target.value = '';
                }}
              />
              <button type="button" className="btn btn-sm btn-ghost" onClick={() => fileRef.current?.click()} title="Open a .stacklab.json file">
                Import
              </button>
              <button type="button" className="btn btn-sm btn-ghost" onClick={exportJson} title="Download the stack as JSON">
                Export JSON
              </button>
              <button type="button" className="btn btn-sm btn-primary" onClick={print} title="Print or save as PDF">
                Print / PDF
              </button>
            </div>
          </div>

          {/* ── Right: live results ──────────────────────────────── */}
          <Results analysis={analysis} />
        </div>
      </div>
    </div>
  );
}