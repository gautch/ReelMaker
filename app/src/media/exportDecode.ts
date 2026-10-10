import type { BackgroundLayer } from '../renderer/renderFrame';
import type { DecodedVideo } from './decodedVideo';
import { formatDecodeReport, SEEK_SELECTED, type ClipDecode } from './fastDecode';
import type { LoopLayer } from './loop';
import type { MediaItem } from './mediaTypes';

export type VideoDecodeMode = 'auto' | 'seek';
/** Clips that keep live decoders at once; older ones are released and restart at a keyframe when used again. */
export const MAX_LIVE_VIDEOS = 2;

/** Prepares a clip for the fast path, or says why it cannot use it. The browser version is in decodeEnv.ts. */
export interface DecodeEnv { prepare(item: MediaItem): Promise<DecodedVideo | { reason: string }> }

interface Entry { clip: ClipDecode; video: DecodedVideo | null; used: number }

const messageOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/**
 * One per export. Picks the frame source per video clip on first use (fast when it qualifies, else the seek path
 * with a reason), switches a clip to the seek path for good when its decoder fails, and closes everything at the end.
 */
export class ExportDecodeSession {
  private readonly entries = new Map<string, Entry>();
  private tick = 0;
  private closed = false;

  constructor(private readonly mode: VideoDecodeMode, private readonly env: DecodeEnv, private readonly onChange?: (clips: ClipDecode[]) => void) {}

  report(): ClipDecode[] {
    return [...this.entries.values()].map((e) => ({ ...e.clip }));
  }

  reportLine(): string | null {
    return formatDecodeReport(this.report());
  }

  /** The layers for one export frame from decoded frames, or null when this clip uses the seek path. */
  async layers(item: MediaItem, layers: readonly LoopLayer[]): Promise<BackgroundLayer[] | null> {
    if (this.closed || item.kind !== 'video') return null;
    let e = this.entries.get(item.id);
    if (!e) {
      e = { clip: { id: item.id, name: item.name, fast: false, reason: null }, video: null, used: 0 };
      this.entries.set(item.id, e);
      if (this.mode === 'seek') e.clip.reason = SEEK_SELECTED;
      else {
        try {
          const r = await this.env.prepare(item);
          if ('reason' in r) e.clip.reason = r.reason;
          else { e.video = r; e.clip.fast = true; }
        } catch (err) {
          e.clip.reason = `cannot prepare (${messageOf(err)})`;
        }
      }
      this.changed();
    }
    const video = e.video;
    if (!video || this.closed) return null;
    e.used = ++this.tick;
    this.trimLive(item.id);
    try {
      const frames = await video.frames(layers);
      // drawImage measures a VideoFrame in its display size, so the cover/crop maths use the frame's own size (it can
      // differ from the item size, e.g. by rounding of a non-square pixel aspect); the item size is the fallback.
      return layers.map((l, k) => {
        const f = frames[k];
        return { source: f as unknown as VideoFrame, width: f.displayWidth || item.width, height: f.displayHeight || item.height, alpha: l.alpha };
      });
    } catch (err) {
      video.release();
      e.video = null;
      if (this.closed) return null;
      e.clip.fast = false;
      e.clip.reason = `decoder failed (${messageOf(err)})`;
      this.changed();
      return null;
    }
  }

  close(): void {
    this.closed = true;
    for (const e of this.entries.values()) e.video?.release();
  }

  private changed(): void {
    this.onChange?.(this.report());
  }

  private trimLive(activeId: string): void {
    const live = [...this.entries.entries()].filter(([id, e]) => id !== activeId && e.video?.live).sort((a, b) => a[1].used - b[1].used);
    while (live.length > MAX_LIVE_VIDEOS - 1) live.shift()![1].video!.release();
  }
}

/** The page URL switch: '?decode=seek' makes the app export with the seek path (for timing both paths). */
export function videoDecodeFromSearch(search: string): VideoDecodeMode {
  return new URLSearchParams(search).get('decode') === 'seek' ? 'seek' : 'auto';
}
