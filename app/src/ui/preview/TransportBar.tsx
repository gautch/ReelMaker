import { useEffect, useState } from 'react';
import './preview.css';
import { transport } from '../../audio/transport';
import { frameState } from '../../engine/frameState';
import { cropTightness } from '../../media/crop';
import { clipWindow } from '../../model/clip';
import { previewSize } from '../../model/ratio';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';
import { jumpEnabled, jumpTarget, releasesFocus, runJump, type JumpKind, type JumpState } from './transportJump';

const JUMPS: JumpKind[] = ['section', 'prev', 'next'];
const JUMP_NAME: Record<JumpKind, string> = { section: 'Back to section start', prev: 'Previous marker', next: 'Next marker' };
const JUMP_TEXT: Record<JumpKind, string> = { section: 'Section start', prev: 'Previous marker', next: 'Next marker' };
const JUMP_NONE: Record<JumpKind, string> = { section: 'no section start', prev: 'no earlier marker in the clip', next: 'no later marker in the clip' };

export function TransportBar() {
  const audio = useStore((s) => s.audio);
  const exporting = useStore((s) => s.exporting);
  const markers = useStore((s) => s.project.markers);
  const clip = useStore((s) => s.project.clip);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState({ t: 0, cur: 0, total: 0 });
  const ratio = useStore((s) => s.ratio);
  const mediaId = useStore((s) => s.project.background.mediaId);
  const item = useStore((s) => s.media.find((m) => m.id === mediaId));

  /** Reads the transport into the readout (every 100 ms, and at once after a jump). Uses only getState and setters. */
  const refresh = () => {
    const { project, audio: a, ratio: r, analysis: an } = useStore.getState();
    setPlaying(transport.isPlaying);
    if (!a) return;
    const t = transport.time();
    const fs = frameState(t, project, r, a.duration, an);
    setNow({ t, cur: fs.clipT, total: fs.clipDur });
  };

  useEffect(() => {
    const id = setInterval(refresh, 100);
    return () => clearInterval(id);
  }, []);

  const size = previewSize(ratio);
  const tight = item ? cropTightness(item.width, item.height, size.width, size.height) < 0.4 : false;
  const js: JumpState = { project: { markers, clip, tempo }, analysis, audio, exporting };
  const clipStart = audio ? clipWindow({ clip, tempo }, audio.duration).start : 0;

  const jumpButton = (kind: JumpKind) => {
    const enabled = jumpEnabled(kind, js);
    const target = enabled ? jumpTarget(kind, js, now.t) : null;
    const title = !enabled ? JUMP_NAME[kind] : target ? `${JUMP_NAME[kind]} (${formatTime(target.t - clipStart)})` : `${JUMP_NAME[kind]}: ${JUMP_NONE[kind]}`;
    return (
      <button
        key={kind} className="btn ghost" aria-label={JUMP_NAME[kind]} title={title} disabled={!enabled}
        onClick={(e) => { runJump(kind, useStore.getState(), transport); refresh(); if (releasesFocus(e.detail)) e.currentTarget.blur(); }}
      >{JUMP_TEXT[kind]}</button>
    );
  };

  return (
    <div className="transport-bar">
      <button className="btn" disabled={!audio || exporting} onClick={() => (transport.isPlaying ? transport.pause() : void transport.play())}>{playing ? 'Pause' : 'Play'}</button>
      {JUMPS.map(jumpButton)}
      {tight && <span className="warn">Tight crop: drag the preview to reposition</span>}
      <span className="time">{formatTime(now.cur)} / {formatTime(now.total)}</span>
    </div>
  );
}
