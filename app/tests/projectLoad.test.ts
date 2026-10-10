import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { presetReaction, newMappingId, reseedMappingIds } from '../src/model/reactionPresets';
import { CURRENT_VERSION, serializeProject } from '../src/project/schema';
import { layouts } from '../src/layouts/registry';
import { typefaces } from '../src/layouts/typefaces';
import { DIAL_IDS, LAYOUT_IDS, MARKER_KINDS, POINT_ACTIONS, RANGE_STATES, SIGNAL_SOURCES, TYPEFACE_IDS } from '../src/project/enums';
import { newMarkerId, sortMarkers, type Marker } from '../src/model/markers';
import { loadProject, migrate, sanitizeProject, MAX_FILE_BYTES } from '../src/project/load';

const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
const media = (id: string, kind: 'image' | 'video' = 'image') => ({ id, name: `${id}.png`, kind, tags: ['a'], inPoint: 0, outPoint: kind === 'video' ? 4 : 0, file: { size: 10, type: 'image/png', lastModified: 1 } });
const roundTrip = (project = defaultProject, m = [media('x1'), media('x2')]) => {
  const file = serializeProject({ name: 'My', project, view, track: { name: 't.wav', size: 100, type: 'audio/wav', lastModified: 5 }, media: m });
  return loadProject(JSON.stringify(file));
};

describe('serialize / load round trip', () => {
  it('a default project loads back equal (mapping ids aside)', () => {
    const r = roundTrip();
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.project).toEqual(defaultProject);
    expect(r.name).toBe('My');
    expect(r.files.map((f) => f.id)).toEqual(['track', 'x1', 'x2']);
    expect(r.files[1]).toMatchObject({ role: 'media', kind: 'image', name: 'x1.png', tags: ['a'] });
    expect(r.view).toEqual(view);
  });
  it('keeps settings and drops pool ids that point at no file', () => {
    const p = { ...defaultProject, cuts: { ...defaultProject.cuts, enabled: true, pool: ['x1', 'gone', 'x2', 'x1'] }, background: { ...defaultProject.background, mediaId: 'x2' } };
    const r = roundTrip(p);
    if (!r.ok) throw new Error('should load');
    expect(r.project.cuts.pool).toEqual(['x1', 'x2']);
    expect(r.project.background.mediaId).toBe('x2');
    const q = roundTrip({ ...p, background: { ...p.background, mediaId: 'gone' } });
    if (!q.ok) throw new Error('should load');
    expect(q.project.background.mediaId).toBeNull();
  });
  it('current version is 1', () => expect(CURRENT_VERSION).toBe(1));
});

describe('loadProject errors', () => {
  it('rejects bad input without throwing', () => {
    expect(loadProject('not json').ok).toBe(false);
    expect(loadProject('[]').ok).toBe(false);
    expect(loadProject(JSON.stringify({ app: 'other', version: 1 })).ok).toBe(false);
    expect(loadProject(JSON.stringify({ app: 'mvt', version: 'x' })).ok).toBe(false);
    expect(loadProject('x'.repeat(MAX_FILE_BYTES + 1)).ok).toBe(false);
    const newer = loadProject(JSON.stringify({ app: 'mvt', version: CURRENT_VERSION + 1 }));
    expect(newer.ok).toBe(false);
    if (!newer.ok) expect(newer.error).toMatch(/newer version/);
  });
  it('a minimal valid file loads with defaults', () => {
    const r = loadProject(JSON.stringify({ app: 'mvt', version: 1 }));
    expect(r.ok).toBe(true);
    if (r.ok) { expect(r.project).toEqual(defaultProject); expect(r.files).toEqual([]); expect(r.name).toBe('Untitled'); }
  });
});

describe('sanitizeProject', () => {
  const none = new Set<string>();
  it('falls back to defaults for wrong types and unknown keys', () => {
    const p = sanitizeProject({ layoutId: 7, accent: 'red', dials: 'x', clip: [], evil: 1 }, none);
    expect(p.layoutId).toBe(defaultProject.layoutId);
    expect(p.accent).toBe(defaultProject.accent);
    expect(p.dials).toEqual(defaultProject.dials);
    expect(p.clip).toEqual(defaultProject.clip);
    expect('evil' in p).toBe(false);
  });
  it('clamps numbers and rejects non-finite values', () => {
    const p = sanitizeProject({ dials: { darken: 5, textScale: -3, position: 'center' }, clip: { start: -4, length: 99 }, tempo: { bpm: 5, offset: 0 }, cuts: { minGap: 99, seed: 1e12, enabled: true }, direction: { minGap: 0 }, waveRange: { rest: 0.95, peak: 0.1 } }, none);
    expect(p.dials).toEqual({ darken: 1, textScale: 0.5, position: 'center' });
    expect(p.clip).toEqual({ start: 0, length: defaultProject.clip.length });
    expect(p.tempo).toBeNull();
    expect(p.cuts.minGap).toBe(4);
    expect(p.cuts.seed).toBe(1e9);
    expect(p.direction.minGap).toBe(0.2);
    expect(p.waveRange.rest).toBeLessThanOrEqual(0.9);
    expect(p.waveRange.peak - p.waveRange.rest).toBeGreaterThanOrEqual(0.1 - 1e-9);
    const q = sanitizeProject({ dials: { darken: Number.NaN, textScale: Infinity } }, none);
    expect(q.dials.darken).toBe(defaultProject.dials.darken);
    expect(q.dials.textScale).toBe(defaultProject.dials.textScale);
  });
  it('normalises a tempo offset into the bar', () => {
    const p = sanitizeProject({ tempo: { bpm: 120, offset: 5 } }, none);
    expect(p.tempo!.bpm).toBe(120);
    expect(p.tempo!.offset).toBeGreaterThanOrEqual(0);
    expect(p.tempo!.offset).toBeLessThan(2);
  });
  it('truncates long strings and keeps exactly two alternates', () => {
    const p = sanitizeProject({ text: { title: 'x'.repeat(5000) }, textAlternates: ['a'] }, none);
    expect(p.text.title.length).toBe(200);
    expect(p.textAlternates).toEqual(['a', '']);
  });
  it('validates mappings, drops bad ones and de-duplicates ids', () => {
    const good = { id: 'm5', dial: 'zoom', source: 'kick', amount: 2, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false };
    const p = sanitizeProject({ reaction: { preset: 'custom', textSwap: 'bar', mappings: [good, { ...good }, { ...good, id: 'm6', dial: 'nope' }, 42] } }, none);
    expect(p.reaction.mappings).toHaveLength(2);
    expect(p.reaction.mappings[0].amount).toBe(1);
    expect(new Set(p.reaction.mappings.map((m) => m.id)).size).toBe(2);
    expect(p.reaction.textSwap).toBe('bar');
  });
  it('a missing reaction becomes the subtle preset', () => {
    expect(sanitizeProject({}, none).reaction.preset).toBe('subtle');
  });
  it('accepts the Markers cut trigger for cuts but not for direction', () => {
    const p = sanitizeProject({ cuts: { every: 'marker' }, direction: { every: 'marker' } }, new Set());
    expect(p.cuts.every).toBe('marker');
    expect(p.direction.every).toBe('bar');
  });
  it('is safe against prototype pollution', () => {
    const text = '{"app":"mvt","version":1,"project":{"__proto__":{"polluted":1},"constructor":{"prototype":{"polluted":2}},"dials":{"__proto__":{"polluted":3}}}}';
    const r = loadProject(text);
    expect(r.ok).toBe(true);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
  });
  it('survives deeply nested and huge junk', () => {
    let nested: unknown = 1;
    for (let i = 0; i < 2000; i++) nested = { a: nested };
    expect(() => sanitizeProject({ text: nested, reaction: nested, cuts: nested }, none)).not.toThrow();
    const many = { reaction: { mappings: Array.from({ length: 5000 }, () => ({ id: 'a', dial: 'zoom', source: 'kick' })) } };
    expect(sanitizeProject(many, none).reaction.mappings.length).toBeLessThanOrEqual(64);
  });
});

describe('migrate', () => {
  it('applies each step from `from` up to `to`', () => {
    const table = { 1: (r: Record<string, unknown>) => ({ ...r, a: 1 }), 2: (r: Record<string, unknown>) => ({ ...r, b: 2 }) };
    expect(migrate({}, 1, 3, table)).toEqual({ a: 1, b: 2 });
    expect(migrate({ x: 1 }, 2, 3, table)).toEqual({ x: 1, b: 2 });
    expect(migrate({ x: 1 }, 3, 3, table)).toEqual({ x: 1 });
  });
});

describe('mapping id reseeding', () => {
  it('new ids never collide with loaded ones', () => {
    reseedMappingIds([{ id: 'm40' }, { id: 'm7' }, { id: 'custom' }]);
    const id = newMappingId();
    expect(Number(id.slice(1))).toBeGreaterThan(40);
    const ids = presetReaction('punchy').mappings.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    reseedMappingIds([{ id: 'm2' }]);
    expect(Number(newMappingId().slice(1))).toBeGreaterThan(40); // never lowers the counter
  });
});

describe('hostile mapping ids', () => {
  const hostile = () => JSON.stringify({ app: 'mvt', version: 1, project: { reaction: { preset: 'custom', mappings: [
    { id: 'm100000000000000000000', dial: 'zoom', source: 'kick' },
    { id: 'm100000000000000000000', dial: 'zoom', source: 'kick' },
    { id: 'a', dial: 'flash', source: 'snare' }, { id: 'a', dial: 'flash', source: 'snare' },
  ] } } });
  it('terminates, keeps ids unique, and newMappingId still advances', () => {
    for (let i = 0; i < 2; i++) {
      const r = loadProject(hostile());
      expect(r.ok).toBe(true);
      if (!r.ok) return;
      const ids = r.project.reaction.mappings.map((m) => m.id);
      expect(ids).toHaveLength(4);
      expect(new Set(ids).size).toBe(4);
    }
    const a = newMappingId(), b = newMappingId();
    expect(a).not.toBe(b);
  });
});

describe('enum lists match the registries', () => {
  it('layouts and typefaces', () => {
    expect(new Set(LAYOUT_IDS)).toEqual(new Set(layouts.map((l) => l.id)));
    expect(new Set(TYPEFACE_IDS)).toEqual(new Set(typefaces.map((f) => f.id)));
  });
});

describe('file refs and clip start hardening', () => {
  const base = { app: 'mvt', version: 1 };
  const r = (id: string, role: string, extra: object = {}) => ({ id, role, name: `${id}.x`, size: 1, type: 't', lastModified: 1, ...extra });
  it('keeps only the first track ref', () => {
    const out = loadProject(JSON.stringify({ ...base, files: [r('track', 'track'), r('t2', 'track'), r('a', 'media', { kind: 'image' })] }));
    expect(out.ok && out.files.map((f) => f.id)).toEqual(['track', 'a']);
  });
  it("rejects a media ref whose id is 'track'", () => {
    const out = loadProject(JSON.stringify({ ...base, files: [r('track', 'media', { kind: 'image' }), r('a', 'media', { kind: 'image' })] }));
    expect(out.ok && out.files.map((f) => f.id)).toEqual(['a']);
  });
  it("rejects a media ref whose id starts with 'stem:' so it cannot displace a stem ref", () => {
    const out = loadProject(JSON.stringify({ ...base, files: [r('stem:drums', 'media', { kind: 'image' }), r('x', 'stem', { stem: 'drums', name: 'd.wav' })] }));
    expect(out.ok && out.files.map((f) => [f.id, f.role])).toEqual([['stem:drums', 'stem']]);
  });
  it('caps clip.start at 86400', () => {
    expect(sanitizeProject({ clip: { start: 1e12, length: 30 } }, new Set()).clip.start).toBe(86400);
  });
});

describe('stem refs', () => {
  const base = { app: 'mvt', version: 1 };
  const r = (id: string, role: string, extra: object = {}) => ({ id, role, name: `${id}.x`, size: 1, type: 't', lastModified: 1, ...extra });
  const stem = (id: 'drums' | 'bass', size = 7) => ({ id, name: `${id}.wav`, size, type: 'audio/wav', lastModified: 3 });
  const ids = (text: string) => { const out = loadProject(text); return out.ok ? out.files.map((f) => f.id) : null; };

  it('round trip: written after the track and before the media, and read back the same', () => {
    const file = serializeProject({
      name: 'S', project: defaultProject, view, track: { name: 't.wav', size: 100, type: 'audio/wav', lastModified: 5 },
      stems: [stem('drums'), stem('bass', 9)], media: [media('x1')],
    });
    expect(file.files.map((f) => f.id)).toEqual(['track', 'stem:drums', 'stem:bass', 'x1']);
    expect(file.files[1]).toEqual({ id: 'stem:drums', role: 'stem', stem: 'drums', name: 'drums.wav', size: 7, type: 'audio/wav', lastModified: 3 });
    const out = loadProject(JSON.stringify(file));
    if (!out.ok) throw new Error('should load');
    expect(out.files.slice(0, 3)).toEqual(file.files.slice(0, 3));
    expect(out.files.map((f) => f.id)).toEqual(['track', 'stem:drums', 'stem:bass', 'x1']);
  });
  it('old files without stems load unchanged (no stem refs)', () => {
    const out = roundTrip();
    expect(out.ok && out.files.some((f) => f.role === 'stem')).toBe(false);
  });
  it('keeps the first ref per stem id and forces the id to stem:<id>', () => {
    expect(ids(JSON.stringify({ ...base, files: [r('whatever', 'stem', { stem: 'drums' }), r('stem:drums', 'stem', { stem: 'drums' }), r('b', 'stem', { stem: 'bass' })] })))
      .toEqual(['stem:drums', 'stem:bass']);
    const out = loadProject(JSON.stringify({ ...base, files: [r('x', 'stem', { stem: 'drums', name: 'first.wav' }), r('y', 'stem', { stem: 'drums', name: 'second.wav' })] }));
    expect(out.ok && out.files.map((f) => [f.id, f.name, f.stem])).toEqual([['stem:drums', 'first.wav', 'drums']]);
  });
  it('drops unknown stem ids and a stem role without a stem field', () => {
    expect(ids(JSON.stringify({ ...base, files: [r('a', 'stem', { stem: 'piano' }), r('b', 'stem'), r('c', 'stem', { stem: 7 }), r('d', 'stem', { stem: '__proto__' })] }))).toEqual([]);
  });
  it('a stem ref still needs a valid name, size, type and date', () => {
    expect(ids(JSON.stringify({ ...base, files: [r('a', 'stem', { stem: 'drums', size: -1 }), r('b', 'stem', { stem: 'bass', name: 5 })] }))).toEqual([]);
  });
  it('stems count against the 300-ref cap', () => {
    const files = [r('s1', 'stem', { stem: 'drums' }), r('s2', 'stem', { stem: 'bass' }), ...Array.from({ length: 300 }, (_, i) => r(`m${i}`, 'media', { kind: 'image' }))];
    const got = ids(JSON.stringify({ ...base, files }))!;
    expect(got).toHaveLength(300);
    expect(got.slice(0, 3)).toEqual(['stem:drums', 'stem:bass', 'm0']);
  });
  it('stem ids are not media ids (a pool entry naming a stem is dropped)', () => {
    const out = loadProject(JSON.stringify({ ...base, files: [r('s', 'stem', { stem: 'drums' })], project: { cuts: { pool: ['stem:drums'] }, background: { mediaId: 'stem:drums' } } }));
    if (!out.ok) throw new Error('should load');
    expect(out.project.cuts.pool).toEqual([]);
    expect(out.project.background.mediaId).toBeNull();
  });
});

describe('text nudge dial in projects', () => {
  it('a textNudge mapping survives sanitizeProject and the dial list includes it', () => {
    const m = { id: 'm1', dial: 'textNudge', source: 'kick', amount: 1, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false };
    const p = sanitizeProject({ reaction: { preset: 'custom', textSwap: 'off', mappings: [m] } }, new Set());
    expect(p.reaction.mappings.map((x) => x.dial)).toEqual(['textNudge']);
    expect(DIAL_IDS).toContain('textNudge');
  });
});

describe('markers in projects', () => {
  const ms: Marker[] = [
    { id: 'k1', kind: 'point', t: 5, action: 'flash' },
    { id: 'k2', kind: 'range', t: 2, end: 4, state: 'freeze' },
    { id: 'k3', kind: 'section', t: 0, label: 'Intro' },
  ];
  it('round trips markers; old files and junk load as an empty list', () => {
    const p = { ...defaultProject, markers: sortMarkers(ms) };
    const r = roundTrip(p);
    if (!r.ok) throw new Error('should load');
    expect(r.project.markers).toEqual(p.markers);
    expect(sanitizeProject({}, new Set()).markers).toEqual([]);
    expect(sanitizeProject({ markers: 'nope' }, new Set()).markers).toEqual([]);
  });
  it('drops bad markers, clamps and sorts the rest', () => {
    const raw = [
      { id: 'a', kind: 'point', t: 9, action: 'explode' },
      { id: 'b', kind: 'wedge', t: 1 },
      { id: 'c', kind: 'point', t: -1, action: 'cut' },
      { id: 'd', kind: 'point', t: Infinity, action: 'cut' },
      { id: 'e', kind: 'range', t: 5, end: 5, state: 'drop' },
      { id: 'f', kind: 'range', t: 5, end: 4, state: 'drop' },
      { id: 'g', kind: 'range', t: 1, end: 3, state: 'sparkle' },
      { id: 'h', kind: 'section', t: 7, label: 42 },
      { id: 'i', kind: 'section', t: 3, label: 'x'.repeat(100) },
      { id: 'j', kind: 'point', t: 1e9, action: 'blank' },
      null, 'str', { id: 'k', kind: 'point', t: '3', action: 'cut' },
      { id: 'l', kind: 'range', t: 1, end: 2.5, state: 'blackout' },
    ];
    const out = sanitizeProject({ markers: raw }, new Set()).markers;
    expect(out.map((m) => m.id)).toEqual(['l', 'i', 'h', 'j']);
    expect(out[0]).toEqual({ id: 'l', kind: 'range', t: 1, end: 2.5, state: 'blackout' });
    expect(out[1].kind === 'section' ? out[1].label.length : -1).toBe(40);
    expect(out[2]).toEqual({ id: 'h', kind: 'section', t: 7, label: '' });
    expect(out[3]).toEqual({ id: 'j', kind: 'point', t: 86400, action: 'blank' });
  });
  it('regenerates missing, overlong and duplicate ids without stealing a valid one', () => {
    const out = sanitizeProject({ markers: [
      { kind: 'point', t: 1, action: 'cut' },
      { id: 'k1', kind: 'point', t: 2, action: 'cut' },
      { id: 'k1', kind: 'point', t: 3, action: 'cut' },
      { id: 'x'.repeat(65), kind: 'point', t: 4, action: 'cut' },
    ] }, new Set()).markers;
    const ids = out.map((m) => m.id);
    expect(new Set(ids).size).toBe(4);
    expect(ids[1]).toBe('k1');
    for (const id of ids) expect(id.length).toBeLessThanOrEqual(64);
  });
  it('caps the list and reseeds the marker id counter', () => {
    const many = Array.from({ length: 2100 }, (_, i) => ({ id: `k${i + 1}`, kind: 'point', t: i, action: 'cut' }));
    expect(sanitizeProject({ markers: many }, new Set()).markers).toHaveLength(2000);
    sanitizeProject({ markers: [{ id: 'k9000', kind: 'point', t: 1, action: 'cut' }] }, new Set());
    expect(Number(newMarkerId().slice(1))).toBeGreaterThan(9000);
  });
  it('the enum lists cover every marker kind, action and state', () => {
    expect([...MARKER_KINDS]).toEqual(['point', 'range', 'section']);
    expect([...POINT_ACTIONS]).toEqual(['flash', 'cut', 'punch', 'next-line', 'blank']);
    expect([...RANGE_STATES]).toEqual(['breakdown', 'drop', 'blackout', 'freeze', 'spotlight', 'fade-to-black', 'fade-from-black', 'fade-to-white', 'fade-from-white', 'hold-black', 'hold-white']);
  });
  it('accepts the fade range states and drops unknown states', () => {
    const states = ['fade-to-black', 'fade-from-black', 'fade-to-white', 'fade-from-white', 'hold-black', 'hold-white', 'hold-grey'];
    const out = sanitizeProject({ markers: states.map((state, i) => ({ id: `k${i + 1}`, kind: 'range', t: i * 10, end: i * 10 + 4, state })) }, new Set()).markers;
    expect(out.map((m) => (m.kind === 'range' ? m.state : m.kind))).toEqual(states.slice(0, 6));
  });
});

describe('marker signal source', () => {
  it('survives sanitizeProject and is a known source', () => {
    const m = { id: 'm1', dial: 'flash', source: 'marker', amount: 1, curve: 'linear', attack: 0, release: 0.2, threshold: 0, invert: false };
    const p = sanitizeProject({ reaction: { preset: 'custom', textSwap: 'off', mappings: [m] } }, new Set());
    expect(p.reaction.mappings).toHaveLength(1);
    expect(p.reaction.mappings[0].source).toBe('marker');
    expect([...SIGNAL_SOURCES]).toContain('marker');
  });
});

describe('text colour', () => {
  const none = new Set<string>();
  it('defaults to white', () => expect(defaultProject.textColor).toBe('#FFFFFF'));
  it('keeps a valid six-digit hex colour', () => {
    expect(sanitizeProject({ textColor: '#1a2B3c' }, none).textColor).toBe('#1a2B3c');
  });
  it('falls back to white for invalid values and for old files without it', () => {
    for (const v of ['red', '#fff', '#12345g', '#1234567', ' #123456', 12, null, true, ['#123456'], { c: '#123456' }]) {
      expect(sanitizeProject({ textColor: v }, none).textColor).toBe('#FFFFFF');
    }
    expect(sanitizeProject({ accent: '#112233' }, none).textColor).toBe('#FFFFFF');
    expect(sanitizeProject({}, none).textColor).toBe('#FFFFFF');
  });
  it('the accent validation is unchanged', () => {
    expect(sanitizeProject({ accent: '#112233' }, none).accent).toBe('#112233');
    expect(sanitizeProject({ accent: '#123' }, none).accent).toBe(defaultProject.accent);
  });
  it('survives save and reopen (a session draft stores the same file)', () => {
    const r = roundTrip({ ...defaultProject, textColor: '#0A0A0A' });
    expect(r.ok && r.project.textColor).toBe('#0A0A0A');
  });
});
