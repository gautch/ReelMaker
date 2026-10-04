import type { BackgroundLayer } from '../renderer/renderFrame';
import { loopLayers, type LoopLayer } from './loop';
import type { MediaItem } from './mediaTypes';

const LOOP_FADE = 0.5;

const previewBitmaps = new Map<string, ImageBitmap>();
const exportBitmaps = new Map<string, ImageBitmap>();
const pending = new Set<string>();
const videoSources = new Map<string, VideoSource>();

function seekTo(el: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(el.currentTime - t) < 0.001 && el.readyState >= 2) return resolve();
    const done = () => { el.removeEventListener('seeked', done); resolve(); };
    el.addEventListener('seeked', done);
    el.currentTime = t;
  });
}

class VideoSource {
  readonly elements: [HTMLVideoElement, HTMLVideoElement];
  constructor(private item: MediaItem) {
    const make = () => {
      const v = document.createElement('video');
      v.src = item.url; v.muted = true; v.playsInline = true; v.preload = 'auto';
      return v;
    };
    this.elements = [make(), make()];
  }
  private mediaTime(l: LoopLayer) {
    return Math.min(this.item.outPoint - 0.001, this.item.inPoint + l.time);
  }
  syncPreview(layers: LoopLayer[], playing: boolean) {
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
        if (Math.abs(el.currentTime - want) > 0.03) el.currentTime = want;
      }
    }
  }
  async frameAt(layers: LoopLayer[]): Promise<void> {
    for (const l of layers) await seekTo(this.elements[l.slot], this.mediaTime(l));
  }
  dispose() { this.elements.forEach((el) => { el.pause(); el.removeAttribute('src'); el.load(); }); }
}

function videoSource(item: MediaItem): VideoSource {
  let s = videoSources.get(item.id);
  if (!s) { s = new VideoSource(item); videoSources.set(item.id, s); }
  return s;
}

/** Images get a lighter preview bitmap (long edge 1920). Videos play from the original file; see the spec's open items. */
export function preloadImage(item: MediaItem): void {
  if (item.kind !== 'image' || previewBitmaps.has(item.id) || pending.has(item.id)) return;
  pending.add(item.id);
  const scale = Math.min(1, 1920 / Math.max(item.width, item.height));
  createImageBitmap(item.file, { resizeWidth: Math.round(item.width * scale), resizeHeight: Math.round(item.height * scale), resizeQuality: 'high' })
    .then((bm) => { previewBitmaps.set(item.id, bm); })
    .finally(() => pending.delete(item.id));
}

export function previewLayers(item: MediaItem | null, clipT: number, playing: boolean): BackgroundLayer[] {
  if (!item) return [];
  if (item.kind === 'image') {
    const bm = previewBitmaps.get(item.id);
    if (!bm) { preloadImage(item); return []; }
    return [{ source: bm, width: bm.width, height: bm.height, alpha: 1 }];
  }
  const src = videoSource(item);
  const layers = loopLayers(clipT, item.outPoint - item.inPoint, LOOP_FADE);
  src.syncPreview(layers, playing);
  return layers.map((l) => ({ source: src.elements[l.slot], width: item.width, height: item.height, alpha: l.alpha }));
}

export async function exportLayers(item: MediaItem | null, clipT: number): Promise<BackgroundLayer[]> {
  if (!item) return [];
  if (item.kind === 'image') {
    let bm = exportBitmaps.get(item.id);
    if (!bm) { bm = await createImageBitmap(item.file); exportBitmaps.set(item.id, bm); }
    return [{ source: bm, width: bm.width, height: bm.height, alpha: 1 }];
  }
  const src = videoSource(item);
  const layers = loopLayers(clipT, item.outPoint - item.inPoint, LOOP_FADE);
  await src.frameAt(layers);
  return layers.map((l) => ({ source: src.elements[l.slot], width: item.width, height: item.height, alpha: l.alpha }));
}

export function releaseMedia(id: string): void {
  previewBitmaps.get(id)?.close(); previewBitmaps.delete(id);
  exportBitmaps.get(id)?.close(); exportBitmaps.delete(id);
  videoSources.get(id)?.dispose(); videoSources.delete(id);
}
