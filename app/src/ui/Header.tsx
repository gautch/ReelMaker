import { version } from '../../package.json';
import { useStore } from '../state/store';
import { formatTime } from '../model/format';
import { ProjectBar } from './ProjectBar';
import { historyButton } from './historyLabels';
import { HELP_BUTTON_ID, HELP_DRAWER_ID } from './helpFocus';
import { releasesFocus } from './preview/transportJump';

export function Header() {
  const audio = useStore((s) => s.audio);
  const history = useStore((s) => s.history);
  const exporting = useStore((s) => s.exporting);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const helpOpen = useStore((s) => s.helpOpen);
  const toggleHelp = useStore((s) => s.toggleHelp);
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
      <span className="meta">v{version}</span>
      <button
        id={HELP_BUTTON_ID} className="hbtn" title="Help (?)" aria-expanded={helpOpen} aria-controls={helpOpen ? HELP_DRAWER_ID : undefined}
        onClick={(e) => { const pointer = releasesFocus(e.detail); toggleHelp({ returnFocus: !pointer }); if (pointer) e.currentTarget.blur(); }}
      >Help</button>
    </header>
  );
}
