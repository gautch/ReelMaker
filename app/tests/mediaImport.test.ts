import { describe, it, expect } from 'vitest';
import { mediaKind } from '../src/media/import';

describe('mediaKind', () => {
  it('detects by mime type', () => {
    expect(mediaKind(new File([], 'a.bin', { type: 'image/png' }))).toBe('image');
    expect(mediaKind(new File([], 'a.bin', { type: 'video/mp4' }))).toBe('video');
  });
  it('falls back to the extension', () => {
    expect(mediaKind(new File([], 'clip.MOV'))).toBe('video');
    expect(mediaKind(new File([], 'pic.JPG'))).toBe('image');
  });
  it('rejects other files', () => {
    expect(mediaKind(new File([], 'notes.txt', { type: 'text/plain' }))).toBeNull();
  });
});
