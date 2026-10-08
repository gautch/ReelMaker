import { describe, it, expect } from 'vitest';
import type { DrawCmd } from '../src/renderer/commands';
import type { LayoutDef } from '../src/layouts/types';
import { specSheet } from '../src/layouts/specSheet';
import { plainCaption } from '../src/layouts/plainCaption';
import { poster } from '../src/layouts/poster';
import { layouts } from '../src/layouts/registry';
import { shiftCmds } from '../src/layouts/helpers';
import { makeInput } from './fixtures';
import type { Position, Ratio } from '../src/model/types';

const LONG = 'A Very Long Track Title That Needs Wrapping Across Several Lines';

export function checkInvariants(def: LayoutDef) {
  for (const ratio of ['9:16', '16:9'] as Ratio[]) {
    for (const position of ['top', 'center', 'bottom'] as Position[]) {
      for (const title of ['Your Track', LONG, 'Midnight City Lights Tonight']) {
        const i = makeInput({ position, text: { ...makeInput().text, title } }, ratio);
        const cmds = def.render(i);
        it(`${def.id} ${ratio} ${position} "${title.slice(0, 8)}" stays on canvas and is finite`, () => {
          expect(cmds.length).toBeGreaterThan(0);
          for (const c of cmds as DrawCmd[]) {
            const nums = Object.values(c).filter((v) => typeof v === 'number') as number[];
            for (const n of nums) expect(Number.isFinite(n)).toBe(true);
            if (c.op === 'text') {
              const size = Number(/(\d+(?:\.\d+)?)px/.exec(c.font)![1]);
              expect(c.y).toBeGreaterThanOrEqual(-1);
              expect(c.y + size).toBeLessThanOrEqual(i.height + 1);
              expect(c.x).toBeGreaterThanOrEqual(-1);
              expect(c.x).toBeLessThanOrEqual(i.width + 1);
            }
          }
        });
      }
    }
  }
}

describe('layouts', () => {
  for (const def of layouts) {
    describe(def.id, () => {
      checkInvariants(def);
      it('has a label and default position', () => {
        expect(def.label.length).toBeGreaterThan(0);
        expect(['top', 'center', 'bottom']).toContain(def.defaultPosition);
      });
    });
  }
  it('poster 16:9 bottom keeps mid-length titles on canvas (y >= 0)', () => {
    for (const title of ['Midnight City Lights Tonight', 'Midnight Cities Tonight Forever']) {
      const i = makeInput({ position: 'bottom', text: { ...makeInput().text, title } }, '16:9');
      for (const c of poster.render(i)) if (c.op === 'text') expect(c.y).toBeGreaterThanOrEqual(0);
    }
  });
  it('registers all ten layouts with unique ids', () => {
    expect(layouts).toHaveLength(10);
    expect(new Set(layouts.map((l) => l.id)).size).toBe(10);
  });
  it('plain caption never draws a waveform', () => {
    expect(plainCaption.render(makeInput()).some((c) => c.op === 'circle' || c.op === 'path')).toBe(false);
  });
  it('spec sheet draws four corner brackets (8 lines)', () => {
    expect(specSheet.render(makeInput()).filter((c) => c.op === 'line')).toHaveLength(8 + 1); // brackets + hairline rule
  });
});

describe('text nudge', () => {
  const MARK = '#123456';
  // Layouts whose waveform sits inside the lifted block (box, card, or the 9:16 vinyl record) move it with the text.
  const wavesMove = (id: string, ratio: Ratio) => id === 'caption-box' || id === 'waveform-card' || (id === 'vinyl' && ratio === '9:16');
  const isWave = (c: DrawCmd) => ('fill' in c && c.fill === MARK) || ('stroke' in c && c.stroke === MARK);
  const firstText = (cmds: DrawCmd[]) => { const c = cmds.find((x) => x.op === 'text'); return c && c.op === 'text' ? c : null; };
  for (const def of layouts) {
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      it(`${def.id} ${ratio} lifts the text block by nudge * height`, () => {
        const inp = (nudge?: number) => makeInput({
          position: def.id === 'spec-sheet' ? 'center' : def.defaultPosition, accent: MARK, // spec sheet clamps the lift at the top of its frame
          waveform: { ...makeInput().waveform, style: 'bars', progress: 1 },
          ...(nudge === undefined ? {} : { nudge }),
        }, ratio);
        const plain = def.render(inp());
        const zero = def.render(inp(0));
        const lifted = def.render(inp(0.04));
        expect(zero).toEqual(plain);
        const h = inp().height;
        const t0 = firstText(zero)!, t1 = firstText(lifted)!;
        expect(Math.abs(t0.y - t1.y - 0.04 * h)).toBeLessThanOrEqual(1);
        const w0 = zero.filter(isWave), w1 = lifted.filter(isWave);
        if (def.id !== 'plain-caption') expect(w0.length).toBeGreaterThan(0);
        const want = wavesMove(def.id, ratio) ? shiftCmds(w0, -0.04 * h) : w0;
        expect(w1).toHaveLength(want.length);
        w1.forEach((c, k) => { for (const [key, v] of Object.entries(want[k])) {
          if (typeof v === 'number') expect((c as unknown as Record<string, number>)[key]).toBeCloseTo(v, 6);
          else expect((c as unknown as Record<string, unknown>)[key]).toEqual(v);
        } });
      });
    }
  }
});

describe('spec sheet text nudge', () => {
  for (const ratio of ['9:16', '16:9'] as Ratio[]) {
    it(`${ratio} top position at the maximum nudge keeps the text inside the bracket frame`, () => {
      const i = makeInput({ position: 'top', nudge: 0.05 }, ratio);
      const frameTop = Math.min(...specSheet.render(i).filter((c) => c.op === 'line').slice(0, 8).map((c) => (c.op === 'line' ? Math.min(c.y1, c.y2) : Infinity)));
      const texts = specSheet.render(i).filter((c) => c.op === 'text');
      for (const t of texts) if (t.op === 'text') expect(t.y).toBeGreaterThanOrEqual(frameTop);
      const rest = specSheet.render(makeInput({ position: 'top' }, ratio)).find((c) => c.op === 'text');
      const first = texts[0];
      if (rest?.op === 'text' && first.op === 'text') expect(first.y).toBeLessThan(rest.y);
    });
  }
});
