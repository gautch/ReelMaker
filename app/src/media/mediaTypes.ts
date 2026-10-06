export interface MediaItem {
  id: string; name: string; kind: 'image' | 'video';
  file: File; url: string; width: number; height: number; duration: number;
  tags: string[]; thumb: string; inPoint: number; outPoint: number;
  handle?: FileSystemFileHandle;
}
