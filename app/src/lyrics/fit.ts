/** Where the text block may sit in the frame: at most 84% of the width, 50% of the height, and no em taller than 20% of the frame height. */
export const BOX = { w: 0.84, h: 0.5, em: 0.2 } as const;

/**
 * The scale that fits a block of `w` by `h` world units into the box, on a frame whose visible size at the text plane is `view`. The
 * camera stays put and each line is scaled, so two lines on screen never move it. The em term keeps a short word from filling the frame.
 */
export function fitScale(o: { w: number; h: number; view: { w: number; h: number } }): number {
  const finite = (v: number) => (Number.isFinite(v) && v > 0 ? v : 0);
  const w = finite(o.w), h = finite(o.h);
  let s = BOX.em * o.view.h;
  if (w > 0) s = Math.min(s, (BOX.w * o.view.w) / w);
  if (h > 0) s = Math.min(s, (BOX.h * o.view.h) / h);
  return s;
}
