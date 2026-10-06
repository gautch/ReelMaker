import { describe, it, expect } from 'vitest';
import {
  initRelink, mergeResolution, pickForRef, confirmMismatch, rejectMismatch, skipRef, rowStatus, remainingRefs, canOpen, toResolution, formatSize,
} from '../src/ui/relinkModel';
import type { Resolution } from '../src/project/files';
import type { FileRef } from '../src/project/schema';

const file = (name: string, size: number): File => ({ name, size, type: 'x', lastModified: 1 } as unknown as File);
const ref = (id: string, name: string, size: number, role: 'track' | 'media' = 'media'): FileRef => ({ id, role, name, size, type: 'x', lastModified: 1 });
const res = (p: Partial<Resolution>): Resolution => ({ audio: null, media: new Map(), unresolved: [], sizeMismatch: new Map(), ...p });

const track = ref('track', 'song.wav', 100, 'track');
const a = ref('a', 'a.png', 10);
const b = ref('b', 'b.png', 20);
const refs = [track, a, b];

describe('relinkModel', () => {
  it('starts from a resolution: found, mismatch and listed rows', () => {
    const fa = { file: file('a.png', 10) };
    const s = initRelink(refs, res({ media: new Map([['a', fa]]), unresolved: [track, b], sizeMismatch: new Map([['b', file('b.png', 21)]]) }));
    expect(s.listed).toEqual(['track', 'b']);
    expect(rowStatus(s, 'a')).toBe('found');
    expect(rowStatus(s, 'b')).toBe('mismatch');
    expect(rowStatus(s, 'track')).toBe('missing');
    expect(remainingRefs(s).map((r) => r.id)).toEqual(['track', 'b']);
    expect(canOpen(s)).toBe(false);
  });

  it('merges a later resolution without replacing found files', () => {
    const fa = { file: file('a.png', 10) };
    let s = initRelink(refs, res({ media: new Map([['a', fa]]), unresolved: [track, b] }));
    const other = { file: file('a.png', 10) };
    s = mergeResolution(s, res({ audio: { file: file('song.wav', 100) }, media: new Map([['a', other], ['b', { file: file('b.png', 20) }]]) }));
    expect(s.found.get('a')).toBe(fa);
    expect(rowStatus(s, 'track')).toBe('found');
    expect(rowStatus(s, 'b')).toBe('found');
    expect(canOpen(s)).toBe(true);
  });

  it('a picked file of the same size is found, a different size needs a confirm', () => {
    let s = initRelink(refs, res({ unresolved: refs }));
    s = pickForRef(s, 'a', { file: file('x.png', 10) });
    expect(rowStatus(s, 'a')).toBe('found');
    s = pickForRef(s, 'b', { file: file('b.png', 99) });
    expect(rowStatus(s, 'b')).toBe('mismatch');
    expect(rowStatus(rejectMismatch(s, 'b'), 'b')).toBe('missing');
    s = confirmMismatch(s, 'b');
    expect(rowStatus(s, 'b')).toBe('found');
    expect(s.found.get('b')!.file.size).toBe(99);
  });

  it('only media can be skipped and skipped media do not block opening', () => {
    let s = initRelink(refs, res({ audio: { file: file('song.wav', 100) }, unresolved: [a, b] }));
    expect(skipRef(s, 'track')).toBe(s);
    s = skipRef(s, 'a');
    expect(rowStatus(s, 'a')).toBe('skipped');
    expect(remainingRefs(s).map((r) => r.id)).toEqual(['b']);
    expect(canOpen(s)).toBe(true);
    s = pickForRef(s, 'a', { file: file('a.png', 10) });
    expect(rowStatus(s, 'a')).toBe('found');
  });

  it('builds the resolution for finishOpen from found files only', () => {
    let s = initRelink(refs, res({ unresolved: refs }));
    s = pickForRef(s, 'track', { file: file('song.wav', 100) });
    s = pickForRef(s, 'a', { file: file('a.png', 10) });
    s = pickForRef(s, 'b', { file: file('b.png', 5) });
    const r = toResolution(s);
    expect(r.audio!.file.name).toBe('song.wav');
    expect([...r.media.keys()]).toEqual(['a']);
    expect(r.unresolved.map((x) => x.id)).toEqual(['b']);
    expect(r.sizeMismatch.size).toBe(0);
  });

  it('a file without a track can open once nothing blocks', () => {
    const s = initRelink([a], res({ unresolved: [a] }));
    expect(canOpen(s)).toBe(true);
  });

  it('formats sizes', () => {
    expect(formatSize(512)).toBe('512 B');
    expect(formatSize(2048)).toBe('2.0 KB');
    expect(formatSize(5 * 1024 * 1024)).toBe('5.0 MB');
    expect(formatSize(NaN)).toBe('?');
  });
});
