import { useEffect, useRef } from 'react';
import { transport } from '../../audio/transport';
import { retimeLine, type LyricLine } from '../../model/lyrics';
import { newGestureKey, onGestureInterrupt } from '../../state/history';
import { useStore } from '../../state/store';
import { LaneCanvas } from './LaneCanvas';
import { LYRICS_LANE_H, dragPatch, hitBlock, laneBlocks, type LyricPart } from './lyricsLane';
import { xToTime, type Viewport } from './viewport';

const DRAG_PX = 4;
const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

interface Drag { id: string; part: LyricPart; grabT: number; orig: LyricLine; x0: number; moved: boolean; key: string; apart: boolean }

export function LyricsLane({ width, vp }: { width: number; vp: Viewport }) {
  const lines = useStore((s) => s.project.lyrics.lines);
  const exporting = useStore((s) => s.exporting);
  const updateProject = useStore((s) => s.updateProject);
  const base = useStore((s) => s.project.lyrics.style.intensity);
  const intensity = useStore((s) => s.project.lyrics.intensity);
  const markers = useStore((s) => s.project.markers);
  const drag = useRef<Drag | null>(null);

  // An undo during a drag ends the drag first (the store calls this before it undoes).
  useEffect(() => onGestureInterrupt(() => { drag.current = null; }), []);

  const draw = (c: CanvasRenderingContext2D, w: number, h: number) => {
    c.font = `400 12px ${cssVar('--font-body') || 'sans-serif'}`;
    c.textBaseline = 'middle';
    for (const b of laneBlocks(lines, vp, width, { base, data: intensity, markers })) {
      const x0 = Math.max(0, b.x0), x1 = Math.min(w, b.x1);
      c.fillStyle = cssVar('--color-blue') || '#2f5bff';
      c.fillRect(x0, 4, Math.max(1, x1 - x0), h - 8);
      c.strokeStyle = cssVar('--color-black') || '#000';
      c.lineWidth = 1;
      c.strokeRect(x0 + 0.5, 4.5, Math.max(1, x1 - x0 - 1), h - 9);
      c.save();
      c.beginPath(); c.rect(x0 + 2, 4, Math.max(0, x1 - x0 - 4), h - 8); c.clip();
      c.fillStyle = cssVar('--color-white') || '#fff';
      c.fillText(b.text, x0 + 6, h / 2 - 3);
      c.restore();
      // the intensity the line is drawn at: a bar along the bottom of the block, taller is stronger
      c.fillStyle = cssVar('--color-white') || '#fff';
      c.globalAlpha = 0.9;
      c.fillRect(x0 + 1, h - 5 - b.intensity * 10, Math.max(1, x1 - x0 - 2), 2 + b.intensity * 10);
      c.globalAlpha = 1;
    }
  };

  const local = (e: React.PointerEvent<HTMLDivElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left;

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exporting || e.button !== 0) return;
    const x = local(e);
    const hit = hitBlock(laneBlocks(lines, vp, width), x);
    const orig = hit && lines.find((l) => l.id === hit.id);
    if (!hit || !orig) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: hit.id, part: hit.part, grabT: xToTime(x, vp, width), orig, x0: x, moved: false, key: newGestureKey(), apart: e.altKey };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const x = local(e);
    if (!d.moved && Math.abs(x - d.x0) < DRAG_PX) return;
    d.moved = true;
    const { mode, patch } = dragPatch(d.part, d.grabT, xToTime(x, vp, width), d.orig);
    updateProject((p) => {
      const next = retimeLine(p.lyrics.lines, d.id, patch, mode, d.apart);
      return next === p.lyrics.lines ? p : { ...p, lyrics: { ...p.lyrics, lines: next } };
    }, { label: 'Retimed lyric', key: d.key });
  };

  const onUp = () => {
    const d = drag.current;
    drag.current = null;
    if (d && !d.moved) transport.seek(d.orig.start); // a click, not a drag: jump to the line
  };

  return (
    <>
      <div className="tl-lab">LYRICS</div>
      <div
        className="tl-lane tl-lane-lyrics" title="Drag to retime. Hold Alt to pull a line away from its neighbour and leave a gap." style={{ cursor: exporting ? 'default' : 'pointer' }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      >
        <LaneCanvas width={width} height={LYRICS_LANE_H} draw={draw} deps={[lines, vp, base, intensity, markers]} />
      </div>
    </>
  );
}
