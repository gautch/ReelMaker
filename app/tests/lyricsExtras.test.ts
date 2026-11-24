import { describe, it, expect, vi } from 'vitest';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { POINT_COUNT, POINT_SEEDS, extrasLayout, pointCount, pointOpacity, pointPositions, pointSize, type PointKind } from '../src/lyrics/extras';

const KINDS: PointKind[] = ['twinkle', 'float', 'rise', 'streak'];
const box = { w: 4, h: 1.7 };
const run = (t: number, kind: PointKind, count = POINT_COUNT, b = box) => pointPositions(t, kind, count, b, new Float32Array(POINT_COUNT * 3));

describe('seeds', () => {
  it('have the right lengths and ranges', () => {
    for (const k of ['x', 'y', 'z', 's', 'p'] as const) expect(POINT_SEEDS[k]).toHaveLength(POINT_COUNT);
    for (let i = 0; i < POINT_COUNT; i++) {
      for (const k of ['x', 'y', 'z'] as const) { expect(POINT_SEEDS[k][i]).toBeGreaterThanOrEqual(0); expect(POINT_SEEDS[k][i]).toBeLessThan(1); }
      expect(POINT_SEEDS.s[i]).toBeGreaterThanOrEqual(0.4);
      expect(POINT_SEEDS.s[i]).toBeLessThan(1.4);
      expect(POINT_SEEDS.p[i]).toBeGreaterThanOrEqual(0);
      expect(POINT_SEEDS.p[i]).toBeLessThanOrEqual(Math.PI * 2);
    }
  });
  it('are identical every time the module loads', async () => {
    const a = Array.from(POINT_SEEDS.x);
    vi.resetModules();
    const again = await import('../src/lyrics/extras');
    expect(Array.from(again.POINT_SEEDS.x)).toEqual(a);
    expect(Array.from(again.POINT_SEEDS.p)).toEqual(Array.from(POINT_SEEDS.p));
  });
  it('are spread out, not all equal', () => {
    expect(new Set(Array.from(POINT_SEEDS.x)).size).toBeGreaterThan(150);
  });
});

describe('counts, opacity and size', () => {
  it('pointCount follows fx.points and is capped', () => {
    expect([0, 1, 0.5, 2, 9, -1, NaN].map(pointCount)).toEqual([0, 180, 90, 180, 180, 0, 0]);
  });
  it('pointOpacity is min(1, 2p) * 0.95', () => {
    expect(pointOpacity(0)).toBe(0);
    expect(pointOpacity(0.25)).toBeCloseTo(0.5 * 0.95);
    expect(pointOpacity(1)).toBeCloseTo(0.95);
    expect(pointOpacity(2)).toBeCloseTo(0.95);
    expect(pointOpacity(NaN)).toBe(0);
  });
  it('pointSize pulses for twinkle and is constant for the others', () => {
    expect(pointSize('twinkle', 0, 1)).toBeCloseTo(0.2 * 0.8);
    expect(pointSize('twinkle', Math.PI / 6, 1)).toBeCloseTo(0.2 * 1.2);
    expect(pointSize('rise', 5, 1)).toBeCloseTo(0.1);
    expect(pointSize('streak', 5, 2)).toBeCloseTo(0.2);
    expect(pointSize('float', 0, 1)).toBeCloseTo(pointSize('float', 9, 1));
  });
});

describe('extrasLayout', () => {
  it('is positive and scales linearly with the view', () => {
    const a = extrasLayout({ w: 2, h: 3 }), b = extrasLayout({ w: 4, h: 6 });
    for (const v of [a.box.w, a.box.h, a.k, a.streak.w, a.streak.h]) expect(v).toBeGreaterThan(0);
    expect(b.box.w).toBeCloseTo(a.box.w * 2);
    expect(b.box.h).toBeCloseTo(a.box.h * 2);
    expect(b.k).toBeCloseTo(a.k * 2);
    expect(b.streak.w).toBeCloseTo(a.streak.w * 2);
    expect(b.streak.h).toBeCloseTo(a.streak.h * 2);
  });
});

describe('pointPositions', () => {
  it('returns the array it was given, writes only count * 3 values and never allocates a new one', () => {
    const out = new Float32Array(POINT_COUNT * 3).fill(-77);
    const r = pointPositions(3, 'rise', 10, box, out);
    expect(r).toBe(out);
    expect(out[10 * 3 - 1]).not.toBe(-77);
    expect(out[10 * 3]).toBe(-77);
  });
  it('is deterministic: same inputs, same numbers, also from a separate call', () => {
    for (const k of KINDS) expect(Array.from(run(7.3, k))).toEqual(Array.from(run(7.3, k)));
  });
  it('stays finite and inside the box for every kind at awkward times and counts', () => {
    for (const k of KINDS) for (const t of [-1000, 0, 0.5, 7.3, 1e6]) for (const n of [0, 1, 90, 180]) {
      const p = run(t, k, n);
      for (let i = 0; i < n; i++) {
        const x = p[i * 3], y = p[i * 3 + 1], z = p[i * 3 + 2];
        expect(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z)).toBe(true);
        expect(Math.abs(x)).toBeLessThanOrEqual(box.w / 2 + 0.2 * box.h + 1e-4);
        expect(Math.abs(y)).toBeLessThanOrEqual(box.h * 0.7 + 1e-4);
        const kp = box.h / 1.7; // depth scales with the frame like the drift does
        expect(z).toBeGreaterThanOrEqual(0.1 * kp - 1e-6);
        expect(z).toBeLessThanOrEqual(1.0 * kp + 1e-6);
      }
    }
  });
  it('twinkle does not move', () => {
    expect(Array.from(run(0, 'twinkle'))).toEqual(Array.from(run(123.4, 'twinkle')));
  });
  it('rise moves up by 0.08 * s * dt * box.h and wraps back to the bottom', () => {
    const a = run(2, 'rise'), b = run(3, 'rise');
    let wrapped = 0, moved = 0;
    for (let i = 0; i < POINT_COUNT; i++) {
      const dy = b[i * 3 + 1] - a[i * 3 + 1];
      if (dy < 0) wrapped++;
      else { moved++; expect(dy).toBeCloseTo(0.08 * POINT_SEEDS.s[i] * box.h, 3); }
    }
    expect(moved).toBeGreaterThan(100);
    expect(wrapped).toBeGreaterThan(0);
  });
  it('streak sweeps right and wraps, keeping each point at its height', () => {
    const a = run(1, 'streak'), b = run(1.5, 'streak');
    let right = 0, wrapped = 0;
    for (let i = 0; i < POINT_COUNT; i++) {
      expect(b[i * 3 + 1]).toBeCloseTo(a[i * 3 + 1]);
      if (b[i * 3] > a[i * 3]) right++; else wrapped++;
    }
    expect(right).toBeGreaterThan(wrapped);
    expect(wrapped).toBeGreaterThan(0);
  });
  it('float stays within a small radius of the resting position', () => {
    const rest = run(0, 'twinkle');
    const kp = box.h / 1.7;
    for (const t of [0.3, 4, 90]) {
      const p = run(t, 'float');
      for (let i = 0; i < POINT_COUNT; i++) {
        expect(Math.abs(p[i * 3] - rest[i * 3])).toBeLessThanOrEqual(0.15 * kp + 1e-4);
        expect(Math.abs(p[i * 3 + 1] - rest[i * 3 + 1])).toBeLessThanOrEqual(0.2 * kp + 1e-4);
      }
    }
  });
  it('the four kinds move differently', () => {
    const out = KINDS.map((k) => Array.from(run(3, k)).join(','));
    expect(new Set(out).size).toBe(4);
  });
});

describe('no randomness or clocks in the lyric code', () => {
  const files = (dir: string): string[] => readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? files(p) : p.endsWith('.ts') ? [p] : [];
  });
  it('has no Math.random, Date.now or performance.now', () => {
    for (const f of files('src/lyrics')) {
      const src = readFileSync(f, 'utf8').replace(/\/\/.*$/gm, '');
      expect(src, f).not.toMatch(/Math\.random|Date\.now|performance\.now/);
    }
  });
});

describe('the extras keep their place on screen when the camera distance changes', () => {
  // The camera is further away for a long wrapped line than for a short word; sparkles and streak must not shift between them.
  const FOV = 32;
  const TAN_HALF = Math.tan((FOV * Math.PI) / 360); // screen position = offset / distance / tan(half the field of view)
  const camFor = (viewH: number) => viewH / (2 * Math.tan((FOV * Math.PI) / 360));
  const project = (view: { w: number; h: number }, kind: PointKind) => {
    const layout = extrasLayout(view);
    const camZ = camFor(view.h);
    const pos = pointPositions(3.7, kind, POINT_COUNT, layout.box, new Float32Array(POINT_COUNT * 3));
    const pts: number[] = [];
    for (let i = 0; i < POINT_COUNT; i++) {
      const d = camZ - pos[i * 3 + 2];
      pts.push(pos[i * 3] / d / TAN_HALF, pos[i * 3 + 1] / d / TAN_HALF);
    }
    const sd = camZ - layout.streak.z;
    return { pts, streak: [layout.streak.w / sd / TAN_HALF, layout.streak.h / sd / TAN_HALF] };
  };
  it('projects every point and the streak to the same screen position for a near and a far camera', () => {
    for (const kind of KINDS) {
      const near = project({ w: 2.3 * (16 / 9), h: 2.3 }, kind), far = project({ w: 6 * (16 / 9), h: 6 }, kind);
      near.pts.forEach((v, i) => expect(far.pts[i], `${kind} point value ${i}`).toBeCloseTo(v, 4));
      near.streak.forEach((v, i) => expect(far.streak[i]).toBeCloseTo(v, 4));
    }
  });
});
