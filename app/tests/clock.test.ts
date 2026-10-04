import { describe, it, expect } from 'vitest';
import { PlaybackClock } from '../src/audio/clock';

describe('PlaybackClock', () => {
  it('advances only while playing', () => {
    let now = 100;
    const c = new PlaybackClock(() => now, 10);
    expect(c.time()).toBe(0);
    c.play(); now = 103;
    expect(c.time()).toBe(3);
    c.pause(); now = 120;
    expect(c.time()).toBe(3);
  });
  it('seeks while playing and clamps to the duration', () => {
    let now = 0;
    const c = new PlaybackClock(() => now, 10);
    c.play(); c.seek(8); now = 5;
    expect(c.time()).toBe(10);
    c.seek(-4);
    expect(c.time()).toBe(0);
  });
});
