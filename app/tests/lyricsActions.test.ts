import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject, type Project } from '../src/model/types';
import { EMPTY_HISTORY } from '../src/state/history';
import { addLyricLine, splitIndexFor, startTimeCommit, deleteLyricLine, editLyricText, formatClock, importLines, mergeLyricLine, parseClock, runLyricsEdit, setKind, setPlacement, splitLyricLine, toggleGlint } from '../src/ui/panels/lyricsActions';
import type { LyricLine } from '../src/model/lyrics';

const ln = (id: string, start: number, end: number, text: string): LyricLine => ({ id, start, end, text });
const withLines = (lines: LyricLine[]): Project => ({ ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain', lyrics: { ...defaultProject.lyrics, lines } });

describe('setKind', () => {
  it('Reel to Lyrics sets the Lyrics layout and keeps the lines', () => {
    const p = { ...withLines([ln('a', 0, 2, 'x')]), kind: 'reel' as const, layoutId: 'poster' as const };
    const q = setKind(p, 'lyrics');
    expect(q.kind).toBe('lyrics');
    expect(q.layoutId).toBe('lyrics-plain');
    expect(q.lyrics.lines).toHaveLength(1);
  });
  it('Lyrics to Reel sets the default Reel layout and keeps the lines', () => {
    const q = setKind(withLines([ln('a', 0, 2, 'x')]), 'reel');
    expect(q.kind).toBe('reel');
    expect(q.layoutId).toBe('spec-sheet');
    expect(q.lyrics.lines).toHaveLength(1);
  });
  it('the same kind returns the same object', () => {
    const p = withLines([]);
    expect(setKind(p, 'lyrics')).toBe(p);
  });
});

describe('line actions', () => {
  const p = withLines([ln('a', 0, 4, 'hello world'), ln('b', 4, 8, 'next')]);
  it('import replaces every line', () => expect(importLines(p, [ln('z', 1, 2, 'new')]).lyrics.lines.map((l) => l.id)).toEqual(['z']));
  it('edit text, split at the cursor, merge, add and delete', () => {
    expect(editLyricText(p, 'a', 'changed').lyrics.lines[0].text).toBe('changed');
    expect(splitLyricLine(p, 'a', 5).lyrics.lines.map((l) => l.text)).toEqual(['hello', 'world', 'next']);
    expect(mergeLyricLine(p, 'a').lyrics.lines.map((l) => l.text)).toEqual(['hello world next']);
    expect(addLyricLine(p, 20).lyrics.lines).toHaveLength(3);
    expect(deleteLyricLine(p, 'b').lyrics.lines.map((l) => l.id)).toEqual(['a']);
    expect(setPlacement(p, 'none').lyrics.titlePlacement).toBe('none');
  });
  it('adding inside a line puts the new line after it', () => {
    expect(addLyricLine(p, 5).lyrics.lines[2].start).toBe(8);
  });
  it('actions that change nothing return the same project', () => {
    expect(editLyricText(p, 'a', 'hello world')).toBe(p);
    expect(mergeLyricLine(p, 'b')).toBe(p);
    expect(splitLyricLine(p, 'a', 0)).toBe(p);
  });
});

describe('clock text', () => {
  it('formats and parses mm:ss.xx and plain seconds', () => {
    expect(formatClock(62.25)).toBe('01:02.25');
    expect(parseClock('01:02.25')).toBeCloseTo(62.25);
    expect(parseClock('75')).toBe(75);
    expect(parseClock('1:05')).toBe(65);
    expect(parseClock('abc')).toBeNull();
    expect(parseClock('-3')).toBeNull();
  });
});

describe('start time field', () => {
  it('commits nothing when the text was not changed, even if the start has more than 2 decimals', () => {
    expect(startTimeCommit(formatClock(12.3456), 12.3456)).toBeNull();
  });
  it('commits a typed time, and nothing for unparsable or equal input', () => {
    expect(startTimeCommit('00:13.00', 12.3456)).toBe(13);
    expect(startTimeCommit('nope', 12)).toBeNull();
    expect(startTimeCommit('00:12.00', 12)).toBeNull();
  });
});

describe('undo steps', () => {
  beforeEach(() => {
    const p = withLines([ln('a', 0, 4, 'hello world'), ln('b', 4, 8, 'next')]);
    useStore.setState({ project: p, cleanProject: p, history: EMPTY_HISTORY });
  });
  it('each action is its own step, even in quick succession, and undo restores the lyrics', () => {
    const before = useStore.getState().project.lyrics;
    runLyricsEdit((p) => splitLyricLine(p, 'a', 5), 'Split lyric');
    runLyricsEdit((p) => mergeLyricLine(p, 'a'), 'Merged lyrics');
    expect(useStore.getState().history.past).toHaveLength(2);
    useStore.getState().undo();
    useStore.getState().undo();
    expect(useStore.getState().project.lyrics).toEqual(before);
  });
});

describe('splitIndexFor', () => {
  it('uses the cursor when it is inside the text', () => {
    expect(splitIndexFor('hello world', 5)).toBe(5);
    expect(splitIndexFor('hello world', 3)).toBe(3);
  });
  it('splits at the word break nearest the middle when the cursor is at either end or unknown', () => {
    expect(splitIndexFor('I just wanna dance all night', 0)).toBe(12); // the space after "wanna" is nearest the middle
    expect(splitIndexFor('I just wanna dance all night', 28)).toBe(12);
    expect(splitIndexFor('I just wanna dance all night', null)).toBe(12);
    expect(splitIndexFor('one two', null)).toBe(3);
  });
  it('is null when there is nothing to split at', () => {
    expect(splitIndexFor('hello', null)).toBeNull();
    expect(splitIndexFor('hello', 0)).toBeNull();
    expect(splitIndexFor('   ', null)).toBeNull();
    expect(splitIndexFor('', null)).toBeNull();
  });
  it('the index it gives always splits the line in two', () => {
    const p = withLines([ln('a', 0, 10, 'I just wanna dance all night')]);
    const at = splitIndexFor('I just wanna dance all night', null)!;
    expect(splitLyricLine(p, 'a', at).lyrics.lines.map((l) => l.text)).toEqual(['I just wanna', 'dance all night']);
  });
});

describe('toggleGlint', () => {
  const p = withLines([ln('a', 0, 2, 'x'), ln('b', 2, 4, 'y')]);
  it('turns a line on, then off again with the key removed', () => {
    const on = toggleGlint(p, 'a');
    expect(on.lyrics.lines[0].glint).toBe(true);
    expect(on.lyrics.lines[1]).toBe(p.lyrics.lines[1]);
    expect('glint' in toggleGlint(on, 'a').lyrics.lines[0]).toBe(false);
  });
  it('leaves the project alone for an unknown line', () => {
    expect(toggleGlint(p, 'nope')).toBe(p);
  });
});
