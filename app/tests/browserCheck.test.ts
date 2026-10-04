import { describe, it, expect } from 'vitest';
import { checkBrowserSupport } from '../src/support/browserCheck';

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
