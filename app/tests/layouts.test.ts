import { describe, it, expect } from 'vitest';
import type { DrawCmd } from '../src/renderer/commands';
import type { LayoutDef } from '../src/layouts/types';
import { specSheet } from '../src/layouts/specSheet';
import { plainCaption } from '../src/layouts/plainCaption';
import { poster } from '../src/layouts/poster';
import { layouts } from '../src/layouts/registry';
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
