import { describe, it, expect } from 'vitest';
import type { DrawCmd } from '../src/renderer/commands';
import type { LayoutDef, LayoutInput } from '../src/layouts/types';
import { specSheet } from '../src/layouts/specSheet';
import { plainCaption } from '../src/layouts/plainCaption';
import { poster } from '../src/layouts/poster';
import { layouts } from '../src/layouts/registry';
import { DIM_BASE_ALPHA, INK, LIGHT_PANEL, PLAYED_MIN_CONTRAST, WHITE, contrastRatio, panelFill, panelWaveColors, shiftCmds, waveColors } from '../src/layouts/helpers';
import { accentPresets, textColorPresets } from '../src/layouts/accents';
import { makeInput } from './fixtures';
import type { Position, Ratio, WaveformStyle } from '../src/model/types';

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
  const MARK = '#56F4D2'; // a marker accent bright enough to stay the played colour on the dark panels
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

describe('text colour', () => {
  const C = '#123456', ACC = '#00FF00';
  const has = (c: DrawCmd, col: string) => ('fill' in c && c.fill === col) || ('stroke' in c && c.stroke === col);
  for (const def of layouts) {
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      // progress 0: every waveform command is drawn in the base colour
      const inp = (over: Partial<LayoutInput> = {}, style: WaveformStyle = 'bars') =>
        makeInput({ position: def.defaultPosition, accent: ACC, waveform: { ...makeInput().waveform, style, progress: 0 }, ...over }, ratio);
      it(`${def.id} ${ratio} white text colour reproduces the default output exactly`, () => {
        expect(def.render(inp({ textColor: '#FFFFFF' }))).toEqual(def.render(inp()));
      });
      it(`${def.id} ${ratio} draws the text and the waveform base in the text colour, shapes keep theirs`, () => {
        const plain = def.render(inp());
        const colored = def.render(inp({ textColor: C }));
        const texts = colored.filter((c) => c.op === 'text');
        // non-text commands only: with no waveform some layouts also drop their time labels (texts, counted above)
        const nonText = (cs: DrawCmd[]) => cs.filter((c) => c.op !== 'text').length;
        const waveCount = nonText(plain) - nonText(def.render(inp({}, 'none')));
        expect(colored).toHaveLength(plain.length);
        expect(texts.length).toBeGreaterThan(0);
        for (const t of texts) expect(t.op === 'text' ? t.fill : null).toBe(C);
        if (def.id !== 'plain-caption') expect(waveCount).toBeGreaterThan(0);
        const outline = def.id === 'caption-box' ? 1 : 0; // C is dark: the caption box gets a light panel and an outline in C
        expect(colored.filter((c) => has(c, C))).toHaveLength(texts.length + waveCount + outline);
        expect(colored.filter((c) => has(c, WHITE))).toHaveLength(plain.filter((c) => has(c, WHITE)).length - texts.length - waveCount - outline);
      });
    }
  }
});

describe('panel fill behind text', () => {
  const at = (textColor?: string) => makeInput({ textColor });
  it('contrastRatio is the WCAG ratio', () => {
    expect(contrastRatio('#FFFFFF', '#000000')).toBeCloseTo(21, 5);
    expect(contrastRatio('#0A0A0A', '#0A0A0A')).toBeCloseTo(1, 5);
    expect(contrastRatio('#000000', '#FFFFFF')).toBeCloseTo(21, 5);
  });
  it('keeps the dark fill for the default and light text colours', () => {
    expect(panelFill(at())).toBe(INK);
    expect(panelFill(at('#FFFFFF'))).toBe(INK);
    expect(panelFill(at('#ffffff'), '#000000')).toBe('#000000');
    for (const c of ['#F2EBDD', '#FFCF40']) expect(panelFill(at(c))).toBe(INK);
  });
  it('switches to the light fill for dark text colours', () => {
    for (const c of ['#000000', '#0A0A0A', '#0a0a0a', '#1B2A4A']) {
      expect(panelFill(at(c))).toBe(LIGHT_PANEL);
      expect(panelFill(at(c), '#000000')).toBe(LIGHT_PANEL);
    }
  });
  it('a mid grey gets whichever fill gives it more contrast', () => {
    for (const c of ['#666666', '#777777', '#888888']) {
      const better = contrastRatio(c, LIGHT_PANEL) > contrastRatio(c, INK) ? LIGHT_PANEL : INK;
      expect(panelFill(at(c))).toBe(better);
    }
    expect(panelFill(at('#666666'))).toBe(LIGHT_PANEL);
    expect(panelFill(at('#888888'))).toBe(INK);
  });
  it('the presets, black and white all reach 4.5:1 on their panel', () => {
    for (const c of [...textColorPresets, '#000000', '#FFFFFF']) {
      expect(contrastRatio(c, panelFill(at(c)))).toBeGreaterThanOrEqual(4.5);
      expect(contrastRatio(c, panelFill(at(c), '#000000'))).toBeGreaterThanOrEqual(4.5);
    }
  });
  it('an unparseable colour keeps the dark fill', () => {
    expect(panelFill(at('nope'))).toBe(INK);
  });

  const DARK = '#0A0A0A';
  const switched: Record<string, number> = { 'caption-box': 1, 'waveform-card': 1, letterbox: 2, vinyl: 1 };
  for (const def of layouts) {
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      it(`${def.id} ${ratio} with dark text switches only the panels behind the text to the light fill`, () => {
        const inp = (textColor?: string) => makeInput({ position: def.defaultPosition, textColor, waveform: { ...makeInput().waveform, progress: 0 } }, ratio);
        const plain = def.render(inp());
        const dark = def.render(inp(DARK));
        expect(dark).toHaveLength(plain.length);
        let n = 0;
        dark.forEach((b, k) => {
          const a = plain[k];
          if (b.op === 'text' || ('stroke' in b && b.stroke === DARK)) return; // text and waveform base: covered above
          if ('fill' in b && b.fill === DARK && !('fill' in a && (a.fill === INK || a.fill === '#000000'))) return; // waveform base
          if ('fill' in b && 'fill' in a && b.fill !== a.fill) {
            expect(b.fill).toBe(LIGHT_PANEL);
            expect({ ...b, fill: a.fill }).toEqual(a); // alpha and geometry unchanged
            n++;
          } else expect(b).toEqual(a);
        });
        expect(n).toBe(switched[def.id] ?? 0);
      });
    }
  }
});

describe('waveform colours on a panel', () => {
  const at = (textColor: string | undefined, accent: string) => makeInput({ textColor, accent });
  const mix = (fg: string, bg: string, a: number) => '#' + [1, 3, 5].map((k) => Math.round(parseInt(fg.slice(k, k + 2), 16) * a + parseInt(bg.slice(k, k + 2), 16) * (1 - a)).toString(16).padStart(2, '0')).join('');
  it('the default and light text colours keep the plain waveform colours for every accent preset', () => {
    for (const t of [undefined, '#FFFFFF', '#F2EBDD', '#FFCF40']) for (const a of accentPresets) {
      const i = at(t, a);
      expect(panelWaveColors(i)).toEqual(waveColors(i));
      expect(panelWaveColors(i, '#000000')).toEqual(waveColors(i));
    }
  });
  it('the played part keeps at least 3:1 on the panel and stays distinct from the unplayed part', () => {
    for (const t of ['#FFFFFF', '#F2EBDD', '#FFCF40', '#0A0A0A', '#1B2A4A', '#000000']) for (const a of accentPresets) for (const dark of [INK, '#000000']) {
      const i = at(t, a);
      const panel = panelFill(i, dark);
      const w = panelWaveColors(i, dark);
      expect(contrastRatio(w.played, panel)).toBeGreaterThanOrEqual(PLAYED_MIN_CONTRAST);
      if (w.baseAlpha !== undefined) { // fallback: the played part is the text colour over a dimmed base
        expect(w.played).toBe(w.base);
        expect(w.baseAlpha).toBe(DIM_BASE_ALPHA);
        const dimmed = mix(w.base, panel, DIM_BASE_ALPHA);
        expect(contrastRatio(w.played, dimmed)).toBeGreaterThanOrEqual(3);
        expect(contrastRatio(dimmed, panel)).toBeGreaterThanOrEqual(3);
      } else expect(w.played).toBe(a);
    }
  });
  it('ink text on cream falls back to the text colour for pale accents and keeps a strong one', () => {
    expect(panelWaveColors(at('#0A0A0A', '#8C8CFF'))).toEqual({ base: '#0A0A0A', played: '#0A0A0A', baseAlpha: DIM_BASE_ALPHA });
    expect(panelWaveColors(at('#0A0A0A', '#E40F00'))).toEqual({ base: '#0A0A0A', played: '#E40F00' });
  });

  const onPanel = new Set(['caption-box', 'waveform-card', 'letterbox']);
  for (const def of layouts) {
    if (def.id === 'vinyl') continue; // vinyl always draws the radial style: checked below
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      it(`${def.id} ${ratio} with ink text and a white accent ${onPanel.has(def.id) ? 'draws progress in the text colour over a dimmed base' : 'keeps the accent'}`, () => {
        const i = makeInput({ position: def.defaultPosition, textColor: '#0A0A0A', accent: '#FFFFFF', waveform: { ...makeInput().waveform, style: 'bars', progress: 0.5 } }, ratio);
        const bars = def.render(i).filter((c) => c.op === 'rect' && (c.fill === '#0A0A0A' || c.fill === '#FFFFFF'));
        if (def.id === 'plain-caption') return; // no waveform
        expect(bars.length).toBeGreaterThan(0);
        if (onPanel.has(def.id)) {
          expect(bars.every((c) => c.op === 'rect' && c.fill === '#0A0A0A')).toBe(true);
          expect(bars.filter((c) => c.op === 'rect' && c.alpha === DIM_BASE_ALPHA).length).toBeGreaterThan(0);
          expect(bars.filter((c) => c.op === 'rect' && c.alpha === undefined).length).toBeGreaterThan(0);
        } else expect(bars.filter((c) => c.op === 'rect' && c.fill === '#FFFFFF').length).toBeGreaterThan(0);
      });
    }
  }
  it('vinyl radial waveform on a cream record uses the text colour for progress', () => {
    const vinyl = layouts.find((l) => l.id === 'vinyl')!;
    const lines = vinyl.render(makeInput({ textColor: '#0A0A0A', accent: '#FFFFFF', waveform: { ...makeInput().waveform, progress: 0.5 } })).filter((c) => c.op === 'line');
    expect(lines.length).toBeGreaterThan(0);
    expect(lines.every((c) => c.op === 'line' && c.stroke === '#0A0A0A')).toBe(true);
    expect(lines.filter((c) => c.op === 'line' && c.alpha === DIM_BASE_ALPHA).length).toBeGreaterThan(0);
    expect(lines.filter((c) => c.op === 'line' && c.alpha === undefined).length).toBeGreaterThan(0);
  });
  it('the caption box outline takes the text colour on a light panel and stays white otherwise', () => {
    const cap = layouts.find((l) => l.id === 'caption-box')!;
    const outline = (textColor?: string) => cap.render(makeInput({ textColor })).find((c) => c.op === 'rect' && c.stroke !== undefined);
    expect(outline()).toMatchObject({ stroke: WHITE });
    expect(outline('#F2EBDD')).toMatchObject({ stroke: WHITE });
    expect(outline('#0A0A0A')).toMatchObject({ stroke: '#0A0A0A' });
  });
});
