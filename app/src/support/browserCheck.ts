const REQUIRED = ['VideoEncoder', 'AudioEncoder', 'OffscreenCanvas', 'showDirectoryPicker', 'AudioContext'] as const;

export function checkBrowserSupport(env: unknown): { ok: true } | { ok: false; missing: string[] } {
  const e = env as Record<string, unknown>;
  const missing = REQUIRED.filter((k) => typeof e[k] === 'undefined');
  return missing.length === 0 ? { ok: true } : { ok: false, missing: [...missing] };
}

/** Opera has every API above but refuses the export folder picker, so only its name gives it away. */
export function exportWarning(userAgent: string): string | null {
  return /\bOPR\//.test(userAgent) ? 'Export does not work in Opera. Use Chrome or Edge on a desktop or laptop.' : null;
}
