import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { mediaIdentity } from '../src/media/import';
import { pickAudio, pickMedia, pickFolderFiles, fileFromDrop } from '../src/project/pickers';
import { ingestStem, removeStem, clearAllStems, stemStatusText, staleStemsNotice, STALE_STEMS_NOTICE } from '../src/project/ingest';
import { decodeAudioFile } from '../src/audio/decode';
import { runAnalysis } from '../src/analysis/controller';
import { transport } from '../src/audio/transport';
import { useStore } from '../src/state/store';

vi.mock('../src/audio/transport', () => ({ transport: { ctx: {}, load: vi.fn(), pause: vi.fn(), unload: vi.fn() } }));
vi.mock('../src/analysis/controller', () => ({ runAnalysis: vi.fn(), cancelAnalysis: vi.fn() }));
vi.mock('../src/audio/decode', () => ({ decodeAudioFile: vi.fn() }));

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

describe('stemStatusText', () => {
  const st = (duration: number) => ({ id: 'drums' as const, fileName: 'drums.wav', duration, sampleRate: 44100, buffer: {} as AudioBuffer, peaks: {} as never, file: {} as File });
  it('says not loaded without a stem', () => {
    expect(stemStatusText('drums', 60, undefined)).toEqual({ text: 'not loaded', warning: false });
    expect(stemStatusText('bass', null, undefined)).toEqual({ text: 'not loaded', warning: false });
  });
  it('says it matches the mix within 0.1 s', () => {
    expect(stemStatusText('drums', 60, st(60.05))).toEqual({ text: 'drums.wav \u00b7 01:00 \u00b7 matches the mix', warning: false });
  });
  it('gives the warning for a shorter or longer stem', () => {
    expect(stemStatusText('drums', 60, st(50))).toEqual({ text: 'drums.wav \u00b7 00:50 \u00b7 Drums is 0:50 but the mix is 1:00.', warning: true });
    expect(stemStatusText('drums', 60, st(75))).toEqual({ text: 'drums.wav \u00b7 01:15 \u00b7 Drums is 1:15 but the mix is 1:00.', warning: true });
  });
  it('gives only the name and length without a mix', () => {
    expect(stemStatusText('drums', null, st(50))).toEqual({ text: 'drums.wav \u00b7 00:50', warning: false });
  });
});

describe('ingestStem and removeStem', () => {
  const buffer = (duration: number) => ({ duration, sampleRate: 44100 }) as AudioBuffer;
  const file = new File(['x'], 'drums.wav');
  const mix = { fileName: 'mix.wav', duration: 60, sampleRate: 44100, buffer: buffer(60) } as never;
  beforeEach(() => {
    vi.mocked(runAnalysis).mockClear();
    vi.mocked(transport.load).mockClear();
    vi.mocked(decodeAudioFile).mockReset();
    useStore.setState({ stems: {}, audio: null, notice: null, noticeKind: 'error' });
  });

  it('decodes into the store and re-runs analysis without replacing the tempo when a track is loaded', async () => {
    useStore.setState({ audio: mix });
    const peaks = {} as never;
    vi.mocked(decodeAudioFile).mockResolvedValue({ buffer: buffer(60), peaks });
    const h = { kind: 'file', name: 'drums.wav' } as unknown as FileSystemFileHandle;
    const s = await ingestStem('drums', file, h);
    expect(s).toMatchObject({ id: 'drums', fileName: 'drums.wav', duration: 60, sampleRate: 44100, peaks, file, handle: h });
    expect(useStore.getState().stems.drums).toBe(s);
    expect(decodeAudioFile).toHaveBeenCalledWith(file, transport.ctx);
    expect(transport.load).not.toHaveBeenCalled();
    expect(useStore.getState().audio).toBe(mix);
    expect(runAnalysis).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runAnalysis).mock.calls[0][0]).toBe(mix);
    expect(vi.mocked(runAnalysis).mock.calls[0][1]?.replaceTempo).toBeFalsy();
    expect(useStore.getState().notice).toBeNull();
  });
  it('shows the length warning when the stem does not match the mix', async () => {
    useStore.setState({ audio: mix });
    vi.mocked(decodeAudioFile).mockResolvedValue({ buffer: buffer(50), peaks: {} as never });
    await ingestStem('drums', file);
    expect(useStore.getState().notice).toBe('Drums is 0:50 but the mix is 1:00.');
    expect(useStore.getState().noticeKind).toBe('warning');
  });
  it('loads a stem without a track and leaves analysis to the track', async () => {
    vi.mocked(decodeAudioFile).mockResolvedValue({ buffer: buffer(50), peaks: {} as never });
    const s = await ingestStem('bass', new File(['x'], 'bass.wav'));
    expect(s?.id).toBe('bass');
    expect(useStore.getState().stems.bass).toBe(s);
    expect(runAnalysis).not.toHaveBeenCalled();
    expect(useStore.getState().notice).toBeNull();
    expect('handle' in s!).toBe(false);
  });
  it('shows a notice naming the stem and returns null on a decode failure', async () => {
    useStore.setState({ audio: mix });
    vi.mocked(decodeAudioFile).mockRejectedValue(new Error('bad'));
    expect(await ingestStem('vocals', new File(['x'], 'v.txt'))).toBeNull();
    expect(useStore.getState().notice).toBe('Couldn\'t read "v.txt" as the Vocals stem.');
    expect(useStore.getState().noticeKind).toBe('error');
    expect(useStore.getState().stems).toEqual({});
    expect(runAnalysis).not.toHaveBeenCalled();
  });
  it('removeStem and clearAllStems drop stems and re-run analysis only with a track', async () => {
    vi.mocked(decodeAudioFile).mockResolvedValue({ buffer: buffer(60), peaks: {} as never });
    await ingestStem('drums', file);
    await ingestStem('bass', file);
    removeStem('drums');
    expect(Object.keys(useStore.getState().stems)).toEqual(['bass']);
    expect(runAnalysis).not.toHaveBeenCalled();
    useStore.setState({ audio: mix });
    removeStem('bass');
    expect(useStore.getState().stems).toEqual({});
    expect(runAnalysis).toHaveBeenCalledTimes(1);
    expect(vi.mocked(runAnalysis).mock.calls[0][1]?.replaceTempo).toBeFalsy();
    await ingestStem('drums', file);
    vi.mocked(runAnalysis).mockClear();
    clearAllStems();
    expect(useStore.getState().stems).toEqual({});
    expect(runAnalysis).toHaveBeenCalledTimes(1);
  });
});

describe('ingestStem races and the stale-stems notice', () => {
  const buffer = (duration: number) => ({ duration, sampleRate: 44100 }) as AudioBuffer;
  const deferred = () => { let resolve!: (v: { buffer: AudioBuffer; peaks: never }) => void; const promise = new Promise<{ buffer: AudioBuffer; peaks: never }>((r) => { resolve = r; }); return { promise, resolve }; };
  beforeEach(() => {
    vi.mocked(runAnalysis).mockClear();
    vi.mocked(decodeAudioFile).mockReset();
    useStore.setState({ stems: {}, audio: null, notice: null, noticeKind: 'error' });
  });

  it('the newest load into a row wins when an older decode finishes later', async () => {
    const a = deferred(), b = deferred();
    vi.mocked(decodeAudioFile).mockReturnValueOnce(a.promise as never).mockReturnValueOnce(b.promise as never);
    const first = ingestStem('drums', new File(['x'], 'a.wav'));
    const second = ingestStem('drums', new File(['x'], 'b.wav'));
    b.resolve({ buffer: buffer(10), peaks: {} as never });
    expect((await second)?.fileName).toBe('b.wav');
    a.resolve({ buffer: buffer(10), peaks: {} as never });
    expect(await first).toBeNull();
    expect(useStore.getState().stems.drums?.fileName).toBe('b.wav');
  });
  it('does not mix rows: a decode for another row is unaffected', async () => {
    const a = deferred();
    vi.mocked(decodeAudioFile).mockReturnValueOnce(a.promise as never).mockResolvedValueOnce({ buffer: buffer(10), peaks: {} as never });
    const first = ingestStem('drums', new File(['x'], 'a.wav'));
    await ingestStem('bass', new File(['x'], 'b.wav'));
    a.resolve({ buffer: buffer(10), peaks: {} as never });
    expect((await first)?.id).toBe('drums');
  });
  it('drops a decode that finishes after Clear stems or an opened project', async () => {
    const a = deferred(), b = deferred();
    vi.mocked(decodeAudioFile).mockReturnValueOnce(a.promise as never).mockReturnValueOnce(b.promise as never);
    const p1 = ingestStem('drums', new File(['x'], 'a.wav'));
    useStore.getState().clearStems();
    a.resolve({ buffer: buffer(10), peaks: {} as never });
    expect(await p1).toBeNull();
    const p2 = ingestStem('bass', new File(['x'], 'b.wav'));
    useStore.getState().applyLoaded({ project: useStore.getState().project, name: 'n', view: { ratio: '9:16', grid: 'bars', mutedLanes: { kick: false, snare: false, hat: false } }, audio: null, media: [] });
    b.resolve({ buffer: buffer(10), peaks: {} as never });
    expect(await p2).toBeNull();
    expect(useStore.getState().stems).toEqual({});
    expect(runAnalysis).not.toHaveBeenCalled();
  });
  it('staleStemsNotice warns only when a mix is replaced while stems are loaded', () => {
    expect(staleStemsNotice(true, 2)).toBe(STALE_STEMS_NOTICE);
    expect(STALE_STEMS_NOTICE).toBe('Stems from the previous track are still loaded. Clear stems if they belong to another song.');
    expect(staleStemsNotice(false, 2)).toBeNull();
    expect(staleStemsNotice(true, 0)).toBeNull();
  });
});
