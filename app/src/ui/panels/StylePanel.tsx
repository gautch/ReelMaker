import './panels.css';
import { effectiveWaveSource, waveSourceOptions } from '../../audio/waveSource';
import { accentPresets, textColorPresets } from '../../layouts/accents';
import { resolveDials } from '../../model/resolve';
import { defaultProject, type Dials, type Position } from '../../model/types';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { TEXT_COLOUR_LABEL, isOverridden, sameColor, withTextColor } from './helpers';

export function StylePanel() {
  const project = useStore((s) => s.project);
  const ratio = useStore((s) => s.ratio);
  const update = useStore((s) => s.updateProject);
  const setOverride = useStore((s) => s.setOverride);
  const clearOverride = useStore((s) => s.clearOverride);
  const stems = useStore((s) => s.stems);
  // an unloaded stem shows Mix as the effective choice; the saved value is left alone
  const waveSource = effectiveWaveSource(project.waveformSource, stems);
  const waveSources = waveSourceOptions(stems);
  const d = resolveDials(project, ratio);
  const setTextColor = (c: string) => update((p) => withTextColor(p, c), { label: TEXT_COLOUR_LABEL });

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
        <h4>Text colour</h4>
        <div className="swatches">
          {textColorPresets.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Text colour ${c}`} aria-pressed={sameColor(project.textColor, c)} onClick={() => setTextColor(c)} />)}
          <input type="color" aria-label="Custom text colour" value={project.textColor} onChange={(e) => setTextColor(e.target.value)} />
        </div>
      </div>
      <div className="group">
        <h4>Waveform height</h4>
        <RailSlider label="Rest" value={Math.round(project.waveRange.rest * 100)} min={0} max={90} step={5} onChange={(v) => update((p) => ({ ...p, waveRange: { rest: v / 100, peak: Math.max(p.waveRange.peak, v / 100 + 0.1) } }))} format={(v) => `${v}%`} />
        <RailSlider label="Peak" value={Math.round(project.waveRange.peak * 100)} min={20} max={100} step={5} onChange={(v) => update((p) => ({ ...p, waveRange: { rest: Math.min(p.waveRange.rest, v / 100 - 0.1), peak: v / 100 } }))} format={(v) => `${v}%`} />
        <div className="chips">
          <button className="btn ghost" onClick={() => update((p) => ({ ...p, waveRange: { ...defaultProject.waveRange } }))}>Reset</button>
        </div>
      </div>
      <div className="group">
        <h4>Waveform source</h4>
        <div className="seg seg-tight" role="group" aria-label="Waveform source">
          {waveSources.map((o) => <button key={o.id} aria-pressed={waveSource === o.id} onClick={() => update((p) => ({ ...p, waveformSource: o.id }))}>{o.label}</button>)}
        </div>
        {waveSources.length === 1 && <p className="kv">Load stems in the Audio tab to draw the waveform from one stem.</p>}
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
