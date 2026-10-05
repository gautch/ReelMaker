import type { DrumLane, Hit } from '../types';
import { onsetTime, type Spectrum } from './spectrum';
import { clamp01, percentile } from './util';

const MIN_GAP_SEC = 0.04;
// Kick lane (tuned against the Drums stems of the sample tracks, Task 6b). Log flux in the low band also
// fires on every bass note and on a snare's quiet body, so the kick lane instead uses:
//  1. envelope = the low band's LINEAR-magnitude flux / its p95 (only loud low attacks register), times
//     min(1, mid / KICK_CLICK_MID)^KICK_CLICK_POW where mid = the mid band's log flux / its p95 (max over
//     +-BALANCE_FRAMES): a kick has a broadband click, a (sub) bass note does not. Saturating, so a snare's
//     bigger click does not make it a better kick candidate;
//  2. peaks above local mean + KICK_K x std and KICK_FLOOR_FRAC x p95, at least KICK_MIN_GAP_SEC apart;
//  3. kept only if the 100-165 Hz "punch" level rises by KICK_PUNCH_RISE_DB over the preceding ~80 ms (a kick
//     re-attacks there; a sustained bass under it does not) and the low band peaks within KICK_LEVEL_DB of
//     the track's loud low level (its 99th percentile).
const KICK_CLICK_MID = 1.0;
const KICK_CLICK_POW = 2;
const KICK_K = 1.5;
const KICK_FLOOR_FRAC = 0.2;
const KICK_MIN_GAP_SEC = 0.1;
const KICK_PUNCH_RISE_DB = 6;
const KICK_LEVEL_DB = 12;
const RISE_BACK_FRAMES = 8;
const KICK_SNARE_GUARD_SEC = 0.025;
// A kick leaks into the mid band. A snare coincident with a kick must have mid flux of at least
// this fraction of the kick's low flux (kick leakage measures ~0.2-0.3, real snares ~0.5).
const KICK_LEAK_RATIO = 0.4;
// Absolute floors as a fraction of the loudest band's 95th percentile, so a band that only holds
// leakage (hats in a kick-only loop) is not normalised up to full strength.
const MID_ABS_FLOOR = 0.8;
const HIGH_ABS_FLOOR = 0.3;
// Spectral balance: every band flux is normalised by its own p95 and compared at the hit frame
// (max over +-BALANCE_FRAMES). A snare needs mid >= SNARE_MID_OVER_HIGH x high (a hat that also
// lifts mid is not a snare); a hat needs high >= HAT_HIGH_OVER_MID x mid (a snare's noisy top end
// is not a hat). Measured on the synth: snare mid/high 1.2-1.6, hat mid/high 0.5-0.8.
const BALANCE_FRAMES = 2;
const SNARE_MID_OVER_HIGH = 1.0;
const HAT_HIGH_OVER_MID = 1.0;

interface Peak { frame: number; strength: number; value: number }

function pickPeaks(env: Float32Array, frameRate: number, k: number, absFloor = 0, floorFrac = 0.2, minGapSec = MIN_GAP_SEC): Peak[] {
  const n = env.length;
  const p95 = percentile(env, 0.95);
  if (n < 3 || p95 <= 1e-9) return [];
  const w = Math.max(1, Math.round(0.5 * frameRate));
  const s1 = new Float64Array(n + 1), s2 = new Float64Array(n + 1);
  for (let i = 0; i < n; i++) { s1[i + 1] = s1[i] + env[i]; s2[i + 1] = s2[i] + env[i] * env[i]; }

  const cand: Peak[] = [];
  for (let i = 1; i < n - 1; i++) {
    const v = env[i];
    if (v <= env[i - 1] || v < env[i + 1]) continue;
    const a = Math.max(0, i - w), b = Math.min(n - 1, i + w);
    const cnt = b - a + 1;
    const mean = (s1[b + 1] - s1[a]) / cnt;
    const variance = Math.max(0, (s2[b + 1] - s2[a]) / cnt - mean * mean);
    if (v > mean + k * Math.sqrt(variance) && v > floorFrac * p95 && v > absFloor) cand.push({ frame: i, strength: clamp01(v / p95), value: v });
  }
  const minGap = Math.max(1, Math.round(minGapSec * frameRate));
  const kept: Peak[] = [];
  for (const c of cand) {
    const last = kept[kept.length - 1];
    if (last && c.frame - last.frame < minGap) { if (c.strength > last.strength) kept[kept.length - 1] = c; }
    else kept.push(c);
  }
  return kept;
}

function nearMax(env: Float32Array, frame: number, norm: number): number {
  let m = 0;
  for (let i = Math.max(0, frame - BALANCE_FRAMES); i <= Math.min(env.length - 1, frame + BALANCE_FRAMES); i++) m = Math.max(m, env[i]);
  return norm > 1e-9 ? m / norm : 0;
}

/** Peak of `db` around `frame` (frames -1..+2) minus its minimum over the preceding RISE_BACK_FRAMES. */
function riseAt(db: Float32Array, frame: number): number {
  let lo = Infinity, hi = -Infinity;
  for (let i = Math.max(0, frame - RISE_BACK_FRAMES); i < frame - 1; i++) lo = Math.min(lo, db[i]);
  for (let i = Math.max(0, frame - 1); i <= Math.min(db.length - 1, frame + 2); i++) hi = Math.max(hi, db[i]);
  return lo === Infinity ? hi : hi - lo;
}

function levelAt(db: Float32Array, frame: number): number {
  let hi = -Infinity;
  for (let i = Math.max(0, frame - 1); i <= Math.min(db.length - 1, frame + 2); i++) hi = Math.max(hi, db[i]);
  return hi;
}

function pickKicks(spec: Spectrum, p95Mid: number): Peak[] {
  const p95Lin = percentile(spec.lowLinFlux, 0.95);
  if (p95Lin <= 1e-9) return [];
  const env = new Float32Array(spec.frames);
  for (let i = 0; i < spec.frames; i++) {
    const click = Math.min(1, nearMax(spec.flux.mid, i, p95Mid) / KICK_CLICK_MID);
    env[i] = (spec.lowLinFlux[i] / p95Lin) * Math.pow(click, KICK_CLICK_POW);
  }
  const lowDb = spec.energy.low.map((v) => 10 * v);
  const punchDb = spec.punchEnergy.map((v) => 10 * v);
  const loud = percentile(lowDb, 0.99);
  return pickPeaks(env, spec.frameRate, KICK_K, 0, KICK_FLOOR_FRAC, KICK_MIN_GAP_SEC)
    .filter((p) => riseAt(punchDb, p.frame) >= KICK_PUNCH_RISE_DB && levelAt(lowDb, p.frame) >= loud - KICK_LEVEL_DB)
    // `value` becomes the low band's log flux near the peak: the snare filter compares it with mid flux.
    .map((p) => ({ ...p, value: nearMax(spec.flux.low, p.frame, 1) }));
}

export function pickHits(spec: Spectrum): Record<DrumLane, Hit[]> {
  const toHits = (peaks: Peak[]): Hit[] => peaks.map((p) => ({ t: onsetTime(spec, p.frame), strength: p.strength }));
  const scale = Math.max(percentile(spec.flux.low, 0.95), percentile(spec.flux.mid, 0.95), percentile(spec.flux.high, 0.95));
  const p95Mid = percentile(spec.flux.mid, 0.95), p95High = percentile(spec.flux.high, 0.95);
  const kickPeaks = pickKicks(spec, p95Mid);
  const kick = toHits(kickPeaks);
  const guardFrames = Math.max(1, Math.round(KICK_SNARE_GUARD_SEC * spec.frameRate));
  const snarePeaks = pickPeaks(spec.flux.mid, spec.frameRate, 1.0, MID_ABS_FLOOR * scale).filter((s) => {
    const midN = nearMax(spec.flux.mid, s.frame, p95Mid);
    const highN = nearMax(spec.flux.high, s.frame, p95High);
    if (midN < SNARE_MID_OVER_HIGH * highN) return false;
    const near = kickPeaks.filter((kp) => Math.abs(kp.frame - s.frame) <= guardFrames);
    if (near.length === 0) return true;
    const kickValue = Math.max(...near.map((kp) => kp.value));
    return s.value >= KICK_LEAK_RATIO * kickValue;
  });
  const snare = toHits(snarePeaks);
  const hatPeaks = pickPeaks(spec.flux.high, spec.frameRate, 0.8, HIGH_ABS_FLOOR * scale).filter(
    (h) => nearMax(spec.flux.high, h.frame, p95High) >= HAT_HIGH_OVER_MID * nearMax(spec.flux.mid, h.frame, p95Mid),
  );
  const hat = toHits(hatPeaks);
  return { kick, snare, hat };
}
