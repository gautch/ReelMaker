export interface MediaItem {
  id: string; name: string; kind: 'image' | 'video';
  file: File; url: string; width: number; height: number; duration: number;
  tags: string[]; thumb: string; inPoint: number; outPoint: number;
  handle?: FileSystemFileHandle;
  /** Videos: the measured integer source frame rate (null when unknown or not on an exact grid: seek on every export frame). See media/sourceFps.ts. */
  sourceFps?: number | null;
  /** Videos with a sourceFps: the media time of the first frame boundary, in [0, 1 / sourceFps). */
  sourcePhase?: number;
}
