import { useEffect, useRef, useState } from 'react';
import type { IntensityCurve } from '../../model/lyrics';
import { newGestureKey, onGestureInterrupt } from '../../state/history';
import { useStore } from '../../state/store';
import { useProjectFlow } from '../projectActions';
import { runLyricsDrag } from '../panels/lyricsActions';
import { isTextEntry } from '../shortcuts';
import {
  addIntensityRange, moveIntensityRange, removeIntensityRange, resizeIntensityRange, setFromDrops, setIntensityRangeSpan, updateIntensityRange,
} from './intensityActions';
import { DRAW_MIN_PX, INTENSITY_LANE_H, baseY, moveSnap, rangeHit, rangeShapes, snapTime } from './intensityLane';
import { LaneCanvas } from './LaneCanvas';
import { claimSelection, intensityKeyAction, selectionOwner } from './selectionOwner';
import { xToTime, type Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const CURVE_LABELS: Record<IntensityCurve, string> = { linear: 'Linear', 'ease-in': 'Ease in', 'ease-out': 'Ease out', 's-curve': 'S-curve', hard: 'Hard edge' };

type Drag =
  | { mode: 'move'; id: string; grabT: number; start: number; length: number; x0: number; moved: boolean; key: string }
  | { mode: 'resize'; id: string; edge: 'start' | 'end'; x0: number; moved: boolean; key: string }
  | { mode: 'draw'; t0: number; x0: number; moved: boolean; key: string; id: string | null };

export function IntensityTrack({ width, vp, duration }: { width: number; vp: Viewport; duration: number }) {
  const ranges = useStore((s) => s.project.lyrics.intensity.ranges);
  const fromDrops = useStore((s) => s.project.lyrics.intensity.fromDrops);
  const base = useStore((s) => s.project.lyrics.style.intensity);
  const lines = useStore((s) => s.project.lyrics.lines);
  const exporting = useStore((s) => s.exporting);
  const updateProject = useStore((s) => s.updateProject);
  const [selected, setSelected] = useState<string | null>(null);
  const drag = useRef<Drag | null>(null);
  const sel = ranges.find((r) => r.id === selected) ?? null;

  // An undo during a drag ends the drag first (the store calls this before it undoes).
  useEffect(() => onGestureInterrupt(() => { drag.current = null; }), []);
  useEffect(() => { if (selected && !ranges.some((r) => r.id === selected)) setSelected(null); }, [ranges, selected]);
  // Nothing selected here: give the keys back to the markers.
  useEffect(() => { if (selected === null && selectionOwner() === 'range') claimSelection(null); }, [selected]);

  const remove = (id: string) => { updateProject((p) => removeIntensityRange(p, id), { label: 'Deleted range', key: newGestureKey() }); setSelected(null); };

  // Delete or Backspace removes the selected range and Escape deselects it, unless a text field or a marker has the keys.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = intensityKeyAction(e, {
        selected: selected !== null, textEntry: isTextEntry(e.target as HTMLElement | null), exporting: useStore.getState().exporting,
        relink: useProjectFlow.getState().relink !== null, owner: selectionOwner(),
      });
      if (!action || !selected) return;
      e.preventDefault();
      if (action === 'delete') remove(selected);
      else setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const draw = (c: CanvasRenderingContext2D, w: number, h: number) => {
    const shapes = rangeShapes(ranges, vp, width, h);
    for (const s of shapes) {
      c.beginPath();
      for (let i = 0; i < s.path.length; i += 2) (i === 0 ? c.moveTo : c.lineTo).call(c, s.path[i], s.path[i + 1]);
      c.closePath();
      c.fillStyle = cssVar('--color-blue') || '#2f5bff';
      c.globalAlpha = 0.65;
      c.fill();
      c.globalAlpha = 1;
      c.strokeStyle = cssVar('--color-black') || '#000';
      c.lineWidth = s.id === selected ? 3 : 1;
      c.stroke();
    }
    // The base level every line starts from: a range below this line changes nothing.
    const y = baseY(base, h);
    c.save();
    c.setLineDash([4, 4]);
    c.strokeStyle = cssVar('--color-grey-400') || '#888';
    c.lineWidth = 1;
    c.beginPath();
    c.moveTo(0, y);
    c.lineTo(w, y);
    c.stroke();
    c.restore();
  };

  const local = (e: React.PointerEvent<HTMLDivElement>) => e.clientX - e.currentTarget.getBoundingClientRect().left;
  const snap = (t: number, alt: boolean) => snapTime(t, lines, vp, width, alt);

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exporting || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    claimSelection('range');
    const x = local(e);
    const hit = rangeHit(rangeShapes(ranges, vp, width, INTENSITY_LANE_H), x);
    const key = newGestureKey();
    if (!hit) { setSelected(null); drag.current = { mode: 'draw', t0: xToTime(x, vp, width), x0: x, moved: false, key, id: null }; return; }
    setSelected(hit.id);
    const r = ranges.find((k) => k.id === hit.id);
    if (!r) return;
    drag.current = hit.part === 'body'
      ? { mode: 'move', id: r.id, grabT: xToTime(x, vp, width), start: r.start, length: r.end - r.start, x0: x, moved: false, key }
      : { mode: 'resize', id: r.id, edge: hit.part, x0: x, moved: false, key };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const x = local(e);
    if (!d.moved && Math.abs(x - d.x0) < DRAW_MIN_PX) return;
    d.moved = true;
    const t = xToTime(x, vp, width);
    if (d.mode === 'move') {
      const start = moveSnap(d.start + (t - d.grabT), d.length, lines, vp, width, e.altKey); // snaps the start or the end, whichever is nearer a line
      updateProject((p) => moveIntensityRange(p, d.id, start, duration), { label: 'Moved range', key: d.key });
    } else if (d.mode === 'resize') {
      updateProject((p) => resizeIntensityRange(p, d.id, d.edge, snap(t, e.altKey), duration), { label: 'Resized range', key: d.key });
    } else {
      const a = snap(d.t0, e.altKey), b = snap(t, e.altKey);
      if (d.id === null) {
        let id: string | null = null;
        updateProject((p) => {
          const res = addIntensityRange(p, a, b, duration);
          id = res.id;
          return res.project;
        }, { label: 'Added range', key: d.key });
        d.id = id;
        setSelected(id);
        if (id === null) drag.current = null;
      } else {
        const id = d.id;
        updateProject((p) => setIntensityRangeSpan(p, id, a, b, duration), { label: 'Added range', key: d.key });
      }
    }
  };

  const onUp = () => { drag.current = null; };

  const set = (patch: Parameters<typeof updateIntensityRange>[2], label: string) => { if (sel) runLyricsDrag((p) => updateIntensityRange(p, sel.id, patch), label); };

  return (
    <>
      <div className="tl-lab">INTENSITY</div>
      <div
        className="tl-lane tl-lane-intensity" style={{ cursor: exporting ? 'default' : 'crosshair' }}
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      >
        <LaneCanvas width={width} height={INTENSITY_LANE_H} draw={draw} deps={[ranges, vp, selected, base]} />
      </div>
      <div className="tl-lab" />
      <div className="tl-mk-insp" aria-label="Intensity range" role="group">
        <label className="tl-mk-field">
          <input type="checkbox" checked={fromDrops} disabled={exporting} onChange={(e) => runLyricsDrag((p) => setFromDrops(p, e.target.checked), 'Changed Drive from drops')} />
          <span>Drive from drops</span>
        </label>
        {sel ? (
          <>
            <label className="tl-mk-field"><span>Level</span>
              <input type="range" min={0} max={100} value={Math.round(sel.level * 100)} disabled={exporting} aria-label="Range level"
                onChange={(e) => set({ level: Number(e.target.value) / 100 }, 'Changed range level')} />
              <span className="readout">{Math.round(sel.level * 100)}%</span>
            </label>
            <label className="tl-mk-field"><span>Fade in</span>
              <input type="number" className="tl-mk-time" min={0} step={0.1} value={Number(sel.fadeIn.toFixed(2))} disabled={exporting} aria-label="Fade in seconds"
                onChange={(e) => set({ fadeIn: Number(e.target.value) }, 'Changed fade in')} />
            </label>
            <label className="tl-mk-field"><span>Fade out</span>
              <input type="number" className="tl-mk-time" min={0} step={0.1} value={Number(sel.fadeOut.toFixed(2))} disabled={exporting} aria-label="Fade out seconds"
                onChange={(e) => set({ fadeOut: Number(e.target.value) }, 'Changed fade out')} />
            </label>
            <label className="tl-mk-field"><span>Curve</span>
              <select value={sel.curve} disabled={exporting} aria-label="Fade curve" onChange={(e) => set({ curve: e.target.value as IntensityCurve }, 'Changed curve')}>
                {(Object.keys(CURVE_LABELS) as IntensityCurve[]).map((c) => <option key={c} value={c}>{CURVE_LABELS[c]}</option>)}
              </select>
            </label>
            <button className="btn ghost" disabled={exporting} onClick={() => remove(sel.id)}>Delete range</button>
          </>
        ) : (
          <span className="hint">Drag on the lane to add a range{' · '}edges snap to lyric lines, Alt places freely{' · '}the dashed line is the base intensity</span>
        )}
      </div>
    </>
  );
}
