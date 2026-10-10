import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../src/state/store';
import { barLength } from '../src/analysis/tempoMath';
import { defaultProject } from '../src/model/types';
import { releaseMedia, retainMedia } from '../src/media/sources';

vi.mock('../src/media/sources', async (orig) => ({ ...(await orig<typeof import('../src/media/sources')>()), releaseMedia: vi.fn(), retainMedia: vi.fn() }));

const NO_MEDIA: never[] = [];
const NO_STEMS = {};
beforeEach(() => useStore.setState({ stems: NO_STEMS, cleanStemFiles: {}, showStemLanes: true, project: defaultProject, cleanProject: defaultProject, projectName: '', cleanName: '', media: NO_MEDIA, cleanMedia: NO_MEDIA, ratio: '9:16', tab: 'audio', notice: null, exporting: false, exportProgress: null, exportAbort: null, exportNames: {}, exportDecodeLine: null, audio: null, analysis: null, analysisStatus: { state: 'idle' }, tempoUserEdited: false, grid: 'bars', mutedLanes: { kick: false, snare: false, hat: false } }));

describe('store', () => {
  it('toggles the exporting flag', () => {
    expect(useStore.getState().exporting).toBe(false);
    useStore.getState().setExporting(true);
    expect(useStore.getState().exporting).toBe(true);
    useStore.getState().setExporting(false);
  });
  it('updates the project immutably', () => {
    const before = useStore.getState().project;
    useStore.getState().updateProject((p) => ({ ...p, accent: '#fff' }));
    expect(useStore.getState().project.accent).toBe('#fff');
    expect(before.accent).not.toBe('#fff');
  });
  it('sets and clears per-ratio overrides', () => {
    useStore.getState().setOverride('16:9', { textScale: 1.4 });
    useStore.getState().setOverride('16:9', { darken: 0.8 });
    expect(useStore.getState().project.overrides['16:9']).toEqual({ textScale: 1.4, darken: 0.8 });
    useStore.getState().clearOverride('16:9', ['textScale']);
    expect(useStore.getState().project.overrides['16:9']).toEqual({ darken: 0.8 });
    expect(useStore.getState().project.overrides['9:16']).toBeUndefined();
  });
  it('removes media and clears the background reference to it', () => {
    const item = { id: 'a', name: 'a.png', kind: 'image', tags: [] } as never;
    useStore.getState().addMedia([item]);
    useStore.getState().updateProject((p) => ({ ...p, background: { ...p.background, mediaId: 'a' } }));
    useStore.getState().removeMedia('a');
    expect(useStore.getState().media).toHaveLength(0);
    expect(useStore.getState().project.background.mediaId).toBeNull();
  });
  it('keeps the export session fields', () => {
    const s = useStore.getState();
    expect(s.exportProgress).toBeNull();
    expect(s.exportAbort).toBeNull();
    expect(s.exportNames).toEqual({});
    expect(s.exportDecodeLine).toBeNull();
    const ac = new AbortController();
    s.setExportProgress({ overall: 0.5, label: '9:16 - 50%', remaining: 3 });
    s.setExportAbort(ac);
    s.setExportNames({ '9:16': 'a.mp4' });
    expect(useStore.getState().exportProgress).toEqual({ overall: 0.5, label: '9:16 - 50%', remaining: 3 });
    expect(useStore.getState().exportAbort).toBe(ac);
    expect(useStore.getState().exportNames).toEqual({ '9:16': 'a.mp4' });
    s.setExportDecodeLine('Fast video decode: 1 of 1 clip.');
    expect(useStore.getState().exportDecodeLine).toBe('Fast video decode: 1 of 1 clip.');
  });
  it('Dismiss clears a notice of every kind and counts the dismissal', () => {
    const before = useStore.getState().noticeDismissals;
    for (const kind of ['success', 'warning', 'error'] as const) {
      useStore.getState().setNotice(`a ${kind} notice`, kind);
      useStore.getState().dismissNotice();
      expect(useStore.getState().notice).toBeNull();
      expect(useStore.getState().noticeKind).toBe('error');
    }
    expect(useStore.getState().noticeDismissals).toBe(before + 3);
  });
  it('tracks notice kind, defaulting to error', () => {
    expect(useStore.getState().noticeKind).toBe('error');
    useStore.getState().setNotice('x', 'success');
    expect(useStore.getState().notice).toBe('x');
    expect(useStore.getState().noticeKind).toBe('success');
    useStore.getState().setNotice('y');
    expect(useStore.getState().noticeKind).toBe('error');
    useStore.getState().setNotice(null);
    expect(useStore.getState().notice).toBeNull();
  });
});

describe('tempo in the store', () => {
  it('setTempo re-snaps the clip start and updates the auto tempo text', () => {
    useStore.setState({ audio: { duration: 200 } as never });
    useStore.getState().updateProject((p) => ({ ...p, clip: { start: 5, length: 30 } }));
    useStore.getState().setTempo({ bpm: 140, offset: 0 });
    const p = useStore.getState().project;
    expect(p.tempo).toEqual({ bpm: 140, offset: 0 });
    expect(p.clip.start).toBeCloseTo(3 * barLength(140), 10);
    expect(p.text.tempo).toBe('140 BPM');
    expect(useStore.getState().tempoUserEdited).toBe(false);
  });
  it('leaves the tempo text alone once the user has typed in it', () => {
    useStore.getState().updateProject((p) => ({ ...p, text: { ...p.text, tempo: 'custom', tempoAuto: false } }));
    useStore.getState().setTempo({ bpm: 128.5, offset: 0.1 }, true);
    expect(useStore.getState().project.text.tempo).toBe('custom');
    expect(useStore.getState().tempoUserEdited).toBe(true);
  });
  it('formats fractional BPM in the auto text', () => {
    useStore.getState().setTempo({ bpm: 128.5, offset: 0 });
    expect(useStore.getState().project.text.tempo).toBe('128.5 BPM');
  });
  it('beginNewTrack clears tempo, analysis and the edit flag', () => {
    useStore.getState().setTempo({ bpm: 140, offset: 0 }, true);
    useStore.getState().updateProject((p) => ({ ...p, text: { ...p.text, tempo: '140 BPM' } }));
    useStore.getState().beginNewTrack();
    const s = useStore.getState();
    expect(s.project.text.tempo).toBe(defaultProject.text.tempo);
    expect(s.project.tempo).toBeNull();
    expect(s.project.text.tempoAuto).toBe(true);
    expect(s.tempoUserEdited).toBe(false);
    expect(s.analysis).toBeNull();
    expect(s.analysisStatus).toEqual({ state: 'idle' });
  });
  it('toggles lane mutes and the grid mode', () => {
    useStore.getState().toggleLane('kick');
    expect(useStore.getState().mutedLanes).toEqual({ kick: true, snare: false, hat: false });
    useStore.getState().toggleLane('kick');
    expect(useStore.getState().mutedLanes.kick).toBe(false);
    useStore.getState().setGrid('beats');
    expect(useStore.getState().grid).toBe('beats');
  });
});

describe('dirty flag and applyLoaded', () => {
  const view = { ratio: '16:9' as const, grid: 'beats' as const, mutedLanes: { kick: true, snare: false, hat: false } };
  const loaded = { ...defaultProject, accent: '#123456', tempo: { bpm: 120, offset: 0.5 } };
  const item = (id: string) => ({ id, name: `${id}.png`, kind: 'image', tags: [] }) as never;

  it('starts clean', () => {
    expect(useStore.getState().dirty).toBe(false);
    expect(useStore.getState().projectName).toBe('');
  });
  it('applyLoaded replaces the session in one step and leaves the store clean', () => {
    useStore.setState({ analysis: {} as never, analysisStatus: { state: 'done' }, notice: 'x', media: [item('old')] });
    const audio = { fileName: 't.wav', duration: 10 } as never;
    let calls = 0;
    const unsub = useStore.subscribe(() => { calls++; });
    useStore.getState().applyLoaded({ project: loaded, name: 'My video', view, audio, media: [item('a'), item('b')] });
    unsub();
    const s = useStore.getState();
    expect(calls).toBe(1);
    expect(s.project).toBe(loaded);
    expect(s.cleanProject).toBe(loaded);
    expect(s.projectName).toBe('My video');
    expect(s.ratio).toBe('16:9');
    expect(s.grid).toBe('beats');
    expect(s.mutedLanes).toEqual({ kick: true, snare: false, hat: false });
    expect(s.audio).toBe(audio);
    expect(s.media.map((m) => m.id)).toEqual(['a', 'b']);
    expect(s.analysis).toBeNull();
    expect(s.analysisStatus).toEqual({ state: 'idle' });
    expect(s.notice).toBeNull();
    expect(s.tempoUserEdited).toBe(true);
    expect(s.dirty).toBe(false);
  });
  it('marks a loaded project without a tempo as not user edited', () => {
    useStore.setState({ tempoUserEdited: true });
    useStore.getState().applyLoaded({ project: defaultProject, name: 'n', view, audio: null, media: [] });
    expect(useStore.getState().tempoUserEdited).toBe(false);
  });
  it('becomes dirty on a project edit and clean again on markClean', () => {
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [] });
    expect(useStore.getState().dirty).toBe(false);
    useStore.getState().updateProject((p) => ({ ...p, accent: '#000000' }));
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().markClean();
    expect(useStore.getState().dirty).toBe(false);
    expect(useStore.getState().cleanProject).toBe(useStore.getState().project);
  });
  it('becomes dirty through other project actions too', () => {
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [] });
    useStore.getState().setOverride('16:9', { darken: 0.5 });
    expect(useStore.getState().dirty).toBe(true);
  });
  it('is not dirty for view-only changes', () => {
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [] });
    useStore.getState().setRatio('9:16');
    useStore.getState().setGrid('none');
    useStore.getState().setTab('text');
    expect(useStore.getState().dirty).toBe(false);
  });
  it('becomes dirty on a rename and clean again on markClean', () => {
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [] });
    useStore.getState().setProjectName('other');
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().markClean();
    expect(useStore.getState().dirty).toBe(false);
    expect(useStore.getState().cleanName).toBe('other');
  });
  it('becomes dirty when media are added or removed', () => {
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [item('a')] });
    useStore.getState().addMedia([item('b')]);
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().markClean();
    expect(useStore.getState().dirty).toBe(false);
    useStore.getState().removeMedia('a');
    expect(useStore.getState().dirty).toBe(true);
  });
  it('counts tag and in/out edits as changes, but not a patch that changes nothing', () => {
    const v = { id: 'v', name: 'v.mp4', kind: 'video', tags: ['x'], inPoint: 0, outPoint: 5 } as never;
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [v] });
    useStore.getState().updateMedia('v', { tags: ['x'] });
    useStore.getState().updateMedia('v', { inPoint: 0 });
    expect(useStore.getState().dirty).toBe(false);
    useStore.getState().updateMedia('v', { tags: ['x', 'y'] });
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().markClean();
    useStore.getState().updateMedia('v', { outPoint: 4 });
    expect(useStore.getState().dirty).toBe(true);
  });
  it('applyLoaded takes the name and media as the clean baseline', () => {
    useStore.getState().setProjectName('before');
    useStore.getState().addMedia([item('z')]);
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().applyLoaded({ project: loaded, name: 'n', view, audio: null, media: [item('a')] });
    const s = useStore.getState();
    expect(s.dirty).toBe(false);
    expect(s.cleanName).toBe('n');
    expect(s.cleanMedia).toBe(s.media);
  });
  it('sets the project name', () => {
    useStore.getState().setProjectName('Song');
    expect(useStore.getState().projectName).toBe('Song');
  });
  it('releases media the loaded project no longer has and retains the loaded ids', () => {
    vi.mocked(releaseMedia).mockClear();
    vi.mocked(retainMedia).mockClear();
    const keep = item('keep');
    useStore.setState({ media: [keep, item('gone')] });
    useStore.getState().applyLoaded({ project: defaultProject, name: 'n', view, audio: null, media: [keep, item('new')] });
    expect(vi.mocked(releaseMedia).mock.calls.map((c) => c[0])).toEqual(['gone']);
    expect(vi.mocked(retainMedia).mock.calls.map((c) => c[0])).toEqual(['new']);
  });
  it('revokes object URLs of released media only', () => {
    const spy = vi.fn();
    const orig = URL.revokeObjectURL;
    URL.revokeObjectURL = spy as never;
    try {
      const keep = { ...(item('keep') as object), url: 'blob:keep' } as never;
      const gone = { ...(item('gone') as object), url: 'blob:gone' } as never;
      const rm = { ...(item('rm') as object), url: 'blob:rm' } as never;
      useStore.setState({ media: [keep, gone, rm] });
      useStore.getState().removeMedia('rm');
      expect(spy.mock.calls.map((c) => c[0])).toEqual(['blob:rm']);
      spy.mockClear();
      useStore.getState().applyLoaded({ project: defaultProject, name: 'n', view, audio: null, media: [keep] });
      expect(spy.mock.calls.map((c) => c[0])).toEqual(['blob:gone']);
    } finally {
      URL.revokeObjectURL = orig;
    }
  });
});

describe('stems in the store', () => {
  const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };
  const stem = (id: 'drums' | 'bass', name = `${id}.wav`) => ({ id, fileName: name, duration: 60, sampleRate: 44100, buffer: {} as AudioBuffer, peaks: {} as never, file: {} as File });

  it('starts with no stems and the stem lanes shown', () => {
    expect(useStore.getState().stems).toEqual({});
    expect(useStore.getState().showStemLanes).toBe(true);
    useStore.getState().setShowStemLanes(false);
    expect(useStore.getState().showStemLanes).toBe(false);
    expect(useStore.getState().dirty).toBe(false);
  });
  it('setStem stores and replaces a stem, always with a new stems object', () => {
    const a = stem('drums', 'a.wav');
    const b = stem('drums', 'b.wav');
    const before = useStore.getState().stems;
    useStore.getState().setStem('drums', a);
    const first = useStore.getState().stems;
    expect(first).not.toBe(before);
    expect(first.drums).toBe(a);
    useStore.getState().setStem('drums', b);
    expect(useStore.getState().stems).not.toBe(first);
    expect(useStore.getState().stems.drums).toBe(b);
    useStore.getState().setStem('bass', stem('bass'));
    expect(Object.keys(useStore.getState().stems).sort()).toEqual(['bass', 'drums']);
    useStore.getState().setStem('drums', null);
    expect(Object.keys(useStore.getState().stems)).toEqual(['bass']);
    expect('drums' in useStore.getState().stems).toBe(false);
  });
  it('removing an absent stem or clearing no stems changes nothing', () => {
    useStore.getState().setStem('bass', stem('bass'));
    useStore.getState().markClean();
    const before = useStore.getState();
    useStore.getState().setStem('drums', null);
    expect(useStore.getState()).toBe(before);
    useStore.getState().clearStems();
    useStore.getState().setStem('bass', null);
    const empty = useStore.getState().stems;
    useStore.getState().markClean();
    const cleanState = useStore.getState();
    useStore.getState().clearStems();
    useStore.getState().setStem('bass', null);
    expect(useStore.getState()).toBe(cleanState);
    expect(useStore.getState().stems).toBe(empty);
    expect(useStore.getState().dirty).toBe(false);
  });
  it('clearStems removes every stem', () => {
    useStore.getState().setStem('drums', stem('drums'));
    useStore.getState().setStem('bass', stem('bass'));
    useStore.getState().clearStems();
    expect(useStore.getState().stems).toEqual({});
  });
  it('stem changes make the session dirty; markClean and applyLoaded reset it', () => {
    useStore.getState().setStem('drums', stem('drums'));
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().markClean();
    expect(useStore.getState().dirty).toBe(false);
    expect(useStore.getState().cleanStemFiles).toEqual({ drums: useStore.getState().stems.drums!.file });
    useStore.getState().setStem('drums', null);
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().setStem('bass', stem('bass'));
    useStore.getState().markClean();
    useStore.getState().clearStems();
    expect(useStore.getState().dirty).toBe(true);
    useStore.getState().applyLoaded({ project: defaultProject, name: 'n', view, audio: null, media: [] });
    expect(useStore.getState().dirty).toBe(false);
  });
  it('keeps no reference to a removed or replaced stem (its buffer) in any baseline field', () => {
    const d = stem('drums');
    useStore.getState().setStem('drums', d);
    useStore.getState().markClean();
    const reachable = (target: object) => Object.values(useStore.getState()).some((v) => v === target || (v && typeof v === 'object' && Object.values(v as object).includes(target)));
    expect(reachable(d)).toBe(true);
    useStore.getState().setStem('drums', null);
    expect(reachable(d)).toBe(false);
    expect(useStore.getState().dirty).toBe(true);
    const d2 = stem('drums');
    useStore.getState().setStem('drums', d2);
    useStore.getState().markClean();
    useStore.getState().setStem('drums', stem('drums'));
    expect(reachable(d2)).toBe(false);
    expect(useStore.getState().dirty).toBe(true);
  });
  it('removing a stem drops its level curve from the analysis at once, keeping everything else', () => {
    const lv = { rate: 10, t0: 0, values: new Float32Array(3) };
    const analysis = { tempoSource: 'drums', hits: { kick: [], snare: [], hat: [] }, stemLevels: { drums: lv, bass: lv } } as never as import('../src/analysis/types').AnalysisResult;
    useStore.getState().setStem('drums', stem('drums'));
    useStore.getState().setStem('bass', stem('bass'));
    useStore.setState({ analysis });
    useStore.getState().setStem('bass', null);
    const a = useStore.getState().analysis!;
    expect(Object.keys(a.stemLevels)).toEqual(['drums']);
    expect(a.tempoSource).toBe('drums');
    expect(a.hits).toBe(analysis.hits);
    expect(Object.keys(analysis.stemLevels)).toEqual(['drums', 'bass']);
    useStore.getState().clearStems();
    expect(useStore.getState().analysis!.stemLevels).toEqual({});
  });
  it('applyLoaded replaces the stems (none by default) and takes them as the clean baseline', () => {
    useStore.getState().setStem('drums', stem('drums'));
    useStore.getState().applyLoaded({ project: defaultProject, name: 'n', view, audio: null, media: [] });
    expect(useStore.getState().stems).toEqual({});
    const bass = stem('bass');
    useStore.getState().setStem('drums', stem('drums'));
    useStore.getState().applyLoaded({ project: defaultProject, name: 'n', view, audio: null, media: [], stems: { bass } });
    const s = useStore.getState();
    expect(s.stems).toEqual({ bass });
    expect(s.cleanStemFiles).toEqual({ bass: bass.file });
    expect(s.dirty).toBe(false);
  });
  it('replacing the mix (beginNewTrack) keeps the stems', () => {
    const d = stem('drums');
    useStore.getState().setStem('drums', d);
    const stems = useStore.getState().stems;
    useStore.getState().beginNewTrack();
    expect(useStore.getState().stems).toBe(stems);
    expect(useStore.getState().stems.drums).toBe(d);
  });
});
