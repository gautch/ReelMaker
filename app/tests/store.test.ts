import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';

beforeEach(() => useStore.setState({ project: defaultProject, media: [], ratio: '9:16', tab: 'audio', notice: null, exporting: false, exportProgress: null, exportAbort: null, exportNames: {} }));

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
    const ac = new AbortController();
    s.setExportProgress({ overall: 0.5, label: '9:16 · 50%', remaining: 3 });
    s.setExportAbort(ac);
    s.setExportNames({ '9:16': 'a.mp4' });
    expect(useStore.getState().exportProgress).toEqual({ overall: 0.5, label: '9:16 · 50%', remaining: 3 });
    expect(useStore.getState().exportAbort).toBe(ac);
    expect(useStore.getState().exportNames).toEqual({ '9:16': 'a.mp4' });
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
