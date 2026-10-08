import { describe, it, expect } from 'vitest';
import { defaultProject } from '../src/model/types';
import { applyTemplate, matchFiles, titleFromFileName } from '../src/project/refs';
import type { FileRef } from '../src/project/schema';

const ref = (id: string, name: string, size: number): FileRef => ({ id, role: 'media', name, size, type: 'image/png', lastModified: 1 });
const file = (name: string, size: number) => ({ name, size }) as unknown as File;

describe('matchFiles', () => {
  it('matches by name and size, case-insensitively', () => {
    const f = file('A.PNG', 10);
    const r = matchFiles([ref('1', 'a.png', 10)], [f]);
    expect(r.matched.get('1')).toBe(f);
    expect(r.missing).toEqual([]);
  });
  it('uses each candidate once, first come first served', () => {
    const a = file('a.png', 10), b = file('a.png', 10);
    const r = matchFiles([ref('1', 'a.png', 10), ref('2', 'a.png', 10), ref('3', 'a.png', 10)], [a, b]);
    expect(r.matched.get('1')).toBe(a);
    expect(r.matched.get('2')).toBe(b);
    expect(r.missing.map((m) => m.id)).toEqual(['3']);
  });
  it('reports a same-name different-size file as a mismatch, and unknown names as missing', () => {
    const f = file('a.png', 99);
    const r = matchFiles([ref('1', 'a.png', 10), ref('2', 'zzz.png', 5)], [f]);
    expect(r.matched.size).toBe(0);
    expect(r.sizeMismatch.get('1')).toBe(f);
    expect(r.missing.map((m) => m.id)).toEqual(['2']);
  });
  it('an exact match is preferred over an earlier mismatch', () => {
    const wrong = file('a.png', 99), right = file('a.png', 10);
    const r = matchFiles([ref('1', 'a.png', 10)], [wrong, right]);
    expect(r.matched.get('1')).toBe(right);
    expect(r.sizeMismatch.size).toBe(0);
  });
  it('an earlier mismatch cannot steal a later exact match', () => {
    const f = file('a.png', 20);
    const r = matchFiles([ref('1', 'a.png', 10), ref('2', 'a.png', 20)], [f]);
    expect(r.matched.get('2')).toBe(f);
    expect(r.sizeMismatch.size).toBe(0);
    expect(r.missing.map((m) => m.id)).toEqual(['1']);
  });
  it('same-name refs with one non-matching candidate: first gets the mismatch, second is missing', () => {
    const f = file('a.png', 99);
    const r = matchFiles([ref('1', 'a.png', 10), ref('2', 'a.png', 20)], [f]);
    expect(r.sizeMismatch.get('1')).toBe(f);
    expect(r.missing.map((m) => m.id)).toEqual(['2']);
    expect(r.matched.size).toBe(0);
  });
  it('matches NFC and NFD names', () => {
    const f = file('caf\u0065\u0301.png', 10);
    const r = matchFiles([ref('1', 'caf\u00e9.png', 10)], [f]);
    expect(r.matched.get('1')).toBe(f);
  });
  it('handles empty inputs', () => {
    const e = matchFiles([], []);
    expect(e.matched.size + e.sizeMismatch.size + e.missing.length).toBe(0);
    expect(matchFiles([ref('1', 'a.png', 1)], []).missing.map((m) => m.id)).toEqual(['1']);
    expect(matchFiles([], [file('a.png', 1)]).matched.size).toBe(0);
  });
});

describe('applyTemplate / titleFromFileName', () => {
  it('resets only the track-specific parts', () => {
    const p = { ...defaultProject, tempo: { bpm: 140, offset: 0.3 }, clip: { start: 12, length: 30 as const }, accent: '#112233', text: { ...defaultProject.text, title: 'Old', tempo: '140 BPM', tempoAuto: false } };
    const t = applyTemplate(p, 'New Song');
    expect(t.tempo).toBeNull();
    expect(t.clip).toEqual({ start: 0, length: 30 });
    expect(t.text.title).toBe('New Song');
    expect(t.text.tempo).toBe(defaultProject.text.tempo);
    expect(t.text.tempoAuto).toBe(true);
    expect(t.accent).toBe('#112233');
    expect(t.reaction).toBe(p.reaction);
  });
  it('drops the old song markers', () => {
    const p = { ...defaultProject, markers: [{ id: 'k1', kind: 'point' as const, t: 3, action: 'cut' as const }] };
    expect(applyTemplate(p, 'New').markers).toEqual([]);
  });
  it('does not mutate its input', () => {
    const p = { ...defaultProject, tempo: { bpm: 140, offset: 0.3 }, clip: { start: 12, length: 30 as const } };
    const snap = JSON.stringify(p);
    applyTemplate(p, 'X');
    expect(JSON.stringify(p)).toBe(snap);
  });
  it('keeps dotfiles and strips only the last extension', () => {
    expect(titleFromFileName('.env')).toBe('.env');
    expect(titleFromFileName('a.b.c')).toBe('a.b');
  });
  it('strips the extension', () => {
    expect(titleFromFileName('My Track.final.wav')).toBe('My Track.final');
    expect(titleFromFileName('noext')).toBe('noext');
  });
});
