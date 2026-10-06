import { describe, it, expect, vi, afterEach } from 'vitest';
import { mediaIdentity } from '../src/media/import';
import { pickAudio, pickMedia, pickFolderFiles, fileFromDrop } from '../src/project/pickers';

const handle = (name: string) => ({ kind: 'file', name, getFile: async () => new File(['x'], name) }) as unknown as FileSystemFileHandle;

afterEach(() => vi.unstubAllGlobals());

describe('mediaIdentity', () => {
  it('uses supplied ids and handles by position', () => {
    const h = handle('a.png');
    expect(mediaIdentity(0, { ids: ['id-a', 'id-b'], handles: [h, undefined] })).toEqual({ id: 'id-a', handle: h });
    const second = mediaIdentity(1, { ids: ['id-a', 'id-b'], handles: [h, undefined] });
    expect(second).toEqual({ id: 'id-b' });
    expect('handle' in second).toBe(false);
  });
  it('makes a fresh id when none is supplied', () => {
    const a = mediaIdentity(0);
    const b = mediaIdentity(3, { ids: ['x'] });
    expect(a.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(b.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(a.id).not.toBe(b.id);
    expect('handle' in a).toBe(false);
  });
});

describe('pickers', () => {
  it('return undefined when the API is absent', async () => {
    vi.stubGlobal('window', {});
    expect(await pickAudio()).toBeUndefined();
    expect(await pickMedia()).toBeUndefined();
    expect(await pickFolderFiles()).toBeUndefined();
  });
  it('return null when the user cancels', async () => {
    const abort = async () => { throw new DOMException('cancelled', 'AbortError'); };
    vi.stubGlobal('window', { showOpenFilePicker: abort, showDirectoryPicker: abort });
    expect(await pickAudio()).toBeNull();
    expect(await pickMedia()).toBeNull();
    expect(await pickFolderFiles()).toBeNull();
  });
  it('return the files with their handles', async () => {
    const opts: unknown[] = [];
    const a = handle('a.png'), b = handle('b.mp4');
    vi.stubGlobal('window', { showOpenFilePicker: async (o: unknown) => { opts.push(o); return (o as { multiple?: boolean }).multiple ? [a, b] : [handle('song.wav')]; } });
    const audio = await pickAudio();
    expect(audio?.file.name).toBe('song.wav');
    expect(audio?.handle?.name).toBe('song.wav');
    const media = await pickMedia();
    expect(media?.files.map((f) => f.name)).toEqual(['a.png', 'b.mp4']);
    expect(media?.handles).toEqual([a, b]);
    expect((opts[0] as { multiple?: boolean }).multiple).toBeFalsy();
    expect(JSON.stringify(opts[0])).toContain('audio/*');
    expect((opts[1] as { multiple?: boolean }).multiple).toBe(true);
    expect(JSON.stringify(opts[1])).toContain('image/*');
    expect(JSON.stringify(opts[1])).toContain('video/*');
  });
  it('return undefined on other picker errors so callers fall back to the input', async () => {
    vi.stubGlobal('window', { showOpenFilePicker: async () => { throw new DOMException('no gesture', 'SecurityError'); } });
    expect(await pickAudio()).toBeUndefined();
  });
  it('collect folder files recursively', async () => {
    const dir = (entries: unknown[]) => ({ kind: 'directory', values: async function* () { yield* entries; } });
    const root = dir([handle('a.wav'), dir([handle('b.png'), dir([handle('c.mp4')])])]);
    vi.stubGlobal('window', { showDirectoryPicker: async () => root });
    expect((await pickFolderFiles())?.map((f) => f.name)).toEqual(['a.wav', 'b.png', 'c.mp4']);
  });
});

describe('fileFromDrop', () => {
  const file = new File(['x'], 'song.wav');
  it('returns the file and its handle when available', async () => {
    const h = handle('song.wav');
    const item = { kind: 'file', getAsFile: () => file, getAsFileSystemHandle: async () => h } as unknown as DataTransferItem;
    expect(await fileFromDrop(item)).toEqual({ file, handle: h });
  });
  it('returns only the file without the handle API or when it fails', async () => {
    expect(await fileFromDrop({ kind: 'file', getAsFile: () => file } as unknown as DataTransferItem)).toEqual({ file });
    const failing = { kind: 'file', getAsFile: () => file, getAsFileSystemHandle: async () => { throw new Error('x'); } } as unknown as DataTransferItem;
    expect(await fileFromDrop(failing)).toEqual({ file });
    const dirItem = { kind: 'file', getAsFile: () => file, getAsFileSystemHandle: async () => ({ kind: 'directory' }) } as unknown as DataTransferItem;
    expect(await fileFromDrop(dirItem)).toEqual({ file });
  });
  it('returns null for non-file items', async () => {
    expect(await fileFromDrop({ kind: 'string', getAsFile: () => null } as unknown as DataTransferItem)).toBeNull();
  });
});
