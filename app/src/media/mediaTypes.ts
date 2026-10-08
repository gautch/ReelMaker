export interface MediaItem {
  id: string; name: string; kind: 'image' | 'video';
  file: File; url: string; width: number; height: number; duration: number;
  tags: string[]; thumb: string; inPoint: number; outPoint: number;
  handle?: FileSystemFileHandle;
  /** Videos: the measured source frame rate (null when it could not be measured: seek on every export frame). */
  sourceFps?: number | null;
}
