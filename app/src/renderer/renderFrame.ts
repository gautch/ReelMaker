import type { FrameState } from '../engine/frameState';
import { coverRect } from '../media/crop';
import { executeCommands, type Ctx2D, type DrawCmd } from './commands';

/** Extra step for the lyric 3D text: drawn above the flash and below the layout commands. */
export interface LyricLayer { draw(ctx: Ctx2D, width: number, height: number): void }

export interface BackgroundLayer { source: CanvasImageSource; width: number; height: number; alpha: number }

/** Draw order: background layers (zoomed about the centre) -> darken overlay -> flash -> lyric layer (optional) -> layout commands (the flash sits above the darken overlay so it is never buried). A WebGL grade pass will slot in after the layers (Phase 3). */
export function renderFrame(ctx: Ctx2D, width: number, height: number, fs: FrameState, layers: BackgroundLayer[], layoutCmds: DrawCmd[], lyricLayer?: LyricLayer): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, height);
  for (const l of layers) {
    const r = coverRect(l.width, l.height, width, height, fs.focus);
    ctx.globalAlpha = l.alpha;
    const dw = width * (1 + fs.zoom);
    const dh = height * (1 + fs.zoom);
    ctx.drawImage(l.source, r.sx, r.sy, r.sw, r.sh, -(dw - width) / 2, -(dh - height) / 2, dw, dh);
  }
  ctx.globalAlpha = Math.min(1, Math.max(0, fs.darken));
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  if (fs.flash > 0) {
    ctx.globalAlpha = Math.min(1, fs.flash);
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, width, height);
  }
  ctx.globalAlpha = 1;
  if (lyricLayer) {
    ctx.globalAlpha = 1 - Math.min(1, Math.max(0, fs.blank ?? 0)); // a Blank marker hides the lyrics like the rest of the layout
    lyricLayer.draw(ctx, width, height);
    ctx.globalAlpha = 1;
  }
  executeCommands(ctx, layoutCmds);
}
