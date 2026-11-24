import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { activeLine } from '../model/lyrics';
import type { Project, Ratio } from '../model/types';
import type { Ctx2D } from '../renderer/commands';
import type { LyricLayer } from '../renderer/renderFrame';
import type { FontId, Preset } from './blend';
import { drawTextLayer } from './composite';
import { loadFont } from './fonts';
import { effectivePreset } from './look';
import { createTextRenderer, type TextRenderer } from './text3d';
import { ROW_CHARS, wrapRows } from './wrap';

/** The rows to draw at song time t: the active line wrapped for the ratio, or none (a Reel project, a gap, a blank line). */
export function activeRows(project: Project, t: number, ratio: Ratio): string[] {
  if (project.kind !== 'lyrics') return [];
  const line = activeLine(project.lyrics.lines, t);
  return line ? wrapRows(line.text, ROW_CHARS[ratio]) : [];
}

export interface LyricsLayerDeps {
  loadFont: (id: FontId) => Promise<Font>;
  createRenderer: (opts: { width: number; height: number; font: Font; preset: Preset }) => TextRenderer;
  onError?: (message: string) => void;
}

export interface LyricsLayer extends LyricLayer {
  /** Resolves when the renderer matches the project's current look (export awaits it before the first frame). */
  prepare(): Promise<void>;
  dispose(): void;
}

/** How long before a line starts the host builds its geometry, so the build happens while the previous line is still showing. */
const PREBUILD_AHEAD = 1;

const realDeps: LyricsLayerDeps = { loadFont, createRenderer: createTextRenderer };

/**
 * The 3D lyric text as a `LyricLayer` for renderFrame, the same object in the preview and in export. It owns one renderer for its size
 * and only reconfigures it when the look changes (a colour drag must not create WebGL contexts). Until a font has loaded it draws nothing.
 */
export function createLyricsLayer(opts: {
  getProject: () => Project; getTime: () => number; ratio: Ratio; size: { width: number; height: number }; deps?: Partial<LyricsLayerDeps>;
}): LyricsLayer {
  const deps: LyricsLayerDeps = { ...realDeps, ...opts.deps };
  let renderer: TextRenderer | null = null;
  let appliedKey = '';
  let looks = 0; // counts applied looks, so a new look builds the next line again
  let prebuilt = '';
  let failedKey = '';
  let pending: Promise<void> | null = null;
  let disposed = false;
  let memoStyle: unknown = null;
  let memo: { key: string; preset: Preset } = { key: '', preset: null as never };

  /** The look the project wants: the effective preset (its font included), recomputed only when the style object changes. */
  const wanted = (p: Project) => {
    if (p.lyrics.style !== memoStyle) {
      memoStyle = p.lyrics.style;
      const preset = effectivePreset(p.lyrics.style);
      memo = { key: JSON.stringify(preset), preset };
    }
    return memo;
  };

  const sync = (p: Project): void => {
    if (disposed || pending) return;
    const { key, preset } = wanted(p);
    if (key === appliedKey || key === failedKey) return;
    const fail = (message: string) => { failedKey = key; deps.onError?.(message); };
    pending = deps.loadFont(preset.font).then(
      (font) => {
        if (disposed) return;
        try {
          if (renderer) renderer.configure(font, preset);
          else renderer = deps.createRenderer({ width: opts.size.width, height: opts.size.height, font, preset });
          appliedKey = key;
          looks++;
        } catch {
          fail('Could not start the 3D lyric text.'); // reported once; not retried every frame
        }
      },
      () => fail('Could not load the lyric font.'),
    ).finally(() => { pending = null; });
  };

  return {
    draw(ctx: Ctx2D, w: number, h: number) {
      const p = opts.getProject();
      if (disposed || p.kind !== 'lyrics') return;
      sync(p);
      if (!renderer) return;
      const t = opts.getTime();
      // Build the next line's geometry while the current one is still showing, so a line change does not freeze the preview.
      const next = p.lyrics.lines.find((l) => l.start > t);
      if (next && next.start - t <= PREBUILD_AHEAD) {
        const mark = `${next.id}|${looks}|${p.lyrics.style.intensity}`;
        if (mark !== prebuilt) {
          prebuilt = mark;
          const nextRows = wrapRows(next.text, ROW_CHARS[opts.ratio]);
          if (nextRows.length) renderer.prebuild(nextRows, p.lyrics.style.intensity);
        }
      }
      const rows = activeRows(p, t, opts.ratio);
      if (!rows.length) return;
      renderer.draw(rows, p.lyrics.style.intensity, t);
      drawTextLayer(ctx, renderer.canvas, w, h);
    },
    async prepare() {
      for (;;) {
        const p = opts.getProject();
        if (disposed || p.kind !== 'lyrics') return;
        sync(p);
        if (!pending) return; // nothing to wait for: applied, failed, or already current
        await pending;
      }
    },
    dispose() {
      disposed = true;
      renderer?.dispose();
      renderer = null;
    },
  };
}
