import { useEffect, useState } from 'react';
import './panels.css';
import { transport } from '../../audio/transport';
import { defaultFileNames, estimateRemainingSec, overallFraction, sanitizeFileNames } from '../../export/plan';
import { exportProject } from '../../export/exportProject';
import { formatExportCancelled, formatExportDone, formatExportProgress, withDecodeReport } from '../../export/progress';
import { acquireWakeLock, shouldWarnKeepAwake, WARN_WHEN_HIDDEN, type WakeLockHandle } from '../../export/wakeLock';
import { barLength } from '../../analysis/tempoMath';
import { videoDecodeFromSearch } from '../../media/exportDecode';
import { formatDecodeReport } from '../../media/fastDecode';
import { clipWindow } from '../../model/clip';
import { formatTime } from '../../model/format';
import type { Ratio } from '../../model/types';
import { useStore } from '../../state/store';
import { exportWarning } from '../../support/browserCheck';
import { SegBar } from '../controls/SegBar';

// Shell mounts only the active tab, so the lock handle outlives any one panel instance.
let activeLock: WakeLockHandle | null = null;

export function ExportPanel() {
  const warning = exportWarning(navigator.userAgent);
  return (
    <>
      {warning && <div className="group"><p role="note">{warning}</p></div>}
      <ExportBody />
    </>
  );
}

function ExportBody() {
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
  const decodeLine = useStore((s) => s.exportDecodeLine);
  const setDecodeLine = useStore((s) => s.setExportDecodeLine);
  const [ratios, setRatios] = useState<Ratio[]>(['9:16']);
  const [fps, setFps] = useState<30 | 60>(30);
  const [fade, setFade] = useState(true);
  const [lockHeld, setLockHeld] = useState(() => activeLock?.held ?? false);
  const [acquiring, setAcquiring] = useState(false);
  const dur = audio ? clipWindow(project, audio.duration).duration : 0;

  // Keep the live wake-lock state in view while exporting (the browser can drop it when the tab is hidden).
  useEffect(() => {
    if (!busy) { setLockHeld(false); return; }
    setLockHeld(activeLock?.held ?? false);
    const id = window.setInterval(() => setLockHeld(activeLock?.held ?? false), 1000);
    return () => window.clearInterval(id);
  }, [busy]);

  // One-time notice if the tab is hidden during a long export (off unless the soak test shows it matters).
  useEffect(() => {
    if (!WARN_WHEN_HIDDEN || !busy || dur <= 90) return;
    let warned = false;
    const onVis = () => {
      if (!warned && document.visibilityState === 'hidden') {
        warned = true;
        setNotice('The tab is hidden, so this render may slow down. Bring it back to the front to speed it up.', 'warning');
      }
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [busy, dur, setNotice]);

  if (!audio) {
    return <div className="group"><div className="empty"><h3>Nothing to export</h3><p>Load your final mix first.</p></div></div>;
  }

  const defaults = defaultFileNames(project, ['9:16', '16:9']);
  const nameFor = (r: Ratio) => names[r] ?? defaults[r];
  const toggle = (r: Ratio) => setRatios((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r].sort((a) => (a === '9:16' ? -1 : 1))));

  async function start() {
    let dir: FileSystemDirectoryHandle;
    // Never fail silently here: a refused write permission also rejects, and looks like a dead button.
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch (err) {
      const e = err as DOMException;
      // AbortError is both a plain Cancel and a browser refusing the folder (seen in Opera, with file editing allowed).
      setNotice(e.name === 'AbortError'
        ? 'Nothing was exported: no folder was opened. If you did pick one, your browser refused it. Chrome and Edge work.'
        : `Nothing was exported: the folder could not be opened (${e.name}: ${e.message}).`, 'warning');
      return;
    }
    // Read fresh state: a tempo may have landed while the folder picker was open.
    const { project, audio, media } = useStore.getState();
    if (!audio) return;
    const names = useStore.getState().exportNames;
    const defaults = defaultFileNames(project, ['9:16', '16:9']);
    const controller = new AbortController();
    setAbort(controller);
    transport.pause(); setExporting(true); setNotice(null); setDecodeLine(null);
    setAcquiring(true); // hides the keep-awake warning until the lock result is known
    const lock = await acquireWakeLock().catch(() => null);
    activeLock = lock;
    setLockHeld(lock?.held ?? false);
    setAcquiring(false);
    const t0 = performance.now();
    const finished: string[] = [];
    try {
      const written = await exportProject({
        project, audio, media, ratios, fps, fadeOutSec: fade ? 0.5 : 0, dir,
        fileNames: sanitizeFileNames(names, ratios, defaults), signal: controller.signal,
        videoDecode: videoDecodeFromSearch(window.location.search),
        onDecodeReport: (clips) => setDecodeLine(formatDecodeReport(clips)),
        onFileWritten: (name) => { finished.push(name); },
        onProgress: ({ ratioIndex, ratio, fraction, frame, total, bytes }) => {
          const overall = overallFraction(ratioIndex, ratios.length, fraction);
          const elapsedMs = performance.now() - t0;
          const remaining = estimateRemainingSec(elapsedMs, overall);
          setProgress({ overall, label: formatExportProgress({ ratio, shapeIndex: ratioIndex, shapeCount: ratios.length, frame, total, elapsedSec: elapsedMs / 1000, remainingSec: remaining, bytes }), remaining });
        },
      });
      const clipSec = clipWindow(project, audio.duration).duration;
      setNotice(withDecodeReport(formatExportDone({ names: written, clipSec, elapsedSec: (performance.now() - t0) / 1000, shapes: ratios.length }), useStore.getState().exportDecodeLine), 'success');
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') setNotice(`Export failed: ${(err as Error).message}`, 'error');
      else setNotice(formatExportCancelled(finished), 'warning');
    } finally {
      activeLock = null;
      setAcquiring(false);
      setExporting(false); setProgress(null); setAbort(null); setDecodeLine(null);
      void lock?.release().catch(() => {});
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
            <p className="kv">{progress.label}</p>
            {decodeLine && <p className="kv">{decodeLine}</p>}
          </div>
        )}
        {busy
          ? <button className="btn ghost" onClick={() => exportAbort?.abort()}>Cancel</button>
          : <button className="btn" disabled={ratios.length === 0 || busy || analyzing} onClick={() => void start()}>Export</button>}
        {(busy ? !acquiring && shouldWarnKeepAwake(dur, lockHeld) : (typeof navigator !== 'undefined' && typeof navigator.wakeLock === 'undefined' && shouldWarnKeepAwake(dur, false))) && (
          <p className="kv">Keep this tab visible and your computer awake during a full-song render.</p>
        )}
        {analyzing && !busy && <p className="kv">Analysis is still running; export is available when it finishes.</p>}
      </div>
    </div>
  );
}
