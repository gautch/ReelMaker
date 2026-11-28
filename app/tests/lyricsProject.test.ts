import { describe, it, expect } from 'vitest';
import { defaultProject, defaultLayoutFor, type Project } from '../src/model/types';
import { defaultIntensity, defaultStyle } from '../src/model/lyrics';
import { defaultMotion } from '../src/lyrics/motion';
import { PRESETS } from '../src/lyrics/presets';
import { defaultLabel } from '../src/state/history';
import { CURRENT_VERSION, serializeProject } from '../src/project/schema';
import { loadProject, sanitizeProject } from '../src/project/load';

const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
const roundTrip = (project: Project) => {
  const file = serializeProject({ name: 'L', project, view, track: { name: 't.wav', size: 1, type: 'audio/wav', lastModified: 1 }, media: [] });
  const r = loadProject(JSON.stringify(file));
  if (!r.ok) throw new Error(r.error);
  return r.project;
};
const sane = (over: Record<string, unknown>) => sanitizeProject({ ...defaultProject, ...over }, new Set());
const line = (id: string, start: number, end: number, text = 'x') => ({ id, start, end, text });

describe('lyrics project data', () => {
  it('keeps the version at 1 (no migration)', () => expect(CURRENT_VERSION).toBe(1));
  it('round trips a Lyrics project with lines, words and placement', () => {
    const p: Project = {
      ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-rule',
      lyrics: {
        titlePlacement: 'top',
        style: defaultStyle,
        intensity: defaultIntensity,
        motion: defaultMotion,
        lines: [
          { id: 'l1', start: 1, end: 3, text: 'Hello world', words: [{ start: 1, end: 2, text: 'Hello', source: 'enhanced' }, { start: 2, end: 3, text: 'world', source: 'estimated' }] },
          { id: 'l2', start: 3, end: 5, text: 'Next' },
        ],
      },
    };
    expect(roundTrip(p)).toEqual(p);
  });
  it('a file with no kind or lyrics loads as an empty Reel project', () => {
    const p = sanitizeProject({ ...defaultProject, kind: undefined, lyrics: undefined }, new Set());
    expect(p.kind).toBe('reel');
    expect(p.lyrics).toEqual({ lines: [], titlePlacement: 'bottom-left', style: defaultStyle, intensity: defaultIntensity, motion: defaultMotion });
  });
  it('replaces a layout id of the other kind with the default for the project kind', () => {
    expect(sane({ kind: 'lyrics', layoutId: 'poster' }).layoutId).toBe('lyrics-plain');
    expect(sane({ kind: 'reel', layoutId: 'lyrics-rule' }).layoutId).toBe('spec-sheet');
    expect(sane({ kind: 'lyrics', layoutId: 'lyrics-rule' }).layoutId).toBe('lyrics-rule');
    expect(defaultLayoutFor('lyrics')).toBe('lyrics-plain');
    expect(defaultLayoutFor('reel')).toBe('spec-sheet');
  });
  it('keeps a glint flag that is exactly true and drops anything else', () => {
    const load = (glint: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [{ id: 'l1', start: 1, end: 3, text: 'Hi', glint }] } }).lyrics.lines[0];
    expect(load(true).glint).toBe(true);
    for (const bad of ['yes', 1, false, null]) expect('glint' in load(bad)).toBe(false);
  });
  it('drops invalid lines, sorts the rest and caps the count', () => {
    const lyrics = { titlePlacement: 'bogus', lines: [line('a', 5, 6), line('b', 3, 2), { id: 'c', start: 1, end: 2, text: 7 }, line('d', 1, 2), 'junk'] };
    const p = sane({ kind: 'lyrics', lyrics });
    expect(p.lyrics.lines.map((l) => l.start)).toEqual([1, 5]);
    expect(p.lyrics.titlePlacement).toBe('bottom-left');
    const many = sane({ kind: 'lyrics', lyrics: { lines: Array.from({ length: 3000 }, (_, i) => line(`n${i}`, i, i + 0.5)) } });
    expect(many.lyrics.lines.length).toBe(2000);
  });
  it('makes duplicate and missing line ids unique', () => {
    const p = sane({ kind: 'lyrics', lyrics: { lines: [line('d', 1, 2), line('d', 3, 4), { start: 5, end: 6, text: 'z' }] } });
    expect(new Set(p.lyrics.lines.map((l) => l.id)).size).toBe(3);
  });
  it('labels lyrics edits in the history', () => {
    expect(defaultLabel('lyrics')).toBe('Edited lyrics');
    expect(defaultLabel('kind')).toBe('Changed project type');
  });
});

describe('lyrics style block', () => {
  const styleOf = (style: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [], titlePlacement: 'top', style } }).lyrics.style;
  it('round trips a full style through save and load', () => {
    const p: Project = {
      ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain',
      lyrics: { ...defaultProject.lyrics, style: { presetId: 'candy', intensity: 0.6, preset: PRESETS.candy, tweaks: { depth: 1.2, glow: 0.8 }, font: 'bungee' } },
    };
    expect(roundTrip(p).lyrics.style).toEqual(p.lyrics.style);
  });
  it('loads the defaults when the block is missing', () => {
    expect(sane({ lyrics: { lines: [] } }).lyrics.style).toEqual(defaultStyle);
    expect(sanitizeProject({ ...defaultProject, lyrics: undefined }, new Set()).lyrics.style).toEqual(defaultStyle);
  });
  it('falls back for an unknown preset or font and clamps intensity', () => {
    expect(styleOf({ presetId: 'comic' }).presetId).toBe('gold');
    expect(styleOf({ font: 'comic' }).font).toBeNull();
    expect(styleOf({ intensity: 7 }).intensity).toBe(1);
    expect(styleOf({ intensity: NaN }).intensity).toBe(0);
    expect(styleOf({ intensity: 'loud' }).intensity).toBe(0);
  });
  it('drops a preset that is not valid', () => {
    const bad = JSON.parse(JSON.stringify(PRESETS.gold));
    bad.simple.layers.pop();
    expect(styleOf({ preset: bad }).preset).toBeNull();
    expect(styleOf({ preset: 'x' }).preset).toBeNull();
    expect(styleOf({ preset: PRESETS.fire }).preset).toEqual(PRESETS.fire);
  });
  it('keeps known tweaks clamped and drops everything else', () => {
    const tweaks = JSON.parse('{"depth": 99, "evil": 1, "glow": "x", "light": 0.1, "__proto__": {"bevel": 1.4}}');
    expect(styleOf({ tweaks }).tweaks).toEqual({ depth: 2.5, light: 0.5 });
    expect(styleOf({ tweaks: [1, 2] }).tweaks).toEqual({});
  });
});

describe('a saved font that the look cannot use', () => {
  it('loads as the look default', () => {
    expect(sane({ kind: 'lyrics', lyrics: { lines: [], style: { presetId: 'gold', font: 'anton' } } }).lyrics.style.font).toBeNull();
    expect(sane({ kind: 'lyrics', lyrics: { lines: [], style: { presetId: 'fire', font: 'anton' } } }).lyrics.style.font).toBe('anton');
  });
});

describe('a saved look from before streakColor', () => {
  it('keeps the colour edits and takes the shipped streak colour', () => {
    const edited = JSON.parse(JSON.stringify(PRESETS.candy));
    edited.simple.layers[0].mat.color = '#ff0000';
    delete edited.streakColor;
    const style = sane({ kind: 'lyrics', lyrics: { lines: [], style: { presetId: 'candy', preset: edited } } }).lyrics.style;
    expect(style.preset).not.toBeNull();
    expect(style.preset!.simple.layers[0].mat.color).toBe('#ff0000');
    expect(style.preset!.streakColor).toBe(PRESETS.candy.streakColor);
  });
  it('drops a preset whose streak colour is not a colour', () => {
    const bad = JSON.parse(JSON.stringify(PRESETS.gold));
    bad.streakColor = 'x';
    expect(sane({ kind: 'lyrics', lyrics: { lines: [], style: { preset: bad } } }).lyrics.style.preset).toBeNull();
  });
});

describe('lyrics intensity block', () => {
  const rng = (o: Record<string, unknown> = {}) => ({ id: 'i1', start: 1, end: 5, level: 0.8, fadeIn: 0.5, fadeOut: 0.5, curve: 'linear', ...o });
  const load = (intensity: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [], intensity } }).lyrics.intensity;
  it('round trips ranges and the drops switch', () => {
    const p: Project = {
      ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain',
      lyrics: { ...defaultProject.lyrics, intensity: { fromDrops: true, ranges: [{ id: 'i1', start: 1, end: 5, level: 0.8, fadeIn: 0.5, fadeOut: 1, curve: 'ease-out' }] } },
    };
    expect(roundTrip(p).lyrics.intensity).toEqual(p.lyrics.intensity);
  });
  it('loads the default when the block is missing or hostile', () => {
    expect(sane({ lyrics: { lines: [] } }).lyrics.intensity).toEqual({ ranges: [], fromDrops: false });
    expect(load(JSON.parse('{"__proto__":{"x":1}}'))).toEqual({ ranges: [], fromDrops: false });
    expect(load('x')).toEqual({ ranges: [], fromDrops: false });
    expect(load({ ranges: 'x', fromDrops: 'yes' })).toEqual({ ranges: [], fromDrops: false });
  });
  it('drops reversed, zero-length, negative-start and non-finite ranges', () => {
    const r = load({ ranges: [rng({ start: 5, end: 1 }), rng({ start: 2, end: 2 }), rng({ start: -1 }), rng({ start: NaN }), rng({ end: null }), rng({ level: 'x' }), 'junk', rng({ id: 'ok', start: 6, end: 8 })] }).ranges;
    expect(r.map((x) => x.id)).toEqual(['ok']);
  });
  it('clamps level, defaults bad fades and curves, and scales fades to fit', () => {
    const [a, b, c] = load({ ranges: [rng({ id: 'a', level: 9, fadeIn: -2, curve: 'wobble' }), rng({ id: 'b', level: -1, fadeIn: NaN, fadeOut: 'x' }), rng({ id: 'c', start: 20, end: 22, fadeIn: 4, fadeOut: 4 })] }).ranges;
    expect(a.level).toBe(1);
    expect(a.fadeIn).toBe(0);
    expect(a.curve).toBe('s-curve');
    expect(b.level).toBe(0);
    expect(b.fadeIn).toBe(0.5);
    expect(b.fadeOut).toBe(0.5);
    expect(c.fadeIn + c.fadeOut).toBeLessThanOrEqual(2 + 1e-9);
    expect(c.fadeIn).toBeCloseTo(c.fadeOut);
  });
  it('sorts, makes ids unique and caps at 500', () => {
    const r = load({ ranges: [rng({ id: 'd', start: 9, end: 10 }), rng({ id: 'd', start: 3, end: 4 }), { start: 1, end: 2, level: 1, fadeIn: 0, fadeOut: 0, curve: 'hard' }] }).ranges;
    expect(r.map((x) => x.start)).toEqual([1, 3, 9]);
    expect(new Set(r.map((x) => x.id)).size).toBe(3);
    const many = Array.from({ length: 501 }, (_, i) => rng({ id: `n${i}`, start: i, end: i + 0.5 }));
    expect(load({ ranges: many }).ranges).toHaveLength(500);
  });
});

describe('lyrics motion block', () => {
  const load = (motion: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [], motion } }).lyrics.motion;
  it('round trips a full motion block', () => {
    const p: Project = {
      ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain',
      lyrics: { ...defaultProject.lyrics, motion: { enter: 'move-in', exit: 'zoom-through', duration: 1.5, easing: 'ease-out', direction: 'up', overlap: 0.4, leadIn: 0.8, sway: 0.3 } },
    };
    expect(roundTrip(p).lyrics.motion).toEqual(p.lyrics.motion);
  });
  it('loads the defaults when the block is missing, a string or has prototype keys', () => {
    expect(sane({ lyrics: { lines: [] } }).lyrics.motion).toEqual(defaultMotion);
    expect(load('x')).toEqual(defaultMotion);
    expect(load(JSON.parse('{"__proto__":{"duration":2}}'))).toEqual(defaultMotion);
    expect(sanitizeProject({ ...defaultProject, lyrics: undefined }, new Set()).lyrics.motion).toEqual(defaultMotion);
  });
  it('falls back for unknown ids, easings and directions', () => {
    expect(load({ enter: 'wobble', exit: 5, easing: 'bounce', direction: 'diagonal' })).toEqual(defaultMotion);
  });
  it('clamps numbers and gives the default for non-numbers', () => {
    expect(load({ duration: 9 }).duration).toBe(3);
    expect(load({ duration: -1 }).duration).toBe(0);
    expect(load({ duration: NaN }).duration).toBe(0.5);
    expect(load({ duration: 'long' }).duration).toBe(0.5);
    expect(load({ overlap: 99, leadIn: -5 })).toMatchObject({ overlap: 3, leadIn: 0 });
    expect(load({ sway: 4 }).sway).toBe(1);
    expect(load({ sway: -4 }).sway).toBe(0);
    expect(load({ sway: Infinity }).sway).toBe(1);
  });
});

describe('a saved look with a shine', () => {
  it('round trips', () => {
    const preset = { ...PRESETS.gold, shine: { height: 0.5, slant: 0.3, width: 0.4, softness: 0.02, color: '#ffffff', strength: 1 } };
    const p: Project = { ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain', lyrics: { ...defaultProject.lyrics, style: { ...defaultStyle, preset } } };
    expect(roundTrip(p).lyrics.style.preset).toEqual(preset);
  });
});

describe('a saved camera', () => {
  const load = (camera: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [], style: { camera } } }).lyrics.style;
  it('round trips and is clamped', () => {
    expect(load({ x: -12, y: 7 }).camera).toEqual({ x: -12, y: 7 });
    expect(load({ x: 500, y: 0 }).camera).toEqual({ x: 30, y: 0 });
  });
  it('keeps a straight-on camera', () => {
    expect(load({ x: 0, y: 0 }).camera).toEqual({ x: 0, y: 0 });
  });
  it('is left out when missing, broken or at the default', () => {
    for (const bad of [undefined, 'x', 5, { x: NaN }, { x: -15, y: 0 }]) expect(load(bad)).not.toHaveProperty('camera');
  });
});

describe('a saved placement', () => {
  const load = (place: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [], style: { place } } }).lyrics.style;
  it('round trips', () => {
    const place = { col: -1, row: 1, x: 5, y: -5, size: 60 };
    expect(load(place).place).toEqual(place);
  });
  it('is left out when missing, junk or at the default', () => {
    for (const bad of [undefined, 'x', 7, [], { col: 0, row: 0, x: 0, y: 0, size: 100 }]) expect(load(bad)).not.toHaveProperty('place');
  });
});

describe('a saved 2D style', () => {
  const load = (flat: unknown) => sane({ kind: 'lyrics', lyrics: { lines: [], style: { flat } } }).lyrics.style;
  it('round trips', () => {
    const flat = { font: 'anton', text: '#112233', outline: '#445566', box: '#778899', glow: '#aabbcc', outlineWidth: 10, boxOn: true, boxOpacity: 80, glowAmount: 20, light: 30, gloss: 40, wear: 50, overspray: 60, flicker: false, stamp: true };
    expect(load(flat).flat).toEqual(flat);
  });
  it('is left out when there is none, and filled with defaults when broken', () => {
    for (const none of [undefined, null, 'x', 5, []]) expect(load(none)).not.toHaveProperty('flat');
    expect(load({}).flat?.font).toBe('inter');
  });
});
