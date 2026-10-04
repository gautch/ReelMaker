import { PlaybackClock } from './clock';

export class Transport {
  readonly ctx = new AudioContext();
  private clock: PlaybackClock | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private rangeStart = 0;
  private rangeEnd = Infinity;

  load(buffer: AudioBuffer) {
    this.stopSource();
    this.buffer = buffer;
    this.clock = new PlaybackClock(() => this.ctx.currentTime, buffer.duration);
    this.rangeStart = 0; this.rangeEnd = buffer.duration;
  }
  get isPlaying() { return this.clock?.isPlaying ?? false; }
  time(): number { return this.clock?.time() ?? 0; }
  setRange(start: number, end: number) { this.rangeStart = start; this.rangeEnd = end; }

  async play() {
    if (!this.clock || !this.buffer || this.clock.isPlaying) return;
    await this.ctx.resume();
    const t = this.clock.time();
    if (t < this.rangeStart || t >= this.rangeEnd - 0.05) this.clock.seek(this.rangeStart);
    this.clock.play();
    this.startSource(this.clock.time());
  }
  pause() { if (!this.clock) return; this.clock.pause(); this.stopSource(); }
  seek(t: number) {
    if (!this.clock) return;
    const was = this.clock.isPlaying;
    this.clock.seek(t);
    if (was) { this.stopSource(); this.startSource(this.clock.time()); }
  }
  /** Call every animation frame; loops back to the range start when the range ends. */
  tick(): number {
    if (this.clock?.isPlaying && this.clock.time() >= this.rangeEnd) this.seek(this.rangeStart);
    return this.time();
  }

  private startSource(offset: number) {
    if (!this.buffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.connect(this.ctx.destination);
    s.start(0, offset);
    this.source = s;
  }
  private stopSource() {
    if (this.source) { try { this.source.stop(); } catch { /* already stopped */ } this.source.disconnect(); this.source = null; }
  }
}

export const transport = new Transport();
