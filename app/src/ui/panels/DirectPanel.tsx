import { useEffect, useRef, useState } from 'react';
import './panels.css';
import { transport } from '../../audio/transport';
import { clipWindow } from '../../model/clip';
import type { DialId, ReactionPreset } from '../../model/types';
import { addMapping, editMapping, removeMapping, setPreset, setTextSwap, usableAlternates } from '../../reaction/edit';
import { DIAL_SCALE, reactionAt } from '../../reaction/evaluate';
import { markerSignals } from '../../reaction/markerEffects';
import { useStore } from '../../state/store';
import { DialCard } from './direct/DialCard';
import { DIALS, PRESETS, TEXT_SWAP_MODES } from './direct/labels';

type PresetId = Exclude<ReactionPreset, 'custom'>;

export function DirectPanel() {
  const project = useStore((s) => s.project);
  const analysis = useStore((s) => s.analysis);
  const stems = useStore((s) => s.stems);
  const update = useStore((s) => s.updateProject);
  const [pending, setPending] = useState<PresetId | null>(null);
  const meters = useRef<Partial<Record<DialId, HTMLDivElement | null>>>({});
  const reaction = project.reaction;
  const custom = reaction.preset === 'custom';
  const alternates = usableAlternates(project).length;

  // An open confirmation is stale once the reaction is no longer Custom.
  useEffect(() => { if (!custom) setPending(null); }, [custom]);

  // One rAF loop drives every meter through refs; nothing per frame goes through React state.
  useEffect(() => {
    if (!analysis) {
      for (const d of DIALS) { const el = meters.current[d.id]; if (el) el.style.width = '0%'; }
      return;
    }
    let raf = 0;
    const tick = () => {
      const s = useStore.getState();
      const w = s.audio ? clipWindow(s.project, s.audio.duration) : { start: 0, duration: 0 }; // same clip window as frameState
      const t = transport.time();
      const mod = reactionAt(s.project.reaction, s.analysis, s.project.tempo, usableAlternates(s.project).length, t, w.start, markerSignals(s.project.markers, t, w.start, w.start + w.duration));
      for (const d of DIALS) {
        const el = meters.current[d.id];
        if (el) el.style.width = `${Math.min(1, Math.max(0, mod.deltas[d.id] / DIAL_SCALE[d.id])) * 100}%`;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [analysis]);

  const apply = (id: PresetId) => { setPending(null); update((p) => ({ ...p, reaction: setPreset(p.reaction, id) }), { label: 'Changed reaction preset' }); };
  const pick = (id: PresetId) => { if (custom) setPending(id); else apply(id); };
  const disabled = !analysis;

  return (
    <div>
      {disabled && <p className="kv direct-note">Load a track and run analysis to enable reactions.</p>}
      <fieldset className="direct-set" disabled={disabled} inert={disabled} aria-disabled={disabled}>
        <div className="group">
          <h4 className="direct-head">Reaction{custom && <span className="ovr">CUSTOM</span>}</h4>
          <div className="seg" role="group" aria-label="Reaction preset">
            {PRESETS.map((p) => <button key={p.id} aria-pressed={reaction.preset === p.id} onClick={() => pick(p.id)}>{p.label}</button>)}
          </div>
          {pending && (
            <div className="chips" style={{ marginTop: 'var(--space-3)', alignItems: 'center' }}>
              <span className="kv" style={{ margin: 0 }}>Replace your custom edits with {PRESETS.find((p) => p.id === pending)!.label}?</span>
              <button className="btn" onClick={() => apply(pending)}>Replace</button>
              <button className="btn ghost" onClick={() => setPending(null)}>Keep</button>
            </div>
          )}
        </div>
        {DIALS.map((d) => (
          <DialCard
            key={d.id} dial={d.id} label={d.label}
            base={d.id === 'darken' ? `base ${project.dials.darken.toFixed(2)}` : undefined}
            rows={reaction.mappings.filter((m) => m.dial === d.id)}
            stems={stems}
            onAdd={(source) => update((p) => ({ ...p, reaction: addMapping(p.reaction, d.id, source) }), { label: `Changed ${d.label}` })}
            onEdit={(id, patch) => update((p) => ({ ...p, reaction: editMapping(p.reaction, id, patch) }), { label: `Changed ${d.label}` })}
            onRemove={(id) => update((p) => ({ ...p, reaction: removeMapping(p.reaction, id) }), { label: `Changed ${d.label}` })}
            meterRef={(el) => { meters.current[d.id] = el; }}
          />
        ))}
        <div className="group">
          <h4>Text swap</h4>
          {alternates >= 1 ? (
            <div className="seg seg-tight" role="group" aria-label="Text swap">
              {TEXT_SWAP_MODES.map((m) => (
                <button key={m.id} aria-pressed={reaction.textSwap === m.id} onClick={() => update((p) => ({ ...p, reaction: setTextSwap(p.reaction, m.id) }))}>{m.label}</button>
              ))}
            </div>
          ) : <p className="kv">Add an alternate line in the Text tab to use Text swap.</p>}
        </div>
      </fieldset>
    </div>
  );
}
