import { describe, it, expect, vi } from 'vitest';

describe('Transport.unload', () => {
  it('forgets the track: time is 0 and play does nothing', async () => {
    vi.stubGlobal('AudioContext', class { currentTime = 0; resume = vi.fn(async () => {}); });
    const { Transport } = await import('../src/audio/transport');
    const t = new Transport();
    t.load({ duration: 10 } as AudioBuffer);
    t.seek(3);
    expect(t.time()).toBe(3);
    t.unload();
    expect(t.time()).toBe(0);
    await t.play();
    expect(t.isPlaying).toBe(false);
    vi.unstubAllGlobals();
  });
});
