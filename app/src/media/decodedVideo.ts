import { windowLimits } from './decodePlan';
import { frameIndexAt, type Mp4Index } from './fastDecode';
import { SlotDecoder, type DecodeDeps, type FrameLike, type SlotOptions } from './frameCache';
import type { LoopLayer } from './loop';
import type { MediaItem } from './mediaTypes';
import { mediaTimeFor } from './sources';

/** One clip on the fast path: a SlotDecoder per loop slot (the crossfade needs two positions at once), created on demand. */
export class DecodedVideo {
  private slots: [SlotDecoder | null, SlotDecoder | null] = [null, null];
  constructor(
    readonly item: MediaItem,
    readonly index: Mp4Index,
    private readonly config: VideoDecoderConfig,
    private readonly makeDeps: () => DecodeDeps,
    private readonly opts: SlotOptions = {},
  ) {}

  /**
   * The source frame each layer shows: the same media time as the seek path (mediaTimeFor), then the true frame by
   * presentation time (frameIndexAt). Next to a keyframe the seek path may show the keyframe one frame early (Chrome
   * rounds seek times to the track timescale); the true frame is the intended picture.
   */
  targets(layers: readonly LoopLayer[]): number[] {
    return layers.map((l) => frameIndexAt(this.index.samples, mediaTimeFor(this.item, l.time)));
  }

  async frames(layers: readonly LoopLayer[]): Promise<FrameLike[]> {
    const targets = this.targets(layers);
    // A finished crossfade leaves one slot idle until the next one: release its window now (the next crossfade
    // starts it fresh at the loop start, a keyframe).
    for (const k of [0, 1] as const) {
      if (this.slots[k] && !layers.some((l) => l.slot === k)) {
        this.slots[k]!.close();
        this.slots[k] = null;
      }
    }
    const out: FrameLike[] = [];
    for (let k = 0; k < layers.length; k++) out.push(await this.slot(layers[k].slot).frame(targets[k]));
    return out;
  }

  /** Closes both decoders and every held frame; the next request starts fresh (one keyframe decode). */
  release(): void {
    for (const s of this.slots) s?.close();
    this.slots = [null, null];
  }

  get live(): boolean { return this.slots.some((s) => s !== null); }

  private slot(slot: 0 | 1): SlotDecoder {
    let s = this.slots[slot];
    if (!s) {
      s = new SlotDecoder(this.index, this.config, windowLimits(this.index.codedWidth, this.index.codedHeight), this.makeDeps(), this.opts);
      this.slots[slot] = s;
    }
    return s;
  }
}
