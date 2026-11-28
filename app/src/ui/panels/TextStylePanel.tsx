import { useRef, useState } from 'react';
import './panels.css';
import { FONT_LABELS } from '../../lyrics/fonts';
import { isDefaultLook, roleColour, tweakRange, type Role } from '../../lyrics/look';
import { PRESETS, PRESET_IDS, fontsFor } from '../../lyrics/presets';
import type { TweakId } from '../../model/lyrics';
import { useStore } from '../../state/store';
import { CameraPad } from '../controls/CameraPad';
import { DEFAULT_CAMERA } from '../../lyrics/camera';
import { RailSlider } from '../controls/RailSlider';
import { PositionGroup } from './PositionGroup';
import { FlatGroup } from './FlatGroup';
import { runLyricsDrag, runLyricsEdit, startLyricsGesture } from './lyricsActions';
import { resetLook, setCamera, setFlatLook, setStampLook, setFont, setIntensity, setPreset, setRole, setTweak } from './textStyleActions';

const ROLES: { id: Role; label: string }[] = [{ id: 'face', label: 'Face' }, { id: 'rim', label: 'Rim' }, { id: 'body', label: 'Body' }, { id: 'glow', label: 'Glow' }];
const TWEAKS: { id: TweakId; label: string }[] = [
  { id: 'bevel', label: 'Bevel' }, { id: 'glow', label: 'Glow' }, { id: 'light', label: 'Light' }, { id: 'gloss', label: 'Gloss' },
];

export function TextStylePanel() {
  const style = useStore((s) => s.project.lyrics.style);
  const [advanced, setAdvanced] = useState(false);
  const padDrag = useRef(startLyricsGesture('Turned camera'));
  const base = style.preset ?? PRESETS[style.presetId];

  return (
    <div>
      <div className="group">
        <h4>Look</h4>
        <div className="chips">
          {PRESET_IDS.map((id) => (
            <button key={id} className="chip" aria-pressed={!style.flat && style.presetId === id} onClick={() => runLyricsEdit((p) => setPreset(p, id), 'Changed look')}>{PRESETS[id].label}</button>
          ))}
          <button className="chip" aria-pressed={!!style.flat && !style.flat.stamp} onClick={() => runLyricsEdit((p) => setFlatLook(p), 'Changed look')}>2D</button>
          <button className="chip" aria-pressed={!!style.flat?.stamp} onClick={() => runLyricsEdit((p) => setStampLook(p), 'Changed look')}>Stamp</button>
        </div>
      </div>
      <div className="group">
        <h4>Base intensity</h4>
        <RailSlider label="Base intensity" value={Math.round(style.intensity * 100)} min={0} max={100} step={1} format={(v) => `${v}%`}
          onChange={(v) => runLyricsDrag((p) => setIntensity(p, v / 100), 'Changed intensity')} />
        <p className="kv">0% is the Simple look, 100% is Extreme. Ranges on the Intensity lane of the timeline raise it for the lines they cover.</p>
      </div>
      {!style.flat && (
        <div className="group">
        <h4>Base extrusion</h4>
        <RailSlider label="Base extrusion" value={Math.round((style.tweaks.depth ?? 1) * 100)} min={tweakRange('depth').min * 100} max={tweakRange('depth').max * 100} step={5} format={(v) => `${v}%`}
          onChange={(v) => runLyricsDrag((p) => setTweak(p, 'depth', v / 100), 'Changed extrusion')} />
      </div>
      )}
      <PositionGroup />
      {style.flat ? <FlatGroup /> : (
        <>
      <div className="group">
        <h4>Camera</h4>
        <CameraPad value={style.camera ?? DEFAULT_CAMERA}
          onDragStart={() => { padDrag.current = startLyricsGesture('Turned camera'); }}
          onDrag={(c) => padDrag.current((p) => setCamera(p, c))}
          onKey={(c) => runLyricsDrag((p) => setCamera(p, c), 'Turned camera')}
          onEdit={(c) => runLyricsEdit((p) => setCamera(p, c), 'Turned camera')} />
      </div>
      <div className="group">
        <h4>Font</h4>
        <label className="field">Font
          <select value={style.font ?? ''} onChange={(e) => runLyricsEdit((p) => setFont(p, (e.target.value || null) as never), 'Changed font')}>
            <option value="">Preset default</option>
            {fontsFor(style.presetId).map((f) => <option key={f} value={f}>{FONT_LABELS[f]}</option>)}
          </select>
        </label>
      </div>
      <div className="group">
        <h4>Colours</h4>
        {ROLES.map((r) => (
          <label className="field" key={r.id}>{r.label}
            <input type="color" value={roleColour(base, r.id)} onChange={(e) => runLyricsDrag((p) => setRole(p, r.id, e.target.value), `Changed ${r.label.toLowerCase()} colour`)} />
          </label>
        ))}
        <div className="chips">
          <button className="btn ghost" disabled={isDefaultLook(style)} onClick={() => runLyricsEdit((p) => resetLook(p), 'Reset look')}>Reset look</button>
        </div>
      </div>
      <div className="group">
        <h4>Advanced</h4>
        <div className="chips">
          <button className="chip" aria-pressed={advanced} onClick={() => setAdvanced(!advanced)}>Show advanced</button>
        </div>
        {advanced && TWEAKS.map((t) => (
          <RailSlider key={t.id} label={t.label} value={Math.round((style.tweaks[t.id] ?? 1) * 100)} min={50} max={150} step={5} format={(v) => `${v}%`}
            onChange={(v) => runLyricsDrag((p) => setTweak(p, t.id, v / 100), `Changed ${t.label.toLowerCase()}`)} />
        ))}
      </div>
        </>
      )}
    </div>
  );
}
