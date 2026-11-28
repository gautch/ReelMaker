import './panels.css';
import { DEFAULT_PLACE, NUDGE_MAX, SIZE_MIN, isDefaultPlace, type Placement } from '../../lyrics/place';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { runLyricsDrag, runLyricsEdit } from './lyricsActions';
import { setPlace } from './textStyleActions';

const ROWS = [{ v: 1, label: 'Top' }, { v: 0, label: 'Middle' }, { v: -1, label: 'Bottom' }] as const;
const COLS = [{ v: -1, label: 'left' }, { v: 0, label: 'centre' }, { v: 1, label: 'right' }] as const;
const SLIDERS: { id: 'size' | 'x' | 'y'; label: string; min: number; max: number; step: number; undo: string }[] = [
  { id: 'size', label: 'Size', min: SIZE_MIN, max: 100, step: 5, undo: 'Resized lyrics' },
  { id: 'x', label: 'Nudge across', min: -NUDGE_MAX, max: NUDGE_MAX, step: 1, undo: 'Moved lyrics' },
  { id: 'y', label: 'Nudge up', min: -NUDGE_MAX, max: NUDGE_MAX, step: 1, undo: 'Moved lyrics' },
];

export function PositionGroup() {
  const place = useStore((s) => s.project.lyrics.style.place) ?? DEFAULT_PLACE;
  const pick = (patch: Partial<Placement>) => runLyricsEdit((p) => setPlace(p, patch), 'Moved lyrics');

  return (
    <div className="group">
      <h4>Position</h4>
      <div className="spots" role="group" aria-label="Position">
        {ROWS.flatMap((r) => COLS.map((c) => (
          <button key={`${r.v}${c.v}`} className="spot" aria-label={`${r.label} ${c.label}`} title={`${r.label} ${c.label}`}
            aria-pressed={place.row === r.v && place.col === c.v} onClick={() => pick({ row: r.v, col: c.v })} />
        )))}
      </div>
      {SLIDERS.map((s) => (
        <RailSlider key={s.id} label={s.label} value={place[s.id]} min={s.min} max={s.max} step={s.step} format={(v) => `${v}%`}
          onChange={(v) => runLyricsDrag((p) => setPlace(p, { [s.id]: v }), s.undo)} />
      ))}
      <div className="chips">
        <button className="btn ghost" disabled={isDefaultPlace(place)} onClick={() => pick(DEFAULT_PLACE)}>Reset position</button>
      </div>
    </div>
  );
}
