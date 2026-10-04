export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type DrawCmd =
  | { op: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lineWidth?: number; radius?: number; alpha?: number }
  | { op: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; lineWidth: number; alpha?: number; cap?: 'butt' | 'round' }
  | { op: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string; lineWidth?: number; alpha?: number }
  | { op: 'path'; points: number[]; stroke: string; lineWidth: number; alpha?: number }
  | { op: 'text'; text: string; x: number; y: number; font: string; fill: string; align?: 'left' | 'center' | 'right'; letterSpacing?: number; alpha?: number };

export function executeCommands(ctx: Ctx2D, cmds: DrawCmd[]): void {
  for (const c of cmds) {
    ctx.save();
    ctx.globalAlpha = c.alpha ?? 1;
    switch (c.op) {
      case 'rect':
        if (c.radius) {
          ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, c.radius);
          if (c.fill) { ctx.fillStyle = c.fill; ctx.fill(); }
          if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth ?? 1; ctx.stroke(); }
        } else {
          if (c.fill) { ctx.fillStyle = c.fill; ctx.fillRect(c.x, c.y, c.w, c.h); }
          if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth ?? 1; ctx.strokeRect(c.x, c.y, c.w, c.h); }
        }
        break;
      case 'line':
        ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth; ctx.lineCap = c.cap ?? 'butt';
        ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2); ctx.stroke();
        break;
      case 'circle':
        ctx.beginPath(); ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
        if (c.fill) { ctx.fillStyle = c.fill; ctx.fill(); }
        if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth ?? 1; ctx.stroke(); }
        break;
      case 'path':
        ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(c.points[0], c.points[1]);
        for (let k = 2; k < c.points.length; k += 2) ctx.lineTo(c.points[k], c.points[k + 1]);
        ctx.stroke();
        break;
      case 'text':
        ctx.font = c.font; ctx.fillStyle = c.fill; ctx.textBaseline = 'top'; ctx.textAlign = c.align ?? 'left';
        (ctx as unknown as { letterSpacing: string }).letterSpacing = `${c.letterSpacing ?? 0}px`;
        ctx.fillText(c.text, c.x, c.y);
        break;
    }
    ctx.restore();
  }
}
