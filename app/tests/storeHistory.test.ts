import { describe, it, expect, beforeEach, afterEach, vi, type MockInstance } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';
import { DANGLING_NOTICE, EMPTY_HISTORY, onGestureInterrupt } from '../src/state/history';
import { moveMarker, removeMarker } from '../src/model/markers';
import { editOpts } from '../src/ui/timeline/markerLane';
import { TEXT_COLOUR_LABEL, withTextColor } from '../src/ui/panels/helpers';

vi.mock('../src/media/sources', async (orig) => ({ ...(await orig<typeof import('../src/media/sources')>()), releaseMedia: vi.fn(), retainMedia: vi.fn() }));

const NONE: never[] = [];
let now = 1_000_000;
let nowSpy: MockInstance<() => number> | null = null;
beforeEach(() => {
  now = 1_000_000;
  nowSpy = vi.spyOn(Date, 'now').mockImplementation(() => now);
  useStore.setState({
    project: defaultProject, cleanProject: defaultProject, history: EMPTY_HISTORY, media: NONE, cleanMedia: NONE, audio: null, analysis: null,
    exporting: false, notice: null, tempoUserEdited: false, projectName: '', cleanName: '', stems: {}, cleanStemFiles: {},
  });
});
afterEach(() => { nowSpy?.mockRestore(); nowSpy = null; });
const st = () => useStore.getState();
const setTitle = (title: string) => st().updateProject((p) => ({ ...p, text: { ...p.text, title } }));
const view = { ratio: '9:16' as const, grid: 'bars' as const, mutedLanes: { kick: false, snare: false, hat: false } };

describe('history in the store', () => {
  it('every project edit is a step and the stacks follow undo and redo', () => {
    setTitle('A');
    now += 1000;
    st().updateProject((p) => ({ ...p, accent: '#000000' }));
    expect(st().history.past).toHaveLength(2);
    st().undo();
    expect(st().project.accent).toBe(defaultProject.accent);
    expect(st().history.past).toHaveLength(1);
    expect(st().history.future).toHaveLength(1);
    st().redo();
    expect(st().project.accent).toBe('#000000');
  });
  it('records setOverride and clearOverride', () => {
    st().setOverride('16:9', { darken: 0.9 });
    now += 1000;
    st().clearOverride('16:9', ['darken']);
    expect(st().history.past).toHaveLength(2);
    st().undo();
    expect(st().project.overrides['16:9']).toEqual({ darken: 0.9 });
  });
  it('merges typing within 500 ms into one step', () => {
    setTitle('A'); now += 200; setTitle('AB'); now += 200; setTitle('ABC');
    expect(st().history.past).toHaveLength(1);
    st().undo();
    expect(st().project.text.title).toBe(defaultProject.text.title);
  });
  it('skips no-op updates and updates marked record: false; keeps labels', () => {
    st().updateProject((p) => p);
    st().updateProject((p) => ({ ...p, accent: '#111111' }), { record: false });
    expect(st().history.past).toHaveLength(0);
    st().updateProject((p) => ({ ...p, accent: '#222222' }), { label: 'Moved marker' });
    expect(st().history.past[0].label).toBe('Moved marker');
  });
  it('a user tempo edit is a step; the analysis tempo is not and survives undo', () => {
    setTitle('A');
    now += 1000;
    st().setTempo({ bpm: 128, offset: 0 });
    expect(st().history.past).toHaveLength(1);
    st().undo();
    expect(st().project.text.title).toBe(defaultProject.text.title);
    expect(st().project.tempo).toEqual({ bpm: 128, offset: 0 });
    st().redo();
    expect(st().project.text.title).toBe('A');
    expect(st().project.tempo).toEqual({ bpm: 128, offset: 0 });
    now += 1000;
    st().setTempo({ bpm: 100, offset: 0 }, true);
    expect(st().history.past).toHaveLength(2);
    expect(st().history.past[1].label).toBe('Changed tempo');
  });
  it('opening a project and starting a new track clear the history; a fresh analysis does not', () => {
    setTitle('A');
    st().setAnalysis({} as never);
    expect(st().history.past).toHaveLength(1);
    st().beginNewTrack();
    expect(st().history).toEqual(EMPTY_HISTORY);
    setTitle('B');
    st().applyLoaded({ project: defaultProject, name: 'x', view, audio: null, media: [] });
    expect(st().history).toEqual(EMPTY_HISTORY);
  });
  it('undoing back to the saved project is clean again', () => {
    st().markClean();
    setTitle('A');
    expect(st().dirty).toBe(true);
    st().undo();
    expect(st().dirty).toBe(false);
  });
  it('undo after a media item was removed drops dangling references and shows a notice', () => {
    st().addMedia([{ id: 'a', name: 'a.png', kind: 'image', tags: [] } as never]);
    st().updateProject((p) => ({ ...p, background: { ...p.background, mediaId: 'a' }, cuts: { ...p.cuts, pool: ['a'] } }));
    now += 1000;
    setTitle('A');
    st().removeMedia('a');
    st().undo();
    expect(st().project.text.title).toBe(defaultProject.text.title);
    expect(st().project.background.mediaId).toBeNull();
    expect(st().project.cuts.pool).toEqual([]);
    expect(st().notice).toBe(DANGLING_NOTICE);
    expect(st().noticeKind).toBe('warning');
    // the history notice is set by the store itself, not through setNotice; Dismiss still clears it
    st().dismissNotice();
    expect(st().notice).toBeNull();
  });
  it('undo and redo do nothing while exporting', () => {
    setTitle('A');
    useStore.setState({ exporting: true });
    st().undo();
    expect(st().project.text.title).toBe('A');
  });
  it('undo ends a gesture in progress first; clearHistory empties the stacks', () => {
    const ended = vi.fn();
    const off = onGestureInterrupt(ended);
    setTitle('A');
    st().undo();
    expect(ended).toHaveBeenCalledTimes(1);
    off();
    setTitle('B');
    st().clearHistory();
    expect(st().history).toEqual(EMPTY_HISTORY);
  });
  it('setOverride, clearOverride and a user tempo that change nothing record nothing and keep the project', () => {
    const p = st().project;
    st().clearOverride('9:16', ['darken']);
    expect(st().project).toBe(p);
    st().setOverride('16:9', { darken: 0.9 });
    const q = st().project;
    now += 1000;
    st().setOverride('16:9', { darken: 0.9 });
    expect(st().project).toBe(q);
    now += 1000;
    st().clearOverride('16:9', ['textScale']);
    expect(st().project).toBe(q);
    expect(st().history.past).toHaveLength(1);
    now += 1000;
    st().setTempo({ bpm: 128, offset: 0.25 }, true);
    const r = st().project;
    now += 1000;
    st().setTempo({ bpm: 128, offset: 0.25 }, true);
    expect(st().project).toBe(r);
    expect(st().history.past).toHaveLength(2);
  });
  it('undo and redo restore whether the tempo was edited by the user', () => {
    st().setTempo({ bpm: 120, offset: 0 });
    expect(st().tempoUserEdited).toBe(false);
    now += 1000;
    st().setTempo({ bpm: 128, offset: 0 }, true);
    expect(st().tempoUserEdited).toBe(true);
    now += 1000;
    setTitle('A');
    st().undo();
    expect(st().tempoUserEdited).toBe(true);
    st().undo();
    expect(st().project.tempo).toEqual({ bpm: 120, offset: 0 });
    expect(st().tempoUserEdited).toBe(false);
    st().redo();
    expect(st().tempoUserEdited).toBe(true);
  });
  it('an unrecorded edit breaks a merge run', () => {
    setTitle('A');
    now += 100;
    st().updateProject((p) => ({ ...p, text: { ...p.text, title: 'AB' } }), { record: false });
    now += 100;
    setTitle('ABC');
    expect(st().history.past).toHaveLength(2);
    st().undo();
    expect(st().project.text.title).toBe('AB');
  });
  it('two quick one-off marker edits are two undo steps', () => {
    const ctx = { tempo: null, duration: 60 };
    const markers = [
      { id: 'a', kind: 'point' as const, t: 1, action: 'flash' as const },
      { id: 'b', kind: 'point' as const, t: 2, action: 'cut' as const },
    ];
    st().updateProject((p) => ({ ...p, markers }), { record: false });
    st().updateProject((p) => ({ ...p, markers: moveMarker(p.markers, 'a', 3, ctx) }), editOpts('Moved marker'));
    now += 50;
    st().updateProject((p) => ({ ...p, markers: removeMarker(p.markers, 'b') }), editOpts('Deleted marker'));
    now += 50;
    st().updateProject((p) => ({ ...p, markers: removeMarker(p.markers, 'a') }), editOpts('Deleted marker'));
    expect(st().history.past).toHaveLength(3);
    st().undo();
    expect(st().project.markers.map((m) => m.id)).toEqual(['a']);
    st().undo();
    expect(st().project.markers.map((m) => m.id).sort()).toEqual(['a', 'b']);
    expect(st().project.markers.find((m) => m.id === 'a')!.t).toBe(3);
  });
});

describe('text colour edits', () => {
  it('a colour picker drag is one undo step labelled Changed text colour', () => {
    for (const c of ['#101010', '#202020', '#303030']) {
      st().updateProject((p) => withTextColor(p, c), { label: TEXT_COLOUR_LABEL });
      now += 100;
    }
    expect(st().history.past).toHaveLength(1);
    expect(st().history.past[0].label).toBe('Changed text colour');
    st().undo();
    expect(st().project.textColor).toBe('#FFFFFF');
    st().redo();
    expect(st().project.textColor).toBe('#303030');
  });
  it('picking the current colour records nothing', () => {
    st().updateProject((p) => withTextColor(p, '#ffffff'), { label: TEXT_COLOUR_LABEL });
    expect(st().history.past).toHaveLength(0);
  });
});
