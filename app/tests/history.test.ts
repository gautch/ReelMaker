import { describe, it, expect, vi } from 'vitest';
import { defaultProject, type Project } from '../src/model/types';
import {
  changeKey, defaultLabel, EMPTY_HISTORY, HISTORY_LIMIT, interruptGestures, newGestureKey, onGestureInterrupt, rebase, record, redo,
  sanitizeMediaRefs, undo,
} from '../src/state/history';

const p0 = defaultProject;
const withTitle = (p: Project, title: string): Project => ({ ...p, text: { ...p.text, title } });
const withDarken = (p: Project, darken: number): Project => ({ ...p, dials: { ...p.dials, darken } });

describe('changeKey and labels', () => {
  it('names the changed fields one level deep', () => {
    expect(changeKey(p0, withTitle(p0, 'A'))).toBe('text.title');
    expect(changeKey(p0, withDarken(withTitle(p0, 'A'), 0.5))).toBe('dials.darken,text.title');
    expect(changeKey(p0, { ...p0, layoutId: 'poster' })).toBe('layoutId');
    expect(changeKey(p0, { ...p0, markers: [] })).toBe('markers');
  });
  it('has default labels for common edits', () => {
    expect(defaultLabel('text.title')).toBe('Edited title');
    expect(defaultLabel('dials.darken')).toBe('Changed Darken');
    expect(defaultLabel('reaction.mappings,reaction.preset')).toBe('Changed reactions');
    expect(defaultLabel('accent,layoutId')).toBeUndefined();
    expect(defaultLabel('textColor')).toBe('Changed text colour');
  });
});

describe('record, undo, redo', () => {
  it('pushes the previous project and clears redo', () => {
    const p1 = withTitle(p0, 'A');
    const h = record(EMPTY_HISTORY, p0, p1, 1000);
    expect(h.past).toEqual([{ project: p0, label: 'Edited title' }]);
    const u = undo(h, p1)!;
    expect(u.history.future).toHaveLength(1);
    expect(record(u.history, p0, withDarken(p0, 0.1), 5000).future).toEqual([]);
  });
  it('records nothing when the project reference is unchanged', () => {
    expect(record(EMPTY_HISTORY, p0, p0, 0)).toBe(EMPTY_HISTORY);
  });
  it('merges edits of the same field within 500 ms of the last one, keeping the first snapshot', () => {
    const a = withTitle(p0, 'A'), b = withTitle(a, 'AB'), c = withTitle(b, 'ABC');
    let h = record(EMPTY_HISTORY, p0, a, 1000);
    h = record(h, a, b, 1400);
    h = record(h, b, c, 1850);
    expect(h.past).toHaveLength(1);
    expect(h.past[0].project).toBe(p0);
    expect(record(h, c, withTitle(c, 'X'), 2351).past).toHaveLength(2);
  });
  it('does not merge different fields or different explicit keys', () => {
    const a = withTitle(p0, 'A');
    let h = record(EMPTY_HISTORY, p0, a, 0);
    h = record(h, a, withDarken(a, 0.2), 100);
    expect(h.past).toHaveLength(2);
    expect(record(h, p0, withTitle(p0, 'Q'), 150, { key: 'other' }).past).toHaveLength(3);
  });
  it('a gesture key merges however long the gesture takes', () => {
    const key = newGestureKey();
    let h = record(EMPTY_HISTORY, p0, withDarken(p0, 0.1), 0, { key, label: 'Moved marker' });
    h = record(h, withDarken(p0, 0.1), withDarken(p0, 0.2), 5000, { key, label: 'Moved marker' });
    expect(h.past).toEqual([{ project: p0, label: 'Moved marker' }]);
  });
  it('keeps at most 100 steps, dropping the oldest', () => {
    let h = EMPTY_HISTORY;
    let cur = p0;
    for (let i = 0; i < HISTORY_LIMIT + 5; i++) { const next = withDarken(cur, i / 1000); h = record(h, cur, next, i * 1000); cur = next; }
    expect(h.past).toHaveLength(100);
    expect(h.past[0].project).not.toBe(p0);
  });
  it('undo and redo move steps between the stacks', () => {
    const a = withTitle(p0, 'A');
    const h = record(EMPTY_HISTORY, p0, a, 0, { label: 'Edited title' });
    const u = undo(h, a)!;
    expect(u.project).toBe(p0);
    expect(u.history.past).toEqual([]);
    expect(u.history.future).toEqual([{ project: a, label: 'Edited title' }]);
    const r = redo(u.history, p0)!;
    expect(r.project).toBe(a);
    expect(r.history.past).toEqual([{ project: p0, label: 'Edited title' }]);
    expect(undo(EMPTY_HISTORY, p0)).toBeNull();
    expect(redo(EMPTY_HISTORY, p0)).toBeNull();
  });
  it('an edit of the same field right after an undo is a new step', () => {
    const a = withTitle(p0, 'A'), b = withTitle(a, 'AB');
    let h = record(EMPTY_HISTORY, p0, a, 0);
    h = record(h, a, withDarken(a, 0.1), 2000);
    h = undo(h, withDarken(a, 0.1))!.history;
    h = record(h, a, b, 2100);
    expect(h.past).toHaveLength(2);
    expect(h.future).toEqual([]);
  });
  it('rebase rewrites every snapshot in both stacks', () => {
    const a = withTitle(p0, 'A'), b = withTitle(a, 'B');
    let h = record(EMPTY_HISTORY, p0, a, 0);
    h = record(h, a, b, 1000);
    h = undo(h, b)!.history;
    const tempo = { bpm: 128, offset: 0 };
    const rb = rebase(h, (p) => ({ ...p, tempo }));
    expect(rb.past.every((s) => s.project.tempo === tempo)).toBe(true);
    expect(rb.future.every((s) => s.project.tempo === tempo)).toBe(true);
    expect(rebase(EMPTY_HISTORY, (p) => p)).toBe(EMPTY_HISTORY);
  });
  it('sanitizeMediaRefs drops references to media that left the session', () => {
    const p = { ...p0, background: { ...p0.background, mediaId: 'gone' }, cuts: { ...p0.cuts, pool: ['a', 'gone', 'b'] } };
    const r = sanitizeMediaRefs(p, new Set(['a', 'b']));
    expect(r.dropped).toBe(true);
    expect(r.project.background.mediaId).toBeNull();
    expect(r.project.cuts.pool).toEqual(['a', 'b']);
    const ok = { ...p0, background: { ...p0.background, mediaId: 'a' } };
    expect(sanitizeMediaRefs(ok, new Set(['a'])).project).toBe(ok);
    expect(sanitizeMediaRefs(ok, new Set(['a'])).dropped).toBe(false);
  });
  it('carries the tempoUserEdited flag with each step through undo and redo', () => {
    const a = withTitle(p0, 'A');
    const h = record(EMPTY_HISTORY, p0, a, 0, { tempoUserEdited: false });
    expect(h.past[0].tempoUserEdited).toBe(false);
    const u = undo(h, a, true)!;
    expect(u.tempoUserEdited).toBe(false);
    expect(u.history.future[0].tempoUserEdited).toBe(true);
    const r = redo(u.history, p0, false)!;
    expect(r.tempoUserEdited).toBe(true);
    expect(r.history.past[0].tempoUserEdited).toBe(false);
  });
  it('interruptGestures calls the registered enders until they unregister', () => {
    const fn = vi.fn();
    const off = onGestureInterrupt(fn);
    interruptGestures();
    expect(fn).toHaveBeenCalledTimes(1);
    off();
    interruptGestures();
    expect(fn).toHaveBeenCalledTimes(1);
  });
});
