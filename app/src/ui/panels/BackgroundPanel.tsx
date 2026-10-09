import { useMemo, useRef, useState } from 'react';
import './panels.css';
import { patchCuts, reshuffle, togglePool } from '../../cuts/edit';
import { createPlanner, summarizePlan, usablePool } from '../../cuts/plan';
import { createClockPlanner, summarizeFlips } from '../../direction/clock';
import { cropTightness } from '../../media/crop';
import { filesFromDataTransfer, type ImportOptions } from '../../media/import';
import { preloadImage } from '../../media/sources';
import { clipWindow } from '../../model/clip';
import { previewSize } from '../../model/ratio';
import { ingestMedia } from '../../project/ingest';
import { pickMedia } from '../../project/pickers';
import type { Cuts, Direction } from '../../model/types';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { CUT_EVERY, CUT_TRIGGERS, ORDERS, PLAYBACKS } from './cutsLabels';
import { filterByTag, isOverridden, parseTags } from './helpers';

const DRUM_TRIGGERS: Cuts['every'][] = ['kick', 'snare'];

export function BackgroundPanel() {
  const media = useStore((s) => s.media);
  const addMedia = useStore((s) => s.addMedia);
  const removeMedia = useStore((s) => s.removeMedia);
  const updateMedia = useStore((s) => s.updateMedia);
  const exporting = useStore((s) => s.exporting);
  const setNotice = useStore((s) => s.setNotice);
  const update = useStore((s) => s.updateProject);
  const ratio = useStore((s) => s.ratio);
  const project = useStore((s) => s.project);
  const clearOverride = useStore((s) => s.clearOverride);
  const audio = useStore((s) => s.audio);
  const analysis = useStore((s) => s.analysis);
  const cuts = project.cuts;
  const planner = useMemo(() => createPlanner(), []);
  const clockPlanner = useMemo(() => createClockPlanner(), []);
  const direction = project.direction;
  const selectedId = project.background.mediaId;
  const [tag, setTag] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const picking = useRef(false);
  const selected = media.find((m) => m.id === selectedId) ?? null;
  const allTags = useMemo(() => Array.from(new Set(media.flatMap((m) => m.tags))).sort(), [media]);
  const activeTag = tag && allTags.includes(tag) ? tag : null;

  async function ingest(files: File[], opts?: ImportOptions) {
    const { items, rejected } = await ingestMedia(files, opts);
    addMedia(items);
    if (items.length && !selectedId) select(items[0].id, items);
    if (rejected.length) setNotice(rejected.map((r) => `${r.name}: ${r.reason}`).join(' '), 'error');
  }
  async function choose() {
    if (picking.current) return;
    picking.current = true;
    try {
      const picked = await pickMedia();
      if (picked === undefined) fileInput.current?.click();
      else if (picked) void ingest(picked.files, { handles: picked.handles });
    } finally {
      picking.current = false;
    }
  }
  function select(id: string, from = media) {
    const item = from.find((m) => m.id === id);
    if (item) preloadImage(item);
    update((p) => ({ ...p, background: { ...p.background, mediaId: id } }));
  }

  const setCuts = (fn: (c: Cuts) => Cuts) => update((p) => ({ ...p, cuts: fn(p.cuts) }));
  const pool = usablePool(cuts, media);
  const drum = DRUM_TRIGGERS.includes(cuts.every);
  let summary: string | null = null;
  if (cuts.enabled && audio) {
    const w = clipWindow(project, audio.duration);
    summary = summarizePlan(planner(cuts, media, analysis, project.tempo, w.start, w.start + w.duration, project.markers), pool.length, w.duration);
  }

  const markerTrigger = cuts.every === 'marker';
  const cutMarkers = project.markers.filter((m) => m.kind === 'point' && m.action === 'cut').length;
  const noteShown = pool.length < 2 || (drum && !analysis) || (!drum && !markerTrigger && !project.tempo) || (markerTrigger && cutMarkers === 0);

  const setDirection = (patch: Partial<Direction>) => update((p) => ({ ...p, direction: { ...p.direction, ...patch } }));
  const hasVideo = media.some((m) => m.kind === 'video');
  const flipDrum = DRUM_TRIGGERS.includes(direction.every);
  const flipNote = (flipDrum && !analysis) || (!flipDrum && !project.tempo);
  let flipSummary: string | null = null;
  if (direction.enabled && audio && !flipNote) {
    const w = clipWindow(project, audio.duration);
    const clock = clockPlanner(direction, analysis, project.tempo, w.start, w.start + w.duration);
    const text = summarizeFlips(clock ? clock.flips : [], w.duration);
    flipSummary = text.charAt(0).toUpperCase() + text.slice(1);
  }

  const size = previewSize(ratio);
  const tight = selected ? cropTightness(selected.width, selected.height, size.width, size.height) < 0.4 : false;

  return (
    <div>
      <div className="group">
        <h4>Backgrounds</h4>
        <div
          className={`empty dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void filesFromDataTransfer(e.dataTransfer).then(ingest); }}
        >
          <h3>{media.length ? 'Add more' : 'Add images or video'}</h3>
          <p>Drop files or a whole folder. Nothing is uploaded.</p>
          <label className="btn" style={{ display: 'inline-block' }} onClick={(e) => { if (e.target === fileInput.current) return; e.preventDefault(); void choose(); }}>
            Choose files
            <input ref={fileInput} type="file" multiple accept="image/*,video/*" hidden onChange={(e) => { void ingest(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          </label>
        </div>
        {allTags.length > 0 && (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <button className="chip" aria-pressed={activeTag === null} onClick={() => setTag(null)}>All</button>
            {allTags.map((t) => <button key={t} className="chip" aria-pressed={activeTag === t} onClick={() => setTag(activeTag === t ? null : t)}>{t}</button>)}
          </div>
        )}
        <div className="bin">
          {filterByTag(media, activeTag).map((m) => {
            const at = cuts.pool.indexOf(m.id);
            return (
              <div key={m.id} className="bin-tile">
                <button className="bin-pick" aria-pressed={m.id === selectedId} onClick={() => select(m.id)} title={m.name}><img src={m.thumb} alt={m.name} /></button>
                {cuts.enabled && at >= 0 && <span className="bin-order" aria-hidden="true">{at + 1}</span>}
                {cuts.enabled && (
                  <button
                    className="bin-pool" aria-pressed={at >= 0} aria-label={at >= 0 ? `Remove ${m.name} from cut pool` : `Add ${m.name} to cut pool`} disabled={exporting}
                    onClick={(e) => { e.stopPropagation(); setCuts((c) => togglePool(c, m.id)); }}
                  >{at >= 0 ? '\u2212' : '+'}</button>
                )}
              </div>
            );
          })}
        </div>
      </div>
      {selected && (
        <div className="group">
          <h4>Selected</h4>
          <p className="kv">{selected.name}{' \u00b7 '}{selected.width}{'\u00d7'}{selected.height}</p>
          {tight && <p className="kv"><span className="ovr">Tight crop</span> Drag the preview to move the focus point.</p>}
          {isOverridden(project, ratio, 'focus') && (
            <div className="chips" style={{ marginBottom: 'var(--space-3)' }}>
              <span className="ovr">OVERRIDE {ratio}</span>
              <button className="btn ghost" onClick={() => clearOverride(ratio, ['focus'])}>Reset focus {ratio}</button>
            </div>
          )}
          <label className="field">Tags (comma separated)
            <input type="text" defaultValue={selected.tags.join(', ')} key={selected.id} onBlur={(e) => updateMedia(selected.id, { tags: parseTags(e.target.value) })} />
          </label>
          {selected.kind === 'video' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
              <label className="field">In (s)
                <input type="number" min={0} max={selected.outPoint - 0.5} step={0.1} value={selected.inPoint} onChange={(e) => updateMedia(selected.id, { inPoint: Math.max(0, Math.min(Number(e.target.value), selected.outPoint - 0.5)) })} />
              </label>
              <label className="field">Out (s)
                <input type="number" min={selected.inPoint + 0.5} max={selected.duration} step={0.1} value={Number(selected.outPoint.toFixed(2))} onChange={(e) => updateMedia(selected.id, { outPoint: Math.min(selected.duration, Math.max(Number(e.target.value), selected.inPoint + 0.5)) })} />
              </label>
            </div>
          )}
          <button className="btn ghost" disabled={exporting} onClick={() => removeMedia(selected.id)}>Remove from bin</button>
        </div>
      )}
      <fieldset className="direct-set cuts-set" disabled={exporting} inert={exporting} aria-disabled={exporting}>
        <div className="group">
          <h4>Cuts</h4>
          <div className="chips">
            <button className="chip" aria-pressed={cuts.enabled} onClick={() => setCuts((c) => (c.enabled ? patchCuts(c, { enabled: false }) : patchCuts(c, { enabled: true, pool: usablePool(c, media).length ? c.pool : media.map((m) => m.id) })))}>Cut with clips</button>
          </div>
          {cuts.enabled && (
            <>
              <p className="kv">Use the corner toggle on a tile to add it to the pool, or add everything at once.</p>
              <div className="chips">
                <button className="btn ghost cuts-small" disabled={exporting} onClick={() => setCuts((c) => ({ ...c, pool: media.map((m) => m.id) }))}>Add all clips</button>
                <button className="btn ghost cuts-small" disabled={exporting || cuts.pool.length === 0} onClick={() => setCuts((c) => ({ ...c, pool: [] }))}>Clear pool</button>
              </div>
              <label className="cuts-row">
                <span>Cut every</span>
                <select value={cuts.every} onChange={(e) => setCuts((c) => patchCuts(c, { every: e.target.value as Cuts['every'] }))}>
                  {CUT_TRIGGERS.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                </select>
              </label>
              <RailSlider label="Minimum gap" value={cuts.minGap} min={0.2} max={4} step={0.1} format={(v) => `${v.toFixed(1)} s`} onChange={(v) => setCuts((c) => patchCuts(c, { minGap: v }))} />
              <div className="cuts-row cuts-stack">
                <span>Order</span>
                <div className="chips" style={{ alignItems: 'center' }}>
                  <div className="seg seg-tight" role="group" aria-label="Order">
                    {ORDERS.map((o) => <button key={o.id} aria-pressed={cuts.order === o.id} onClick={() => setCuts((c) => patchCuts(c, { order: o.id }))}>{o.label}</button>)}
                  </div>
                  {cuts.order === 'shuffle' && <button className="btn ghost cuts-small" onClick={() => setCuts(reshuffle)}>Re-shuffle</button>}
                </div>
              </div>
              <div className="cuts-row cuts-stack">
                <span>Playback</span>
                <div className="seg seg-tight" role="group" aria-label="Playback">
                  {PLAYBACKS.map((o) => <button key={o.id} aria-pressed={cuts.playback === o.id} onClick={() => setCuts((c) => patchCuts(c, { playback: o.id }))}>{o.label}</button>)}
                </div>
              </div>
              <p className="kv">Keep running: clips follow the song clock. Restart: each clip starts from its beginning at every cut.</p>
              {pool.length < 2 && <p className="kv"><span className="ovr">NOTE</span> Add at least two clips to the pool.</p>}
              {drum && !analysis && <p className="kv"><span className="ovr">NOTE</span> Run analysis (load a track) to cut on drum hits.</p>}
              {!drum && !markerTrigger && !project.tempo && <p className="kv"><span className="ovr">NOTE</span> Set a tempo to cut on the beat grid.</p>}
              {markerTrigger && cutMarkers === 0 && <p className="kv"><span className="ovr">NOTE</span> Add Cut markers on the Markers lane to cut on them.</p>}
              {summary && !noteShown && <p className="readout cuts-summary">{summary}</p>}
            </>
          )}
        </div>
      </fieldset>
      {hasVideo && (
        <fieldset className="direct-set cuts-set" disabled={exporting} inert={exporting} aria-disabled={exporting}>
          <div className="group">
            <h4>Direction</h4>
            <div className="chips">
              <button className="chip" aria-pressed={direction.enabled} onClick={() => setDirection({ enabled: !direction.enabled })}>Flip direction</button>
            </div>
            {direction.enabled && (
              <>
                <label className="cuts-row">
                  <span>Flip every</span>
                  <select value={direction.every} onChange={(e) => setDirection({ every: e.target.value as Direction['every'] })}>
                    {CUT_EVERY.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
                  </select>
                </label>
                <RailSlider label="Minimum gap" value={direction.minGap} min={0.2} max={4} step={0.1} format={(v) => `${v.toFixed(1)} s`} onChange={(v) => setDirection({ minGap: v })} />
                <p className="kv">Reversed sections of long videos may look steppy in the preview; the export is exact.</p>
                {flipDrum && !analysis && <p className="kv"><span className="ovr">NOTE</span> Run analysis (load a track) to flip on drum hits.</p>}
                {!flipDrum && !project.tempo && <p className="kv"><span className="ovr">NOTE</span> Set a tempo to flip on the beat grid.</p>}
                {flipSummary && <p className="readout cuts-summary">{flipSummary}</p>}
              </>
            )}
          </div>
        </fieldset>
      )}
    </div>
  );
}
