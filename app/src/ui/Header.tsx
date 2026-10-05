import { useStore } from '../state/store';
import { formatTime } from '../model/format';

export function Header() {
  const audio = useStore((s) => s.audio);
  return (
    <header className="header">
      <h1>Reel Maker</h1>
      {audio && <span className="meta">{audio.fileName}{' \u00b7 '}{formatTime(audio.duration)}</span>}
      <span className={`status ${audio ? 'ok' : ''}`}><i />{audio ? 'Nominal' : 'Offline'}</span>
    </header>
  );
}
