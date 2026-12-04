import { useCallback, useDeferredValue, useEffect, useMemo, useState } from 'react';
import { Calculator } from './components/Calculator';
import { Content } from './components/Content';
import { Hero } from './components/Hero';
import { Nav } from './components/Nav';
import { ProPanel } from './components/ProPanel';
import { Report } from './components/Report';
import { track } from './lib/metrics';
import { activatePro, deactivatePro, getPro, type ProLicense } from './lib/pro';
import { asset } from './lib/site';
import { slug } from './lib/format';
import { analyze, MAX_COMPONENTS } from './lib/math';
import { instantiatePreset, newComponentRow, PRESETS, presetById } from './lib/presets';
import { clearProject, loadProject, parseProject, saveProject } from './lib/storage';
import type { ComponentRow, ProjectState } from './lib/types';

function blankProject(unit: ProjectState['unit']): ProjectState {
  return {
    version: 1,
    name: 'Untitled stack',
    unit,
    components: [newComponentRow(1)],
    spec: { lsl: '', usl: '' },
    mc: { samples: '50000', seed: '42' },
    company: '',
    notes: '',
  };
}

export default function App() {
  const [state, setState] = useState<ProjectState>(() => {
    try {
      return loadProject() ?? instantiatePreset(PRESETS[0]);
    } catch {
      return instantiatePreset(PRESETS[0]);
    }
  });

  const [pro, setPro] = useState<ProLicense | null>(getPro);

  /* Monte Carlo runs synchronously; deferring keeps typing in the table fluid
     while a large sample count is being simulated. */
  const deferred = useDeferredValue(state);
  const analysis = useMemo(
    () => analyze({ rows: deferred.components, spec: deferred.spec, mc: deferred.mc, unit: deferred.unit }),
    [deferred],
  );

  /* Debounced persistence — one write per pause in editing rather than per keystroke. */
  useEffect(() => {
    const t = window.setTimeout(() => {
      try {
        saveProject(state);
      } catch {
        /* storage full / private mode — the tool still works, it just won't persist */
      }
    }, 300);
    return () => window.clearTimeout(t);
  }, [state]);

  const update = useCallback((patch: Partial<ProjectState>) => setState((s) => ({ ...s, ...patch })), []);

  const updateRow = useCallback((id: string, patch: Partial<ComponentRow>) => {
    setState((s) => ({ ...s, components: s.components.map((r) => (r.id === id ? { ...r, ...patch } : r)) }));
  }, []);

  const addRow = useCallback(() => {
    setState((s) =>
      s.components.length >= MAX_COMPONENTS
        ? s
        : { ...s, components: [...s.components, newComponentRow(s.components.length + 1)] },
    );
  }, []);

  const removeRow = useCallback((id: string) => {
    setState((s) => (s.components.length <= 1 ? s : { ...s, components: s.components.filter((r) => r.id !== id) }));
  }, []);

  const loadPreset = useCallback((id: string) => {
    const p = presetById(id);
    if (!p) return;
    setState((s) => ({ ...instantiatePreset(p), company: s.company ?? '', notes: s.notes ?? '' }));
    window.setTimeout(() => document.getElementById('calculator')?.scrollIntoView({ behavior: 'smooth' }), 50);
  }, []);

  const reset = useCallback(() => {
    if (!window.confirm('Clear every contributor and start a blank stack?')) return;
    clearProject();
    setState((s) => ({ ...blankProject(s.unit), company: s.company ?? '', notes: s.notes ?? '' }));
  }, []);

  const importFile = useCallback((file: File) => {
    file
      .text()
      .then(parseProject)
      .then(setState)
      .catch((err: unknown) => window.alert(err instanceof Error ? err.message : 'Could not read that file.'));
  }, []);

  const exportJson = useCallback(() => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${slug(state.name)}.stacklab.json`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  }, [state]);

  const print = useCallback(() => {
    track('print');
    window.print();
  }, []);

  return (
    <>
      <a className="skip" href="#calculator">
        Skip to calculator
      </a>
      <Nav />
      <main>
        <Hero />
        <Calculator
          state={deferred}
          analysis={analysis}
          update={update}
          updateRow={updateRow}
          addRow={addRow}
          removeRow={removeRow}
          loadPreset={loadPreset}
          reset={reset}
          importFile={importFile}
          exportJson={exportJson}
          print={print}
          pro={!!pro}
        />
        <ProPanel
          pro={pro}
          onActivated={(l) => {
            activatePro(l);
            setPro(l);
          }}
          onDeactivated={() => {
            deactivatePro();
            setPro(null);
          }}
        />
        <Content onLoadPreset={loadPreset} />
      </main>
      <footer className="footer">
        <div className="wrap footer-inner">
          <span>© 2026 StackLab</span>
          <nav className="footer-links" aria-label="Legal">
            <a href={asset('privacy/')}>Privacy</a>
            <a href={asset('terms/')}>Terms</a>
            <a href={asset('refund-policy/')}>Refund policy</a>
            <a href="#pro">Pro</a>
          </nav>
          <span>No cookies · No third-party analytics · No account</span>
        </div>
      </footer>
      <Report state={deferred} analysis={analysis} pro={!!pro} />
    </>
  );
}