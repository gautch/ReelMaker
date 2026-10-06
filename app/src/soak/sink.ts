// A directory stand-in for exportProject that counts what the muxer writes. Without a backing directory the data is
// discarded (unit tests). With one (the Origin Private File System on the soak page) every call is forwarded so the
// real FileSystemWritableFileStream path, including disk writes, is exercised; the returned writable is a Proxy over
// the real stream so mp4-muxer's `instanceof FileSystemWritableFileStream` check still passes.

export interface WritableLike { write(chunk: unknown): Promise<void>; close(): Promise<void>; abort(reason?: unknown): Promise<void> }
export interface FileHandleLike { createWritable(): Promise<WritableLike> }
export interface DirLike {
  getFileHandle(name: string, opts?: { create?: boolean }): Promise<FileHandleLike>;
  removeEntry(name: string): Promise<void>;
}

export interface CountingDir {
  dir: DirLike;
  /** Output size: the furthest (position + length) written. */
  bytes(): number;
  /** Every byte passed to write(), patches included. */
  written(): number;
  /** Names currently present. */
  files: string[];
}

function notFound(name: string): Error {
  const e = new Error(`A requested file or directory could not be found: ${name}`);
  e.name = 'NotFoundError';
  return e;
}

function lengthOf(data: unknown): number {
  if (data && typeof data === 'object') {
    const d = data as { byteLength?: unknown; size?: unknown };
    if (typeof d.byteLength === 'number') return d.byteLength;
    if (typeof d.size === 'number') return d.size;
  }
  return 0;
}

export function createCountingDir(backing?: DirLike): CountingDir {
  const files: string[] = [];
  let end = 0;
  let sum = 0;
  let cursor = 0;

  const count = (chunk: unknown) => {
    const c = chunk as { type?: unknown; data?: unknown; position?: unknown } | null;
    let len: number, at: number;
    if (c && typeof c === 'object' && c.type === 'write' && 'data' in c) {
      len = lengthOf(c.data);
      at = typeof c.position === 'number' ? c.position : cursor;
    } else if (c && typeof c === 'object' && c.type === 'seek' && typeof c.position === 'number') {
      cursor = c.position;
      return;
    } else {
      len = lengthOf(chunk);
      at = cursor;
    }
    sum += len;
    cursor = at + len;
    if (cursor > end) end = cursor;
  };

  const fake: WritableLike = {
    async write(chunk) { count(chunk); },
    async close() { /* nothing to flush */ },
    async abort() { /* the count stays */ },
  };

  const wrap = (inner: WritableLike): WritableLike => {
    const write = (chunk: unknown) => { count(chunk); return inner.write(chunk); };
    return new Proxy(inner, {
      get(target, prop) {
        if (prop === 'write') return write;
        const v = Reflect.get(target, prop, target);
        return typeof v === 'function' ? (v as (...a: unknown[]) => unknown).bind(target) : v;
      },
    });
  };

  const handle = (name: string, real: FileHandleLike | null): FileHandleLike => ({
    async createWritable() {
      cursor = 0;
      if (!files.includes(name)) files.push(name);
      return real ? wrap(await real.createWritable()) : fake;
    },
  });

  const dir: DirLike = {
    async getFileHandle(name, opts) {
      if (backing) {
        const real = await backing.getFileHandle(name, opts);
        if (!files.includes(name)) files.push(name);
        return handle(name, real);
      }
      if (!files.includes(name)) {
        if (!opts?.create) throw notFound(name);
        files.push(name);
      }
      return handle(name, null);
    },
    async removeEntry(name) {
      const i = files.indexOf(name);
      if (backing) await backing.removeEntry(name);
      else if (i < 0) throw notFound(name);
      if (i >= 0) files.splice(i, 1);
    },
  };

  return { dir, bytes: () => end, written: () => sum, files };
}
