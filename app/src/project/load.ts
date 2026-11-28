import { defaultLayoutFor, defaultProject } from '../model/types';
import type { Project, Mapping, Focus, Position, Dials, RatioOverride, Tempo } from '../model/types';
import { reseedMappingIds } from '../model/reactionPresets';
import { normalizeOffset } from '../analysis/tempoMath';
import { validSourceGrid } from '../media/sourceFps';
import { CURRENT_VERSION } from './schema';
import type { FileRef, ViewState } from './schema';
import {
  INTENSITY_CURVES, LAYOUT_IDS, LYRICS_LAYOUT_IDS, PROJECT_KINDS, TITLE_PLACEMENTS, TWEAK_IDS, WORD_SOURCES, TYPEFACE_IDS, WAVEFORM_STYLES, POSITIONS, CLIP_LENGTHS, CUT_EVERY, CUT_TRIGGERS, DIAL_IDS, SIGNAL_SOURCES, CURVES,
  REACTION_PRESETS, TEXT_SWAP_MODES, RATIOS, GRID_MODES, LANE_NAMES, CUT_ORDERS, CUT_PLAYBACKS, MEDIA_KINDS, WAVEFORM_SOURCES, STEM_ID_LIST,
  MARKER_KINDS, POINT_ACTIONS, RANGE_STATES,
} from './enums';
import { reseedLineIds, reseedRangeIds, defaultStyle, DEFAULT_FADE, MAX_RANGES, type IntensityData, type IntensityRange, type LyricLine, type LyricWord, type LyricsData, type LyricsStyle, type TweakId } from '../model/lyrics';
import { FONT_IDS } from '../lyrics/fontIds';
import { DIRECTIONS, EASINGS, MOTION_IDS, defaultMotion, type MotionSettings } from '../lyrics/motion';
import { validatePreset } from '../lyrics/presetCheck';
import { tweakRange } from '../lyrics/look';
import { DEFAULT_CAMERA, clampCamera } from '../lyrics/camera';
import { clampPlace, isDefaultPlace } from '../lyrics/place';
import { clampFlat } from '../lyrics/flat';
import { BLOCKED_FONTS, PRESETS, PRESET_IDS } from '../lyrics/presets';
import { MAX_MARKERS, SECTION_LABEL_MAX, reseedMarkerIds, sortMarkers, type Marker, type MarkerDraft } from '../model/markers';

export const MAX_FILE_BYTES = 5 * 1024 * 1024;
export type LoadResult = { ok: true; name: string; project: Project; files: FileRef[]; view: ViewState } | { ok: false; error: string };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const FORBIDDEN = new Set(['__proto__', 'constructor', 'prototype']);
// Own-property read that never follows the prototype chain or the forbidden keys.
function get(o: unknown, key: string): unknown {
  if (!isObj(o) || FORBIDDEN.has(key) || !Object.prototype.hasOwnProperty.call(o, key)) return undefined;
  return o[key];
}
const num = (v: unknown, lo: number, hi: number, fallback: number): number =>
  typeof v === 'number' && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : fallback;
const str = (v: unknown, max: number, fallback: string): string => (typeof v === 'string' ? v.slice(0, max) : fallback);
const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const hexColor = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX6.test(v) ? v : fallback);
function oneOf<T extends string | number>(v: unknown, list: readonly T[], fallback: T): T;
function oneOf<T extends string | number>(v: unknown, list: readonly T[], fallback: undefined): T | undefined;
function oneOf<T extends string | number>(v: unknown, list: readonly T[], fallback: T | undefined): T | undefined {
  return list.includes(v as T) ? (v as T) : fallback;
}

function focus(v: unknown, fb: Focus): Focus {
  return { x: num(get(v, 'x'), 0, 1, fb.x), y: num(get(v, 'y'), 0, 1, fb.y) };
}

function dials(v: unknown, fb: Dials): Dials {
  return {
    darken: num(get(v, 'darken'), 0, 1, fb.darken),
    textScale: num(get(v, 'textScale'), 0.5, 2, fb.textScale),
    position: oneOf<Position>(get(v, 'position'), POSITIONS, fb.position),
  };
}

function overrides(v: unknown): Project['overrides'] {
  const out: Project['overrides'] = {};
  for (const r of RATIOS) {
    const o = get(v, r);
    if (!isObj(o)) continue;
    const ov: RatioOverride = {};
    const d = get(o, 'darken');
    if (typeof d === 'number' && Number.isFinite(d)) ov.darken = num(d, 0, 1, 0);
    const s = get(o, 'textScale');
    if (typeof s === 'number' && Number.isFinite(s)) ov.textScale = num(s, 0.5, 2, 1);
    const p = oneOf<Position>(get(o, 'position'), POSITIONS, undefined);
    if (p) ov.position = p;
    const f = get(o, 'focus');
    if (isObj(f)) ov.focus = focus(f, { x: 0.5, y: 0.5 });
    out[r] = ov;
  }
  return out;
}

function tempo(v: unknown): Tempo | null {
  if (!isObj(v)) return null;
  const bpm = get(v, 'bpm'), offset = get(v, 'offset');
  if (typeof bpm !== 'number' || !Number.isFinite(bpm) || bpm < 40 || bpm > 300) return null;
  if (typeof offset !== 'number' || !Number.isFinite(offset)) return null;
  return { bpm, offset: normalizeOffset(offset, bpm) };
}

function mappings(v: unknown): Mapping[] {
  const out: Mapping[] = [];
  if (!Array.isArray(v)) return out;
  const seen = new Set<string>();
  // Local, bounded id source: independent of the global counter, skips everything already used.
  let n = 0;
  const fresh = () => { let id: string; do { id = `m${++n}`; } while (seen.has(id)); return id; };
  for (const e of v.slice(0, 1024)) {
    if (out.length >= 64) break;
    if (!isObj(e)) continue;
    const dial = oneOf(get(e, 'dial'), DIAL_IDS, undefined);
    const source = oneOf(get(e, 'source'), SIGNAL_SOURCES, undefined);
    if (!dial || !source) continue;
    const rawId = get(e, 'id');
    const id = typeof rawId === 'string' && rawId.length >= 1 && rawId.length <= 64 && !seen.has(rawId) ? rawId : fresh();
    seen.add(id);
    out.push({
      id, dial, source,
      amount: num(get(e, 'amount'), 0, 1, 0.5), curve: oneOf(get(e, 'curve'), CURVES, 'linear'),
      attack: num(get(e, 'attack'), 0, 1, 0), release: num(get(e, 'release'), 0, 1, 0.2),
      threshold: num(get(e, 'threshold'), 0, 0.95, 0), invert: bool(get(e, 'invert'), false),
    });
  }
  return out;
}

function reaction(v: unknown): Project['reaction'] {
  if (!isObj(v)) {
    const d = defaultProject.reaction;
    return { ...d, mappings: d.mappings.map((m) => ({ ...m })) };
  }
  return {
    preset: oneOf(get(v, 'preset'), REACTION_PRESETS, 'custom'),
    mappings: mappings(get(v, 'mappings')),
    textSwap: oneOf(get(v, 'textSwap'), TEXT_SWAP_MODES, 'off'),
  };
}

function idList(v: unknown, mediaIds: Set<string>): string[] {
  const out: string[] = [];
  if (!Array.isArray(v)) return out;
  const seen = new Set<string>();
  for (const e of v) {
    if (out.length >= 256) break;
    if (typeof e === 'string' && mediaIds.has(e) && !seen.has(e)) { seen.add(e); out.push(e); }
  }
  return out;
}

const MAX_T = 86400;
const validId = (v: unknown): v is string => typeof v === 'string' && v.length >= 1 && v.length <= 64;

function markers(v: unknown): Marker[] {
  if (!Array.isArray(v)) return [];
  const list = v.slice(0, 4 * MAX_MARKERS);
  // ids that are valid somewhere in the list are never handed out as fresh ids
  const taken = new Set(list.filter(isObj).map((e) => get(e, 'id')).filter(validId));
  const seen = new Set<string>();
  let n = 0;
  const fresh = () => { let id: string; do { id = `k${++n}`; } while (seen.has(id) || taken.has(id)); return id; };
  const out: Marker[] = [];
  for (const e of list) {
    if (out.length >= MAX_MARKERS) break;
    if (!isObj(e)) continue;
    const kind = oneOf(get(e, 'kind'), MARKER_KINDS, undefined);
    const t = get(e, 't');
    if (!kind || typeof t !== 'number' || !Number.isFinite(t) || t < 0) continue;
    const time = Math.min(t, MAX_T);
    let draft: MarkerDraft;
    if (kind === 'point') {
      const action = oneOf(get(e, 'action'), POINT_ACTIONS, undefined);
      if (!action) continue;
      draft = { kind, t: time, action };
    } else if (kind === 'range') {
      const state = oneOf(get(e, 'state'), RANGE_STATES, undefined);
      const end = get(e, 'end');
      if (!state || typeof end !== 'number' || !Number.isFinite(end) || !(end > t)) continue;
      const e2 = Math.min(end, MAX_T);
      if (!(e2 > time)) continue;
      draft = { kind, t: time, end: e2, state };
    } else {
      draft = { kind, t: time, label: str(get(e, 'label'), SECTION_LABEL_MAX, '') };
    }
    const rawId = get(e, 'id');
    const id = validId(rawId) && !seen.has(rawId) ? rawId : fresh();
    seen.add(id);
    out.push({ ...draft, id } as Marker);
  }
  return sortMarkers(out);
}

const MAX_LINES = 2000;
const MAX_WORDS = 200;

function lyricWords(v: unknown): LyricWord[] | undefined {
  if (!Array.isArray(v)) return undefined;
  const out: LyricWord[] = [];
  for (const e of v.slice(0, MAX_WORDS)) {
    const start = get(e, 'start'), end = get(e, 'end'), text = get(e, 'text');
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) || end < start || start < 0 || typeof text !== 'string') continue;
    out.push({ start: Math.min(start, MAX_T), end: Math.min(end, MAX_T), text: text.slice(0, 100), source: oneOf(get(e, 'source'), WORD_SOURCES, 'estimated') });
  }
  return out.length ? out : undefined;
}

function lyricsStyle(v: unknown): LyricsStyle {
  const rawTweaks = get(v, 'tweaks');
  const tweaks: Partial<Record<TweakId, number>> = {};
  for (const id of TWEAK_IDS) {
    const t = get(rawTweaks, id);
    if (typeof t === 'number' && Number.isFinite(t)) tweaks[id] = Math.min(tweakRange(id).max, Math.max(tweakRange(id).min, t));
  }
  const presetId = oneOf(get(v, 'presetId'), PRESET_IDS, defaultStyle.presetId);
  const font = oneOf(get(v, 'font'), FONT_IDS, undefined) ?? null;
  const rawCamera = get(v, 'camera');
  const camera = clampCamera({ x: num(get(rawCamera, 'x'), -Infinity, Infinity, DEFAULT_CAMERA.x), y: num(get(rawCamera, 'y'), -Infinity, Infinity, DEFAULT_CAMERA.y) });
  const place = clampPlace(get(v, 'place'));
  return {
    ...(isDefaultPlace(place) ? {} : { place }),
    ...(isObj(get(v, 'flat')) && !Array.isArray(get(v, 'flat')) ? { flat: clampFlat(get(v, 'flat')) } : {}),
    ...(camera.x !== DEFAULT_CAMERA.x || camera.y !== DEFAULT_CAMERA.y ? { camera } : {}),
    presetId,
    intensity: num(get(v, 'intensity'), 0, 1, defaultStyle.intensity),
    preset: validatePreset(get(v, 'preset'), { streakColor: PRESETS[presetId].streakColor }),
    tweaks,
    font: font && BLOCKED_FONTS[presetId]?.includes(font) ? null : font,
  };
}

function lyricsIntensity(v: unknown): IntensityData {
  const list = get(v, 'ranges');
  const taken = new Set(Array.isArray(list) ? list.filter(isObj).map((e) => get(e, 'id')).filter(validId) : []);
  const seen = new Set<string>();
  let n = 0;
  const fresh = () => { let id: string; do { id = `i${++n}`; } while (seen.has(id) || taken.has(id)); return id; };
  const ranges: IntensityRange[] = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (ranges.length >= MAX_RANGES) break;
    const start = get(e, 'start'), end = get(e, 'end'), level = get(e, 'level');
    if (typeof start !== 'number' || typeof end !== 'number' || typeof level !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) || !Number.isFinite(level)) continue;
    if (start < 0 || end <= start) continue;
    const s = Math.min(start, MAX_T), t = Math.min(end, MAX_T);
    if (t <= s) continue;
    const fade = (x: unknown) => (typeof x === 'number' && Number.isFinite(x) ? Math.max(0, x) : DEFAULT_FADE);
    let fadeIn = fade(get(e, 'fadeIn')), fadeOut = fade(get(e, 'fadeOut'));
    const room = t - s;
    if (fadeIn + fadeOut > room) { const k = room / (fadeIn + fadeOut); fadeIn *= k; fadeOut *= k; }
    const rawId = get(e, 'id');
    const id = validId(rawId) && !seen.has(rawId) ? rawId : fresh();
    seen.add(id);
    ranges.push({ id, start: s, end: t, level: Math.min(1, Math.max(0, level)), fadeIn, fadeOut, curve: oneOf(get(e, 'curve'), INTENSITY_CURVES, 's-curve') });
  }
  ranges.sort((a, b) => a.start - b.start);
  reseedRangeIds(ranges);
  return { ranges, fromDrops: bool(get(v, 'fromDrops'), false) };
}

function lyricsMotion(v: unknown): MotionSettings {
  const d = defaultMotion;
  return {
    enter: oneOf(get(v, 'enter'), MOTION_IDS, d.enter),
    exit: oneOf(get(v, 'exit'), MOTION_IDS, d.exit),
    duration: num(get(v, 'duration'), 0, 3, d.duration),
    easing: oneOf(get(v, 'easing'), EASINGS, d.easing),
    direction: oneOf(get(v, 'direction'), DIRECTIONS, d.direction),
    overlap: num(get(v, 'overlap'), 0, 3, d.overlap),
    leadIn: num(get(v, 'leadIn'), 0, 3, d.leadIn),
    sway: num(get(v, 'sway'), 0, 1, d.sway),
  };
}

function lyrics(v: unknown): LyricsData {
  const d = defaultProject.lyrics;
  const list = get(v, 'lines');
  const taken = new Set(Array.isArray(list) ? list.filter(isObj).map((e) => get(e, 'id')).filter(validId) : []);
  const seen = new Set<string>();
  let n = 0;
  const fresh = () => { let id: string; do { id = `l${++n}`; } while (seen.has(id) || taken.has(id)); return id; };
  const lines: LyricLine[] = [];
  for (const e of Array.isArray(list) ? list : []) {
    if (lines.length >= MAX_LINES) break;
    const start = get(e, 'start'), end = get(e, 'end'), text = get(e, 'text');
    if (typeof start !== 'number' || typeof end !== 'number' || !Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start || typeof text !== 'string') continue;
    const rawId = get(e, 'id');
    const id = validId(rawId) && !seen.has(rawId) ? rawId : fresh();
    seen.add(id);
    const words = lyricWords(get(e, 'words'));
    lines.push({ id, start: Math.min(start, MAX_T), end: Math.min(end, MAX_T), text: text.slice(0, 500), ...(words ? { words } : {}), ...(get(e, 'glint') === true ? { glint: true as const } : {}) });
  }
  lines.sort((a, b) => a.start - b.start);
  reseedLineIds(lines);
  return { lines, titlePlacement: oneOf(get(v, 'titlePlacement'), TITLE_PLACEMENTS, d.titlePlacement), style: lyricsStyle(get(v, 'style')), intensity: lyricsIntensity(get(v, 'intensity')), motion: lyricsMotion(get(v, 'motion')) };
}

export function sanitizeProject(raw: unknown, mediaIds: Set<string>): Project {
  const d = defaultProject;
  const text = get(raw, 'text');
  const alt = get(raw, 'textAlternates');
  const clip = get(raw, 'clip');
  const bg = get(raw, 'background');
  const wr = get(raw, 'waveRange');
  const cuts = get(raw, 'cuts');
  const dir = get(raw, 'direction');
  const mediaId = get(bg, 'mediaId');

  let rest = num(get(wr, 'rest'), 0, 0.9, d.waveRange.rest);
  let peak = num(get(wr, 'peak'), 0.2, 1, d.waveRange.peak);
  if (peak < rest + 0.1) {
    peak = rest + 0.1;
    if (peak > 1) { peak = 1; rest = peak - 0.1; }
  }

  const kind = oneOf(get(raw, 'kind'), PROJECT_KINDS, d.kind);
  const project: Project = {
    kind,
    lyrics: lyrics(get(raw, 'lyrics')),
    text: {
      smallCaps: str(get(text, 'smallCaps'), 200, d.text.smallCaps),
      title: str(get(text, 'title'), 200, d.text.title),
      artist: str(get(text, 'artist'), 200, d.text.artist),
      tempo: str(get(text, 'tempo'), 200, d.text.tempo),
      key: str(get(text, 'key'), 200, d.text.key),
      showTempo: bool(get(text, 'showTempo'), d.text.showTempo),
      tempoAuto: bool(get(text, 'tempoAuto'), d.text.tempoAuto),
    },
    layoutId: kind === 'lyrics' ? oneOf(get(raw, 'layoutId'), LYRICS_LAYOUT_IDS, defaultLayoutFor(kind)) : oneOf(get(raw, 'layoutId'), LAYOUT_IDS, defaultLayoutFor(kind)),
    typefaceId: oneOf(get(raw, 'typefaceId'), TYPEFACE_IDS, d.typefaceId),
    waveformStyle: oneOf(get(raw, 'waveformStyle'), WAVEFORM_STYLES, d.waveformStyle),
    waveformSource: oneOf(get(raw, 'waveformSource'), WAVEFORM_SOURCES, d.waveformSource),
    accent: hexColor(get(raw, 'accent'), d.accent),
    textColor: hexColor(get(raw, 'textColor'), d.textColor),
    dials: dials(get(raw, 'dials'), d.dials),
    overrides: overrides(get(raw, 'overrides')),
    clip: {
      start: num(get(clip, 'start'), 0, 86400, d.clip.start),
      length: oneOf(get(clip, 'length'), CLIP_LENGTHS, d.clip.length),
    },
    background: {
      mediaId: typeof mediaId === 'string' && mediaIds.has(mediaId) ? mediaId : null,
      focus: focus(get(bg, 'focus'), d.background.focus),
    },
    tempo: tempo(get(raw, 'tempo')),
    reaction: reaction(get(raw, 'reaction')),
    textAlternates: [0, 1].map((i) => str(Array.isArray(alt) ? alt[i] : undefined, 200, '')),
    waveRange: { rest, peak },
    cuts: {
      enabled: bool(get(cuts, 'enabled'), d.cuts.enabled),
      pool: idList(get(cuts, 'pool'), mediaIds),
      every: oneOf(get(cuts, 'every'), CUT_TRIGGERS, d.cuts.every),
      minGap: num(get(cuts, 'minGap'), 0.2, 4, d.cuts.minGap),
      order: oneOf(get(cuts, 'order'), CUT_ORDERS, d.cuts.order),
      seed: Math.round(num(get(cuts, 'seed'), 0, 1e9, d.cuts.seed)),
      playback: oneOf(get(cuts, 'playback'), CUT_PLAYBACKS, d.cuts.playback),
    },
    direction: {
      enabled: bool(get(dir, 'enabled'), d.direction.enabled),
      every: oneOf(get(dir, 'every'), CUT_EVERY, d.direction.every),
      minGap: num(get(dir, 'minGap'), 0.2, 4, d.direction.minGap),
    },
    markers: markers(get(raw, 'markers')),
  };
  reseedMappingIds(project.reaction.mappings);
  reseedMarkerIds(project.markers);
  return project;
}

export function migrate(
  raw: Record<string, unknown>, from: number, to: number,
  table: Record<number, (r: Record<string, unknown>) => Record<string, unknown>> = {},
): Record<string, unknown> {
  let cur = raw;
  for (let v = from; v < to; v++) {
    const step = table[v];
    if (step) cur = step(cur);
  }
  return cur;
}

function fileRefs(v: unknown): FileRef[] {
  const out: FileRef[] = [];
  if (!Array.isArray(v)) return out;
  const seen = new Set<string>();
  let haveTrack = false;
  for (const e of v) {
    if (out.length >= 300) break;
    if (!isObj(e)) continue;
    const role = get(e, 'role'), name = get(e, 'name'), type = get(e, 'type');
    const size = get(e, 'size'), lm = get(e, 'lastModified');
    // A stem ref needs a known stem id; its ref id is always `stem:<id>`, so a second ref for that stem is a duplicate.
    const stem = role === 'stem' ? oneOf(get(e, 'stem'), STEM_ID_LIST, undefined) : undefined;
    if (role === 'stem' && !stem) continue;
    const id = stem ? `stem:${stem}` : get(e, 'id');
    if (typeof id !== 'string' || id.length < 1 || id.length > 64 || seen.has(id)) continue;
    if (role !== 'track' && role !== 'media' && role !== 'stem') continue;
    if (role === 'track' ? haveTrack : id === 'track') continue; // one track; 'track' is its reserved id
    if (role === 'media' && id.startsWith('stem:')) continue; // 'stem:<id>' is reserved for stem refs
    if (typeof name !== 'string' || name.length > 260 || typeof type !== 'string' || type.length > 100) continue;
    if (typeof size !== 'number' || !Number.isFinite(size) || size < 0) continue;
    if (typeof lm !== 'number' || !Number.isFinite(lm) || lm < 0) continue;
    const ref: FileRef = stem ? { id, role, stem, name, size, type, lastModified: lm } : { id, role, name, size, type, lastModified: lm };
    if (role === 'media') {
      const kind = oneOf(get(e, 'kind'), MEDIA_KINDS, undefined);
      if (!kind) continue;
      ref.kind = kind;
      const tags = get(e, 'tags');
      if (Array.isArray(tags)) ref.tags = tags.slice(0, 50).filter((t): t is string => typeof t === 'string').map((t) => t.slice(0, 40));
      const a = get(e, 'inPoint'), b = get(e, 'outPoint');
      if (typeof a === 'number' && typeof b === 'number' && Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b > a) { ref.inPoint = a; ref.outPoint = b; }
      const grid = validSourceGrid(get(e, 'sourceFps'), get(e, 'sourcePhase'));
      if (grid) { ref.sourceFps = grid.fps; ref.sourcePhase = grid.phase; }
    }
    if (role === 'track') haveTrack = true;
    seen.add(id);
    out.push(ref);
  }
  return out;
}

function viewState(v: unknown): ViewState {
  const ml = get(v, 'mutedLanes');
  const muted = { kick: false, snare: false, hat: false };
  for (const l of LANE_NAMES) muted[l] = bool(get(ml, l), false);
  return { ratio: oneOf(get(v, 'ratio'), RATIOS, '9:16'), grid: oneOf(get(v, 'grid'), GRID_MODES, 'bars'), mutedLanes: muted };
}

export function loadProject(text: string): LoadResult {
  const notProject: LoadResult = { ok: false, error: 'This is not a Reel Maker project file.' };
  if (typeof text !== 'string') return notProject;
  if (text.length > MAX_FILE_BYTES) return { ok: false, error: 'This file is too large to be a project.' };
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return { ok: false, error: 'This file is not valid JSON.' }; }
  if (!isObj(parsed) || get(parsed, 'app') !== 'mvt') return notProject;
  const version = get(parsed, 'version');
  if (typeof version !== 'number' || !Number.isInteger(version) || version < 1) return notProject;
  if (version > CURRENT_VERSION) return { ok: false, error: 'This project was saved by a newer version of the app.' };
  try {
    const raw = migrate(parsed, version, CURRENT_VERSION);
    const files = fileRefs(get(raw, 'files'));
    const mediaIds = new Set(files.filter((f) => f.role === 'media').map((f) => f.id));
    return {
      ok: true,
      name: str(get(raw, 'name'), 100, 'Untitled'),
      project: sanitizeProject(get(raw, 'project'), mediaIds),
      files,
      view: viewState(get(raw, 'view')),
    };
  } catch {
    return notProject;
  }
}
