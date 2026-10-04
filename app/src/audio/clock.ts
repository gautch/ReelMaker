export class PlaybackClock {
  private playing = false;
  private anchorMedia = 0;
  private anchorWall = 0;
  constructor(private now: () => number, private duration: number) {}
  get isPlaying() { return this.playing; }
  time(): number {
    if (!this.playing) return this.anchorMedia;
    return Math.min(this.duration, this.anchorMedia + (this.now() - this.anchorWall));
  }
  play() { if (this.playing) return; this.anchorWall = this.now(); this.playing = true; }
  pause() { if (!this.playing) return; this.anchorMedia = this.time(); this.playing = false; }
  seek(t: number) { this.anchorMedia = Math.min(this.duration, Math.max(0, t)); this.anchorWall = this.now(); }
}
