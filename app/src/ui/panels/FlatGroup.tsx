import './panels.css';
import { FLAT_FONTS, type FlatStyle } from '../../lyrics/flat';
import { isDefaultLook } from '../../lyrics/look';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { runLyricsDrag, runLyricsEdit } from './lyricsActions';
import { resetLook, setFlat } from './textStyleActions';

type Colour = 'text' | 'outline' | 'box' | 'glow';
type Amount = 'outlineWidth' | 'boxOpacity' | 'glowAmount' | 'light' | 'gloss' | 'wear' | 'overspray';
const COLOURS: { id: Colour; label: string }[] = [{ id: 'text', label: 'Text' }, { id: 'outline', label: 'Outline' }, { id: 'box', label: 'Box' }, { id: 'glow', label: 'Glow' }];
const EFFECTS: { id: Amount; label: string }[] = [{ id: 'glowAmount', label: 'Glow' }, { id: 'light', label: 'Light' }, { id: 'gloss', label: 'Gloss' }];

/** The controls of the 2D look. */
export function FlatGroup() {
  const style = useStore((s) => s.project.lyrics.style);
  const flat = style.flat;
  if (!flat) return null;
  const change = (patch: Partial<FlatStyle>, label: string) => runLyricsDrag((p) => setFlat(p, patch), label);
  const slider = (id: Amount, label: string) => (
    <RailSlider key={id} label={label} value={flat[id]} min={0} max={100} step={5} format={(v) => `${v}%`}
      onChange={(v) => change({ [id]: v }, `Changed ${label.toLowerCase()}`)} />
  );

  return (
    <>
      <div className="group">
        <h4>Font</h4>
        <label className="field">Font
          <select value={flat.font} onChange={(e) => runLyricsEdit((p) => setFlat(p, { font: e.target.value as FlatStyle['font'] }), 'Changed font')}>
            {FLAT_FONTS.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
          </select>
        </label>
      </div>
      <div className="group">
        <h4>Colours</h4>
        {COLOURS.map((c) => (
          <label className="field" key={c.id}>{c.label}
            <input type="color" value={flat[c.id]} onChange={(e) => change({ [c.id]: e.target.value }, `Changed ${c.label.toLowerCase()} colour`)} />
          </label>
        ))}
      </div>
      <div className="group">
        <h4>Outline and box</h4>
        {slider('outlineWidth', 'Outline width')}
        <div className="chips">
          <button className="chip" aria-pressed={flat.boxOn} onClick={() => runLyricsEdit((p) => setFlat(p, { boxOn: !flat.boxOn }), flat.boxOn ? 'Removed box' : 'Added box')}>Box behind text</button>
        </div>
        {flat.boxOn && slider('boxOpacity', 'Box opacity')}
      </div>
      <div className="group">
        <h4>Wear</h4>
        {slider('wear', 'Wear')}
        {slider('overspray', 'Overspray')}
        <div className="chips">
          <button className="chip" aria-pressed={flat.flicker} disabled={!flat.wear && !flat.overspray}
            onClick={() => runLyricsEdit((p) => setFlat(p, { flicker: !flat.flicker }), flat.flicker ? 'Stopped flicker' : 'Added flicker')}>Flicker</button>
        </div>
      </div>
      <div className="group">
        <h4>Effects</h4>
        {EFFECTS.map((e) => slider(e.id, e.label))}
        <div className="chips">
          <button className="btn ghost" disabled={isDefaultLook(style)} onClick={() => runLyricsEdit((p) => resetLook(p), 'Reset look')}>Reset look</button>
        </div>
      </div>
    </>
  );
}
