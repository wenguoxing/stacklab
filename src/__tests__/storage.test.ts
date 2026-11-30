import { describe, it, expect } from 'vitest';
import { parseProject } from '../lib/storage';
import { MAX_COMPONENTS } from '../lib/math';

function doc(overrides: Record<string, unknown> = {}): string {
  return JSON.stringify({
    version: 1,
    name: 'Shaft and bore',
    unit: 'mm',
    components: [{ id: 'a', label: 'Shaft', nominal: '25', plus: '0.02', minus: '0', dist: 'normal', cp: '1.33' }],
    spec: { lsl: '0', usl: '0.08' },
    mc: { samples: '1000', seed: '7' },
    ...overrides,
  });
}

describe('parseProject — report header fields', () => {
  it('round-trips company and notes', () => {
    const p = parseProject(doc({ company: '  Acme Motors ', notes: 'Line 1\nLine 2 "quoted"' }));
    expect(p.company).toBe('  Acme Motors ');
    expect(p.notes).toBe('Line 1\nLine 2 "quoted"');
    // Survives a second serialisation (what localStorage / export do)
    const again = parseProject(JSON.stringify(p));
    expect(again.company).toBe('  Acme Motors ');
    expect(again.notes).toBe('Line 1\nLine 2 "quoted"');
  });

  it('defaults company and notes to empty strings for legacy documents', () => {
    const p = parseProject(doc());
    expect(p.company).toBe('');
    expect(p.notes).toBe('');
  });

  it('coerces non-string header values instead of throwing', () => {
    const p = parseProject(doc({ company: 42, notes: null, extra: { nested: true } }));
    expect(p.company).toBe('42');
    expect(p.notes).toBe('');
  });
});

describe('parseProject — rejection paths', () => {
  it('rejects an unsupported version', () => {
    expect(() => parseProject(doc({ version: 2 }))).toThrow(/Unsupported project version/);
  });

  it('rejects a project without components', () => {
    expect(() => parseProject(doc({ components: [] }))).toThrow(/no components/);
    expect(() => parseProject(doc({ components: [null, 'junk', 42, []] }))).toThrow(/no components/);
  });

  it('rejects non-JSON and non-object JSON', () => {
    expect(() => parseProject('{not json')).toThrow(/not valid JSON/);
    expect(() => parseProject('[1,2,3]')).toThrow(/Not a StackLab project/);
    expect(() => parseProject('null')).toThrow(/Not a StackLab project/);
  });

  it('slices oversized component lists to MAX_COMPONENTS', () => {
    const rows = Array.from({ length: MAX_COMPONENTS + 5 }, (_, i) => ({ label: `c${i}`, nominal: '1', plus: '0.1', minus: '-0.1' }));
    const p = parseProject(doc({ components: rows }));
    expect(p.components).toHaveLength(MAX_COMPONENTS);
    expect(p.components[0].label).toBe('c0');
  });
});