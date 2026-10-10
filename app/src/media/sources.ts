import type { BackgroundLayer } from '../renderer/renderFrame';
import { loopLayers, type LoopLayer } from './loop';
import type { MediaItem } from './mediaTypes';
import { safeFrameIndex, validSourceGrid } from './sourceFps';
import type { ExportDecodeSession } from './exportDecode';

const LOOP_FADE = 0.5;

const previewBitmaps = new Map<string, ImageBitmap>();
const exportBitmaps = new Map<string, ImageBitmap>();
const pending = new Set<string>();
const videoSources = new Map<string, VideoSource>();
const failedImages = new Set<string>();
const released = new Set<string>();

function seekOnce(el: HTMLVideoElement, t: number, timeoutMs: number): Promise<void> {
  return new Promise((resolve, reject) => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const cleanup = () => {
      el.removeEventListener('seeked', onSeeked);
      el.removeEventListener('error', onError);
      if (timer !== undefined) clearTimeout(timer);
    };
    const onSeeked = () => {
      if (Math.abs(el.currentTime - t) < 0.1) { cleanup(); resolve(); }
    };
    const onError = () => { cleanup(); reject(new Error('Video seek failed')); };
    el.addEventListener('seeked', onSeeked);
    el.addEventListener('error', onError);
    timer = setTimeout(onError, timeoutMs);
    el.currentTime = t;
  });
}

/** Seeks and waits for the picture. A seek that times out is retried once before the render fails. */
export async function seekTo(el: HTMLVideoElement, t: number, timeoutMs = 5000): Promise<void> {
  if (Math.abs(el.currentTime - t) < 0.001 && el.readyState >= 2) return;
  try {
    await seekOnce(el, t, timeoutMs);
  } catch {
    await seekOnce(el, t, timeoutMs);
  }
}

/** Elements that have presented a frame since they were (re)loaded; see firstPresented. */
const primed = new WeakSet<HTMLVideoElement>();
/** How long to wait for the first presented frame (requestVideoFrameCallback does not fire in a hidden tab). */
export const FIRST_FRAME_WAIT_MS = 100;

/**
 * Waits once per element for its first presented frame: on a freshly loaded element 'seeked' can fire before the
 * frame is presented, and a drawImage then draws nothing. Without requestVideoFrameCallback there is no wait.
 */
async function firstPresented(el: HTMLVideoElement): Promise<void> {
  if (primed.has(el)) return;
  if (typeof el.requestVideoFrameCallback === 'function') {
    await new Promise<void>((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const id = el.requestVideoFrameCallback(() => { if (timer !== undefined) clearTimeout(timer); resolve(); });
      timer = setTimeout(() => { el.cancelVideoFrameCallback?.(id); resolve(); }, FIRST_FRAME_WAIT_MS);
    });
  }
  primed.add(el);
}

/** Maps layer time to media time, honouring the in point and staying just inside the out point. */
export function mediaTimeFor(item: { inPoint: number; outPoint: number }, layerTime: number): number {
  return Math.min(item.outPoint - 0.001, item.inPoint + layerTime);
}

/**
 * The source frame certainly shown at `mediaTime`, or null when the item has no trusted frame grid or the time is
 * too close to a predicted frame boundary (then the export must seek). See media/sourceFps.ts for the safety model.
 */
function sourceFrameIndex(item: MediaItem, mediaTime: number): number | null {
  const grid = validSourceGrid(item.sourceFps, item.sourcePhase);
  return grid ? safeFrameIndex(mediaTime, grid) : null;
}

/** Two elements per video (the loop crossfade needs both). Exported for tests, which pass fake elements. */
export class VideoSource {
  readonly elements: [HTMLVideoElement, HTMLVideoElement];
  /** Per slot: the source frame the export's last completed seek certainly shows, null when unknown or the element moved since. */
  private lastIdx: [number | null, number | null] = [null, null];
  constructor(public item: MediaItem, makeElement?: () => HTMLVideoElement) {
    const make = makeElement ?? (() => {
      const v = document.createElement('video');
      v.src = item.url; v.muted = true; v.playsInline = true; v.preload = 'auto';
      return v;
    });
    this.elements = [make(), make()];
  }
  /** Forgets which frame each element shows, so the next export frame seeks. Call whenever anything else moves an element. */
  forgetFrames() { this.lastIdx = [null, null]; }
  /** Takes the store's latest copy of the item; a different file or frame rate forgets the remembered frames. */
  setItem(item: MediaItem) {
    if (item.file !== this.item.file || item.sourceFps !== this.item.sourceFps || item.sourcePhase !== this.item.sourcePhase) this.forgetFrames();
    this.item = item;
  }
  private mediaTime(l: LoopLayer) {
    return mediaTimeFor(this.item, l.time);
  }
  syncPreview(layers: LoopLayer[], playing: boolean) {
    this.forgetFrames();
    const used = new Set(layers.map((l) => l.slot));
    this.elements.forEach((el, slot) => { if (!used.has(slot as 0 | 1) && !el.paused) el.pause(); });
    for (const l of layers) {
      const el = this.elements[l.slot];
      const want = this.mediaTime(l);
      if (playing) {
        if (Math.abs(el.currentTime - want) > 0.3) el.currentTime = want;
        if (el.paused) void el.play().catch(() => undefined);
      } else {
        if (!el.paused) el.pause();
        // Paused (and reversed) stretches seek every frame; restarting a seek in flight would stall the picture.
        if (!el.seeking && Math.abs(el.currentTime - want) > 0.03) el.currentTime = want;
      }
    }
  }
  /**
   * Seeks each layer's element to its media time. The seek is skipped only when the item has a trusted frame grid,
   * the new time lies safely inside the same source frame as the element's last completed export seek (both at
   * least GRID_TOL_S from the predicted boundaries, so no boundary lies between them), the element still sits at a
   * time inside that frame, and it is not seeking and has its picture (readyState >= 2). A frame is recorded only
   * when the element's currentTime ended within 1 ms of the target and inside that frame, so the loose 'seeked'
   * acceptance of seekTo cannot leave a wrong frame remembered. Unknown grid: every frame seeks, as before.
   * The first seek of each loaded element also waits for its first presented frame (firstPresented).
   */
  async frameAt(layers: LoopLayer[]): Promise<void> {
    this.elements.forEach((el) => el.pause());
    for (const l of layers) {
      const el = this.elements[l.slot];
      const t = this.mediaTime(l);
      const idx = sourceFrameIndex(this.item, t);
      if (idx !== null && idx === this.lastIdx[l.slot] && !el.seeking && el.readyState >= 2 && sourceFrameIndex(this.item, el.currentTime) === idx) continue;
      this.lastIdx[l.slot] = null; // unknown until the seek lands (a failed seek must not leave a stale index)
      await seekTo(el, t);
      await firstPresented(el);
      if (idx !== null && Math.abs(el.currentTime - t) < 0.001 && sourceFrameIndex(this.item, el.currentTime) === idx) this.lastIdx[l.slot] = idx;
    }
  }
  dispose() {
    this.forgetFrames();
    this.elements.forEach((el) => { primed.delete(el); el.pause(); el.removeAttribute('src'); el.load(); });
  }
}

function videoSource(item: MediaItem): VideoSource {
  let s = videoSources.get(item.id);
  if (!s) { s = new VideoSource(item); videoSources.set(item.id, s); } else s.setItem(item);
  return s;
}

/** Images get a lighter preview bitmap (long edge 1920). Videos play from the original file; see the spec's open items. */
export function preloadImage(item: MediaItem): void {
  if (item.kind !== 'image' || previewBitmaps.has(item.id) || pending.has(item.id) || failedImages.has(item.id)) return;
  pending.add(item.id);
  const scale = Math.min(1, 1920 / Math.max(item.width, item.height));
  createImageBitmap(item.file, { resizeWidth: Math.round(item.width * scale), resizeHeight: Math.round(item.height * scale), resizeQuality: 'high' })
    .then((bm) => {
      if (released.has(item.id)) bm.close();
      else previewBitmaps.set(item.id, bm);
    })
    .catch(() => { failedImages.add(item.id); })
    .finally(() => pending.delete(item.id));
}

/** Pauses the elements of every video source except `activeId`, so only the on-screen clip decodes. */
export function pauseOthers(activeId: string | null): void {
  for (const [id, s] of videoSources) {
    if (id === activeId) continue;
    for (const el of s.elements) if (!el.paused) el.pause();
  }
}

/** Pre-seeks the element the loop would use at `layerTime` so a coming cut finds it ready. Images are just preloaded. */
export function prefetchBackground(item: MediaItem, layerTime: number): void {
  if (item.kind === 'image') { preloadImage(item); return; }
  const src = videoSource(item);
  const layer = loopLayers(layerTime, item.outPoint - item.inPoint, LOOP_FADE)[0];
  const el = src.elements[layer.slot];
  const want = mediaTimeFor(item, layer.time);
  src.forgetFrames();
  if (el.paused && Math.abs(el.currentTime - want) > 0.05) el.currentTime = want;
}

const HOLD_MAX_MS = 500;
let lastShown: { id: string | null; layers: BackgroundLayer[] } = { id: null, layers: [] };
let holdId: string | null = null;
let holdSince = 0;

function shown(id: string | null, layers: BackgroundLayer[]): BackgroundLayer[] {
  lastShown = { id, layers };
  holdId = null;
  return layers;
}

/** Forgets the last shown frame and any hold in progress (called when an export ends). */
export function resetPreviewHold(): void {
  lastShown = { id: null, layers: [] };
  holdId = null;
}

export function previewLayers(item: MediaItem | null, layerTime: number, playing: boolean): BackgroundLayer[] {
  if (!item || item.kind === 'image') pauseOthers(null);
  if (!item) return shown(null, []);
  if (item.kind === 'image') {
    if (failedImages.has(item.id)) return shown(item.id, []);
    const bm = previewBitmaps.get(item.id);
    if (!bm) { preloadImage(item); return shown(item.id, []); }
    return shown(item.id, [{ source: bm, width: bm.width, height: bm.height, alpha: 1 }]);
  }
  pauseOthers(item.id);
  const src = videoSource(item);
  const layers = loopLayers(layerTime, item.outPoint - item.inPoint, LOOP_FADE);
  src.syncPreview(layers, playing);
  const out = layers.map((l) => ({ source: src.elements[l.slot], width: item.width, height: item.height, alpha: l.alpha }));
  // Right after a switch, hold the previous item's frame (never longer than HOLD_MAX_MS) instead of flashing black.
  const ready = layers.every((l) => src.elements[l.slot].readyState >= 2);
  if (!ready && lastShown.id !== item.id && lastShown.layers.length > 0) {
    const now = performance.now();
    if (holdId === null) holdSince = now; // only a new run starts the clock, so chained holds stay within the cap
    holdId = item.id;
    if (now - holdSince < HOLD_MAX_MS) return lastShown.layers;
  }
  return shown(item.id, out);
}

export async function exportLayers(item: MediaItem | null, layerTime: number, session: ExportDecodeSession | null = null): Promise<BackgroundLayer[]> {
  if (!item) return [];
  if (item.kind === 'image') {
    let bm = exportBitmaps.get(item.id);
    if (!bm) {
      // Decoded so the short edge covers the largest output canvas (1920) without keeping a full-size photo in memory.
      const scale = Math.min(1, 1920 / Math.min(item.width, item.height));
      bm = await createImageBitmap(item.file, { resizeWidth: Math.round(item.width * scale), resizeHeight: Math.round(item.height * scale), resizeQuality: 'high' });
      if (released.has(item.id)) { bm.close(); throw new Error('Media was removed during export'); }
      exportBitmaps.set(item.id, bm);
    }
    return [{ source: bm, width: bm.width, height: bm.height, alpha: 1 }];
  }
  const layers = loopLayers(layerTime, item.outPoint - item.inPoint, LOOP_FADE);
  if (session) {
    // The fast path answers the same question (the picture for these loop layers); null means this clip seeks.
    const fast = await session.layers(item, layers);
    if (fast) return fast;
  }
  const src = videoSource(item);
  await src.frameAt(layers);
  return layers.map((l) => ({ source: src.elements[l.slot], width: item.width, height: item.height, alpha: l.alpha }));
}

/** Closes every bitmap decoded for export. */
export function clearExportCache(): void {
  for (const bm of exportBitmaps.values()) bm.close();
  exportBitmaps.clear();
}

export function hasImageFailed(id: string): boolean { return failedImages.has(id); }

/** Lets an id that was released earlier be used again (an opened project brings its saved ids back). */
export function retainMedia(id: string): void {
  released.delete(id);
}

export function releaseMedia(id: string): void {
  released.add(id); failedImages.delete(id); pending.delete(id);
  if (lastShown.id === id) { lastShown = { id: null, layers: [] }; holdId = null; }
  previewBitmaps.get(id)?.close(); previewBitmaps.delete(id);
  exportBitmaps.get(id)?.close(); exportBitmaps.delete(id);
  videoSources.get(id)?.dispose(); videoSources.delete(id);
}
