export interface WakeLockHandle { readonly held: boolean; release(): Promise<void> }
interface Sentinel { release(): Promise<void>; addEventListener?(t: 'release', fn: () => void): void }
export interface WakeDeps {
  nav?: { wakeLock?: { request(type: 'screen'): Promise<Sentinel> } };
  doc?: { visibilityState: string; addEventListener(t: 'visibilitychange', fn: () => void): void; removeEventListener(t: 'visibilitychange', fn: () => void): void };
}

// Flipped to true only if the soak test shows a hidden tab is still much slower.
export const WARN_WHEN_HIDDEN = false;

export function shouldWarnKeepAwake(durationSec: number, held: boolean): boolean {
  return durationSec > 90 && !held;
}

export async function acquireWakeLock(deps?: WakeDeps): Promise<WakeLockHandle> {
  const nav = deps ? deps.nav : (typeof navigator !== 'undefined' ? navigator : undefined);
  const doc = deps ? deps.doc : (typeof document !== 'undefined' ? document : undefined);
  let sentinel: Sentinel | null = null;
  let released = false;
  let pending = false;
  let again = false; // a visible event arrived while a request was in flight

  const request = async () => {
    const api = nav?.wakeLock;
    if (!api) return;
    if (pending) return;
    pending = true;
    try {
      const s = await api.request('screen');
      if (released) { try { await s.release(); } catch { /* ignore */ } return; }
      sentinel = s;
      s.addEventListener?.('release', () => { if (sentinel === s) sentinel = null; });
    } catch {
      sentinel = null; // refused or unsupported: carry on without a lock
    } finally {
      pending = false;
    }
    if (again) {
      again = false;
      if (!released && !sentinel && doc?.visibilityState === 'visible') await request();
    }
  };

  const onVisibility = () => {
    if (released || doc?.visibilityState !== 'visible' || sentinel) return;
    if (pending) { again = true; return; }
    void request();
  };

  await request();
  doc?.addEventListener('visibilitychange', onVisibility);

  return {
    get held() { return sentinel !== null; },
    async release() {
      released = true;
      doc?.removeEventListener('visibilitychange', onVisibility);
      const s = sentinel;
      sentinel = null;
      if (s) { try { await s.release(); } catch { /* ignore */ } }
    },
  };
}
