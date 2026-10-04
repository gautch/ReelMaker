import type { FrameState } from '../engine/frameState';
import { coverRect } from '../media/crop';
import { executeCommands, type Ctx2D, type DrawCmd } from './commands';

export interface BackgroundLayer { source: CanvasImageSource; width: number; height: number; alpha: number }

/** Draw order: background layers -> darken overlay -> layout commands. A WebGL grade pass will slot in after the layers (Phase 3). */
export function renderFrame(ctx: Ctx2D, width: number, height: number, fs: FrameState, layers: BackgroundLayer[], layoutCmds: DrawCmd[]): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, height);
  for (const l of layers) {
    const r = coverRect(l.width, l.height, width, height, fs.focus);
    ctx.globalAlpha = l.alpha;
    ctx.drawImage(l.source, r.sx, r.sy, r.sw, r.sh, 0, 0, width, height);
  }
  ctx.globalAlpha = Math.min(1, Math.max(0, fs.darken));
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1;
  executeCommands(ctx, layoutCmds);
}
