import { decodeAudioFile } from '../audio/decode';
import { transport } from '../audio/transport';
import { runAnalysis, cancelAnalysis } from '../analysis/controller';
import { importFiles, type ImportOptions } from '../media/import';
import { preloadImage } from '../media/sources';
import type { MediaItem } from '../media/mediaTypes';
import { availableLengths, snapClipStart, clipDuration } from '../model/clip';
import { defaultProject, type Project } from '../model/types';
import { formatTime } from '../model/format';
import { STEM_LABELS, stemLengthWarning, type StemId } from '../model/stems';
import { useStore, type AudioState, type StemState } from '../state/store';
import { bumpStemGeneration, stemGeneration } from '../state/stemGeneration';

/** Fits the clip to a track of `duration` seconds: keeps a valid length and in-range start exactly, otherwise (a length the track cannot hold falls back to the next shorter one). */
export function fitClip(project: Project, duration: number): Project {
  const lengths = availableLengths(duration);
  const valid = lengths.includes(project.clip.length);
  const length = valid ? project.clip.length : lengths[lengths.length - 2] ?? 'full';
  const len = clipDuration(length, duration);
  const { start: saved } = project.clip;
  // A valid length and a start that already fits are kept exactly (bar-aligned starts are fractional).
  if (valid && Number.isFinite(saved) && saved >= 0 && saved + len <= duration + 1e-9) return { ...project, clip: { start: saved, length } };
  return { ...project, clip: { start: snapClipStart(saved, len, duration), length } };
}

/**
 * Decodes a track and loads it into the transport, keeping the original file and handle.
 * Normal path (Replace audio): starts a new track in the project, follows the file name for the title,
 * fits the clip and starts analysis, exactly as the Audio panel always did. On a read failure it sets
 * the notice and rethrows.
 * `keepProject` (Open): only decodes and loads the transport; the caller passes the state to
 * `applyLoaded` and then calls `runAnalysis`.
 */
export async function ingestTrack(file: File, handle?: FileSystemFileHandle, opts: { keepProject?: boolean } = {}): Promise<AudioState> {
  const store = useStore.getState();
  try {
    transport.pause();
    const { buffer, peaks } = await decodeAudioFile(file, transport.ctx);
    transport.load(buffer);
    const state: AudioState = { fileName: file.name, duration: buffer.duration, sampleRate: buffer.sampleRate, peaks, buffer, file, ...(handle ? { handle } : {}) };
    cancelAnalysis();
    if (opts.keepProject) return state;
    const prevName = useStore.getState().audio?.fileName;
    useStore.getState().beginNewTrack();
    store.setAudio(state);
    const titleOf = (n: string) => n.replace(/\.[^.]+$/, '');
    const title = titleOf(file.name);
    // follow the file name unless the user has typed their own title
    const autoTitles = [defaultProject.text.title, ...(prevName ? [titleOf(prevName)] : [])];
    store.updateProject((p) => {
      const fitted = fitClip(p, buffer.duration);
      return { ...fitted, text: autoTitles.includes(p.text.title) ? { ...p.text, title } : p.text };
    }, { record: false });
    runAnalysis(state);
    store.setNotice(null);
    const stale = staleStemsNotice(prevName !== undefined, Object.keys(useStore.getState().stems).length);
    if (stale) store.setNotice(stale, 'warning');
    return state;
  } catch (err) {
    if (!opts.keepProject) store.setNotice(`Couldn't read "${file.name}". Try a WAV, MP3, M4A or FLAC file.`, 'error');
    throw err;
  }
}

export const STALE_STEMS_NOTICE = 'Stems from the previous track are still loaded. Clear stems if they belong to another song.';

/** The warning for replacing the mix while stems stay loaded (none when there was no mix before or no stems). */
export function staleStemsNotice(hadMix: boolean, stemCount: number): string | null {
  return hadMix && stemCount > 0 ? STALE_STEMS_NOTICE : null;
}

/** The status line of a stem row: name, length and how it compares with the mix (`warning` when the lengths differ). */
export function stemStatusText(id: StemId, mixDuration: number | null, stem: StemState | undefined): { text: string; warning: boolean } {
  if (!stem) return { text: 'not loaded', warning: false };
  const base = `${stem.fileName} \u00b7 ${formatTime(stem.duration)}`;
  if (mixDuration === null) return { text: base, warning: false };
  const warn = stemLengthWarning(id, mixDuration, stem.duration);
  return { text: `${base} \u00b7 ${warn ?? 'matches the mix'}`, warning: warn !== null };
}

/** Re-runs analysis with the current stems when a track is loaded (a tempo the user edited is kept). */
function reanalyzeWithStems(): void {
  const audio = useStore.getState().audio;
  if (audio) runAnalysis(audio);
}

/**
 * Decodes a stem file into its state, touching neither the store nor the transport (used by Open, which
 * applies every stem at once through `applyLoaded`). Throws when the file cannot be decoded.
 */
export async function decodeStem(id: StemId, file: File, handle?: FileSystemFileHandle): Promise<StemState> {
  const { buffer, peaks } = await decodeAudioFile(file, transport.ctx);
  return { id, fileName: file.name, duration: buffer.duration, sampleRate: buffer.sampleRate, buffer, peaks, file, ...(handle ? { handle } : {}) };
}

/**
 * Decodes a stem file (with the same helper as the track; the mix and the transport are untouched), stores
 * it, warns when its length differs from the mix and re-runs analysis when a track is loaded. Without a
 * track the stem is kept and the track's own analysis picks it up. A read failure shows a notice and gives null.
 */
export async function ingestStem(id: StemId, file: File, handle?: FileSystemFileHandle): Promise<StemState | null> {
  // The newest load for a row wins; a result is dropped when this row, or the whole session, changed while decoding.
  const token = bumpStemGeneration(id);
  let state: StemState;
  try {
    state = await decodeStem(id, file, handle);
  } catch {
    if (stemGeneration(id) === token) useStore.getState().setNotice(`Couldn't read "${file.name}" as the ${STEM_LABELS[id]} stem.`, 'error');
    return null;
  }
  if (stemGeneration(id) !== token) return null;
  const store = useStore.getState();
  store.setStem(id, state);
  const mix = store.audio;
  const warning = mix ? stemLengthWarning(id, mix.duration, state.duration) : null;
  if (warning) store.setNotice(warning, 'warning');
  reanalyzeWithStems();
  return state;
}

/** Removes one stem and re-runs analysis when a track is loaded. */
export function removeStem(id: StemId): void {
  useStore.getState().setStem(id, null);
  reanalyzeWithStems();
}

/** Removes every stem (Clear stems) and re-runs analysis once when a track is loaded. */
export function clearAllStems(): void {
  useStore.getState().clearStems();
  reanalyzeWithStems();
}

/** Imports background files (keeping ids and handles when given) and preloads the image with `preloadId`, if any. */
export async function ingestMedia(files: File[], opts: ImportOptions & { preloadId?: string | null } = {}): Promise<{ items: MediaItem[]; rejected: { name: string; reason: string }[] }> {
  const result = await importFiles(files, opts);
  const target = opts.preloadId ? result.items.find((m) => m.id === opts.preloadId) : undefined;
  if (target) preloadImage(target);
  return result;
}
