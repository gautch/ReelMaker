export interface KV {
  get(key: string): Promise<unknown>;
  set(key: string, value: unknown): Promise<void>;
  delete(key: string): Promise<void>;
  keys(): Promise<string[]>;
}

export function memoryKV(): KV {
  const m = new Map<string, unknown>();
  return {
    get: async (k) => m.get(k),
    set: async (k, v) => { m.set(k, v); },
    delete: async (k) => { m.delete(k); },
    keys: async () => [...m.keys()],
  };
}

const STORE = 'kv';
class TxStartError extends Error {
  constructor(readonly cause: unknown) { super('indexedDB transaction could not start'); }
}

/** IndexedDB-backed KV. The database is opened lazily on first use, never at import time. Every method rejects on failure. */
export function idbKV(dbName = 'reelmaker-mvt'): KV {
  let dbp: Promise<IDBDatabase> | null = null;
  const open = (): Promise<IDBDatabase> => {
    if (!dbp) {
      dbp = new Promise<IDBDatabase>((resolve, reject) => {
        try {
          const req = indexedDB.open(dbName, 1);
          req.onupgradeneeded = () => {
            if (!req.result.objectStoreNames.contains(STORE)) req.result.createObjectStore(STORE);
          };
          req.onsuccess = () => {
            const db = req.result;
            db.onversionchange = () => { db.close(); dbp = null; };
            db.onclose = () => { dbp = null; };
            resolve(db);
          };
          req.onerror = () => reject(req.error ?? new Error('indexedDB open failed'));
          // onblocked is ignored: onsuccess or onerror settles the open once the other connection lets go.
        } catch (e) {
          reject(e);
        }
      });
      dbp.catch(() => { dbp = null; });
    }
    return dbp;
  };
  const attempt = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    const db = await open();
    return new Promise<T>((resolve, reject) => {
      let tx: IDBTransaction;
      try {
        tx = db.transaction(STORE, mode);
      } catch (e) {
        reject(new TxStartError(e));
        return;
      }
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => resolve(req.result);
      tx.onerror = () => reject(tx.error ?? req.error ?? new Error('indexedDB transaction failed'));
      tx.onabort = () => reject(tx.error ?? new Error('indexedDB transaction aborted'));
    });
  };
  // A closed connection makes db.transaction throw: forget it and retry once on a fresh one.
  const run = async <T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> => {
    try {
      return await attempt(mode, fn);
    } catch (e) {
      if (!(e instanceof TxStartError)) throw e;
      dbp = null;
      return attempt(mode, fn);
    }
  };
  return {
    get: (k) => run<unknown>('readonly', (s) => s.get(k)),
    set: async (k, v) => { await run('readwrite', (s) => s.put(v, k)); },
    delete: async (k) => { await run('readwrite', (s) => s.delete(k)); },
    keys: async () => (await run<IDBValidKey[]>('readonly', (s) => s.getAllKeys())).map(String),
  };
}
