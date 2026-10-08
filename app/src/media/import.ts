import { coverRect } from './crop';
import type { MediaItem } from './mediaTypes';
import { measureSourceGrid } from './sourceFps';

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv)$/i;

export function mediaKind(file: File): 'image' | 'video' | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (IMAGE_EXT.test(file.name)) return 'image';
  if (VIDEO_EXT.test(file.name)) return 'video';
  return null;
}

function thumbFrom(source: CanvasImageSource, w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 90;
  const r = coverRect(w, h, 160, 90, { x: 0.5, y: 0.5 });
  c.getContext('2d')!.drawImage(source, r.sx, r.sy, r.sw, r.sh, 0, 0, 160, 90);
  return c.toDataURL('image/jpeg', 0.7);
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto';
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('decode'));
    v.src = url;
  });
}

function seekVideo(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    v.onseeked = () => resolve();
    v.currentTime = t;
  });
}

export interface ImportOptions {
  /** Ids to use, by position in `files` (an opened project keeps its saved ids). */
  ids?: string[];
  /** File System Access handles, by position in `files`. */
  handles?: (FileSystemFileHandle | undefined)[];
}

/** The id and optional handle for the file at `index`: the supplied ones, else a fresh id and no handle. */
export function mediaIdentity(index: number, opts: ImportOptions = {}): { id: string; handle?: FileSystemFileHandle } {
  const id = opts.ids?.[index] ?? crypto.randomUUID();
  const handle = opts.handles?.[index];
  return handle ? { id, handle } : { id };
}

export async function importFiles(files: File[], opts: ImportOptions = {}): Promise<{ items: MediaItem[]; rejected: { name: string; reason: string }[] }> {
  const items: MediaItem[] = [];
  const rejected: { name: string; reason: string }[] = [];
  for (const [index, file] of files.entries()) {
    const kind = mediaKind(file);
    if (!kind) { rejected.push({ name: file.name, reason: 'Not an image or video file.' }); continue; }
    const url = URL.createObjectURL(file);
    try {
      if (kind === 'image') {
        const bmp = await createImageBitmap(file);
        items.push({ ...mediaIdentity(index, opts), name: file.name, kind, file, url, width: bmp.width, height: bmp.height, duration: 0, tags: [], thumb: thumbFrom(bmp, bmp.width, bmp.height), inPoint: 0, outPoint: 0 });
        bmp.close();
      } else {
        const v = await loadVideo(url);
        await seekVideo(v, Math.min(0.1, v.duration / 2));
        const thumb = thumbFrom(v, v.videoWidth, v.videoHeight);
        // Best effort, at most about 1.5 s: null (hidden page, no API, timeout, no exact grid) means the export seeks every frame.
        const grid = await measureSourceGrid(v).catch(() => null);
        const frames = grid ? { sourceFps: grid.fps, sourcePhase: grid.phase } : { sourceFps: null };
        items.push({ ...mediaIdentity(index, opts), name: file.name, kind, file, url, width: v.videoWidth, height: v.videoHeight, duration: v.duration, tags: [], thumb, inPoint: 0, outPoint: v.duration, ...frames });
      }
    } catch {
      URL.revokeObjectURL(url);
      rejected.push({ name: file.name, reason: kind === 'video' ? "This browser can't decode this video (unsupported codec)." : "This browser can't read this image." });
    }
  }
  return { items, rejected };
}

async function readEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (batch.length === 0) break;
      for (const e of batch) await readEntry(e, out);
    }
  }
}

/** Expands dropped folders into their files. Entries must be captured before the first await. */
export async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items).map((i) => i.webkitGetAsEntry()).filter((e): e is FileSystemEntry => !!e);
  if (entries.length === 0) return Array.from(dt.files);
  const out: File[] = [];
  for (const e of entries) await readEntry(e, out);
  return out;
}
