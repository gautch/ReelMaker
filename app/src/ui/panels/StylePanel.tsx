import './panels.css';
import { accentPresets } from '../../layouts/accents';
import { resolveDials } from '../../model/resolve';
import type { Dials, Position } from '../../model/types';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { isOverridden } from './helpers';

export function StylePanel() {
  const project = useStore((s) => s.project);
  const ratio = useStore((s) => s.ratio);
  const update = useStore((s) => s.updateProject);
  const setOverride = useStore((s) => s.setOverride);
  const clearOverride = useStore((s) => s.clearOverride);
  const d = resolveDials(project, ratio);

  const setDial = <K extends keyof Dials>(key: K, value: Dials[K]) => {
    if (isOverridden(project, ratio, key)) setOverride(ratio, { [key]: value });
    else update((p) => ({ ...p, dials: { ...p.dials, [key]: value } }));
  };
  const overrideToggle = (key: keyof Dials) => {
    const on = isOverridden(project, ratio, key);
    return (
      <div className="chips" style={{ marginBottom: 'var(--space-3)' }}>
        {on && <span className="ovr">OVERRIDE {ratio}</span>}
        <button className="btn ghost" onClick={() => (on ? clearOverride(ratio, [key]) : setOverride(ratio, { [key]: d[key] } as Partial<Dials>))}>
          {on ? `Reset ${ratio}` : `Override for ${ratio}`}
        </button>
      </div>
    );
  };

  return (
    <div>
      <div className="group">
        <h4>Accent</h4>
        <div className="swatches">
          {accentPresets.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Accent ${c}`} aria-pressed={project.accent === c} onClick={() => update((p) => ({ ...p, accent: c }))} />)}
          <input type="color" aria-label="Custom accent" value={project.accent} onChange={(e) => update((p) => ({ ...p, accent: e.target.value }))} />
        </div>
      </div>
      <div className="group">
        <h4>Adjust{' \u00b7 '}{ratio}</h4>
        <RailSlider label="Darken" value={Math.round(d.darken * 100)} min={0} max={100} step={1} onChange={(v) => setDial('darken', v / 100)} />
        {overrideToggle('darken')}
        <RailSlider label="Text size" value={Math.round(d.textScale * 100)} min={50} max={200} step={5} onChange={(v) => setDial('textScale', v / 100)} format={(v) => `${v}%`} />
        {overrideToggle('textScale')}
        <div className="field">Position
          <div className="seg" role="group" aria-label="Position">
            {(['top', 'center', 'bottom'] as Position[]).map((p) => <button key={p} aria-pressed={d.position === p} onClick={() => setDial('position', p)}>{p}</button>)}
          </div>
        </div>
        {overrideToggle('position')}
      </div>
    </div>
  );
}
