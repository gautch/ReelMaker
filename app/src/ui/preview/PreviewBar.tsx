import './preview.css';
import { availableLengths, clipDuration, snapClipStart } from '../../model/clip';
import { formatTime } from '../../model/format';
import type { ClipLength } from '../../model/types';
import { useStore } from '../../state/store';

export function PreviewBar() {
  const ratio = useStore((s) => s.ratio);
  const setRatio = useStore((s) => s.setRatio);
  const clip = useStore((s) => s.project.clip);
  const audio = useStore((s) => s.audio);
  const updateProject = useStore((s) => s.updateProject);
  const setTab = useStore((s) => s.setTab);
  const lengths = audio ? availableLengths(audio.duration) : [];
  const dur = audio ? clipDuration(clip.length, audio.duration) : 0;
  const start = audio && clip.length !== 'full' ? clip.start : 0;

  const setLength = (length: ClipLength) => {
    if (!audio) return;
    updateProject((p) => ({ ...p, clip: { length, start: snapClipStart(p.clip.start, clipDuration(length, audio.duration), audio.duration) } }));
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
      {audio && <span className="info">CLIP {formatTime(start)} → {formatTime(start + dur)}</span>}
      <button className="btn outlined grow" onClick={() => setTab('export')}>Export</button>
    </div>
  );
}
