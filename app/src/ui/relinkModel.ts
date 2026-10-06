import type { FullResolution, Resolution } from '../project/files';
import type { StemId } from '../model/stems';
import type { FileRef } from '../project/schema';

export type Resolved = { file: File; handle?: FileSystemFileHandle };

/** What the Relink panel knows: every ref of the file, which ones are found, waiting for a size confirm, or skipped. */
export interface RelinkState {
  refs: FileRef[];
  /** Ids shown as rows: the refs that were unresolved when the panel opened (rows stay, their status changes). */
  listed: string[];
  found: ReadonlyMap<string, Resolved>;
  mismatch: ReadonlyMap<string, Resolved>;
  skipped: ReadonlySet<string>;
}

export type RowStatus = 'found' | 'mismatch' | 'skipped' | 'missing';

function foundFrom(refs: FileRef[], res: Resolution): Map<string, Resolved> {
  const out = new Map<string, Resolved>();
  for (const ref of refs) {
    if (ref.role === 'track') { if (res.audio && !res.unresolved.some((u) => u.id === ref.id)) out.set(ref.id, res.audio); }
    else if (ref.role === 'stem') { const s = ref.stem ? res.stems?.get(ref.stem) : undefined; if (s) out.set(ref.id, s); }
    else { const m = res.media.get(ref.id); if (m) out.set(ref.id, m); }
  }
  return out;
}

export function initRelink(refs: FileRef[], res: Resolution): RelinkState {
  const found = foundFrom(refs, res);
  const mismatch = new Map<string, Resolved>();
  for (const [id, file] of res.sizeMismatch) if (!found.has(id)) mismatch.set(id, { file });
  return { refs, listed: res.unresolved.map((r) => r.id), found, mismatch, skipped: new Set() };
}

/** Adds what a later `resolveFiles` (for example after Locate folder) found; never replaces a file already found. */
export function mergeResolution(state: RelinkState, res: Resolution): RelinkState {
  const found = new Map(state.found);
  const mismatch = new Map(state.mismatch);
  const skipped = new Set(state.skipped);
  for (const [id, r] of foundFrom(state.refs, res)) {
    if (found.has(id)) continue;
    found.set(id, r);
    mismatch.delete(id);
    skipped.delete(id);
  }
  for (const [id, file] of res.sizeMismatch) if (!found.has(id) && !mismatch.has(id)) mismatch.set(id, { file });
  return { ...state, found, mismatch, skipped };
}

/** A file the user picked for one row: the same size counts as found, a different size waits for a confirm. */
export function pickForRef(state: RelinkState, refId: string, picked: Resolved): RelinkState {
  const ref = state.refs.find((r) => r.id === refId);
  if (!ref) return state;
  const found = new Map(state.found);
  const mismatch = new Map(state.mismatch);
  const skipped = new Set(state.skipped);
  skipped.delete(refId);
  if (picked.file.size === ref.size) { found.set(refId, picked); mismatch.delete(refId); }
  else { found.delete(refId); mismatch.set(refId, picked); }
  return { ...state, found, mismatch, skipped };
}

export function confirmMismatch(state: RelinkState, refId: string): RelinkState {
  const m = state.mismatch.get(refId);
  if (!m) return state;
  const found = new Map(state.found);
  const mismatch = new Map(state.mismatch);
  found.set(refId, m);
  mismatch.delete(refId);
  return { ...state, found, mismatch };
}

export function rejectMismatch(state: RelinkState, refId: string): RelinkState {
  if (!state.mismatch.has(refId)) return state;
  const mismatch = new Map(state.mismatch);
  mismatch.delete(refId);
  return { ...state, mismatch };
}

/** Background media and stems can be skipped (they are then not loaded); the track goes through Use a different track instead. */
export function skipRef(state: RelinkState, refId: string): RelinkState {
  const ref = state.refs.find((r) => r.id === refId);
  if (!ref || ref.role === 'track') return state;
  const found = new Map(state.found);
  const mismatch = new Map(state.mismatch);
  const skipped = new Set(state.skipped);
  found.delete(refId);
  mismatch.delete(refId);
  skipped.add(refId);
  return { ...state, found, mismatch, skipped };
}

export function rowStatus(state: RelinkState, refId: string): RowStatus {
  if (state.found.has(refId)) return 'found';
  if (state.mismatch.has(refId)) return 'mismatch';
  if (state.skipped.has(refId)) return 'skipped';
  return 'missing';
}

/** Refs with no file yet and not skipped (mismatches waiting for a confirm count as missing). */
export function remainingRefs(state: RelinkState): FileRef[] {
  return state.refs.filter((r) => !state.found.has(r.id) && !state.skipped.has(r.id));
}

/** The panel can open once the track (if the file has one) is found; missing media then drop out. */
export function canOpen(state: RelinkState): boolean {
  return state.refs.every((r) => r.role !== 'track' || state.found.has(r.id));
}

export function toResolution(state: RelinkState): FullResolution {
  let audio: Resolved | null = null;
  const media = new Map<string, Resolved>();
  const stems = new Map<StemId, Resolved>();
  const unresolved: FileRef[] = [];
  for (const ref of state.refs) {
    const r = state.found.get(ref.id);
    if (!r) unresolved.push(ref);
    else if (ref.role === 'track') audio = audio ?? r;
    else if (ref.role === 'stem') { if (ref.stem) stems.set(ref.stem, r); }
    else media.set(ref.id, r);
  }
  return { audio, media, stems, unresolved, sizeMismatch: new Map() };
}

export function formatSize(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes < 0) return '?';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  if (bytes < 1024 * 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  return `${(bytes / (1024 * 1024 * 1024)).toFixed(2)} GB`;
}
