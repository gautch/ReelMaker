import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject, type Project } from '../src/model/types';
import { defaultStyle, type LyricsStyle } from '../src/model/lyrics';
import { PRESETS, fontsFor } from '../src/lyrics/presets';
import { isDefaultLook, setRoleColour } from '../src/lyrics/look';
import { DEFAULT_FLAT, STAMP_FLAT } from '../src/lyrics/flat';
import { EMPTY_HISTORY } from '../src/state/history';
import { runLyricsDrag, runLyricsEdit, startLyricsGesture } from '../src/ui/panels/lyricsActions';
import { resetLook, setCamera, setFlat, setFlatLook, setFont, setIntensity, setPlace, setPreset, setStampLook, setRole, setTweak } from '../src/ui/panels/textStyleActions';

const withStyle = (style: Partial<LyricsStyle> = {}): Project => ({
  ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain', lyrics: { ...defaultProject.lyrics, style: { ...defaultStyle, ...style } },
});
const styleOf = (p: Project) => p.lyrics.style;

describe('setPreset', () => {
  it('sets the id and starts the new look clean', () => {
    const p = withStyle({ presetId: 'gold', preset: PRESETS.gold, tweaks: { depth: 1.2 }, font: 'anton', intensity: 0.7 });
    const q = setPreset(p, 'fire');
    expect(styleOf(q)).toEqual({ presetId: 'fire', intensity: 0.7, preset: null, tweaks: {}, font: null });
  });
  it('is a no-op for the same untouched look', () => {
    const p = withStyle({ presetId: 'candy' });
    expect(setPreset(p, 'candy')).toBe(p);
  });
});

describe('setIntensity', () => {
  it('clamps to 0..1 and ignores NaN', () => {
    expect(styleOf(setIntensity(withStyle(), 3)).intensity).toBe(1);
    expect(styleOf(setIntensity(withStyle({ intensity: 0.5 }), -1)).intensity).toBe(0);
    const p = withStyle({ intensity: 0.5 });
    expect(setIntensity(p, NaN)).toBe(p);
    expect(setIntensity(p, 0.5)).toBe(p);
  });
});

describe('setFont', () => {
  it('sets a face or null for the preset default', () => {
    expect(styleOf(setFont(withStyle(), 'bungee')).font).toBe('bungee');
    expect(styleOf(setFont(withStyle({ font: 'bungee' }), null)).font).toBeNull();
    const p = withStyle();
    expect(setFont(p, null)).toBe(p);
  });
});

describe('setRole', () => {
  it('copies the shipped look into the project on the first edit, changing only that role', () => {
    const q = setRole(withStyle({ presetId: 'candy' }), 'face', '#ff0000');
    expect(styleOf(q).preset).toEqual(setRoleColour(PRESETS.candy, 'face', '#ff0000'));
  });
  it('keeps earlier edits when another role is edited', () => {
    const a = setRole(withStyle(), 'face', '#ff0000');
    const b = setRole(a, 'body', '#0000ff');
    expect(styleOf(b).preset).toEqual(setRoleColour(setRoleColour(PRESETS.gold, 'face', '#ff0000'), 'body', '#0000ff'));
  });
  it('is a no-op when the colour is already there', () => {
    const a = setRole(withStyle(), 'rim', '#00ff00');
    expect(setRole(a, 'rim', '#00ff00')).toBe(a);
  });
});

describe('setTweak', () => {
  it('clamps to the range of the tweak and removes the key at 1', () => {
    expect(styleOf(setTweak(withStyle(), 'depth', 9)).tweaks).toEqual({ depth: 2.5 });
    expect(styleOf(setTweak(withStyle(), 'bevel', 9)).tweaks).toEqual({ bevel: 1.5 });
    expect(styleOf(setTweak(withStyle(), 'glow', 0)).tweaks).toEqual({ glow: 0.5 });
    expect(styleOf(setTweak(withStyle({ tweaks: { depth: 1.2 } }), 'depth', 1)).tweaks).toEqual({});
  });
  it('ignores NaN and unchanged values', () => {
    const p = withStyle({ tweaks: { depth: 1.2 } });
    expect(setTweak(p, 'depth', NaN)).toBe(p);
    expect(setTweak(p, 'depth', 1.2)).toBe(p);
    const d = withStyle();
    expect(setTweak(d, 'light', 1)).toBe(d);
  });
});

describe('resetLook', () => {
  it('clears the copy, tweaks and font but keeps the preset and the intensity', () => {
    const p = withStyle({ presetId: 'chrome', intensity: 0.4, preset: PRESETS.chrome, tweaks: { gloss: 1.3 }, font: 'lilita' });
    expect(styleOf(resetLook(p))).toEqual({ presetId: 'chrome', intensity: 0.4, preset: null, tweaks: {}, font: null });
  });
  it('is a no-op on an untouched look', () => {
    const p = withStyle({ intensity: 0.4 });
    expect(resetLook(p)).toBe(p);
  });
});

describe('undo steps', () => {
  beforeEach(() => {
    const p = withStyle();
    useStore.setState({ project: p, cleanProject: p, history: EMPTY_HISTORY });
  });
  it('each style change is its own undo step and undo restores the previous style', () => {
    const before = useStore.getState().project.lyrics.style;
    runLyricsEdit((p) => setPreset(p, 'candy'), 'Changed look');
    runLyricsEdit((p) => setIntensity(p, 0.8), 'Changed intensity');
    runLyricsEdit((p) => setRole(p, 'face', '#ff0000'), 'Changed colour');
    expect(useStore.getState().history.past).toHaveLength(3);
    useStore.getState().undo();
    useStore.getState().undo();
    useStore.getState().undo();
    expect(useStore.getState().project.lyrics.style).toEqual(before);
  });
});

describe('runLyricsDrag', () => {
  beforeEach(() => {
    const p = withStyle();
    useStore.setState({ project: p, cleanProject: p, history: EMPTY_HISTORY });
  });
  it('merges the ticks of one drag into one undo step and starts a new step after a pause', () => {
    let now = 1_000_000;
    const spy = vi.spyOn(Date, 'now').mockImplementation(() => now);
    try {
      for (const v of [0.1, 0.2, 0.3, 0.4]) { runLyricsDrag((p) => setIntensity(p, v), 'Changed intensity'); now += 50; }
      expect(useStore.getState().history.past).toHaveLength(1);
      now += 2000;
      runLyricsDrag((p) => setIntensity(p, 0.9), 'Changed intensity');
      expect(useStore.getState().history.past).toHaveLength(2);
      useStore.getState().undo();
      expect(useStore.getState().project.lyrics.style.intensity).toBeCloseTo(0.4);
      useStore.getState().undo();
      expect(useStore.getState().project.lyrics.style.intensity).toBe(0);
    } finally { spy.mockRestore(); }
  });
});

describe('setRole through extreme colours', () => {
  it('dragging a colour through black and white ends where a single pick would', () => {
    for (const id of ['gold', 'candy'] as const) {
      const direct = setRole(withStyle({ presetId: id }), 'face', '#f6c850');
      let p = withStyle({ presetId: id });
      for (const hex of ['#604020', '#000000', '#604020', '#ffffff', '#10a0ff', '#f6c850']) p = setRole(p, 'face', hex);
      expect(styleOf(p).preset).toEqual(styleOf(direct).preset);
    }
  });
  it('keeps the other roles as they were while one role is dragged', () => {
    let p = setRole(withStyle(), 'body', '#0000ff');
    const body = styleOf(p).preset!.simple.layers[3];
    for (const hex of ['#000000', '#ffffff', '#ff00ff']) p = setRole(p, 'face', hex);
    expect(styleOf(p).preset!.simple.layers[3]).toEqual(body);
  });
});

describe('fonts a look cannot use', () => {
  it('setFont refuses a blocked face and offers the rest', () => {
    const p = withStyle({ presetId: 'gold' });
    expect(setFont(p, 'anton')).toBe(p);
    expect(styleOf(setFont(p, 'lilita')).font).toBe('lilita');
    expect(fontsFor('gold')).toEqual(['bowlby', 'lilita', 'bungee', 'lobster']);
    expect(fontsFor('fire')).toEqual(['bowlby', 'lilita', 'anton', 'bungee', 'lobster', 'montserrat', 'montserrat-italic']);
  });
});

describe('setRole glow', () => {
  it('copies the shipped look with only the two colours changed', () => {
    const q = setRole(withStyle(), 'glow', '#00ff00');
    expect(styleOf(q).preset).toEqual({ ...PRESETS.gold, pointColor: '#00ff00', streakColor: '#00ff00' });
  });
  it('a later glow pick keeps earlier face edits, and the same colour twice is a no-op', () => {
    const a = setRole(setRole(withStyle(), 'face', '#ff0000'), 'glow', '#00ff00');
    expect(styleOf(a).preset!.pointColor).toBe('#00ff00');
    expect(styleOf(a).preset!.simple.layers[0].mat.color).toBe('#ff0000');
    expect(setRole(a, 'glow', '#00ff00')).toBe(a);
  });
});

describe('setRole on an edited look with a shine', () => {
  const shine = { height: 0.5, slant: 0, width: 0.4, softness: 0.02, color: '#ffffff', strength: 1 };
  const start = withStyle({ preset: { ...PRESETS.gold, shine } });
  it('face moves the line, a later body pick keeps it, reset drops the copy', () => {
    const face = setRole(start, 'face', '#ff0000');
    const colour = styleOf(face).preset!.shine!.color;
    expect(colour).not.toBe('#ffffff');
    expect(styleOf(setRole(face, 'body', '#0000ff')).preset!.shine!.color).toBe(colour);
    expect(styleOf(resetLook(face)).preset).toBeNull();
  });
});

describe('setCamera', () => {
  it('clamps, never stores the default angle and ignores no change', () => {
    expect(styleOf(setCamera(withStyle(), { x: 99, y: -4 })).camera).toEqual({ x: 30, y: -4 });
    expect(styleOf(setCamera(withStyle({ camera: { x: 5, y: 5 } }), { x: -15, y: 0 }))).not.toHaveProperty('camera');
    expect(styleOf(setCamera(withStyle(), { x: 0, y: 0 })).camera).toEqual({ x: 0, y: 0 });
    const untouched = withStyle(), turned = withStyle({ camera: { x: 5, y: -5 } });
    expect(setCamera(untouched, { x: -15, y: 0 })).toBe(untouched);
    expect(setCamera(turned, { x: 5, y: -5 })).toBe(turned);
  });
  it('survives a change of look and Reset look, which return extrusion to 100%', () => {
    const p = withStyle({ camera: { x: -10, y: 8 }, tweaks: { depth: 2 } });
    for (const q of [resetLook(p), setPreset(p, 'dash')]) {
      expect(styleOf(q).camera).toEqual({ x: -10, y: 8 });
      expect(styleOf(q).tweaks).toEqual({});
    }
  });
});

describe('a pad drag', () => {
  it('is one undo step however long the pointer rests', () => {
    vi.useFakeTimers();
    const p = withStyle();
    useStore.setState({ project: p, cleanProject: p, history: EMPTY_HISTORY });
    const drag = startLyricsGesture('Turned camera');
    drag((q) => setCamera(q, { x: 1, y: 0 }));
    vi.advanceTimersByTime(5000);
    drag((q) => setCamera(q, { x: 9, y: 0 }));
    expect(useStore.getState().history.past).toHaveLength(1);
    startLyricsGesture('Turned camera')((q) => setCamera(q, { x: 2, y: 0 }));
    expect(useStore.getState().history.past).toHaveLength(2);
    vi.useRealTimers();
  });
});

describe('setPlace', () => {
  it('merges, clamps, ignores no change and never stores the default', () => {
    const p = withStyle();
    expect(setPlace(p, { col: 0 })).toBe(p);
    const moved = setPlace(p, { col: -1 });
    expect(styleOf(moved).place).toEqual({ col: -1, row: 0, x: 0, y: 0, size: 100 });
    expect(styleOf(setPlace(moved, { x: 99 })).place).toEqual({ col: -1, row: 0, x: 50, y: 0, size: 100 });
    expect(styleOf(setPlace(moved, { col: 0 }))).not.toHaveProperty('place');
  });
  it('survives a change of look and Reset look', () => {
    const p = setPlace(withStyle({ tweaks: { depth: 2 } }), { row: -1, size: 50 });
    for (const q of [resetLook(p), setPreset(p, 'dash')]) expect(styleOf(q).place).toEqual(styleOf(p).place);
  });
});

describe('the 2D look', () => {
  const start = () => withStyle({ camera: { x: 5, y: 5 }, tweaks: { depth: 2 } });
  it('is chosen over the 3D look, which keeps its camera and extrusion', () => {
    const p = setFlatLook(start());
    expect(styleOf(p).flat).toEqual(DEFAULT_FLAT);
    expect(styleOf(p).camera).toEqual({ x: 5, y: 5 });
    expect(styleOf(p).tweaks).toEqual({ depth: 2 });
    expect(setFlatLook(p)).toBe(p);
  });
  it('gives back the 3D look underneath as it was left, and starts any other fresh', () => {
    const before = withStyle({ camera: { x: 5, y: 5 }, tweaks: { depth: 2, bevel: 1.2 }, font: 'lilita' });
    const p = setFlatLook(before);
    expect(styleOf(setPreset(p, styleOf(p).presetId))).toEqual(styleOf(before));
    const other = styleOf(setPreset(p, 'dash'));
    expect(other).not.toHaveProperty('flat');
    expect([other.tweaks, other.font, other.camera]).toEqual([{}, null, { x: 5, y: 5 }]);
  });
  it('takes changes only while chosen, ignoring none', () => {
    const off = start();
    expect(setFlat(off, { light: 5 })).toBe(off);
    const p = setFlatLook(off);
    expect(setFlat(p, { light: 0 })).toBe(p);
    expect(styleOf(setFlat(p, { light: 200, boxOn: true })).flat).toEqual({ ...DEFAULT_FLAT, light: 100, boxOn: true });
  });
  it('is returned to its defaults by Reset look, which leaves the 3D settings alone', () => {
    const clean = setFlatLook(start());
    expect(isDefaultLook(styleOf(clean))).toBe(true);
    expect(resetLook(clean)).toBe(clean);
    const edited = setFlat(clean, { text: '#ff0000' });
    expect(isDefaultLook(styleOf(edited))).toBe(false);
    expect(styleOf(resetLook(edited))).toEqual(styleOf(clean));
  });
});

describe('the Stamp look', () => {
  it('starts from worn stencil ink, and 2D goes back to plain', () => {
    const p = setStampLook(withStyle({ camera: { x: 5, y: 5 } }));
    expect(styleOf(p).flat).toEqual(STAMP_FLAT);
    expect(styleOf(p).camera).toEqual({ x: 5, y: 5 });
    expect(setStampLook(p)).toBe(p);
    expect(styleOf(setFlatLook(p)).flat).toEqual(DEFAULT_FLAT);
    expect(styleOf(setStampLook(setFlatLook(p))).flat).toEqual(STAMP_FLAT);
    expect(styleOf(setPreset(p, 'gold'))).not.toHaveProperty('flat');
  });
  it('keeps its changes when its own choice is clicked again, and Reset look returns to Stamp', () => {
    const edited = setFlat(setStampLook(withStyle()), { wear: 10, text: '#ff0000' });
    expect(setStampLook(edited)).toBe(edited);
    expect(isDefaultLook(styleOf(edited))).toBe(false);
    const back = resetLook(edited);
    expect(styleOf(back).flat).toEqual(STAMP_FLAT);
    expect(isDefaultLook(styleOf(back))).toBe(true);
    expect(resetLook(back)).toBe(back);
  });
});
