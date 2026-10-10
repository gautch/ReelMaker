import { MERGE_EPS, neighbourMarker, sectionsFromDetected, type Marker } from './markers';
import type { Tempo } from './types';

/** Within this many seconds after a section start, Section start goes to the previous start instead. */
export const SECTION_BACK_GRACE = 1;

/** The clip window in track seconds; `end` is exclusive. */
export interface ClipSpan { start: number; end: number }

export interface JumpSources {
  markers: readonly Marker[];
  /** The analysed sections (raw starts), used only when the project has no section markers. */
  sections: readonly { start: number; label: string }[];
  tempo: Tempo | null;
  /** Track length in seconds. */
  duration: number;
  clip: ClipSpan;
}

const inClip = (t: number, clip: ClipSpan) => t >= clip.start && t < clip.end;

/** Markers whose start (a range at its start) lies inside the clip window, in input order. */
export function markersInClip(ms: readonly Marker[], clip: ClipSpan): Marker[] {
  return ms.filter((m) => inClip(m.t, clip));
}

/** Section starts inside the clip, ascending; the clip start always comes first. */
export function sectionStarts(s: JumpSources): number[] {
  const own = s.markers.filter((m) => m.kind === 'section').map((m) => m.t);
  const raw = own.length > 0 ? own : sectionsFromDetected(s.sections, s.tempo, s.duration).map((d) => d.t);
  const out = [s.clip.start];
  for (const t of [...raw].sort((a, b) => a - b)) {
    if (inClip(t, s.clip) && t > out[out.length - 1] + MERGE_EPS) out.push(t);
  }
  return out;
}

/** The start of the section the playhead is in, or the previous one within SECTION_BACK_GRACE after a start. */
export function sectionStartTarget(t: number, s: JumpSources): number {
  const starts = sectionStarts(s);
  let k = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= t + MERGE_EPS) k = i;
  if (k > 0 && t - starts[k] < SECTION_BACK_GRACE) k -= 1;
  return starts[k];
}

/** The previous or next marker of any kind inside the clip window (the rule of the [ and ] keys). */
export function markerTarget(t: number, ms: readonly Marker[], clip: ClipSpan, dir: -1 | 1): Marker | null {
  return neighbourMarker(markersInClip(ms, clip), t, dir);
}
