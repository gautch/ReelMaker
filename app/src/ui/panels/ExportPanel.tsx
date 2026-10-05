import { useState } from 'react';
import './panels.css';
import { transport } from '../../audio/transport';
import { defaultFileNames, estimateRemainingSec, overallFraction, sanitizeFileNames } from '../../export/plan';
import { exportProject } from '../../export/exportProject';
import { barLength } from '../../analysis/tempoMath';
import { clipWindow } from '../../model/clip';
import { formatTime } from '../../model/format';
import type { Ratio } from '../../model/types';
import { useStore } from '../../state/store';
import { SegBar } from '../controls/SegBar';

export function ExportPanel() {
  const project = useStore((s) => s.project);
  const audio = useStore((s) => s.audio);
  const setNotice = useStore((s) => s.setNotice);
  const setExporting = useStore((s) => s.setExporting);
  const busy = useStore((s) => s.exporting);
  const analyzing = useStore((s) => s.analysisStatus.state) === 'running';
  const progress = useStore((s) => s.exportProgress);
  const setProgress = useStore((s) => s.setExportProgress);
  const exportAbort = useStore((s) => s.exportAbort);
  const setAbort = useStore((s) => s.setExportAbort);
  const names = useStore((s) => s.exportNames);
  const setNames = useStore((s) => s.setExportNames);
  const [ratios, setRatios] = useState<Ratio[]>(['9:16']);
  const [fps, setFps] = useState<30 | 60>(30);
  const [fade, setFade] = useState(true);

  if (!audio) {
    return <div className="group"><div className="empty"><h3>Nothing to export</h3><p>Load your final mix first.</p></div></div>;
  }

  const defaults = defaultFileNames(project, ['9:16', '16:9']);
  const nameFor = (r: Ratio) => names[r] ?? defaults[r];
  const dur = clipWindow(project, audio.duration).duration;
  const toggle = (r: Ratio) => setRatios((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r].sort((a) => (a === '9:16' ? -1 : 1))));

  async function start() {
    let dir: FileSystemDirectoryHandle;
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch { return; } // user cancelled the picker
    // Read fresh state: a tempo may have landed while the folder picker was open.
    const { project, audio, media } = useStore.getState();
    if (!audio) return;
    const names = useStore.getState().exportNames;
    const defaults = defaultFileNames(project, ['9:16', '16:9']);
    const controller = new AbortController();
    setAbort(controller);
    transport.pause(); setExporting(true); setNotice(null);
    const t0 = performance.now();
    try {
      const written = await exportProject({
        project, audio, media, ratios, fps, fadeOutSec: fade ? 0.5 : 0, dir,
        fileNames: sanitizeFileNames(names, ratios, defaults), signal: controller.signal,
        onProgress: ({ ratioIndex, ratio, fraction }) => {
          const overall = overallFraction(ratioIndex, ratios.length, fraction);
          setProgress({ overall, label: `${ratio} \u00b7 ${Math.round(fraction * 100)}%`, remaining: estimateRemainingSec(performance.now() - t0, overall) });
        },
      });
      setNotice(`Exported ${written.join(', ')} to the folder you chose.`, 'success');
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') setNotice(`Export failed: ${(err as Error).message}`, 'error');
      else setNotice('Export cancelled. No file was kept.', 'warning');
    } finally {
      setExporting(false); setProgress(null); setAbort(null);
    }
  }

  return (
    <div>
      <div className="group">
        <h4>Clip</h4>
        <p className="kv">{project.clip.length === 'full' ? 'Full song' : `${project.clip.length}s`}{' \u00b7 '}{formatTime(dur)}{project.tempo && project.clip.length !== 'full' ? ` \u00b7 ${Math.round(dur / barLength(project.tempo.bpm))} bars` : ''}. Change the length above the preview.</p>
      </div>
      <div className="group">
        <h4>Shapes</h4>
        <div className="chips">
          {(['9:16', '16:9'] as Ratio[]).map((r) => <button key={r} className="chip" aria-pressed={ratios.includes(r)} onClick={() => toggle(r)}>{r}</button>)}
        </div>
        {ratios.map((r) => (
          <label className="field" key={r} style={{ marginTop: 'var(--space-3)' }}>File name {r}
            <input type="text" value={nameFor(r)} onChange={(e) => setNames({ ...names, [r]: e.target.value })} />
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
            <p className="kv">{progress.label}{progress.remaining !== null ? ` \u00b7 about ${formatTime(progress.remaining)} left` : ''}</p>
          </div>
        )}
        {busy
          ? <button className="btn ghost" onClick={() => exportAbort?.abort()}>Cancel</button>
          : <button className="btn" disabled={ratios.length === 0 || busy || analyzing} onClick={() => void start()}>Export</button>}
        {analyzing && !busy && <p className="kv">Analysis is still running; export is available when it finishes.</p>}
      </div>
    </div>
  );
}
