import type { DraftPayload } from '../project/draft';
import type { SessionState } from '../project/session';
import type { Project } from '../model/types';
import { sameStemFiles, type StemFiles, type StemId } from '../model/stems';

/** The store fields the draft watcher reads. */
export interface DraftWatchState extends Omit<SessionState, 'stems'> {
  exporting: boolean;
  audio: SessionState['audio'];
  cleanProject: Project | null;
  cleanName: string;
  cleanMedia: unknown[];
  /** Loaded stems and the Files of the clean baseline (compared by file identity). */
  stems: Partial<Record<StemId, { file: File }>>;
  cleanStemFiles: StemFiles;
}

export interface DraftWatchStore<S extends DraftWatchState> {
  getState: () => S;
  subscribe: (fn: (s: S, prev: S) => void) => () => void;
}

export interface DraftWriter {
  schedule: (build: () => DraftPayload | null) => void;
  clearMine: () => Promise<void>;
}

/** Same rule as the store's `dirty`, computed from the state itself (the `dirty` field may lag inside a notification). */
export function isSessionDirty(s: DraftWatchState): boolean {
  return s.project !== s.cleanProject || s.projectName !== s.cleanName || s.media !== s.cleanMedia || !sameStemFiles(s.stems, s.cleanStemFiles);
}

/**
 * Writes the session draft about two seconds after the last change to the project, the media, the stems, the
 * track or the name (never per frame: playback does not touch these). Rules:
 * - when the clean baseline moves and the session is clean (an open, a save, the post-open tempo settling),
 *   this tab's draft is cleared, which also cancels a pending write;
 * - while exporting nothing is scheduled; a change made during an export is drafted when it ends;
 * - at fire time the write is skipped when exporting or when the session is clean.
 * Returns the unsubscribe.
 */
export function watchSessionDraft<S extends DraftWatchState>(
  store: DraftWatchStore<S>, drafts: DraftWriter, build: (s: S) => DraftPayload,
): () => void {
  let pendingWhileExporting = false;
  const schedule = () => drafts.schedule(() => {
    const now = store.getState();
    return now.exporting || !isSessionDirty(now) ? null : build(now);
  });
  return store.subscribe((s, prev) => {
    const baselineMoved = s.cleanProject !== prev.cleanProject || s.cleanName !== prev.cleanName || s.cleanMedia !== prev.cleanMedia || s.cleanStemFiles !== prev.cleanStemFiles;
    const dirty = isSessionDirty(s);
    if (baselineMoved && !dirty) { void drafts.clearMine(); pendingWhileExporting = false; return; }
    const changed = s.project !== prev.project || s.media !== prev.media || s.audio !== prev.audio || s.projectName !== prev.projectName || s.stems !== prev.stems;
    if (s.exporting) { if (changed) pendingWhileExporting = true; return; }
    if ((changed || (prev.exporting && pendingWhileExporting)) && dirty) {
      pendingWhileExporting = false;
      schedule();
    }
  });
}
