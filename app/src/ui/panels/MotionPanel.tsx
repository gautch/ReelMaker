import { useState } from 'react';
import './panels.css';
import { DIRECTIONS, EASINGS, MOTION_IDS, MOTION_LABELS, TRANSITIONS, defaultMotion, transitionIdFor, type Direction, type Easing, type MotionId } from '../../lyrics/motion';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { runLyricsDrag, runLyricsEdit } from './lyricsActions';
import { resetMotion, setDirection, setDuration, setEasing, setEnter, setExit, setLeadIn, setOverlap, setSway, setTransition } from './motionActions';

const EASING_LABELS: Record<Easing, string> = { linear: 'Linear', 'ease-in': 'Ease in', 'ease-out': 'Ease out', 'ease-in-out': 'Ease in and out' };
const DIRECTION_LABELS: Record<Direction, string> = { left: 'Left', right: 'Right', up: 'Up', down: 'Down' };
const seconds = (v: number) => `${v.toFixed(1)} s`;

export function MotionPanel() {
  const m = useStore((s) => s.project.lyrics.motion);
  const [advanced, setAdvanced] = useState(false);
  const pair = transitionIdFor(m.enter, m.exit);
  const isDefault = (Object.keys(defaultMotion) as (keyof typeof defaultMotion)[]).every((k) => m[k] === defaultMotion[k]);

  return (
    <div>
      <div className="group">
        <h4>Transition</h4>
        <label className="field">Transition
          <select value={pair} onChange={(e) => runLyricsEdit((p) => setTransition(p, e.target.value), 'Changed transition')}>
            {pair === 'custom' && <option value="custom">Custom</option>}
            {TRANSITIONS.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}
          </select>
        </label>
        <p className="kv">How a line comes in and goes out. Show advanced sets them separately.</p>
      </div>
      <div className="group">
        <h4>Sway</h4>
        <RailSlider label="Sway" value={Math.round(m.sway * 100)} min={0} max={100} step={1} format={(v) => `${v}%`}
          onChange={(v) => runLyricsDrag((p) => setSway(p, v / 100), 'Changed sway')} />
        <p className="kv">100% is the gentle wobble the text always had, 0% holds it still.</p>
      </div>
      <div className="group">
        <h4>Advanced</h4>
        <div className="chips">
          <button className="chip" aria-pressed={advanced} onClick={() => setAdvanced(!advanced)}>Show advanced</button>
          <button className="btn ghost" disabled={isDefault} onClick={() => runLyricsEdit((p) => resetMotion(p), 'Reset motion')}>Reset</button>
        </div>
        {advanced && (
          <>
            <label className="field">Enter
              <select value={m.enter} onChange={(e) => runLyricsEdit((p) => setEnter(p, e.target.value as MotionId), 'Changed enter')}>
                {MOTION_IDS.map((id) => <option key={id} value={id}>{MOTION_LABELS[id]}</option>)}
              </select>
            </label>
            <label className="field">Exit
              <select value={m.exit} onChange={(e) => runLyricsEdit((p) => setExit(p, e.target.value as MotionId), 'Changed exit')}>
                {MOTION_IDS.map((id) => <option key={id} value={id}>{MOTION_LABELS[id]}</option>)}
              </select>
            </label>
            <RailSlider label="Duration" value={m.duration} min={0} max={3} step={0.1} format={seconds} onChange={(v) => runLyricsDrag((p) => setDuration(p, v), 'Changed duration')} />
            <RailSlider label="Overlap" value={m.overlap} min={0} max={3} step={0.1} format={seconds} onChange={(v) => runLyricsDrag((p) => setOverlap(p, v), 'Changed overlap')} />
            <RailSlider label="Lead-in" value={m.leadIn} min={0} max={3} step={0.1} format={seconds} onChange={(v) => runLyricsDrag((p) => setLeadIn(p, v), 'Changed lead-in')} />
            <label className="field">Easing
              <select value={m.easing} onChange={(e) => runLyricsEdit((p) => setEasing(p, e.target.value as Easing), 'Changed easing')}>
                {EASINGS.map((id) => <option key={id} value={id}>{EASING_LABELS[id]}</option>)}
              </select>
            </label>
            <label className="field">Direction
              <select value={m.direction} onChange={(e) => runLyricsEdit((p) => setDirection(p, e.target.value as Direction), 'Changed direction')}>
                {DIRECTIONS.map((id) => <option key={id} value={id}>{DIRECTION_LABELS[id]}</option>)}
              </select>
            </label>
          </>
        )}
      </div>
    </div>
  );
}
