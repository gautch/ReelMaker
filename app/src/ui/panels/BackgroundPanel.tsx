import { useMemo, useState } from 'react';
import './panels.css';
import { cropTightness } from '../../media/crop';
import { filesFromDataTransfer, importFiles } from '../../media/import';
import { preloadImage } from '../../media/sources';
import { previewSize } from '../../model/ratio';
import { useStore } from '../../state/store';
import { filterByTag, isOverridden, parseTags } from './helpers';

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
  const selectedId = project.background.mediaId;
  const [tag, setTag] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const selected = media.find((m) => m.id === selectedId) ?? null;
  const allTags = useMemo(() => Array.from(new Set(media.flatMap((m) => m.tags))).sort(), [media]);
  const activeTag = tag && allTags.includes(tag) ? tag : null;

  async function ingest(files: File[]) {
    const { items, rejected } = await importFiles(files);
    addMedia(items);
    if (items.length && !selectedId) select(items[0].id, items);
    if (rejected.length) setNotice(rejected.map((r) => `${r.name}: ${r.reason}`).join(' '), 'error');
  }
  function select(id: string, from = media) {
    const item = from.find((m) => m.id === id);
    if (item) preloadImage(item);
    update((p) => ({ ...p, background: { ...p.background, mediaId: id } }));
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
          <label className="btn" style={{ display: 'inline-block' }}>
            Choose files
            <input type="file" multiple accept="image/*,video/*" hidden onChange={(e) => { void ingest(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          </label>
        </div>
        {allTags.length > 0 && (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <button className="chip" aria-pressed={activeTag === null} onClick={() => setTag(null)}>All</button>
            {allTags.map((t) => <button key={t} className="chip" aria-pressed={activeTag === t} onClick={() => setTag(activeTag === t ? null : t)}>{t}</button>)}
          </div>
        )}
        <div className="bin">
          {filterByTag(media, activeTag).map((m) => (
            <button key={m.id} aria-pressed={m.id === selectedId} onClick={() => select(m.id)} title={m.name}><img src={m.thumb} alt={m.name} /></button>
          ))}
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
    </div>
  );
}
