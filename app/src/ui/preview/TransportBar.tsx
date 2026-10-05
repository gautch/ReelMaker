import { useEffect, useState } from 'react';
import './preview.css';
import { transport } from '../../audio/transport';
import { frameState } from '../../engine/frameState';
import { cropTightness } from '../../media/crop';
import { previewSize } from '../../model/ratio';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';

export function TransportBar() {
  const audio = useStore((s) => s.audio);
  const exporting = useStore((s) => s.exporting);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState({ cur: 0, total: 0 });
  const ratio = useStore((s) => s.ratio);
  const mediaId = useStore((s) => s.project.background.mediaId);
  const item = useStore((s) => s.media.find((m) => m.id === mediaId));

  useEffect(() => {
    const id = setInterval(() => {
      const { project, audio: a, ratio: r, analysis } = useStore.getState();
      setPlaying(transport.isPlaying);
      if (!a) return;
      const fs = frameState(transport.time(), project, r, a.duration, analysis);
      setNow({ cur: fs.clipT, total: fs.clipDur });
    }, 100);
    return () => clearInterval(id);
  }, []);

  const size = previewSize(ratio);
  const tight = item ? cropTightness(item.width, item.height, size.width, size.height) < 0.4 : false;

  return (
    <div className="transport-bar">
      <button className="btn" disabled={!audio || exporting} onClick={() => (transport.isPlaying ? transport.pause() : void transport.play())}>{playing ? 'Pause' : 'Play'}</button>
      {tight && <span className="warn">Tight crop: drag the preview to reposition</span>}
      <span className="time">{formatTime(now.cur)} / {formatTime(now.total)}</span>
    </div>
  );
}
