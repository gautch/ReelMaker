import type { KV } from './kv';

export function handleKey(name: string, size: number): string {
  return `h:${name.normalize('NFC').toLowerCase()}|${size}`;
}

export function createHandleStore(kv: KV) {
  return {
    async put(name: string, size: number, handle: unknown): Promise<void> {
      try { await kv.set(handleKey(name, size), handle); } catch { /* storage is best effort */ }
    },
    async get(name: string, size: number): Promise<unknown | null> {
      try {
        const v = await kv.get(handleKey(name, size));
        return v === undefined ? null : v;
      } catch {
        return null;
      }
    },
  };
}

interface FsHandleLike {
  queryPermission?: (d: { mode: 'read' }) => Promise<string>;
  requestPermission?: (d: { mode: 'read' }) => Promise<string>;
  getFile?: () => Promise<File>;
}

export async function readWithPermission(handle: unknown): Promise<File | null> {
  try {
    if (!handle || typeof handle !== 'object') return null;
    const h = handle as FsHandleLike;
    if (typeof h.queryPermission !== 'function' || typeof h.getFile !== 'function') return null;
    let state = await h.queryPermission({ mode: 'read' });
    if (state === 'prompt' && typeof h.requestPermission === 'function') {
      state = await h.requestPermission({ mode: 'read' });
    }
    if (state !== 'granted') return null;
    return (await h.getFile()) ?? null;
  } catch {
    return null;
  }
}
