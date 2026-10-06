import { create } from 'zustand';
import { createDraftStore, type DraftPayload } from '../project/draft';
import { finishOpen, openProjectFile, resolveFiles, saveProjectFile, type Resolution } from '../project/files';
import { createHandleStore } from '../project/handles';
import { idbKV } from '../project/kv';
import { loadProject, type LoadResult } from '../project/load';
import { buildDraftPayload, buildProjectFile } from '../project/session';
import { useStore } from '../state/store';

type Loaded = Extract<LoadResult, { ok: true }>;

function makeTabId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `t${Date.now().toString(36)}${Math.random().toString(36).slice(2)}`;
}

const kv = idbKV();
export const handleStore = createHandleStore(kv);
export const draftStore = createDraftStore(kv, makeTabId());

export const FIRST_SAVE_NOTE = 'This file lists your file names and sizes, not the audio.';

interface FlowState {
  /** An opened project waiting in the Relink panel. */
  relink: { id: number; loaded: Loaded; resolution: Resolution; fileHandle?: FileSystemFileHandle; draft?: DraftPayload } | null;
  /** An open or save is running. */
  busy: boolean;
  savedOnce: boolean;
  /** The project file last opened or saved: the next Save writes here. */
  fileHandle: FileSystemFileHandle | undefined;
}

export const useProjectFlow = create<FlowState>(() => ({ relink: null, busy: false, savedOnce: false, fileHandle: undefined }));

let relinkSeq = 0;

function blocked(): boolean {
  const flow = useProjectFlow.getState();
  if (flow.busy || flow.relink) return true;
  if (useStore.getState().exporting) {
    useStore.getState().setNotice('Finish or cancel the export first.', 'warning');
    return true;
  }
  return false;
}

/**
 * Loads the text, tries the stored handles and either opens straight away or hands over to the Relink panel.
 * Gesture rule: `resolveFiles` may call `requestPermission`, so it runs right after the synchronous `loadProject`,
 * with nothing awaited in between.
 */
async function openText(text: string, fileHandle: FileSystemFileHandle | undefined, draft?: DraftPayload): Promise<void> {
  const loaded = loadProject(text);
  if (!loaded.ok) { useStore.getState().setNotice(loaded.error, 'error'); return; }
  const resolution = await resolveFiles(loaded.files, { handles: handleStore });
  if (resolution.unresolved.length === 0) { await completeOpen(loaded, resolution, { template: false }, fileHandle, draft); return; }
  useProjectFlow.setState({ relink: { id: ++relinkSeq, loaded, resolution, fileHandle, draft } });
}

/**
 * Runs `finishOpen`; on success remembers the file for Save (not for a template open) and clears this tab's draft.
 * A restored draft is also removed from the tab that wrote it: the session now lives in this tab.
 */
export async function completeOpen(
  loaded: Loaded, resolution: Resolution, opts: { template: boolean }, fileHandle?: FileSystemFileHandle, draft?: DraftPayload,
): Promise<boolean> {
  const before = useStore.getState().cleanProject;
  await finishOpen(loaded, resolution, opts, { handles: handleStore });
  // applyLoaded always installs a freshly built project as the clean baseline; finishOpen leaves it alone on failure.
  const ok = useStore.getState().cleanProject !== before;
  if (ok) {
    useProjectFlow.setState({ fileHandle: opts.template ? undefined : fileHandle });
    await draftStore.clearMine();
    if (draft) await draftStore.forget(draft);
  }
  return ok;
}

/** The header's Open button. Call it straight from the click handler. Never throws. */
export async function openFromPicker(): Promise<void> {
  if (blocked()) return;
  useProjectFlow.setState({ busy: true });
  try {
    const picked = await openProjectFile();
    if (picked) await openText(picked.text, picked.handle);
  } catch {
    useStore.getState().setNotice("Couldn't open that project file.", 'error');
  } finally {
    useProjectFlow.setState({ busy: false });
  }
}

/** The restore prompt's Restore button: the same path as Open, with the draft's project document. Never throws. */
export async function restoreDraft(payload: DraftPayload): Promise<void> {
  if (blocked()) return;
  let text: string | undefined;
  try { text = JSON.stringify(payload.file); } catch { text = undefined; }
  if (typeof text !== 'string') { useStore.getState().setNotice("Couldn't restore the last session.", 'error'); return; }
  useProjectFlow.setState({ busy: true });
  try {
    await openText(text, undefined, payload);
  } catch {
    useStore.getState().setNotice("Couldn't restore the last session.", 'error');
  } finally {
    useProjectFlow.setState({ busy: false });
  }
}

export function closeRelink(): void {
  useProjectFlow.setState({ relink: null });
}

/** Save (to the last opened or saved file) or Save as (always asks). A failed or cancelled save changes nothing. Never throws. */
export async function saveProject(saveAs: boolean): Promise<void> {
  if (blocked()) return;
  useProjectFlow.setState({ busy: true });
  try {
    const s = useStore.getState();
    const snap = s.project;
    const file = buildProjectFile({ ...s, projectName: s.projectName.trim() || 'Untitled' });
    const res = await saveProjectFile(file, { handle: saveAs ? undefined : useProjectFlow.getState().fileHandle, saveAs });
    if (!res) return;
    const now = useStore.getState();
    // Only what was written becomes the clean baseline; an edit made while writing stays unsaved.
    if (now.project === snap) now.markClean(); else useStore.setState({ cleanProject: snap, dirty: true });
    const first = !useProjectFlow.getState().savedOnce;
    useProjectFlow.setState({ fileHandle: res.handle, savedOnce: true });
    if (first) now.setNotice(FIRST_SAVE_NOTE, 'success');
    const puts: Promise<void>[] = [];
    if (s.audio?.handle) puts.push(handleStore.put(s.audio.file.name, s.audio.file.size, s.audio.handle));
    for (const m of s.media) if (m.handle) puts.push(handleStore.put(m.file.name, m.file.size, m.handle));
    await Promise.all(puts);
    await draftStore.clearMine();
  } catch {
    useStore.getState().setNotice("Couldn't save the project.", 'error');
  } finally {
    useProjectFlow.setState({ busy: false });
  }
}

/**
 * Writes the session draft about two seconds after the last change to the project, the media, the track or
 * the name (never per frame: playback does not touch these). Paused while exporting; a change made during an
 * export is drafted when it ends. Returns the unsubscribe.
 */
export function watchSessionDraft(): () => void {
  let pendingWhileExporting = false;
  const schedule = () => draftStore.schedule(() => buildDraftPayload(useStore.getState()));
  return useStore.subscribe((s, prev) => {
    const changed = s.project !== prev.project || s.media !== prev.media || s.audio !== prev.audio || s.projectName !== prev.projectName;
    if (s.exporting) { if (changed) pendingWhileExporting = true; return; }
    if (changed || (prev.exporting && pendingWhileExporting)) {
      pendingWhileExporting = false;
      schedule();
    }
  });
}

let persistAsked = false;
/** Asks once for persistent storage; the answer and any error are ignored. */
export function askPersistentStorage(): void {
  if (persistAsked) return;
  persistAsked = true;
  try {
    const p = navigator.storage?.persist?.();
    if (p && typeof p.catch === 'function') p.catch(() => undefined);
  } catch { /* ignore */ }
}

export function hasOpenPicker(): boolean {
  return typeof window !== 'undefined' && typeof (window as { showOpenFilePicker?: unknown }).showOpenFilePicker === 'function';
}
