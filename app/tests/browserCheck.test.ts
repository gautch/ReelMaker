import { describe, it, expect } from 'vitest';
import { checkBrowserSupport, exportWarning } from '../src/support/browserCheck';

describe('checkBrowserSupport', () => {
  it('passes when every required API exists', () => {
    const env = { VideoEncoder: class {}, AudioEncoder: class {}, OffscreenCanvas: class {}, showDirectoryPicker: () => {}, AudioContext: class {} };
    expect(checkBrowserSupport(env)).toEqual({ ok: true });
  });
  it('lists every missing API', () => {
    const r = checkBrowserSupport({ OffscreenCanvas: class {}, AudioContext: class {} });
    expect(r).toEqual({ ok: false, missing: ['VideoEncoder', 'AudioEncoder', 'showDirectoryPicker'] });
  });
});

describe('exportWarning', () => {
  const base = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Safari/537.36';
  it('warns in Opera', () => {
    expect(exportWarning(`${base} OPR/115.0.0.0`)).toBe('Export does not work in Opera. Use Chrome or Edge on a desktop or laptop.');
  });
  it('says nothing in Chrome, Edge or an unknown browser', () => {
    for (const ua of [base, `${base} Edg/130.0.0.0`, '']) expect(exportWarning(ua)).toBeNull();
  });
});
