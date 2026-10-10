import type { AnalysisResult } from '../../analysis/types';
import { clipWindow } from '../../model/clip';
import { markersInClip, markerTarget, sectionStartTarget, type JumpSources } from '../../model/jumpTargets';
import type { Marker } from '../../model/markers';
import type { Project } from '../../model/types';

export type JumpKind = 'section' | 'prev' | 'next';

/** The store fields a jump needs; useStore.getState() satisfies it. */
export interface JumpState {
  project: Pick<Project, 'markers' | 'clip' | 'tempo'>;
  analysis: Pick<AnalysisResult, 'sections'> | null;
  audio: { duration: number } | null;
  exporting: boolean;
}

export interface Jump { t: number; marker: Marker | null }

/** The transport as far as a jump uses it (the real transport satisfies it). */
export interface SeekTarget { time(): number; seek(t: number): void }

export function jumpSources(s: JumpState): JumpSources | null {
  if (!s.audio) return null;
  const w = clipWindow(s.project, s.audio.duration);
  return {
    markers: s.project.markers, sections: s.analysis?.sections ?? [], tempo: s.project.tempo,
    duration: s.audio.duration, clip: { start: w.start, end: w.start + w.duration },
  };
}

export function jumpEnabled(kind: JumpKind, s: JumpState): boolean {
  const src = s.exporting ? null : jumpSources(s);
  if (!src) return false;
  return kind === 'section' || markersInClip(src.markers, src.clip).length > 0;
}

export function jumpTarget(kind: JumpKind, s: JumpState, t: number): Jump | null {
  const src = jumpEnabled(kind, s) ? jumpSources(s) : null;
  if (!src) return null;
  if (kind === 'section') return { t: sectionStartTarget(t, src), marker: null };
  const m = markerTarget(t, src.markers, src.clip, kind === 'prev' ? -1 : 1);
  return m ? { t: m.t, marker: m } : null;
}

/** A pointer click (MouseEvent.detail > 0) releases focus so Space and [ ] keep working; Enter/Space activation (detail 0) keeps it. */
export function releasesFocus(clickDetail: number): boolean {
  return clickDetail > 0;
}

/** Seeks to the jump target (playing stays playing). Shared by the transport buttons and the [ and ] keys. */
export function runJump(kind: JumpKind, s: JumpState, tr: SeekTarget): Jump | null {
  const j = jumpTarget(kind, s, tr.time());
  if (j) tr.seek(j.t);
  return j;
}
