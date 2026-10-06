import { useRef, useState } from 'react';
import './panels.css';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';
import { ingestTrack } from '../../project/ingest';
import { fileFromDrop, pickAudio } from '../../project/pickers';
import { TempoPanel } from './TempoPanel';

export function AudioPanel() {
  const audio = useStore((s) => s.audio);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);
  const picking = useRef(false);

  async function load(file: File, handle?: FileSystemFileHandle) {
    setBusy(true);
    try {
      await ingestTrack(file, handle);
    } catch {
      // ingestTrack has already shown the notice
    } finally {
      setBusy(false);
    }
  }

  async function choose() {
    if (picking.current) return;
    picking.current = true;
    try {
      const picked = await pickAudio();
      if (picked === undefined) input.current?.click();
      else if (picked) void load(picked.file, picked.handle);
    } finally {
      picking.current = false;
    }
  }

  function drop(dt: DataTransfer) {
    const item = Array.from(dt.items).find((i) => i.kind === 'file');
    const fallback = dt.files[0];
    const pending = item ? fileFromDrop(item) : Promise.resolve(null);
    void pending.then((r) => {
      if (r) void load(r.file, r.handle);
      else if (fallback) void load(fallback);
    });
  }

  return (
    <div>
      <TempoPanel />
      <div className="group">
        <h4>Final mix</h4>
        <div
          className={`empty dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); drop(e.dataTransfer); }}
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
          <input ref={input} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
        </div>
      </div>
    </div>
  );
}
