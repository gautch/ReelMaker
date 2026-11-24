import { describe, it, expect } from 'vitest';
import { defaultProject, defaultLayoutFor, type Project } from '../src/model/types';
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
    expect(p.lyrics).toEqual({ lines: [], titlePlacement: 'bottom-left' });
  });
  it('replaces a layout id of the other kind with the default for the project kind', () => {
    expect(sane({ kind: 'lyrics', layoutId: 'poster' }).layoutId).toBe('lyrics-plain');
    expect(sane({ kind: 'reel', layoutId: 'lyrics-rule' }).layoutId).toBe('spec-sheet');
    expect(sane({ kind: 'lyrics', layoutId: 'lyrics-rule' }).layoutId).toBe('lyrics-rule');
    expect(defaultLayoutFor('lyrics')).toBe('lyrics-plain');
    expect(defaultLayoutFor('reel')).toBe('spec-sheet');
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
