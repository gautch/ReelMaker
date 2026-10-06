import type { KV } from './kv';

export interface DraftPayload { savedAt: number; name: string; file: unknown }

const PREFIX = 'draft:';
const MAX_AGE_MS = 14 * 24 * 60 * 60 * 1000;
const MAX_DRAFTS = 10;

export function createDraftStore(kv: KV, tabId: string, opts: { delayMs?: number; now?: () => number } = {}) {
  const delayMs = opts.delayMs ?? 2000;
  const now = opts.now ?? Date.now;
  const myKey = `${PREFIX}${tabId}`;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let pending: (() => DraftPayload | null) | null = null;

  const cancel = () => {
    if (timer !== null) { clearTimeout(timer); timer = null; }
    pending = null;
  };

  async function write(): Promise<void> {
    const build = pending;
    cancel();
    if (!build) return;
    try {
      const payload = build();
      if (payload) await kv.set(myKey, payload);
    } catch { /* best effort */ }
  }

  return {
    /** `build` runs when the timer fires; returning null skips that write. */
    schedule(build: () => DraftPayload | null): void {
      pending = build;
      if (timer !== null) clearTimeout(timer);
      timer = setTimeout(() => { timer = null; void write(); }, delayMs);
    },
    flush(): Promise<void> { return write(); },
    /** The newest valid draft. Also deletes (best effort) drafts older than 14 days and all but the newest 10. */
    async latest(): Promise<DraftPayload | null> {
      try {
        const found: { key: string; payload: DraftPayload }[] = [];
        for (const k of await kv.keys()) {
          if (!k.startsWith(PREFIX)) continue;
          try {
            const v = await kv.get(k) as DraftPayload | undefined;
            if (v && typeof v === 'object' && typeof v.savedAt === 'number' && Number.isFinite(v.savedAt)) found.push({ key: k, payload: v });
          } catch { /* skip this key */ }
        }
        found.sort((x, y) => y.payload.savedAt - x.payload.savedAt);
        const cutoff = now() - MAX_AGE_MS;
        const keep = found.filter((f) => f.payload.savedAt >= cutoff).slice(0, MAX_DRAFTS);
        for (const f of found) {
          if (keep.includes(f)) continue;
          try { await kv.delete(f.key); } catch { /* best effort */ }
        }
        return keep[0]?.payload ?? null;
      } catch {
        return null;
      }
    },
    async clearMine(): Promise<void> {
      cancel();
      try { await kv.delete(myKey); } catch { /* best effort */ }
    },
    /** True when a draft with this payload's timestamp is still stored (in any tab's key). */
    async has(payload: DraftPayload): Promise<boolean> {
      try {
        for (const k of await kv.keys()) {
          if (!k.startsWith(PREFIX)) continue;
          const v = await kv.get(k) as DraftPayload | undefined;
          if (v && v.savedAt === payload.savedAt) return true;
        }
      } catch { /* treat as gone */ }
      return false;
    },
    /** Deletes the stored drafts with this payload's timestamp (a restored draft now lives in this tab). */
    async forget(payload: DraftPayload): Promise<void> {
      try {
        for (const k of await kv.keys()) {
          if (!k.startsWith(PREFIX) || k === myKey) continue;
          const v = await kv.get(k) as DraftPayload | undefined;
          if (v && v.savedAt === payload.savedAt) await kv.delete(k);
        }
      } catch { /* best effort */ }
    },
    async discardAll(): Promise<void> {
      cancel();
      try {
        for (const k of await kv.keys()) if (k.startsWith(PREFIX)) await kv.delete(k);
      } catch { /* best effort */ }
    },
  };
}
