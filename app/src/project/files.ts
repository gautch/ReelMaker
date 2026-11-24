import { transport } from '../audio/transport';
import { runAnalysis, cancelAnalysis } from '../analysis/controller';
import type { MediaItem } from '../media/mediaTypes';
import { validSourceGrid } from '../media/sourceFps';
import type { StemId } from '../model/stems';
import type { Project } from '../model/types';
import { useStore, type AudioState, type StemsState } from '../state/store';
import { idbKV } from './kv';
import { createHandleStore, readWithPermission } from './handles';
import { decodeStem, fitClip, ingestMedia, ingestTrack } from './ingest';
import { MAX_FILE_BYTES, type LoadResult } from './load';
import { applyTemplate, matchFiles, titleFromFileName } from './refs';
import type { FileRef, ProjectFile } from './schema';

type Resolved = { file: File; handle?: FileSystemFileHandle };
export interface Resolution {
  audio: Resolved | null;
  media: Map<string, Resolved>;
  /** Resolved stems by stem id (absent: none). `resolveFiles` and the Relink panel always fill it. */
  stems?: Map<StemId, Resolved>;
  /** Every ref without a usable file (including those listed in `sizeMismatch`, which are not used until confirmed). */
  unresolved: FileRef[];
  /** Same-name candidates of a different size, by ref id (the track's id is 'track'). */
  sizeMismatch: Map<string, File>;
}
/** A resolution with its stems map filled. */
export type FullResolution = Resolution & { stems: Map<StemId, Resolved> };

const norm = (n: string): string => n.normalize('NFC').toLowerCase();

/**
 * Finds a file for every ref: first a stored handle for (name, size) read with permission, accepted only when
 * the file's name and size match; then the supplied candidates through `matchFiles`.
 * IMPORTANT: reading a handle may call `requestPermission`, which browsers only allow inside a user gesture.
 * Call this from a click handler's async chain, with nothing awaited before it in that handler.
 */
export async function resolveFiles(
  refs: FileRef[],
  deps: { handles: ReturnType<typeof createHandleStore>; read?: typeof readWithPermission; candidates?: File[] },
): Promise<FullResolution> {
  const read = deps.read ?? readWithPermission;
  // All reads start together so every permission prompt begins inside the same user activation;
  // results are then processed in ref order.
  const hits = await Promise.all(refs.map(async (ref): Promise<Resolved | null> => {
    try {
      const handle = await deps.handles.get(ref.name, ref.size);
      if (!handle) return null;
      const file = await read(handle);
      return file && file.size === ref.size && norm(file.name) === norm(ref.name) ? { file, handle: handle as FileSystemFileHandle } : null;
    } catch {
      return null;
    }
  }));
  const found = new Map<string, Resolved>();
  const rest: FileRef[] = [];
  refs.forEach((ref, i) => {
    const hit = hits[i];
    if (hit) found.set(ref.id, hit); else rest.push(ref);
  });
  let sizeMismatch = new Map<string, File>();
  if (rest.length && deps.candidates?.length) {
    const m = matchFiles(rest, deps.candidates);
    for (const [id, file] of m.matched) found.set(id, { file });
    sizeMismatch = m.sizeMismatch;
  }
  const media = new Map<string, Resolved>();
  const stems = new Map<StemId, Resolved>();
  let audio: Resolved | null = null;
  const unresolved: FileRef[] = [];
  for (const ref of refs) {
    const r = found.get(ref.id);
    if (!r) unresolved.push(ref);
    else if (ref.role === 'track') audio = r;
    else if (ref.role === 'stem') { if (ref.stem) stems.set(ref.stem, r); }
    else media.set(ref.id, r);
  }
  return { audio, media, stems, unresolved, sizeMismatch };
}

// ---- pure decision pieces of finishOpen ----

/** Drops media ids that did not come back from the pool and the background. */
export function pruneMissingMedia(project: Project, missingIds: ReadonlySet<string>): Project {
  if (missingIds.size === 0) return project;
  const pool = project.cuts.pool.filter((id) => !missingIds.has(id));
  const mediaId = project.background.mediaId !== null && missingIds.has(project.background.mediaId) ? null : project.background.mediaId;
  return { ...project, cuts: { ...project.cuts, pool }, background: { ...project.background, mediaId } };
}

/** The project to apply: the saved one, or for the template path a reset one titled after the new track. */
export function projectForOpen(project: Project, opts: { template: boolean }, trackName: string | null): Project {
  return opts.template && trackName ? applyTemplate(project, titleFromFileName(trackName)) : project;
}

/** Restores the saved tags and in/out points onto freshly imported items (import resets them), and the saved source frame grid when the import could not measure one. */
export function applyRefMeta(item: MediaItem, ref: FileRef): MediaItem {
  const tags = [...(ref.tags ?? [])];
  if (item.kind === 'image') return { ...item, tags };
  const ok = (v: number | undefined): v is number => typeof v === 'number' && Number.isFinite(v);
  const inPoint = ok(ref.inPoint) ? Math.max(0, Math.min(ref.inPoint, item.duration)) : item.inPoint;
  const outPoint = ok(ref.outPoint) ? Math.max(0, Math.min(ref.outPoint, item.duration)) : item.outPoint;
  const grid = validSourceGrid(item.sourceFps, item.sourcePhase) ?? validSourceGrid(ref.sourceFps, ref.sourcePhase);
  const { sourcePhase: _phase, ...rest } = item;
  const frames = grid ? { sourceFps: grid.fps, sourcePhase: grid.phase } : { sourceFps: null };
  return { ...rest, tags, inPoint, outPoint: outPoint > inPoint ? outPoint : item.outPoint, ...frames };
}

/** True when `next` differs from `start` only by what `setTempo` writes (tempo, clip.start, text.tempo). */
export function isTempoOnlyChange(start: Project, next: Project): boolean {
  if (next === start) return false;
  for (const k of Object.keys(start) as (keyof Project)[]) {
    if (k === 'tempo' || k === 'clip' || k === 'text') continue;
    if (start[k] !== next[k]) return false;
  }
  if (start.clip.length !== next.clip.length) return false;
  const { tempo: _a, ...textA } = start.text;
  const { tempo: _b, ...textB } = next.text;
  return (Object.keys(textA) as (keyof typeof textA)[]).every((k) => textA[k] === textB[k]);
}

/**
 * After an open, analysis may set a tempo (no saved tempo, or the template path), which would flip the store
 * dirty. Rule: remember the project right after `applyLoaded`; the first later change to the project is
 * checked once. If analysis is done, the user has not typed a tempo and the change is tempo-only
 * (`isTempoOnlyChange`), the store is marked clean; any other first change is the user's edit and stays dirty.
 * The watch ends on that first change, or when another open or a new track replaces the session.
 */
function watchPostOpenTempo(): void {
  const s0 = useStore.getState();
  const start = s0.project;
  const baseline = s0.cleanProject;
  const audio = s0.audio;
  const unsub = useStore.subscribe((s) => {
    if (s.cleanProject !== baseline || s.audio !== audio) { unsub(); return; }
    if (s.project === start) return;
    unsub();
    if (s.analysisStatus.state === 'done' && !s.tempoUserEdited && isTempoOnlyChange(start, s.project)) s.markClean();
  });
}

/**
 * Applies an opened project atomically: the track is decoded first, then the resolved stems (without touching
 * the store), then the media, and only then does `applyLoaded` run. A track that cannot be decoded leaves the
 * session untouched and sets a notice; a stem or clip that cannot be decoded is left out and named in the notice,
 * and unresolved stems count as missing. The template path (a different track) loads no stems.
 * Never throws.
 */
export async function finishOpen(
  loaded: Extract<LoadResult, { ok: true }>,
  resolution: Resolution,
  opts: { template: boolean },
  deps: { handles?: ReturnType<typeof createHandleStore> } = {},
): Promise<boolean> {
  const store = useStore.getState();
  let applied = false;
  const prevBuffer = store.audio?.buffer ?? null;
  let trackLoaded = false;
  try {
    let audio: AudioState | null = null;
    if (resolution.audio) {
      try {
        audio = await ingestTrack(resolution.audio.file, resolution.audio.handle, { keepProject: true });
        trackLoaded = true;
      } catch {
        store.setNotice(`Couldn't open the project: "${resolution.audio.file.name}" could not be read. Nothing was changed.`, 'error');
        return false;
      }
    } else {
      // No track to load: stop the previous track's analysis (it would write its tempo into the opened project)
      // and playback, and unload the old buffer so Space cannot play it.
      cancelAnalysis();
      transport.unload();
    }
    // Stems belong to the saved track: the template path (a different track) loads none of them.
    const stemRefs = opts.template ? [] : loaded.files.filter((r) => r.role === 'stem' && r.stem);
    const stems: StemsState = {};
    const unreadableStems: string[] = [];
    let stemsFound = 0;
    for (const ref of stemRefs) {
      const id = ref.stem!;
      const r = resolution.stems?.get(id);
      if (!r) continue;
      stemsFound++;
      try {
        stems[id] = await decodeStem(id, r.file, r.handle);
      } catch {
        unreadableStems.push(r.file.name);
      }
    }
    const mediaRefs = loaded.files.filter((r) => r.role === 'media');
    const toImport = mediaRefs.filter((r) => resolution.media.has(r.id));
    const picked = toImport.map((r) => resolution.media.get(r.id)!);
    const imported = await ingestMedia(picked.map((p) => p.file), { ids: toImport.map((r) => r.id), handles: picked.map((p) => p.handle) });
    const refById = new Map(mediaRefs.map((r) => [r.id, r]));
    const items = imported.items.map((m) => applyRefMeta(m, refById.get(m.id)!));
    const kept = new Set(items.map((m) => m.id));
    const missing = new Set(mediaRefs.map((r) => r.id).filter((id) => !kept.has(id)));
    const pruned = pruneMissingMedia(projectForOpen(loaded.project, opts, audio ? audio.fileName : null), missing);
    // The clip length and start must fit the track that is actually loaded (template path, size-mismatched track).
    const fitted = audio ? fitClip(pruned, audio.duration) : pruned;
    const project = fitted.clip.start === pruned.clip.start && fitted.clip.length === pruned.clip.length ? pruned : fitted;

    store.applyLoaded({ project, name: loaded.name, view: loaded.view, audio, media: items, stems });
    applied = true;
    trackLoaded = false; // committed
    const hadTrackRef = loaded.files.some((r) => r.role === 'track');
    const unreadable = [...unreadableStems, ...imported.rejected.map((r) => r.name)];
    const missingCount = mediaRefs.length - toImport.length + (hadTrackRef && !resolution.audio ? 1 : 0) + stemRefs.length - stemsFound;
    if (missingCount > 0 || unreadable.length > 0) {
      store.setNotice(`Opened${missingCount ? ` with ${missingCount} missing` : ''}${unreadable.length ? `${missingCount ? '; ' : ', but '}${unreadable.join(', ')} could not be read` : ''}.`, 'warning');
    }
    if (audio) {
      watchPostOpenTempo();
      runAnalysis(audio);
    }
    const handles = deps.handles ?? createHandleStore(idbKV());
    const puts: Promise<void>[] = [];
    if (resolution.audio?.handle) puts.push(handles.put(resolution.audio.file.name, resolution.audio.file.size, resolution.audio.handle));
    for (const r of resolution.media.values()) if (r.handle) puts.push(handles.put(r.file.name, r.file.size, r.handle));
    if (!opts.template) for (const r of resolution.stems?.values() ?? []) if (r.handle) puts.push(handles.put(r.file.name, r.file.size, r.handle));
    await Promise.all(puts);
    return true;
  } catch {
    if (trackLoaded && prevBuffer) { try { transport.load(prevBuffer); } catch { /* ignore */ } }
    useStore.getState().setNotice("Couldn't finish opening the project.", 'error');
    return applied;
  }
}

/**
 * True when the opened session does not match the saved file's references: a ref left out, a file of another
 * size in use, or a media file or stem that failed to load (`openedMediaIds` / `openedStemIds` = ids now in the store).
 */
export function openIsLossy(
  loaded: Extract<LoadResult, { ok: true }>, resolution: Resolution, openedMediaIds: ReadonlySet<string>,
  openedStemIds: ReadonlySet<StemId> = new Set(),
): boolean {
  return loaded.files.some((ref) => {
    const r = ref.role === 'track' ? resolution.audio
      : ref.role === 'stem' ? (ref.stem ? resolution.stems?.get(ref.stem) : undefined)
      : resolution.media.get(ref.id);
    if (!r || r.file.size !== ref.size) return true;
    if (ref.role === 'stem') return !ref.stem || !openedStemIds.has(ref.stem);
    return ref.role === 'media' && !openedMediaIds.has(ref.id);
  });
}

// ---- the project file itself: open and save ----

type FsWindow = {
  showOpenFilePicker?: typeof window.showOpenFilePicker;
  showSaveFilePicker?: typeof window.showSaveFilePicker;
};
const fsWindow = (): FsWindow | null => (typeof window === 'undefined' ? null : (window as unknown as FsWindow));
const errName = (e: unknown): unknown => (typeof e === 'object' && e !== null ? (e as { name?: unknown }).name : undefined);
const isAbort = (e: unknown): boolean => errName(e) === 'AbortError';
const isTypeError = (e: unknown): boolean => e instanceof TypeError || errName(e) === 'TypeError';

const TOO_LARGE = 'This file is too large to be a project.';

const projectTypes = (exts: string[]): FilePickerAcceptType[] => [{ description: 'Reel Maker project', accept: { 'application/json': exts as `.${string}`[] } }];

/** Tries the full extension list; some browsers reject a double extension, so retry with ".json" alone. */
async function withTypeRetry<T>(run: (types: FilePickerAcceptType[]) => Promise<T>): Promise<T | null> {
  try {
    return await run(projectTypes(['.mvproj.json', '.json']));
  } catch (e) {
    if (isAbort(e)) return null;
    if (!isTypeError(e)) throw e;
  }
  try {
    return await run(projectTypes(['.json']));
  } catch (e) {
    if (isAbort(e)) return null;
    throw e;
  }
}

function inputFallback(accept = '.json,.mvproj.json', tooLarge = TOO_LARGE): Promise<{ text: string; name: string } | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = accept;
    input.style.display = 'none';
    let settled = false;
    const onFocus = () => {
      // Some browsers fire no 'cancel' event: if focus returns and no file shows up shortly, treat it as cancelled.
      setTimeout(() => { if (!input.files?.length) done(null); }, 1000);
    };
    const done = (v: { text: string; name: string } | null) => {
      if (settled) return;
      settled = true;
      window.removeEventListener('focus', onFocus);
      input.remove();
      resolve(v);
    };
    input.addEventListener('change', () => {
      const f = input.files?.[0];
      if (!f) { done(null); return; }
      if (f.size > MAX_FILE_BYTES) { useStore.getState().setNotice(tooLarge, 'error'); done(null); return; }
      f.text().then((text) => done({ text, name: f.name }), () => done(null));
    });
    input.addEventListener('cancel', () => done(null));
    window.addEventListener('focus', onFocus, { once: true });
    document.body.appendChild(input);
    input.click();
  });
}

/** Lets the user pick a project file. `null` = cancelled or unreadable (unreadable sets a notice). Never throws. */
export async function openProjectFile(): Promise<{ text: string; handle?: FileSystemFileHandle; name: string } | null> {
  try {
    const w = fsWindow();
    if (w && typeof w.showOpenFilePicker === 'function') {
      const open = w.showOpenFilePicker.bind(window);
      const handles = await withTypeRetry((types) => open({ types, multiple: false }));
      const handle = handles?.[0];
      if (!handle) return null;
      const file = await handle.getFile();
      if (file.size > MAX_FILE_BYTES) { useStore.getState().setNotice(TOO_LARGE, 'error'); return null; }
      return { text: await file.text(), handle, name: file.name };
    }
    return await inputFallback();
  } catch {
    useStore.getState().setNotice("Couldn't open that project file.", 'error');
    return null;
  }
}

function downloadBlob(name: string, text: string, mime = 'application/json'): void {
  const url = URL.createObjectURL(new Blob([text], { type: mime }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

async function writeTo(handle: FileSystemFileHandle, text: string): Promise<void> {
  const w = await handle.createWritable();
  try {
    await w.write(text);
    await w.close();
  } catch (e) {
    try { await w.abort(); } catch { /* already closed */ }
    throw e;
  }
}

/** A file-name stem from the project name: path, reserved, control and bidi characters become '_'. */
export function safeFileStem(name: string): string {
  const cleaned = (name ?? '').replace(/[\\/:*?"<>|\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '_').trim().replace(/[. ]+$/, '');
  return cleaned || 'project';
}

/**
 * Writes the project. With a handle and `saveAs: false` it writes straight to it; otherwise it asks where
 * (showSaveFilePicker, or a download when the API is absent). `null` = cancelled or failed (failures set a notice).
 */
export async function saveProjectFile(
  file: ProjectFile,
  opts: { handle?: FileSystemFileHandle; saveAs: boolean },
): Promise<{ handle?: FileSystemFileHandle; name: string } | null> {
  const text = JSON.stringify(file, null, 2);
  const suggestedName = `${safeFileStem(file.name)}.mvproj.json`;
  try {
    if (opts.handle && !opts.saveAs) {
      await writeTo(opts.handle, text);
      return { handle: opts.handle, name: opts.handle.name };
    }
    const w = fsWindow();
    if (w && typeof w.showSaveFilePicker === 'function') {
      const save = w.showSaveFilePicker.bind(window);
      const handle = await withTypeRetry((types) => save({ suggestedName, types }));
      if (!handle) return null;
      await writeTo(handle, text);
      return { handle, name: handle.name };
    }
    downloadBlob(suggestedName, text);
    return { name: suggestedName };
  } catch {
    useStore.getState().setNotice("Couldn't save the project.", 'error');
    return null;
  }
}

// ---- LRC lyric files (standalone, never part of the project file) ----

const LRC_TYPES: FilePickerAcceptType[] = [{ description: 'Lyrics (LRC)', accept: { 'text/plain': ['.lrc', '.txt'] } }];

/** Lets the user pick an LRC file. `null` = cancelled or unreadable (unreadable sets a notice). Never throws. */
export async function openLrcFile(): Promise<{ text: string; name: string } | null> {
  try {
    const w = fsWindow();
    if (w && typeof w.showOpenFilePicker === 'function') {
      let handles: FileSystemFileHandle[];
      try { handles = await w.showOpenFilePicker({ types: LRC_TYPES, multiple: false }); } catch (e) { if (isAbort(e)) return null; throw e; }
      const file = await handles[0]?.getFile();
      if (!file) return null;
      if (file.size > MAX_FILE_BYTES) { useStore.getState().setNotice('This file is too large to be a lyrics file.', 'error'); return null; }
      return { text: await file.text(), name: file.name };
    }
    return await inputFallback('.lrc,.txt', 'This file is too large to be a lyrics file.');
  } catch {
    useStore.getState().setNotice("Couldn't open that lyrics file.", 'error');
    return null;
  }
}

/** Saves LRC text (save picker, or a download when the API is absent). false = cancelled or failed (failures set a notice). */
export async function saveLrcFile(stem: string, text: string): Promise<boolean> {
  const suggestedName = `${safeFileStem(stem)}.lrc`;
  try {
    const w = fsWindow();
    if (w && typeof w.showSaveFilePicker === 'function') {
      let handle: FileSystemFileHandle;
      try { handle = await w.showSaveFilePicker({ suggestedName, types: LRC_TYPES }); } catch (e) { if (isAbort(e)) return false; throw e; }
      await writeTo(handle, text);
      return true;
    }
    downloadBlob(suggestedName, text, 'text/plain');
    return true;
  } catch {
    useStore.getState().setNotice("Couldn't save the lyrics file.", 'error');
    return false;
  }
}
