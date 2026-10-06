/**
 * File pickers that give File System Access handles (so a saved project can reopen its files).
 * Convention: `undefined` = the API is absent (or refused to open), so the caller falls back to its
 * hidden <input type=file>; `null` = the user cancelled.
 */

const AUDIO_ACCEPT: FilePickerAcceptType[] = [{
  description: 'Audio',
  accept: { 'audio/*': ['.wav', '.mp3', '.m4a', '.aac', '.flac', '.ogg', '.oga', '.opus', '.aif', '.aiff', '.webm'] },
}];

const MEDIA_ACCEPT: FilePickerAcceptType[] = [{
  description: 'Images and video',
  accept: {
    'image/*': ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.avif'],
    'video/*': ['.mp4', '.m4v', '.mov', '.webm', '.mkv'],
  },
}];

type FsWindow = { showOpenFilePicker?: typeof window.showOpenFilePicker; showDirectoryPicker?: typeof window.showDirectoryPicker };

function fsWindow(): FsWindow | null {
  return typeof window === 'undefined' ? null : (window as unknown as FsWindow);
}

function isAbort(err: unknown): boolean {
  return typeof err === 'object' && err !== null && (err as { name?: unknown }).name === 'AbortError';
}

async function openFiles(options: OpenFilePickerOptions): Promise<FileSystemFileHandle[] | null | undefined> {
  const w = fsWindow();
  if (!w || typeof w.showOpenFilePicker !== 'function') return undefined;
  try {
    return await w.showOpenFilePicker(options);
  } catch (err) {
    return isAbort(err) ? null : undefined;
  }
}

export async function pickAudio(): Promise<{ file: File; handle?: FileSystemFileHandle } | null | undefined> {
  const handles = await openFiles({ types: AUDIO_ACCEPT, multiple: false });
  if (!handles) return handles;
  const handle = handles[0];
  if (!handle) return null;
  try {
    return { file: await handle.getFile(), handle };
  } catch {
    return null;
  }
}

export async function pickMedia(): Promise<{ files: File[]; handles: (FileSystemFileHandle | undefined)[] } | null | undefined> {
  const picked = await openFiles({ types: MEDIA_ACCEPT, multiple: true });
  if (!picked) return picked;
  const files: File[] = [];
  const handles: (FileSystemFileHandle | undefined)[] = [];
  for (const h of picked) {
    try {
      files.push(await h.getFile());
      handles.push(h);
    } catch { /* unreadable file: skip it */ }
  }
  return files.length ? { files, handles } : null;
}

async function collect(dir: FileSystemDirectoryHandle, out: File[]): Promise<void> {
  for await (const entry of dir.values()) {
    if (entry.kind === 'file') {
      try { out.push(await (entry as FileSystemFileHandle).getFile()); } catch { /* unreadable: skip */ }
    } else {
      await collect(entry as FileSystemDirectoryHandle, out);
    }
  }
}

/** Every file under a folder the user picks (recursive), for relinking. */
export async function pickFolderFiles(): Promise<File[] | null | undefined> {
  const w = fsWindow();
  if (!w || typeof w.showDirectoryPicker !== 'function') return undefined;
  let dir: FileSystemDirectoryHandle;
  try {
    dir = await w.showDirectoryPicker({ mode: 'read' });
  } catch (err) {
    return isAbort(err) ? null : undefined;
  }
  const out: File[] = [];
  try { await collect(dir, out); } catch { /* keep what was read */ }
  return out;
}

/**
 * The file of a dropped item plus its handle where the browser offers one. Call it synchronously in the
 * drop handler (the item is only readable during the event).
 */
export function fileFromDrop(item: DataTransferItem): Promise<{ file: File; handle?: FileSystemFileHandle } | null> {
  if (item.kind !== 'file') return Promise.resolve(null);
  const file = item.getAsFile();
  const plain = (): { file: File } | null => (file ? { file } : null);
  const getHandle = (item as { getAsFileSystemHandle?: () => Promise<FileSystemHandle | null> }).getAsFileSystemHandle;
  if (typeof getHandle !== 'function') return Promise.resolve(plain());
  let pending: Promise<FileSystemHandle | null>;
  try { pending = getHandle.call(item); } catch { return Promise.resolve(plain()); }
  return pending.then(
    async (h) => {
      if (!h || h.kind !== 'file') return plain();
      const handle = h as FileSystemFileHandle;
      if (file) return { file, handle };
      try { return { file: await handle.getFile(), handle }; } catch { return null; }
    },
    () => plain(),
  );
}
