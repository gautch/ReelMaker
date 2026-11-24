import { useEffect, useRef, useState } from 'react';
import { transport } from '../../audio/transport';
import {
  addMarker, moveMarker, removeMarker, replaceSections, resizeRange, sectionsFromDetected, setRangeSpan, snapToGrid,
  updateMarker, POINT_ACTIONS, RANGE_STATES, SECTION_LABEL_MAX, type Marker, type MarkerCtx, type PointAction, type RangeState,
} from '../../model/markers';
import { newGestureKey, onGestureInterrupt } from '../../state/history';
import { useStore } from '../../state/store';
import { useProjectFlow } from '../projectActions';
import { historyButton } from '../historyLabels';
import { isTextEntry, markerShortcut } from '../shortcuts';
import { runJump } from '../preview/transportJump';
import { drawMarkerLane } from './drawMarkers';
import { claimSelection, markerDeleteAllowed, selectionOwner } from './selectionOwner';
import { LaneCanvas } from './LaneCanvas';
import { canAddMarker, draftFor, editOpts, markerHit, rangeStartingAt, timeCommit, MARKER_LANE_H } from './markerLane';
import { MARKER_TYPES, POINT_LABEL, RANGE_LABEL, typeLabel, type MarkerTypeId } from './markerLabels';
import { xToTime, type Viewport } from './viewport';

const DRAG_PX = 4;
type Drag =
  | { mode: 'move'; id: string; offset: number; x0: number; moved: boolean; key: string }
  | { mode: 'resize'; id: string; edge: 'start' | 'end'; x0: number; moved: boolean; key: string }
  | { mode: 'draw'; t0: number; x0: number; moved: boolean; key: string; id: string | null };

interface Props { width: number; vp: Viewport; clipStart: number; clipEnd: number; duration: number }

const KIND_TEXT: Record<Marker['kind'], string> = { point: 'Point', range: 'Range', section: 'Section' };
const timeText = (t: number) => t.toFixed(3);

export function MarkersLane({ width, vp, clipStart, clipEnd, duration }: Props) {
  const markers = useStore((s) => s.project.markers);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const exporting = useStore((s) => s.exporting);
  const history = useStore((s) => s.history);
  const updateProject = useStore((s) => s.updateProject);
  const undo = useStore((s) => s.undo);
  const redo = useStore((s) => s.redo);
  const [type, setType] = useState<MarkerTypeId>('flash');
  const [rangeState, setRangeState] = useState<RangeState>('breakdown');
  const [selected, setSelected] = useState<string | null>(null);
  const [confirmSections, setConfirmSections] = useState(false);
  /** The time field while it is being typed in (null: shows the marker's time). */
  const [timeDraft, setTimeDraft] = useState<string | null>(null);
  const cancelTime = useRef(false);
  /** The marker the time field was focused on and its current text, so a blur commits to that marker even after the selection moved. */
  const timeEdit = useRef<{ id: string; text: string } | null>(null);
  const drag = useRef<Drag | null>(null);
  const ctx: MarkerCtx = { tempo, duration };
  const sel = markers.find((m) => m.id === selected) ?? null;
  const selId = sel ? sel.id : '';
  const sectionCount = markers.filter((m) => m.kind === 'section').length;
  const detected = analysis?.sections ?? [];
  const u = historyButton('undo', history), r = historyButton('redo', history);

  // An undo during a drag ends the drag first (the store calls this before it undoes).
  useEffect(() => onGestureInterrupt(() => { drag.current = null; }), []);
  useEffect(() => { if (sectionCount === 0) setConfirmSections(false); }, [sectionCount]);
  useEffect(() => { setTimeDraft(null); }, [selId]);

  /** A one-off edit gets its own undo step (editOpts); a drag passes its gesture key so all its moves are one step. */
  const edit = (fn: (ms: Marker[]) => Marker[], opts: { label: string; key: string }) =>
    updateProject((p) => { const next = fn(p.markers); return next === p.markers ? p : { ...p, markers: next }; }, opts);

  const limitReached = () => useStore.getState().setNotice('Marker limit reached', 'warning');

  const place = (t: number) => {
    const draft = draftFor(type, t, rangeState, tempo);
    if (!canAddMarker(useStore.getState().project.markers, draft)) { limitReached(); return; }
    let id: string | null = null;
    updateProject((p) => {
      const res = addMarker(p.markers, draft, ctx);
      id = res.id;
      return { ...p, markers: res.markers };
    }, editOpts(`Added ${typeLabel(type)}`));
    setSelected(id);
  };

  const remove = (id: string) => { edit((ms) => removeMarker(ms, id), editOpts('Deleted marker')); setSelected(null); };

  const copyDetected = () => {
    if (sectionCount > 0 && !confirmSections) { setConfirmSections(true); return; }
    setConfirmSections(false);
    const drafts = sectionsFromDetected(detected, tempo, duration);
    edit((ms) => replaceSections(ms, drafts), editOpts('Used detected sections'));
  };

  const commitTime = () => {
    const cancelled = cancelTime.current, te = timeEdit.current;
    cancelTime.current = false;
    timeEdit.current = null;
    setTimeDraft(null);
    if (cancelled || !te) return;
    const m = useStore.getState().project.markers.find((k) => k.id === te.id);
    if (!m) return;
    const t = timeCommit(te.text, m.t); // null: unparsable or unchanged (focus and blur alone never record a step)
    if (t === null) return;
    edit((ms) => moveMarker(ms, te.id, t, ctx), editOpts('Moved marker'));
  };

  const local = (e: React.PointerEvent<HTMLDivElement>) => {
    const b = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - b.left, y: e.clientY - b.top };
  };
  const timeAt = (x: number, free: boolean) => { const t = xToTime(x, vp, width); return free ? t : snapToGrid(t, tempo); };

  const onDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (exporting || e.button !== 0) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    claimSelection('marker');
    const { x, y } = local(e);
    const hit = markerHit(markers, vp, width, duration, x, y);
    const key = newGestureKey();
    if (!hit) { drag.current = { mode: 'draw', t0: xToTime(x, vp, width), x0: x, moved: false, key, id: null }; return; }
    setSelected(hit.id);
    const m = markers.find((k) => k.id === hit.id);
    if (!m) return;
    drag.current = hit.part === 'body'
      ? { mode: 'move', id: m.id, offset: xToTime(x, vp, width) - m.t, x0: x, moved: false, key }
      : { mode: 'resize', id: m.id, edge: hit.part, x0: x, moved: false, key };
  };

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    const { x } = local(e);
    if (!d.moved && Math.abs(x - d.x0) < DRAG_PX) return;
    d.moved = true;
    if (d.mode === 'move') {
      const id = d.id, raw = xToTime(x, vp, width) - d.offset;
      const t = e.altKey ? raw : snapToGrid(raw, tempo);
      edit((ms) => moveMarker(ms, id, t, ctx), { label: 'Moved marker', key: d.key });
    } else if (d.mode === 'resize') {
      const id = d.id, edge = d.edge, t = timeAt(x, e.altKey);
      edit((ms) => resizeRange(ms, id, edge, t, ctx), { label: 'Resized range', key: d.key });
    } else {
      const a = e.altKey ? d.t0 : snapToGrid(d.t0, tempo), b = timeAt(x, e.altKey);
      const lo = Math.min(a, b), hi = Math.max(a, b);
      if (d.id === null) {
        const cur = useStore.getState().project.markers;
        const twin = rangeStartingAt(cur, lo);
        // a draw starting on an existing range would merge into it: select that range instead
        if (twin) { drag.current = null; setSelected(twin.id); return; }
        if (!canAddMarker(cur, { kind: 'range', t: lo, end: hi, state: rangeState })) { drag.current = null; limitReached(); return; }
        let id: string | null = null;
        updateProject((p) => {
          const res = addMarker(p.markers, { kind: 'range', t: lo, end: hi, state: rangeState }, ctx);
          id = res.id;
          return { ...p, markers: res.markers };
        }, { label: 'Added range', key: d.key });
        d.id = id;
        setSelected(id);
      } else {
        const id = d.id;
        edit((ms) => setRangeSpan(ms, id, lo, hi, ctx), { label: 'Added range', key: d.key });
      }
    }
  };

  const onUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (d && d.mode === 'draw' && !d.moved) place(timeAt(d.x0, e.altKey));
  };

  // Re-registered every render so the handler sees the current type, state and selection.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const action = markerShortcut(e);
      if (!action || isTextEntry(e.target as HTMLElement | null) || useStore.getState().exporting || useProjectFlow.getState().relink !== null) return;
      e.preventDefault();
      if (action === 'drop') place(transport.time());
      else if (action === 'prev' || action === 'next') {
        const j = runJump(action, useStore.getState(), transport); // the same helper as the transport buttons
        if (j?.marker) setSelected(j.marker.id);
      } else if (action === 'delete') {
        if (selId && markerDeleteAllowed(selectionOwner())) remove(selId);
      } else setSelected(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  const selectedId = sel ? sel.id : null;
  const args = { markers, vp, duration, clipStart, clipEnd, selected: selectedId, analysis, tempo };
  return (
    <>
      <div className="tl-lab" />
      <div className="tl-mk-bar" role="toolbar" aria-label="Markers">
        <label className="tl-mk-field">
          <span>Type</span>
          <select value={type} disabled={exporting} onChange={(e) => { setType(e.target.value as MarkerTypeId); e.currentTarget.blur(); }}>
            {MARKER_TYPES.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
          </select>
        </label>
        {type === 'range' && (
          <label className="tl-mk-field">
            <span>State</span>
            <select value={rangeState} disabled={exporting} onChange={(e) => { setRangeState(e.target.value as RangeState); e.currentTarget.blur(); }}>
              {RANGE_STATES.map((s) => <option key={s} value={s}>{RANGE_LABEL[s]}</option>)}
            </select>
          </label>
        )}
        {confirmSections ? (
          <span className="tl-mk-field" role="group" aria-label="Replace section markers">
            <span>Replace your {sectionCount} section marker{sectionCount === 1 ? '' : 's'}?</span>
            <button className="btn" disabled={exporting || detected.length === 0} onClick={(e) => { copyDetected(); e.currentTarget.blur(); }}>Replace</button>
            <button className="btn ghost" onClick={(e) => { setConfirmSections(false); e.currentTarget.blur(); }}>Keep</button>
          </span>
        ) : (
          <button className="btn ghost" disabled={exporting || detected.length === 0} onClick={(e) => { copyDetected(); e.currentTarget.blur(); }}>Use detected sections</button>
        )}
        <span className="hint" title="Click to place, Alt-click places freely, drag draws a range, M drops at the playhead, [ and ] jump between markers">Click to place{' \u00b7 '}Alt places freely{' \u00b7 '}Drag draws a range{' \u00b7 '}M at playhead{' \u00b7 '}[ ] jump</span>
        <button className="btn ghost" disabled={u.disabled || exporting} title={u.title} onClick={(e) => { undo(); e.currentTarget.blur(); }}>{u.text}</button>
        <button className="btn ghost" disabled={r.disabled || exporting} title={r.title} onClick={(e) => { redo(); e.currentTarget.blur(); }}>{r.text}</button>
      </div>
      <div className="tl-lab">MARKERS</div>
      <div
        className="tl-lane tl-lane-markers"
        onPointerDown={onDown} onPointerMove={onMove} onPointerUp={onUp}
        onPointerCancel={() => { drag.current = null; }} onLostPointerCapture={() => { drag.current = null; }}
      >
        <LaneCanvas width={width} height={MARKER_LANE_H} draw={(c, w, h) => drawMarkerLane(c, w, h, args)} deps={[markers, vp, duration, clipStart, clipEnd, selectedId, analysis, tempo]} />
      </div>
      <div className="tl-lab" />
      <div className="tl-mk-insp" aria-label="Selected marker">
        {sel ? (
          <>
            <span className="tl-mk-kind">{KIND_TEXT[sel.kind]}</span>
            {sel.kind === 'point' && (
              <select aria-label="Action" value={sel.action} disabled={exporting} onChange={(e) => { const action = e.target.value as PointAction; edit((ms) => updateMarker(ms, selId, { action }), editOpts('Changed marker')); e.currentTarget.blur(); }}>
                {POINT_ACTIONS.map((a) => <option key={a} value={a}>{POINT_LABEL[a]}</option>)}
              </select>
            )}
            {sel.kind === 'range' && (
              <select aria-label="State" value={sel.state} disabled={exporting} onChange={(e) => { const state = e.target.value as RangeState; edit((ms) => updateMarker(ms, selId, { state }), editOpts('Changed range')); e.currentTarget.blur(); }}>
                {RANGE_STATES.map((s) => <option key={s} value={s}>{RANGE_LABEL[s]}</option>)}
              </select>
            )}
            {sel.kind === 'section' && (
              <input
                type="text" className="tl-mk-label" aria-label="Section label" maxLength={SECTION_LABEL_MAX} value={sel.label} disabled={exporting} spellCheck={false}
                onChange={(e) => { const label = e.target.value; edit((ms) => updateMarker(ms, selId, { label }), { label: 'Edited section label', key: `section-label:${selId}` }); }}
              />
            )}
            <label className="tl-mk-field">
              <span>{sel.kind === 'range' ? 'From' : 'At'}</span>
              <input
                type="text" className="tl-mk-time" aria-label="Marker time in seconds" inputMode="decimal" spellCheck={false} disabled={exporting}
                value={timeDraft ?? timeText(sel.t)}
                onFocus={(e) => { const text = timeText(sel.t); timeEdit.current = { id: sel.id, text }; setTimeDraft(text); e.currentTarget.select(); }}
                onChange={(e) => { const text = e.target.value; if (timeEdit.current) timeEdit.current.text = text; setTimeDraft(text); }}
                onBlur={commitTime}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') e.currentTarget.blur();
                  else if (e.key === 'Escape') { cancelTime.current = true; e.currentTarget.blur(); }
                }}
              />
              <span>s</span>
            </label>
            {sel.kind === 'range' && <span className="readout">to {timeText(sel.end)} s</span>}
            <button className="btn ghost" disabled={exporting} onClick={(e) => { remove(selId); e.currentTarget.blur(); }}>Delete</button>
          </>
        ) : <span className="kv">Select a marker to edit it. Delete removes it, Escape deselects.</span>}
      </div>
    </>
  );
}
