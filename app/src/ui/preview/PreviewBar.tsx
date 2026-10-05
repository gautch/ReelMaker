import './preview.css';
import { availableLengths, clipWindow } from '../../model/clip';
import { barLength } from '../../analysis/tempoMath';
import { formatTime } from '../../model/format';
import type { ClipLength } from '../../model/types';
import { useStore } from '../../state/store';

export function PreviewBar() {
  const ratio = useStore((s) => s.ratio);
  const setRatio = useStore((s) => s.setRatio);
  const clip = useStore((s) => s.project.clip);
  const project = useStore((s) => s.project);
  const audio = useStore((s) => s.audio);
  const updateProject = useStore((s) => s.updateProject);
  const setTab = useStore((s) => s.setTab);
  const lengths = audio ? availableLengths(audio.duration) : [];
  const w = audio ? clipWindow(project, audio.duration) : { start: 0, duration: 0 };

  const setLength = (length: ClipLength) => {
    if (!audio) return;
    updateProject((p) => ({ ...p, clip: { length, start: clipWindow({ clip: { length, start: p.clip.start }, tempo: p.tempo }, audio.duration).start } }));
  };

  return (
    <div className="preview-bar">
      <div className="seg" role="group" aria-label="Aspect ratio">
        {(['9:16', '16:9'] as const).map((r) => <button key={r} aria-pressed={ratio === r} onClick={() => setRatio(r)}>{r}</button>)}
      </div>
      <div className="seg" role="group" aria-label="Clip length">
        {lengths.map((l) => <button key={l} aria-pressed={clip.length === l} onClick={() => setLength(l)}>{l === 'full' ? 'Full' : `${l}s`}</button>)}
      </div>
      {audio && lengths.length < 4 && <span className="info">Track is {formatTime(audio.duration)}; longer clips hidden.</span>}
      {audio && <span className="info">CLIP {formatTime(w.start)}{' \u2192 '}{formatTime(w.start + w.duration)}{project.tempo && clip.length !== 'full' ? ` \u00b7 ${Math.round(w.duration / barLength(project.tempo.bpm))} bars` : ''}</span>}
      <button className="btn outlined grow" onClick={() => setTab('export')}>Export</button>
    </div>
  );
}
