import { describe, it, expect, vi, beforeEach } from 'vitest';

vi.mock('../src/audio/transport', () => ({ transport: { load: vi.fn(), pause: vi.fn(), unload: vi.fn() } }));
vi.mock('../src/analysis/controller', () => ({ runAnalysis: vi.fn(), cancelAnalysis: vi.fn() }));
vi.mock('../src/project/ingest', async (orig) => ({ ...(await orig<typeof import('../src/project/ingest')>()), ingestTrack: vi.fn(), ingestMedia: vi.fn(), decodeStem: vi.fn() }));

import { memoryKV } from '../src/project/kv';
import { createHandleStore } from '../src/project/handles';
import { fitClip } from '../src/project/ingest';
import { finishOpen, openIsLossy, safeFileStem, resolveFiles, pruneMissingMedia, projectForOpen, applyRefMeta, isTempoOnlyChange } from '../src/project/files';
import { buildSerializeInput, buildDraftPayload, type SessionState } from '../src/project/session';
import type { FileRef } from '../src/project/schema';
import type { MediaItem } from '../src/media/mediaTypes';
import type { StemId } from '../src/model/stems';
import { defaultProject } from '../src/model/types';
import { useStore } from '../src/state/store';
import { transport } from '../src/audio/transport';
import { runAnalysis, cancelAnalysis } from '../src/analysis/controller';
import { ingestTrack, ingestMedia, decodeStem } from '../src/project/ingest';

const realApplyLoaded = useStore.getState().applyLoaded;
const file = (name: string, size: number): File => ({ name, size, type: 'audio/wav', lastModified: 5 } as unknown as File);
const ref = (id: string, name: string, size: number, role: 'track' | 'media' = 'media'): FileRef => ({ id, role, name, size, type: 'x', lastModified: 1 });

async function store(entries: [string, number, unknown][] = []) {
  const s = createHandleStore(memoryKV());
  for (const [n, z, h] of entries) await s.put(n, z, h);
  return s;
}

describe('resolveFiles', () => {
  it('resolves through a stored handle whose file matches by name and size', async () => {
    const h = { id: 'h' };
    const handles = await store([['a.wav', 10, h]]);
    const read = vi.fn(async () => file('A.wav', 10));
    const r = await resolveFiles([ref('track', 'a.wav', 10, 'track')], { handles, read });
    expect(r.audio?.handle).toBe(h);
    expect(r.unresolved).toEqual([]);
  });
  it('rejects a handle whose file has a different size and falls through to candidates', async () => {
    const handles = await store([['a.wav', 10, {}]]);
    const read = vi.fn(async () => file('a.wav', 99));
    const cand = file('a.wav', 10);
    const r = await resolveFiles([ref('track', 'a.wav', 10, 'track')], { handles, read, candidates: [cand] });
    expect(r.audio?.file).toBe(cand);
    expect(r.audio?.handle).toBeUndefined();
  });
  it('rejects a handle whose file has a different name, and a handle that cannot be read', async () => {
    const handles = await store([['a.wav', 10, {}], ['b.png', 3, {}]]);
    const read = vi.fn(async (h: unknown) => (h === undefined ? null : file('other.wav', 10)));
    const r = await resolveFiles([ref('track', 'a.wav', 10, 'track'), ref('m1', 'b.png', 3)], { handles, read: read as never });
    expect(r.audio).toBeNull();
    expect(r.unresolved.map((x) => x.id)).toEqual(['track', 'm1']);
  });
  it('matches candidates by name and size, resolving track and media independently', async () => {
    const handles = await store();
    const t = file('t.wav', 1); const m = file('p.png', 2);
    const r = await resolveFiles([ref('track', 't.wav', 1, 'track'), ref('m1', 'p.png', 2), ref('m2', 'gone.png', 7)], { handles, candidates: [m, t] });
    expect(r.audio?.file).toBe(t);
    expect(r.media.get('m1')?.file).toBe(m);
    expect(r.media.has('m2')).toBe(false);
    expect(r.unresolved.map((x) => x.id)).toEqual(['m2']);
  });
  it('reports same-name different-size files as mismatches and does not use them', async () => {
    const handles = await store();
    const c = file('p.png', 5);
    const r = await resolveFiles([ref('m1', 'p.png', 2)], { handles, candidates: [c] });
    expect(r.media.size).toBe(0);
    expect(r.sizeMismatch.get('m1')).toBe(c);
    expect(r.unresolved.map((x) => x.id)).toEqual(['m1']);
  });
  it('starts every handle read before any is awaited, and keeps ref order', async () => {
    const handles = await store([['a.wav', 1, { n: 'a' }], ['b.png', 2, { n: 'b' }]]);
    const started: string[] = [];
    const releases: (() => void)[] = [];
    const read = vi.fn((h: unknown) => new Promise<File>((res) => {
      const n = (h as { n: string }).n;
      started.push(n);
      releases.push(() => res(n === 'a' ? file('a.wav', 1) : file('b.png', 2)));
    }));
    const p = resolveFiles([ref('track', 'a.wav', 1, 'track'), ref('m1', 'b.png', 2)], { handles, read: read as never });
    await vi.waitFor(() => expect(started).toEqual(['a', 'b']));
    releases.reverse().forEach((r) => r());
    const r = await p;
    expect(r.audio?.file.name).toBe('a.wav');
    expect(r.media.get('m1')?.file.name).toBe('b.png');
  });
  it('resolves stem refs by handle and by candidates into `stems`, never into `media`', async () => {
    const hd = { id: 'hd' };
    const handles = await store([['drums.wav', 4, hd]]);
    const read = vi.fn(async () => file('drums.wav', 4));
    const bass = file('bass.wav', 5);
    const sref = (s: StemId, size: number): FileRef => ({ id: `stem:${s}`, role: 'stem', stem: s, name: `${s}.wav`, size, type: 'x', lastModified: 1 });
    const r = await resolveFiles([ref('track', 't.wav', 1, 'track'), sref('drums', 4), sref('bass', 5), sref('vocals', 6), ref('m1', 'p.png', 2)], { handles, read, candidates: [bass, file('t.wav', 1)] });
    expect(r.stems.get('drums')?.handle).toBe(hd);
    expect(r.stems.get('bass')?.file).toBe(bass);
    expect([...r.stems.keys()]).toEqual(['drums', 'bass']);
    expect([...r.media.keys()]).toEqual([]);
    expect(r.unresolved.map((x) => x.id)).toEqual(['stem:vocals', 'm1']);
  });
  it('a file without stems resolves to an empty stems map', async () => {
    const r = await resolveFiles([ref('m1', 'p.png', 2)], { handles: await store(), candidates: [file('p.png', 2)] });
    expect(r.stems.size).toBe(0);
  });
  it('survives a handle store or reader that throws', async () => {
    const handles = { get: async () => { throw new Error('x'); }, put: async () => {} } as unknown as ReturnType<typeof createHandleStore>;
    const r = await resolveFiles([ref('m1', 'p.png', 2)], { handles });
    expect(r.unresolved).toHaveLength(1);
  });
});

const state = (over: Partial<SessionState> = {}): SessionState => ({
  projectName: 'My reel', project: defaultProject, ratio: '9:16', grid: 'beats',
  mutedLanes: { kick: true, snare: false, hat: false },
  audio: { file: { name: 'song.wav', size: 100, type: 'audio/wav', lastModified: 7 } as File },
  media: [
    { id: 'a', name: 'one.png', kind: 'image', tags: ['x'], inPoint: 0, outPoint: 0, file: { size: 11, type: 'image/png', lastModified: 1 } as File },
    { id: 'b', name: 'two.mp4', kind: 'video', tags: [], inPoint: 1, outPoint: 4, file: { size: 22, type: 'video/mp4', lastModified: 2 } as File },
  ],
  ...over,
});

describe('buildSerializeInput / buildDraftPayload', () => {
  it('maps the store state, with sizes from each File', () => {
    const i = buildSerializeInput(state());
    expect(i.name).toBe('My reel');
    expect(i.track).toEqual({ name: 'song.wav', size: 100, type: 'audio/wav', lastModified: 7 });
    expect(i.media.map((m) => [m.id, m.file.size])).toEqual([['a', 11], ['b', 22]]);
    expect(i.view).toEqual({ ratio: '9:16', grid: 'beats', mutedLanes: { kick: true, snare: false, hat: false } });
  });
  it('has no track when no audio is loaded', () => expect(buildSerializeInput(state({ audio: null })).track).toBeNull());
  it('the draft carries the serialized file, name and timestamp (track first, then media)', () => {
    const d = buildDraftPayload(state(), () => 123);
    expect(d.savedAt).toBe(123);
    expect(d.name).toBe('My reel');
    const f = d.file as { files: { id: string; size: number }[] };
    expect(f.files.map((x) => [x.id, x.size])).toEqual([['track', 100], ['a', 11], ['b', 22]]);
  });
  it('includes the stems (from each stem file) in stem order, between the track and the media', () => {
    const stemFile = (name: string, size: number) => ({ name, size, type: 'audio/wav', lastModified: 9 } as File);
    const s = state({ stems: { bass: { file: stemFile('b.wav', 33) }, drums: { file: stemFile('d.wav', 44) } } });
    expect(buildSerializeInput(s).stems).toEqual([
      { id: 'drums', name: 'd.wav', size: 44, type: 'audio/wav', lastModified: 9 },
      { id: 'bass', name: 'b.wav', size: 33, type: 'audio/wav', lastModified: 9 },
    ]);
    const f = buildDraftPayload(s, () => 1).file as { files: { id: string; role: string; stem?: string }[] };
    expect(f.files.map((x) => x.id)).toEqual(['track', 'stem:drums', 'stem:bass', 'a', 'b']);
    expect(f.files[1]).toMatchObject({ role: 'stem', stem: 'drums' });
  });
  it('without stems the input has none', () => expect(buildSerializeInput(state()).stems).toEqual([]));
});

describe('finishOpen decisions', () => {
  const withMedia = { ...defaultProject, background: { ...defaultProject.background, mediaId: 'b' }, cuts: { ...defaultProject.cuts, pool: ['a', 'b', 'c'] } };
  it('prunes unresolved media from the pool and the background', () => {
    const p = pruneMissingMedia(withMedia, new Set(['b', 'c']));
    expect(p.cuts.pool).toEqual(['a']);
    expect(p.background.mediaId).toBeNull();
  });
  it('keeps the same project object when nothing is missing, and the background when it survives', () => {
    expect(pruneMissingMedia(withMedia, new Set())).toBe(withMedia);
    expect(pruneMissingMedia(withMedia, new Set(['a'])).background.mediaId).toBe('b');
  });
  it('the template path resets tempo and retitles from the new file name; the plain path keeps the project', () => {
    const p = { ...defaultProject, tempo: { bpm: 100, offset: 0.1 }, clip: { start: 9, length: 'full' as const } };
    const t = projectForOpen(p, { template: true }, 'New Song.mp3');
    expect(t.tempo).toBeNull();
    expect(t.clip.start).toBe(0);
    expect(t.text.title).toBe('New Song');
    expect(projectForOpen(p, { template: false }, 'New Song.mp3')).toBe(p);
  });
  it('restores tags and in/out points onto imported items, clamped to the duration', () => {
    const vid = { id: 'v', kind: 'video', duration: 10, tags: [], inPoint: 0, outPoint: 10 } as unknown as MediaItem;
    const r = applyRefMeta(vid, { ...ref('v', 'v.mp4', 1), tags: ['t'], inPoint: 2, outPoint: 50 });
    expect([r.tags, r.inPoint, r.outPoint]).toEqual([['t'], 2, 10]);
    const img = applyRefMeta({ id: 'i', kind: 'image', duration: 0, tags: [], inPoint: 0, outPoint: 0 } as unknown as MediaItem, { ...ref('i', 'i.png', 1), tags: ['u'] });
    expect([img.tags, img.inPoint, img.outPoint]).toEqual([['u'], 0, 0]);
  });
  it('recognises a tempo-only change (what analysis writes) and nothing else', () => {
    const start = defaultProject;
    const tempo = { ...start, tempo: { bpm: 90, offset: 0 }, text: { ...start.text, tempo: '90 BPM' }, clip: { ...start.clip, start: 1 } };
    expect(isTempoOnlyChange(start, tempo)).toBe(true);
    expect(isTempoOnlyChange(start, { ...tempo, text: { ...tempo.text, title: 'edited' } })).toBe(false);
    const otherLength = start.clip.length === 'full' ? '8' : 'full';
    expect(isTempoOnlyChange(start, { ...tempo, clip: { ...tempo.clip, length: otherLength as never } })).toBe(false);
    expect(isTempoOnlyChange(start, { ...tempo, background: { ...start.background, mediaId: 'x' } })).toBe(false);
    expect(isTempoOnlyChange(start, start)).toBe(false);
  });
});

describe('finishOpen', () => {
  const log: string[] = [];
  const applyLoaded = vi.fn((a: unknown) => { log.push('apply'); void a; });
  const putSpy = vi.fn(async () => {});
  const handles = { put: putSpy, get: async () => null } as unknown as ReturnType<typeof createHandleStore>;
  const audioState = { fileName: 'new.wav', file: file('new.wav', 1), buffer: {}, duration: 100 } as never;
  const mkItem = (id: string) => ({ id, name: id + '.png', kind: 'image', duration: 0, tags: [], inPoint: 0, outPoint: 0, file: file(id + '.png', 1) });
  const proj = { ...defaultProject, background: { ...defaultProject.background, mediaId: 'b' }, cuts: { ...defaultProject.cuts, pool: ['a', 'b'] } };
  const loaded = (files: FileRef[]) => ({ ok: true as const, name: 'P', project: proj, files, view: { ratio: '9:16', grid: 'bars', mutedLanes: { kick: false, snare: false, hat: false } } as never });
  const refs = [ref('track', 'new.wav', 1, 'track'), ref('a', 'a.png', 1), ref('b', 'b.png', 1)];
  const handleA = { h: 'a' } as unknown as FileSystemFileHandle;
  const full = () => ({ audio: { file: file('new.wav', 1), handle: handleA } as { file: File; handle?: FileSystemFileHandle } | null, media: new Map([['a', { file: file('a.png', 1) }], ['b', { file: file('b.png', 1) }]]), unresolved: [] as FileRef[], sizeMismatch: new Map<string, File>() });
  const applied = () => (applyLoaded.mock.calls[0][0] as { project: typeof proj; media: { id: string }[]; audio: unknown });

  beforeEach(() => {
    log.length = 0;
    vi.clearAllMocks();
    useStore.setState({ applyLoaded: applyLoaded as never, notice: null, audio: null });
    vi.mocked(ingestTrack).mockImplementation(async () => { log.push('track'); return audioState; });
    vi.mocked(ingestMedia).mockImplementation((async (files: File[], o: { ids?: string[] } = {}) => {
      log.push('media');
      return { items: files.map((_, i) => mkItem(o.ids![i])), rejected: [] };
    }) as never);
    vi.mocked(cancelAnalysis).mockImplementation(() => { log.push('cancel'); });
  });

  it('returns true when applied and false when the track could not be read', async () => {
    expect(await finishOpen(loaded(refs), full(), { template: false }, { handles })).toBe(true);
    vi.mocked(ingestTrack).mockRejectedValueOnce(new Error('bad'));
    expect(await finishOpen(loaded(refs), full(), { template: false }, { handles })).toBe(false);
  });
  it('fits the clip to the loaded track on every path (template or size-mismatched track)', async () => {
    vi.mocked(ingestTrack).mockImplementationOnce((async () => ({ ...(audioState as object), duration: 40 })) as never);
    const long = { ...loaded(refs), project: { ...proj, clip: { start: 30, length: 60 as const } } };
    await finishOpen(long, full(), { template: false }, { handles });
    expect(applied().project.clip).toEqual({ start: 10, length: 30 });
  });
  it('applies last, after the track and media decode; analysis runs once; handles are stored', async () => {
    await finishOpen(loaded(refs), full(), { template: false }, { handles });
    expect(log).toEqual(['track', 'media', 'apply']);
    expect(runAnalysis).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith('new.wav', 1, handleA);
    expect(applied().project).toBe(proj);
  });
  it('a track decode failure sets a notice and applies nothing', async () => {
    vi.mocked(ingestTrack).mockRejectedValueOnce(new Error('bad'));
    await finishOpen(loaded(refs), full(), { template: false }, { handles });
    expect(applyLoaded).not.toHaveBeenCalled();
    expect(ingestMedia).not.toHaveBeenCalled();
    expect(useStore.getState().notice).toMatch(/could not be read/);
    expect(runAnalysis).not.toHaveBeenCalled();
  });
  it('a late failure after the track loaded restores the previous buffer and applies nothing', async () => {
    const prev = { prev: true } as unknown as AudioBuffer;
    useStore.setState({ audio: { buffer: prev } as never });
    vi.mocked(ingestMedia).mockRejectedValueOnce(new Error('boom'));
    await finishOpen(loaded(refs), full(), { template: false }, { handles });
    expect(applyLoaded).not.toHaveBeenCalled();
    expect(transport.load).toHaveBeenCalledWith(prev);
    expect(useStore.getState().notice).toBeTruthy();
  });
  it('prunes unresolved media and reports them in the notice', async () => {
    const res = full();
    res.media.delete('b');
    await finishOpen(loaded(refs), res, { template: false }, { handles });
    expect(applied().project.cuts.pool).toEqual(['a']);
    expect(applied().project.background.mediaId).toBeNull();
    expect(applied().media.map((m) => m.id)).toEqual(['a']);
    expect(useStore.getState().notice).toBe('Opened with 1 missing.');
  });
  it('reports files that could not be decoded separately and prunes them too', async () => {
    vi.mocked(ingestMedia).mockImplementationOnce((async () => ({ items: [mkItem('a')], rejected: [{ name: 'b.png', reason: 'x' }] })) as never);
    await finishOpen(loaded(refs), full(), { template: false }, { handles });
    expect(applied().project.cuts.pool).toEqual(['a']);
    expect(useStore.getState().notice).toBe('Opened, but b.png could not be read.');
  });
  it('reports missing and unreadable files together', async () => {
    const res = full();
    res.media.delete('a');
    vi.mocked(ingestMedia).mockImplementationOnce((async () => ({ items: [], rejected: [{ name: 'b.png', reason: 'x' }] })) as never);
    await finishOpen(loaded(refs), res, { template: false }, { handles });
    expect(useStore.getState().notice).toBe('Opened with 1 missing; b.png could not be read.');
  });
  it('the template path retitles from the new track file name and clears the tempo', async () => {
    vi.mocked(ingestTrack).mockImplementationOnce((async () => ({ ...(audioState as object), fileName: 'Fresh Song.wav' })) as never);
    await finishOpen(loaded(refs), full(), { template: true }, { handles });
    expect(applied().project.text.title).toBe('Fresh Song');
    expect(applied().project.tempo).toBeNull();
  });
  it('with no track, cancels analysis and pauses before applying, and does not start analysis', async () => {
    const res = full();
    res.audio = null;
    await finishOpen(loaded(refs), res, { template: false }, { handles });
    expect(log[0]).toBe('cancel');
    expect(log.indexOf('cancel')).toBeLessThan(log.indexOf('apply'));
    expect(transport.unload).toHaveBeenCalled();
    expect(ingestTrack).not.toHaveBeenCalled();
    expect(runAnalysis).not.toHaveBeenCalled();
    expect(applied().audio).toBeNull();
  });

  describe('with stems', () => {
    const sref = (s: StemId, size = 1): FileRef => ({ id: `stem:${s}`, role: 'stem', stem: s, name: `${s}.wav`, size, type: 'x', lastModified: 1 });
    const stemRefs = [refs[0], sref('drums'), sref('bass'), refs[1], refs[2]];
    const handleD = { h: 'd' } as unknown as FileSystemFileHandle;
    const withStems = () => ({ ...full(), stems: new Map<StemId, { file: File; handle?: FileSystemFileHandle }>([['drums', { file: file('drums.wav', 1), handle: handleD }], ['bass', { file: file('bass.wav', 1) }]]) });
    const appliedStems = () => (applyLoaded.mock.calls[0][0] as { stems?: Record<string, { id: string; fileName: string }> }).stems ?? {};
    beforeEach(() => {
      vi.mocked(decodeStem).mockImplementation((async (id: StemId, f: File, handle?: FileSystemFileHandle) => {
        log.push(`stem:${id}`);
        return { id, fileName: f.name, duration: 100, sampleRate: 44100, buffer: {}, peaks: {}, file: f, ...(handle ? { handle } : {}) };
      }) as never);
    });

    it('decodes the stems after the track and before the media, then passes them to applyLoaded', async () => {
      expect(await finishOpen(loaded(stemRefs), withStems(), { template: false }, { handles })).toBe(true);
      expect(log).toEqual(['track', 'stem:drums', 'stem:bass', 'media', 'apply']);
      expect(Object.keys(appliedStems())).toEqual(['drums', 'bass']);
      expect(appliedStems().drums.fileName).toBe('drums.wav');
      expect(vi.mocked(decodeStem).mock.calls[0][2]).toBe(handleD);
      expect(useStore.getState().notice).toBeNull();
      expect(runAnalysis).toHaveBeenCalledTimes(1);
    });
    it('stores the handles of resolved stems', async () => {
      await finishOpen(loaded(stemRefs), withStems(), { template: false }, { handles });
      expect(putSpy).toHaveBeenCalledWith('drums.wav', 1, handleD);
      expect(putSpy).toHaveBeenCalledTimes(2);
    });
    it('an unresolved stem is not loaded and counts as missing', async () => {
      const res = withStems();
      res.stems.delete('bass');
      await finishOpen(loaded(stemRefs), res, { template: false }, { handles });
      expect(Object.keys(appliedStems())).toEqual(['drums']);
      expect(useStore.getState().notice).toBe('Opened with 1 missing.');
    });
    it('a stem that cannot be decoded is dropped and named in the notice; the open goes on', async () => {
      vi.mocked(decodeStem).mockImplementationOnce(async () => { throw new Error('bad'); });
      expect(await finishOpen(loaded(stemRefs), withStems(), { template: false }, { handles })).toBe(true);
      expect(Object.keys(appliedStems())).toEqual(['bass']);
      expect(applied().media.map((m) => m.id)).toEqual(['a', 'b']);
      expect(useStore.getState().notice).toBe('Opened, but drums.wav could not be read.');
    });
    it('the template path passes no stems and decodes none', async () => {
      await finishOpen(loaded(stemRefs), withStems(), { template: true }, { handles });
      expect(decodeStem).not.toHaveBeenCalled();
      expect(appliedStems()).toEqual({});
      expect(putSpy).toHaveBeenCalledTimes(1);
    });
    describe('on the real store', () => {
      const prevStem = { id: 'bass', fileName: 'old-bass.wav', duration: 100, sampleRate: 44100, buffer: {}, peaks: {}, file: file('old-bass.wav', 1) } as never;
      beforeEach(() => {
        useStore.setState({ applyLoaded: realApplyLoaded, stems: { bass: prevStem } });
      });
      it('a late media decode failure leaves the previous stems in the store', async () => {
        vi.mocked(ingestMedia).mockRejectedValueOnce(new Error('boom'));
        expect(await finishOpen(loaded(stemRefs), withStems(), { template: false }, { handles })).toBe(false);
        expect(useStore.getState().stems).toEqual({ bass: prevStem });
      });
      it('the template path leaves the store with no stems after applyLoaded', async () => {
        expect(await finishOpen(loaded(stemRefs), withStems(), { template: true }, { handles })).toBe(true);
        expect(useStore.getState().stems).toEqual({});
      });
    });
    it('a stem decode never touches the store before applyLoaded', async () => {
      const orig = useStore.getState().setStem;
      const setStem = vi.fn();
      useStore.setState({ setStem: setStem as never });
      try {
        await finishOpen(loaded(stemRefs), withStems(), { template: false }, { handles });
        expect(setStem).not.toHaveBeenCalled();
      } finally {
        useStore.setState({ setStem: orig });
      }
    });
  });
});

describe('fitClip', () => {
  const p = (start: number, length: 15 | 30 | 60 | 'full') => ({ ...defaultProject, clip: { start, length } });
  it('keeps a length the track can hold and snaps the start into range', () => {
    expect(fitClip(p(50, 30), 100).clip).toEqual({ start: 50, length: 30 });
    expect(fitClip(p(90, 30), 100).clip).toEqual({ start: 70, length: 30 });
  });
  it('falls back to the next shorter length for a short track', () => {
    expect(fitClip(p(30, 60), 40).clip).toEqual({ start: 10, length: 30 });
    expect(fitClip(p(5, 30), 10).clip).toEqual({ start: 0, length: 'full' });
  });
  it('keeps a fractional bar-aligned start on a long enough track exactly', () => {
    expect(fitClip(p(12.345, 30), 100).clip).toEqual({ start: 12.345, length: 30 });
  });
  it('replaces a length longer than the track and clamps a start beyond the end', () => {
    expect(fitClip(p(0, 60), 40).clip.length).toBe(30);
    expect(fitClip(p(500, 30), 100).clip).toEqual({ start: 70, length: 30 });
  });
  it('does not touch the rest of the project', () => {
    expect(fitClip(p(0, 30), 100).text).toBe(defaultProject.text);
  });
});

describe('safeFileStem', () => {
  it('replaces reserved, control and bidi characters', () => {
    expect(safeFileStem('a/b\\c:d*e?f"g<h>i|j')).toBe('a_b_c_d_e_f_g_h_i_j');
    expect(safeFileStem('x\u0001y\u202ez\u200f')).toBe('x_y_z_');
  });
  it('trims and falls back to project', () => {
    expect(safeFileStem('  Song  ')).toBe('Song');
    expect(safeFileStem('   ')).toBe('project');
    expect(safeFileStem('')).toBe('project');
    expect(safeFileStem('name.')).toBe('name');
  });
});

describe('openIsLossy', () => {
  const lo = { ok: true as const, name: 'P', project: defaultProject, files: [ref('track', 'n.wav', 1, 'track'), ref('a', 'a.png', 1)], view: {} as never };
  const res = (over: { audioSize?: number; media?: boolean } = {}) => ({
    audio: { file: file('n.wav', over.audioSize ?? 1) }, media: new Map(over.media === false ? [] : [['a', { file: file('a.png', 1) }]]),
    unresolved: [] as FileRef[], sizeMismatch: new Map<string, File>(),
  });
  it('is false when everything came back with the saved sizes', () => expect(openIsLossy(lo, res(), new Set(['a']))).toBe(false));
  it('is true for a skipped ref, a size mismatch or an unreadable media file', () => {
    expect(openIsLossy(lo, res({ media: false }), new Set())).toBe(true);
    expect(openIsLossy(lo, res({ audioSize: 2 }), new Set(['a']))).toBe(true);
    expect(openIsLossy(lo, res(), new Set())).toBe(true);
  });
  it('counts a skipped, size-mismatched or undecodable stem as lossy', () => {
    const sref: FileRef = { id: 'stem:drums', role: 'stem', stem: 'drums', name: 'd.wav', size: 4, type: 'x', lastModified: 1 };
    const withStem = { ...lo, files: [...lo.files, sref] };
    const stems = (size: number) => new Map([['drums' as StemId, { file: file('d.wav', size) }]]);
    expect(openIsLossy(withStem, { ...res(), stems: stems(4) }, new Set(['a']), new Set(['drums']))).toBe(false);
    expect(openIsLossy(withStem, { ...res(), stems: new Map() }, new Set(['a']), new Set())).toBe(true);
    expect(openIsLossy(withStem, { ...res(), stems: stems(5) }, new Set(['a']), new Set(['drums']))).toBe(true);
    expect(openIsLossy(withStem, { ...res(), stems: stems(4) }, new Set(['a']), new Set())).toBe(true);
  });
});

describe('openProjectFile size cap', () => {
  it('refuses an oversized file before reading it', async () => {
    const text = vi.fn(async () => '{}');
    const handle = { getFile: async () => ({ name: 'big.json', size: 6 * 1024 * 1024, text }) };
    (globalThis as unknown as { window: unknown }).window = { showOpenFilePicker: async () => [handle] };
    try {
      const { openProjectFile } = await import('../src/project/files');
      expect(await openProjectFile()).toBeNull();
      expect(text).not.toHaveBeenCalled();
      expect(useStore.getState().notice).toBe('This file is too large to be a project.');
    } finally {
      delete (globalThis as unknown as { window?: unknown }).window;
    }
  });
});
