import { describe, it, expect } from 'vitest';
import type { DrawCmd } from '../src/renderer/commands';
import type { TitlePlacement } from '../src/model/lyrics';
import { defaultProject, type Project, type Ratio } from '../src/model/types';
import { frameState } from '../src/engine/frameState';
import { layouts, layoutsFor, getLayout } from '../src/layouts/registry';
import { lyricsPlain, lyricsRule } from '../src/layouts/lyricsLayouts';
import { buildLayoutCommands, WAVE_COLUMNS } from '../src/renderer/scene';
import { makeInput } from './fixtures';

const texts = (cmds: DrawCmd[]) => cmds.filter((c): c is Extract<DrawCmd, { op: 'text' }> => c.op === 'text');
const find = (cmds: DrawCmd[], s: string) => texts(cmds).find((c) => c.text.includes(s));
const PLACEMENTS: TitlePlacement[] = ['bottom-left', 'bottom-centre', 'top', 'none'];

describe.each([lyricsPlain, lyricsRule])('$id', (def) => {
  for (const ratio of ['9:16', '16:9'] as Ratio[]) {
    it(`${ratio}: title and artist follow the placement, none hides both`, () => {
      for (const placement of PLACEMENTS) {
        const i = makeInput({ lyrics: { line: null, placement } }, ratio);
        const cmds = def.render(i);
        if (placement === 'none') {
          expect(find(cmds, 'Your Track')).toBeUndefined();
          expect(find(cmds, 'ARTIST NAME')).toBeUndefined();
        } else {
          expect(find(cmds, 'Your Track')).toBeDefined();
          expect(find(cmds, 'ARTIST NAME')).toBeDefined();
        }
      }
    });
    it(`${ratio}: places the title block left, centred or at the top`, () => {
      const at = (placement: TitlePlacement) => find(def.render(makeInput({ lyrics: { line: 'Hello world', placement } }, ratio)), 'Your Track')!;
      const i = makeInput({}, ratio);
      expect(at('bottom-left').align ?? 'left').toBe('left');
      expect(at('bottom-left').x).toBeLessThan(i.width / 2);
      expect(at('bottom-centre').align).toBe('center');
      expect(at('bottom-centre').x).toBeCloseTo(i.width / 2);
      const line = find(def.render(makeInput({ lyrics: { line: 'Hello world', placement: 'top' } }, ratio)), 'Hello world')!;
      expect(at('top').y).toBeLessThan(line.y);
      expect(at('bottom-left').y).toBeGreaterThan(line.y);
    });
  }
  it('draws the current line when there is one and nothing when null', () => {
    expect(find(def.render(makeInput({ lyrics: { line: 'Hello world', placement: 'none' } })), 'Hello world')).toBeDefined();
    expect(def.render(makeInput({ lyrics: { line: null, placement: 'none' } })).filter((c) => c.op === 'text')).toHaveLength(0);
  });
  it('keeps every number finite and text on the canvas, even for a very long line', () => {
    const long = 'a very long lyric line that keeps going and going and going well past one row of the frame '.repeat(2);
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      const i = makeInput({ lyrics: { line: long, placement: 'bottom-left' } }, ratio);
      for (const c of def.render(i)) {
        for (const v of Object.values(c)) if (typeof v === 'number') expect(Number.isFinite(v)).toBe(true);
        if (c.op === 'text') { expect(c.y).toBeGreaterThanOrEqual(-1); expect(c.y).toBeLessThanOrEqual(i.height); }
      }
    }
  });
});

describe('registry', () => {
  it('keeps the Reel list at ten and gives Lyrics exactly its two', () => {
    expect(layouts).toHaveLength(10);
    expect(layouts.some((l) => l.id.startsWith('lyrics'))).toBe(false);
    expect(layoutsFor('lyrics').map((l) => l.id)).toEqual(['lyrics-plain', 'lyrics-rule']);
    expect(layoutsFor('reel')).toBe(layouts);
    expect(getLayout('lyrics-rule')).toBe(lyricsRule);
  });
});

describe('buildLayoutCommands on a Lyrics project', () => {
  const p: Project = {
    ...defaultProject, kind: 'lyrics', layoutId: 'lyrics-plain', clip: { start: 10, length: 30 },
    lyrics: { ...defaultProject.lyrics, titlePlacement: 'bottom-left', lines: [{ id: 'a', start: 12, end: 15, text: 'First line' }] },
  };
  const cmdsAt = (t: number, proj = p) => buildLayoutCommands(proj, '9:16', 540, 960, frameState(t, proj, '9:16', 200), new Float32Array(WAVE_COLUMNS));
  it('shows the line inside its time and not before it', () => {
    expect(find(cmdsAt(13), 'First line')).toBeDefined();
    expect(find(cmdsAt(11), 'First line')).toBeUndefined();
    expect(find(cmdsAt(15), 'First line')).toBeUndefined();
  });
  it('a Reel project is not given lyrics', () => {
    expect(find(cmdsAt(13, { ...p, kind: 'reel', layoutId: 'spec-sheet' }), 'First line')).toBeUndefined();
  });
});
