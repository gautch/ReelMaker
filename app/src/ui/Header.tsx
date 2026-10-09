import { useStore } from '../state/store';
import { formatTime } from '../model/format';
import { ProjectBar } from './ProjectBar';
import { historyButton } from './historyLabels';

export function Header() {
  const audio = useStore((s) => s.audio);
  const history = useStore((s) => s.history);
  const exporting = useStore((s) => s.exporting);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const u = historyButton('undo', history), r = historyButton('redo', history);
  return (
    <header className="header">
      <h1>Reel Maker</h1>
      <ProjectBar />
      <div className="hist" role="group" aria-label="Undo and redo">
        <button className="hbtn" disabled={u.disabled || exporting} title={u.title} onClick={(e) => { undo(); e.currentTarget.blur(); }}>{u.text}</button>
        <button className="hbtn" disabled={r.disabled || exporting} title={r.title} onClick={(e) => { redo(); e.currentTarget.blur(); }}>{r.text}</button>
      </div>
      {audio && <span className="meta">{audio.fileName}{' \u00b7 '}{formatTime(audio.duration)}</span>}
      <span className={`status ${audio ? 'ok' : ''}`}><i />{audio ? 'Nominal' : 'Offline'}</span>
    </header>
  );
}
