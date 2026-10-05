import { useRef, useState } from 'react';
import './panels.css';
import { decodeAudioFile } from '../../audio/decode';
import { transport } from '../../audio/transport';
import { availableLengths, snapClipStart, clipDuration } from '../../model/clip';
import { formatTime } from '../../model/format';
import { defaultProject } from '../../model/types';
import { useStore, type AudioState } from '../../state/store';
import { runAnalysis, cancelAnalysis } from '../../analysis/controller';
import { TempoPanel } from './TempoPanel';

export function AudioPanel() {
  const audio = useStore((s) => s.audio);
  const setAudio = useStore((s) => s.setAudio);
  const setNotice = useStore((s) => s.setNotice);
  const updateProject = useStore((s) => s.updateProject);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setBusy(true);
    try {
      transport.pause();
      const { buffer, peaks } = await decodeAudioFile(file, transport.ctx);
      transport.load(buffer);
      const state: AudioState = { fileName: file.name, duration: buffer.duration, sampleRate: buffer.sampleRate, peaks, buffer };
      const prevName = useStore.getState().audio?.fileName;
      cancelAnalysis();
      useStore.getState().beginNewTrack();
      setAudio(state);
      const titleOf = (n: string) => n.replace(/\.[^.]+$/, '');
      const title = titleOf(file.name);
      // follow the file name unless the user has typed their own title
      const autoTitles = [defaultProject.text.title, ...(prevName ? [titleOf(prevName)] : [])];
      updateProject((p) => {
        const lengths = availableLengths(buffer.duration);
        const length = lengths.includes(p.clip.length) ? p.clip.length : lengths[lengths.length - 2] ?? 'full';
        const start = snapClipStart(p.clip.start, clipDuration(length, buffer.duration), buffer.duration);
        return {
          ...p, clip: { start, length },
          text: autoTitles.includes(p.text.title) ? { ...p.text, title } : p.text,
        };
      });
      runAnalysis(state);
      setNotice(null);
    } catch {
      setNotice(`Couldn't read "${file.name}". Try a WAV, MP3, M4A or FLAC file.`, 'error');
    } finally {
      setBusy(false);
    }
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
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void load(f); }}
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
          <button className="btn" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading\u2026' : audio ? 'Replace audio' : 'Choose audio file'}</button>
          <input ref={input} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
        </div>
      </div>
    </div>
  );
}
