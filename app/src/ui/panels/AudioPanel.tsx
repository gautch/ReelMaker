import { useRef, useState } from 'react';
import './panels.css';
import { formatTime } from '../../model/format';
import { STEM_IDS, STEM_LABELS, type StemId } from '../../model/stems';
import { useStore } from '../../state/store';
import { clearAllStems, ingestStem, ingestTrack, removeStem, stemStatusText } from '../../project/ingest';
import { fileFromDrop, pickAudio } from '../../project/pickers';
import { TempoPanel } from './TempoPanel';

type Load = (file: File, handle?: FileSystemFileHandle) => void;

/** Opens the audio picker, falling back to the hidden input when the File System Access picker is unavailable. */
function useChooser(load: Load) {
  const input = useRef<HTMLInputElement>(null);
  const picking = useRef(false);
  async function choose() {
    if (picking.current) return;
    picking.current = true;
    try {
      const picked = await pickAudio();
      if (picked === undefined) input.current?.click();
      else if (picked) load(picked.file, picked.handle);
    } finally {
      picking.current = false;
    }
  }
  return { input, choose };
}

/** Loads the first file of a drop, with its handle where the browser offers one. */
function dropFile(dt: DataTransfer, load: Load) {
  const item = Array.from(dt.items).find((i) => i.kind === 'file');
  const fallback = dt.files[0];
  const pending = item ? fileFromDrop(item) : Promise.resolve(null);
  void pending.then((r) => {
    if (r) load(r.file, r.handle);
    else if (fallback) load(fallback);
  });
}

function StemRow({ id, disabled }: { id: StemId; disabled: boolean }) {
  const stem = useStore((s) => s.stems[id]);
  const mixDuration = useStore((s) => s.audio?.duration ?? null);
  const [busy, setBusy] = useState(false);
  const [over, setOver] = useState(false);
  const load: Load = (file, handle) => {
    setBusy(true);
    void ingestStem(id, file, handle).finally(() => setBusy(false));
  };
  const { input, choose } = useChooser(load);
  const status = stemStatusText(id, mixDuration, stem);
  const label = STEM_LABELS[id];
  const off = disabled || busy;
  return (
    <div
      className={`stem-row ${over ? 'over' : ''}`}
      // Always take the drop (a file dropped on a disabled row must not navigate away from the app).
      onDragOver={(e) => { e.preventDefault(); if (!off) setOver(true); }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => { e.preventDefault(); setOver(false); if (!off) dropFile(e.dataTransfer, load); }}
    >
      <div className="stem-head">
        <span className="stem-label">{label}</span>
        <button className="btn ghost stem-btn" disabled={off} aria-label={`${stem ? 'Replace' : 'Choose'} ${label} stem`} onClick={() => void choose()}>{busy ? 'Reading\u2026' : stem ? 'Replace' : 'Choose'}</button>
        {stem && <button className="btn ghost stem-btn" disabled={off} aria-label={`Remove ${label} stem`} onClick={() => removeStem(id)}>Remove</button>}
      </div>
      <p className={`kv stem-status ${status.warning ? 'warn' : ''}`} aria-live="polite">{status.text}</p>
      <input ref={input} type="file" accept="audio/*" hidden aria-label={`${label} stem file`} onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ''; }} />
    </div>
  );
}

export function AudioPanel() {
  const audio = useStore((s) => s.audio);
  const exporting = useStore((s) => s.exporting);
  const anyStem = useStore((s) => Object.keys(s.stems).length > 0);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  const load: Load = (file, handle) => {
    setBusy(true);
    ingestTrack(file, handle)
      .catch(() => { /* ingestTrack has already shown the notice */ })
      .finally(() => setBusy(false));
  };
  const { input, choose } = useChooser(load);

  return (
    <div>
      <TempoPanel />
      <div className="group">
        <h4>Final mix</h4>
        <div
          className={`empty dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); dropFile(e.dataTransfer, load); }}
        >
          {audio ? (
            <>
              <h3>{audio.fileName}</h3>
              <p className="kv">{formatTime(audio.duration)}{' \u00b7 '}{Math.round(audio.sampleRate / 1000)} kHz</p>
            </>
          ) : (
            <>
              <h3>No audio loaded</h3>
              <p>Drop your final mix here. It stays on this machine.</p>
            </>
          )}
          <button className="btn" disabled={busy} onClick={() => void choose()}>{busy ? 'Reading\u2026' : audio ? 'Replace audio' : 'Choose audio file'}</button>
          <input ref={input} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) load(f); e.target.value = ''; }} />
        </div>
      </div>
      <div className="group">
        <h4>Stems</h4>
        <p className="kv stem-note">Optional. Separate drums, bass, vocals and other tracks of the same mix sharpen the tempo and drive reactions.</p>
        {STEM_IDS.map((id) => <StemRow key={id} id={id} disabled={exporting} />)}
        {anyStem && (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <button className="btn ghost" disabled={exporting} onClick={clearAllStems}>Clear stems</button>
          </div>
        )}
      </div>
    </div>
  );
}
