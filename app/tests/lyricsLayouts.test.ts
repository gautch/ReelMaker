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
        const i = makeInput({ lyrics: { placement } }, ratio);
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
      const at = (placement: TitlePlacement) => find(def.render(makeInput({ lyrics: { placement } }, ratio)), 'Your Track')!;
      const i = makeInput({}, ratio);
      expect(at('bottom-left').align ?? 'left').toBe('left');
      expect(at('bottom-left').x).toBeLessThan(i.width / 2);
      expect(at('bottom-centre').align).toBe('center');
      expect(at('bottom-centre').x).toBeCloseTo(i.width / 2);
      expect(at('top').y).toBeLessThan(i.height / 2);
      expect(at('bottom-left').y).toBeGreaterThan(i.height / 2);
    });
  }
  it('draws no lyric text of its own: with the title block hidden there is no text at all', () => {
    expect(def.render(makeInput({ lyrics: { placement: 'none' } })).filter((c) => c.op === 'text')).toHaveLength(0);
  });
  it('keeps every number finite and text on the canvas, even for a very long title', () => {
    const long = 'a very long track title that keeps going and going and going well past one row of the frame '.repeat(2);
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      const i = makeInput({ lyrics: { placement: 'bottom-left' }, text: { ...makeInput().text, title: long } }, ratio);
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
  it('never draws the lyric line itself: the 3D lyric layer does', () => {
    for (const t of [11, 13, 15]) expect(find(cmdsAt(t), 'First line')).toBeUndefined();
    expect(find(cmdsAt(13), 'Your Track')).toBeDefined();
  });
  it('a Reel project is not given lyrics', () => {
    expect(find(cmdsAt(13, { ...p, kind: 'reel', layoutId: 'spec-sheet' }), 'First line')).toBeUndefined();
  });
});
