import { useRef, useState } from 'react';
import './panels.css';
import { transport } from '../../audio/transport';
import { defaultFileNames, estimateRemainingSec, overallFraction } from '../../export/plan';
import { exportProject } from '../../export/exportProject';
import { clipDuration } from '../../model/clip';
import { formatTime } from '../../model/format';
import type { Ratio } from '../../model/types';
import { useStore } from '../../state/store';
import { SegBar } from '../controls/SegBar';

export function ExportPanel() {
  const project = useStore((s) => s.project);
  const audio = useStore((s) => s.audio);
  const media = useStore((s) => s.media);
  const setNotice = useStore((s) => s.setNotice);
  const setExporting = useStore((s) => s.setExporting);
  const [ratios, setRatios] = useState<Ratio[]>(['9:16']);
  const [fps, setFps] = useState<30 | 60>(30);
  const [fade, setFade] = useState(true);
  const [names, setNames] = useState<Partial<Record<Ratio, string>>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ overall: number; label: string; remaining: number | null } | null>(null);
  const abort = useRef<AbortController | null>(null);

  if (!audio) {
    return <div className="group"><div className="empty"><h3>Nothing to export</h3><p>Load your final mix first.</p></div></div>;
  }

  const defaults = defaultFileNames(project, ['9:16', '16:9']);
  const nameFor = (r: Ratio) => names[r] ?? defaults[r];
  const dur = clipDuration(project.clip.length, audio.duration);
  const toggle = (r: Ratio) => setRatios((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r].sort((a) => (a === '9:16' ? -1 : 1))));

  async function start() {
    let dir: FileSystemDirectoryHandle;
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch { return; } // user cancelled the picker
    const controller = new AbortController();
    abort.current = controller;
    transport.pause(); setExporting(true);
    setBusy(true); setNotice(null);
    const t0 = performance.now();
    try {
      const written = await exportProject({
        project, audio: audio!, media, ratios, fps, fadeOutSec: fade ? 0.5 : 0, dir,
        fileNames: { '9:16': nameFor('9:16'), '16:9': nameFor('16:9') }, signal: controller.signal,
        onProgress: ({ ratioIndex, ratio, fraction }) => {
          const overall = overallFraction(ratioIndex, ratios.length, fraction);
          setProgress({ overall, label: `${ratio} · ${Math.round(fraction * 100)}%`, remaining: estimateRemainingSec(performance.now() - t0, overall) });
        },
      });
      setNotice(`Exported ${written.join(', ')} to the folder you chose.`);
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') setNotice(`Export failed: ${(err as Error).message}`);
      else setNotice('Export cancelled. No file was kept.');
    } finally {
      setExporting(false); setBusy(false); setProgress(null); abort.current = null;
    }
  }

  return (
    <div>
      <div className="group">
        <h4>Clip</h4>
        <p className="kv">{project.clip.length === 'full' ? 'Full song' : `${project.clip.length}s`} · {formatTime(dur)}. Change the length above the preview.</p>
      </div>
      <div className="group">
        <h4>Shapes</h4>
        <div className="chips">
          {(['9:16', '16:9'] as Ratio[]).map((r) => <button key={r} className="chip" aria-pressed={ratios.includes(r)} onClick={() => toggle(r)}>{r}</button>)}
        </div>
        {ratios.map((r) => (
          <label className="field" key={r} style={{ marginTop: 'var(--space-3)' }}>File name {r}
            <input type="text" value={nameFor(r)} onChange={(e) => setNames((n) => ({ ...n, [r]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div className="group">
        <h4>Quality</h4>
        <div className="chips">
          <button className="chip" aria-pressed={fps === 30} onClick={() => setFps(30)}>30 fps</button>
          <button className="chip" aria-pressed={fps === 60} onClick={() => setFps(60)}>60 fps</button>
          <button className="chip" aria-pressed={fade} onClick={() => setFade(!fade)}>Fade out</button>
        </div>
      </div>
      <div className="group">
        {progress && (
          <div style={{ marginBottom: 'var(--space-3)' }}>
            <SegBar value={progress.overall} label="Export progress" />
            <p className="kv">{progress.label}{progress.remaining !== null ? ` · about ${formatTime(progress.remaining)} left` : ''}</p>
          </div>
        )}
        {busy
          ? <button className="btn ghost" onClick={() => abort.current?.abort()}>Cancel</button>
          : <button className="btn" disabled={ratios.length === 0} onClick={() => void start()}>Export</button>}
      </div>
    </div>
  );
}
