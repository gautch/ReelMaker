import './panels.css';
import { layoutsFor } from '../../layouts/registry';
import type { LayoutId, WaveformStyle } from '../../model/types';
import { useStore } from '../../state/store';

const WAVES: { id: WaveformStyle; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'bars', label: 'Bars' }, { id: 'mirror', label: 'Mirror' },
  { id: 'oscilloscope', label: 'Oscilloscope' }, { id: 'dots', label: 'Dots' }, { id: 'radial', label: 'Radial' },
];

export function LayoutPanel() {
  const project = useStore((s) => s.project);
  const update = useStore((s) => s.updateProject);
  const layouts = layoutsFor(project.kind);
  const pick = (id: LayoutId) => {
    const def = layouts.find((l) => l.id === id)!;
    update((p) => ({ ...p, layoutId: id, dials: { ...p.dials, position: def.defaultPosition } }));
  };
  return (
    <div>
      <div className="group">
        <h4>Layout</h4>
        <div className="chips">
          {layouts.map((l) => <button key={l.id} className="chip" aria-pressed={project.layoutId === l.id} onClick={() => pick(l.id)}>{l.label}</button>)}
        </div>
      </div>
      <div className="group">
        <h4>Waveform</h4>
        <div className="chips">
          {WAVES.map((w) => <button key={w.id} className="chip" aria-pressed={project.waveformStyle === w.id} onClick={() => update((p) => ({ ...p, waveformStyle: w.id }))}>{w.label}</button>)}
        </div>
        {project.layoutId === 'vinyl' && <p className="kv">Vinyl always draws its waveform as a radial ring.</p>}
      </div>
    </div>
  );
}
