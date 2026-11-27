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

interface Point { x: number; y: number; z: number }

/**
 * An extra scale (at most 1) that keeps a turned block inside the frame: every layer, not just the face the fit is measured on.
 * `rot` is the camera turn in radians and `sway` the most the wobble adds to it, so the size holds still while the text sways.
 */
export function containScale(o: { box: { min: Point; max: Point }; scale: number; rot: { x: number; y: number }; sway: { x: number; y: number }; dist: number; view: { w: number; h: number } }): number {
  const { box, scale, rot, sway, dist, view } = o;
  const LIMIT = 0.96; // a little inside the edge
  const reach = (s: number) => {
    let m = 0;
    for (const dx of [-sway.x, sway.x]) for (const dy of [-sway.y, sway.y]) {
      const cx = Math.cos(rot.x + dx), sx = Math.sin(rot.x + dx), cy = Math.cos(rot.y + dy), sy = Math.sin(rot.y + dy);
      for (const px of [box.min.x, box.max.x]) for (const py of [box.min.y, box.max.y]) for (const pz of [box.min.z, box.max.z]) {
        // three's XYZ order: y turns the point first, then x
        const x = (px * cy + pz * sy) * s, z1 = (pz * cy - px * sy) * s, y1 = py * s;
        const y = y1 * cx - z1 * sx, z = y1 * sx + z1 * cx;
        const k = dist / Math.max(0.1, dist - z);
        m = Math.max(m, Math.abs(x * k) / (view.w / 2), Math.abs(y * k) / (view.h / 2));
      }
    }
    return m;
  };
  let keep = 1;
  for (let i = 0; i < 4; i++) { // perspective is not quite linear in the scale, so close in on it
    const r = reach(scale * keep);
    if (!Number.isFinite(r)) return 1;
    if (r <= LIMIT) break;
    keep *= LIMIT / r;
  }
  return keep;
}
