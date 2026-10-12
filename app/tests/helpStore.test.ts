import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';
import { EMPTY_HISTORY } from '../src/state/history';
import { buildProjectFile } from '../src/project/session';

vi.mock('../src/media/sources', async (orig) => ({ ...(await orig<typeof import('../src/media/sources')>()), releaseMedia: vi.fn(), retainMedia: vi.fn() }));

const st = () => useStore.getState();
const NONE: never[] = [];
beforeEach(() => useStore.setState({
  project: defaultProject, cleanProject: defaultProject, projectName: '', cleanName: '', media: NONE, cleanMedia: NONE,
  stems: {}, cleanStemFiles: {}, history: EMPTY_HISTORY, dirty: false, exporting: false, audio: null,
  helpOpen: false, helpTopic: 'start', helpSeq: 0, helpReturnFocus: true,
}));

describe('help view state', () => {
  it('starts closed at Getting started', () => {
    const init = useStore.getInitialState();
    expect(init.helpOpen).toBe(false);
    expect(init.helpTopic).toBe('start');
    expect(init.helpSeq).toBe(0);
    expect(init.helpReturnFocus).toBe(true);
  });
  it('openHelp opens at the last topic, or at the given one, and bumps the sequence every time', () => {
    st().openHelp();
    expect(st()).toMatchObject({ helpOpen: true, helpTopic: 'start', helpSeq: 1 });
    st().openHelp('direct');
    expect(st()).toMatchObject({ helpOpen: true, helpTopic: 'direct', helpSeq: 2 });
    st().openHelp('direct'); // the same topic again still asks the drawer to scroll to it
    expect(st().helpSeq).toBe(3);
  });
  it('closeHelp closes, keeps the topic and records how focus should return', () => {
    st().openHelp('export');
    st().closeHelp();
    expect(st()).toMatchObject({ helpOpen: false, helpTopic: 'export', helpReturnFocus: true });
    st().openHelp();
    expect(st().helpTopic).toBe('export');
    st().closeHelp({ returnFocus: false });
    expect(st().helpReturnFocus).toBe(false);
    const before = st();
    st().closeHelp();
    expect(st()).toBe(before); // closing a closed drawer changes nothing
  });
  it('toggleHelp opens and closes', () => {
    st().toggleHelp();
    expect(st().helpOpen).toBe(true);
    st().toggleHelp({ returnFocus: false });
    expect(st()).toMatchObject({ helpOpen: false, helpReturnFocus: false });
  });
  it('is view state only: no project change, no undo step, not dirty, not saved', () => {
    const { project, history } = st();
    st().openHelp('timeline');
    st().toggleHelp();
    st().openHelp('faq');
    expect(st().project).toBe(project);
    expect(st().history).toBe(history);
    expect(st().history.past).toHaveLength(0);
    expect(st().dirty).toBe(false);
    expect(JSON.stringify(buildProjectFile(st()))).not.toMatch(/help/i);
  });
  it('undo and redo leave the drawer alone', () => {
    st().openHelp('style');
    st().updateProject((p) => ({ ...p, accent: '#123456' }));
    st().undo();
    expect(st()).toMatchObject({ helpOpen: true, helpTopic: 'style' });
    st().redo();
    expect(st().helpOpen).toBe(true);
  });
});
