/** Where the text block may sit in the frame: at most 84% of the width, 50% of the height, and no em taller than 20% of the frame height. */
export const BOX = { w: 0.84, h: 0.5, em: 0.2 } as const;

/**
 * How far the camera must be from the text plane for a block of `w` by `h` ems to fit the box. The em rule keeps a short word
 * from filling the frame. A perspective camera sees 2 * z * tan(fov / 2) of height at distance z.
 */
export function fitDistance(o: { w: number; h: number; aspect: number; fov: number }): number {
  const tanHalf = Math.tan((o.fov * Math.PI) / 360);
  const forHeight = o.h / (2 * tanHalf * BOX.h);
  const forWidth = o.w / (2 * tanHalf * o.aspect * BOX.w);
  const forEm = 1 / (2 * tanHalf * BOX.em);
  return Math.max(forHeight, forWidth, forEm);
}
