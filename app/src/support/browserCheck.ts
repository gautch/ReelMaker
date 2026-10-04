const REQUIRED = ['VideoEncoder', 'AudioEncoder', 'OffscreenCanvas', 'showDirectoryPicker', 'AudioContext'] as const;

export function checkBrowserSupport(env: unknown): { ok: true } | { ok: false; missing: string[] } {
  const e = env as Record<string, unknown>;
  const missing = REQUIRED.filter((k) => typeof e[k] === 'undefined');
  return missing.length === 0 ? { ok: true } : { ok: false, missing: [...missing] };
}
