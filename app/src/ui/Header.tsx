import { useStore } from '../state/store';
import { formatTime } from '../model/format';
import { ProjectBar } from './ProjectBar';

export function Header() {
  const audio = useStore((s) => s.audio);
  return (
    <header className="header">
      <h1>Reel Maker</h1>
      <ProjectBar />
      {audio && <span className="meta">{audio.fileName}{' \u00b7 '}{formatTime(audio.duration)}</span>}
      <span className={`status ${audio ? 'ok' : ''}`}><i />{audio ? 'Nominal' : 'Offline'}</span>
    </header>
  );
}
