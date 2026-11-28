import type { Font } from 'three/examples/jsm/loaders/FontLoader.js';
import { activeLine } from '../model/lyrics';
import type { Project, Ratio } from '../model/types';
import type { Ctx2D } from '../renderer/commands';
import type { LyricLayer } from '../renderer/renderFrame';
import type { FontId, Preset } from './blend';
import { drawTextLayer } from './composite';
import { loadFont } from './fonts';
import { glintAt } from './glint';
import { intensityAt, upcomingLevels } from './intensity';
import { effectivePreset } from './look';
import { DEFAULT_CAMERA, withCamera } from './camera';
import { intensityTime, visibleLines } from './motion';
import { DEFAULT_PLACE } from './place';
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

/** How far ahead the host builds the geometry the lyrics will need, so the builds happen while earlier frames are showing. */
const PREBUILD_AHEAD = 4;

const realDeps: LyricsLayerDeps = { loadFont, createRenderer: createTextRenderer };

/**
 * The 3D lyric text as a `LyricLayer` for renderFrame, the same object in the preview and in export. It owns one renderer for its size
 * and only reconfigures it when the look changes (a colour drag must not create WebGL contexts). Until a font has loaded it draws nothing.
 */
export function createLyricsLayer(opts: {
  getProject: () => Project; getTime: () => number; ratio: Ratio; size: { width: number; height: number }; deps?: Partial<LyricsLayerDeps>;
}): LyricsLayer {
  const deps: LyricsLayerDeps = { ...realDeps, ...opts.deps };
  // The levels to build ahead, recomputed per half second or when something they depend on is edited, and the (line, look, level) already asked for.
  let plan: { bucket: number; lines: unknown; intensity: unknown; markers: unknown; base: number; list: ReturnType<typeof upcomingLevels> } | null = null;
  const asked = new Set<string>();
  const nextToBuild = (p: Project, t: number) => {
    const column = p.lyrics.style.place?.col ?? 0; // rows are lined up by it, so it shapes the geometry
    const bucket = Math.floor(t * 2), base = p.lyrics.style.intensity;
    if (!plan || plan.bucket !== bucket || plan.lines !== p.lyrics.lines || plan.intensity !== p.lyrics.intensity || plan.markers !== p.markers || plan.base !== base) {
      plan = { bucket, lines: p.lyrics.lines, intensity: p.lyrics.intensity, markers: p.markers, base, list: upcomingLevels(p.lyrics.lines, bucket / 2, PREBUILD_AHEAD, base, p.lyrics.intensity, p.markers) };
    }
    for (const item of plan.list) {
      const key = `${item.line.id}|${looks}|${item.level}|${column}`;
      if (!asked.has(key)) return { item, key };
    }
    return null;
  };
  let renderer: TextRenderer | null = null;
  let appliedKey = '';
  let looks = 0; // counts applied looks, so a new look builds everything again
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
      const place = p.lyrics.style.place ?? DEFAULT_PLACE;
      // Build one level of the geometry the lyrics will need in the next seconds, so it is ready when it is reached and a fade does not freeze the preview.
      const todo = nextToBuild(p, t);
      if (todo) {
        asked.add(todo.key);
        if (asked.size > 5000) asked.clear();
        const ahead = wrapRows(todo.item.line.text, ROW_CHARS[opts.ratio]);
        if (ahead.length) renderer.prebuild(ahead, todo.item.level, place);
      }
      // Every line on screen at this moment (a leaving and an entering line cross over), oldest first, each in its own pass laid over the
      // frame at its own opacity. Each reads the Intensity lane at its own time held inside its span, so neither jumps to the other's level.
      const { motion } = p.lyrics, base = p.lyrics.style.intensity;
      const shown = visibleLines(p.lyrics.lines, t, motion)
        .map((v) => ({ ...v, rows: wrapRows(v.line.text, ROW_CHARS[opts.ratio]) }))
        .filter((v) => v.rows.length);
      if (!shown.length) return;
      // The sparkles and streak go down first, behind the words. They follow the lane now and are as strong as the most visible line.
      const lead = shown.reduce((a, b) => (b.transform.opacity > a.transform.opacity ? b : a));
      renderer.drawExtras(intensityAt(t, base, p.lyrics.intensity, p.markers), t, place, lead.rows);
      drawTextLayer(ctx, renderer.canvas, w, h, lead.transform.opacity);
      for (const { line, transform, rows } of shown) {
        const level = intensityAt(intensityTime(line, t), base, p.lyrics.intensity, p.markers);
        renderer.drawLine(rows, level, t, withCamera(transform, p.lyrics.style.camera ?? DEFAULT_CAMERA), motion.sway, glintAt(line, t, motion, level), place);
        drawTextLayer(ctx, renderer.canvas, w, h, transform.opacity);
      }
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
