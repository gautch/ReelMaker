# Fast Video Decode for Export Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Export video backgrounds by decoding the MP4 file with WebCodecs instead of seeking a hidden video element for every frame, picking exactly the same source frame as the seek path, keeping memory flat, falling back clip by clip to the seek path for anything the fast path cannot handle, and reporting which path ran ("Fast video decode: N of M clips").

**Architecture:** Pure, node-tested modules hold every rule: `media/fastDecode.ts` (frame lookup, sample ordering, qualify rules, report line), `media/mp4Index.ts` (parsed track -> index, edit list, rotation, a block file reader), `media/decodePlan.ts` (window limits, forward / jump / reverse-block planning, eviction). `media/frameCache.ts` (`SlotDecoder`) drives one decoder per loop slot through an injected `DecoderLike` interface, so node tests use a fake decoder and the browser uses `VideoDecoder`. `media/decodedVideo.ts` maps loop layers to frames for one clip; `media/exportDecode.ts` (`ExportDecodeSession`) picks fast or seek per clip, falls back mid-export, limits live decoders and builds the report. The only browser-only modules are `media/mp4Read.ts` (mp4box.js, loaded lazily with a dynamic `import()`) and `media/decodeEnv.ts` (VideoDecoder, EncodedVideoChunk). `exportLayers` gains an optional session argument; `exportProject` owns the session for the whole export and closes it in its `finally`; `renderFrame` already accepts a `VideoFrame` (`CanvasImageSource` includes it). The preview path is untouched. Spec: `Docs/superpowers/specs/2026-10-09-fast-video-decode-design.md`.

**Tech Stack:** Vite 5, React 19, TypeScript 5.9 (strict, noUnusedLocals, noUnusedParameters), zustand 5, vitest 2 (test environment `node`, Node v20.10), WebCodecs (`VideoDecoder`, `EncodedVideoChunk`, `VideoFrame`), `mp4-muxer` 5.2.2 (existing), `mp4box` 2.4.1 (new, Task 2).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`: run every `npm`/`npx` command from there. Windows + Git Bash; source and test files use CRLF line endings (match the file you edit; new source, test and html files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. The ONLY new dependency is `mp4box` pinned to exactly `2.4.1` (Task 2). No other dependency changes.
- Type check with `npx tsc --noEmit`; never run `tsc -b`. The full suite `npx vitest run` (992 tests before this work) and `npm run build` must stay green after every task. Report the real test counts. Layout snapshots stay unchanged.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan (`grep -P` does not work in this shell):
  `python -c "import pathlib;b=[str(p) for d in ('src','tests') for p in pathlib.Path(d).rglob('*') if p.is_file() and any(c>127 for c in p.read_bytes())]+[f for f in ('soak.html','decodecheck.html') if pathlib.Path(f).exists() and any(c>127 for c in pathlib.Path(f).read_bytes())];print(b or 'ASCII OK')"`
  and check each new file is CRLF: `python -c "import sys;d=open(sys.argv[1],'rb').read();print(d.count(b'\n')==d.count(b'\r\n'))" <file>`.
- Everything the picture shows stays a pure function of `(project, analysis, t)`. The exported frames must pick the SAME source frame as the seek path: a different frame is a bug; tiny colour rounding (mean absolute difference of a few levels) is fine.
- The preview path must not change (`previewLayers`, `syncPreview`, `prefetchBackground`, `pauseOthers` untouched).
- Any clip the fast path cannot handle falls back to the seek path, and the render never fails because of this change: every fast-path error is caught per clip, recorded as a reason, and that clip uses `VideoSource` from that frame on.
- Browser-only APIs (`VideoDecoder`, `EncodedVideoChunk`, `VideoFrame`, `OffscreenCanvas`, `mp4box`) are only touched in `media/mp4Read.ts`, `media/decodeEnv.ts`, `soak/counterClip.ts`, `soak/decodeCheck.ts`, `soak/main.ts`; the node tests never import those modules (types from `lib.dom` are fine).
- Never copy, commit or upload anything from `Docs/Sample Tracks/` or the user's own footage. The untracked `Docs/Josh-Update-Ideas.md` is the user's own file: never add or commit it (always `git add` explicit paths, never `git add -A` or `git add .`).
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Implementers commit their own work and leave nothing staged (`git status` clean apart from `Docs/Josh-Update-Ideas.md`).
- Browser verification uses the Browser tools (`mcp__Claude_Browser__*`) at `http://127.0.0.1:5173/`. If the page is blank or the server is down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from `D:\ClaudeCoWork\MusicVideoTool 2\app` and wait about 10 s. Take a screenshot first to wake a hidden pane. Module checks run page JS with `await import('/src/...')` on the dev server. Remove any temporary debugging hook before committing and check `git diff`.

## Decisions (read once)

- **mp4box version and import.** `mp4box@2.4.1` (published 2026-06-19, latest stable, engines `node >=20.8.1`). It is an ES module with its own type declarations (`exports["."].types.import` -> `dist/mp4box.all.d.mts`), so `moduleResolution: "bundler"` resolves `import type { Movie } from 'mp4box'` without a shim. It is loaded only inside `readMp4Track` with `await import('mp4box')`, so Vite puts it in its own chunk and nothing loads it until the first export with a video. If `npx tsc --noEmit` cannot resolve its types, add `app/src/types/mp4box-shim.d.ts` with `declare module 'mp4box' { export const createFile: (keepMdatData?: boolean) => any; export const MP4BoxBuffer: { fromArrayBuffer(b: ArrayBuffer, fileStart: number): ArrayBuffer }; export type Movie = any; }` and say so in the report (not expected).
- **Node test environment.** Node never loads browser code: the planners and rules are pure; `SlotDecoder` takes a `DecodeDeps` object (`makeDecoder`, `makeChunk`, `readBytes`, `now`); tests use `tests/helpers/fakeDecoder.ts`. `exportDecode.ts` and `decodedVideo.ts` only import types or pure modules; the browser `DecodeEnv` lives in `decodeEnv.ts`, imported by `exportProject.ts` (which no node test imports).
- **Seek-path switch.** `ExportRequest.videoDecode?: 'auto' | 'seek'` (default `'auto'`) is the internal switch used by the check page and the soak page. So the user can time both paths in the real app, `ExportPanel` reads it from the page URL: `?decode=seek` selects the seek path (`videoDecodeFromSearch`). The report then reads "Fast video decode: off (seek path selected)."
- **Same frame as the seek path.** The frame for media time `t` (from `mediaTimeFor`, which clamps into the in/out range) is the sample with the greatest presentation time `<= t + 1e-6`, before the first frame the first frame. Presentation times are put on the video element's timeline by applying the MP4 edit list (`elst`): leading empty edits shift later, one plain edit shifts earlier by its `media_time` (this is what files with B-frames use). Anything more complex falls back ("edit list").
- **Decoded frames are not rotated.** A track whose `tkhd` matrix is not the identity falls back ("rotated video"), and a track whose display size differs from the imported item's size falls back ("size AxB differs from CxD").
- **Window.** Per loop slot at most 48 frames and 128 MB (frame bytes = width x height x 1.5): 1080p 43 frames, 4K 10 frames. Reverse blocks are 2 s or the window, whichever is smaller. At most 2 clips keep live decoders (least recently used released first), so the typical peak is 256 MB of frames.
- **Software decode.** `hardwareAcceleration: 'prefer-software'` by default (`DECODE_HW` in `decodeEnv.ts`): hardware decoders have a small picture pool and can stall while the app holds a reverse block of frames. Task 8 measures `'no-preference'` and switches only if it is faster and passes the Task 7 checks without a stall.
- **Backpressure.** At most 8 chunks queued in the decoder; the pump waits for the decoder's `dequeue` event or a short poll (the `waitForQueue` pattern, written inline so a hung decoder is caught by the stall timeout). A decoder with no output for 5 s, a decoder error, a failed read or a failed decoder creation marks the clip failed for this export.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/media/fastDecode.ts` (create) | `IndexedSample`, `Mp4Index`, `frameIndexAt`, `orderSamples`, `ptsUs`, `codecName`, `isMp4Container`, `qualifyClip`, `ClipDecode`, `formatDecodeReport`, `SEEK_SELECTED` |
| `app/src/media/mp4Index.ts` (create) | `ParsedTrack` -> `Mp4Index` (`indexFromParsed`, `editShift`, `isIdentityMatrix`), `makeFileReader` (block cache over a Blob) |
| `app/src/media/mp4Read.ts` (create, browser) | `readMp4Track(file)`: mp4box.js in 1 MB chunks -> `ParsedTrack` |
| `app/src/media/decodePlan.ts` (create) | `windowLimits`, `keyframeAtOrBefore`, `planRequest` (hit / forward / jump / reverse), `evictions`, `keepOutput` |
| `app/src/media/frameCache.ts` (create) | `DecoderLike`, `FrameLike`, `DecodeDeps`, `SlotDecoder` (pump, backpressure, stall, release), `DecodeStallError` |
| `app/src/media/decodedVideo.ts` (create) | `DecodedVideo`: loop layers -> frames, one `SlotDecoder` per slot, `release` |
| `app/src/media/exportDecode.ts` (create) | `ExportDecodeSession`, `DecodeEnv`, `VideoDecodeMode`, `videoDecodeFromSearch`, `MAX_LIVE_VIDEOS` |
| `app/src/media/decodeEnv.ts` (create, browser) | `browserDecodeEnv()`: index, qualify, `isConfigSupported`, real deps; `DECODE_HW` |
| `app/src/media/sources.ts` (modify) | `exportLayers(item, layerTime, session = null)` tries the session first |
| `app/src/export/exportProject.ts` (modify) | `videoDecode`, `onDecodeReport` options; session created per export, closed in `finally` |
| `app/src/export/progress.ts` (modify) | `withDecodeReport(text, line)` |
| `app/src/state/store.ts` (modify) | `exportDecodeLine` + setter |
| `app/src/ui/panels/ExportPanel.tsx` (modify) | Report line under the progress, appended to the finished notice, `?decode=seek` |
| `app/src/soak/counter.ts` (create) | Pure burned-in counter (cells, bits, read back), picture difference, comparison summary |
| `app/src/soak/counterClip.ts` (create, browser) | `makeCounterClip`: H.264 MP4 with a counter on every frame (VideoEncoder + mp4-muxer) |
| `app/decodecheck.html`, `app/src/soak/decodeCheck.ts` (create), `app/vite.config.ts` (modify) | Dev page: seek vs fast comparison per scenario and export timing |
| `app/soak.html`, `app/src/soak/main.ts` (modify) | MP4 video option, video length, decode mode, report line |
| `app/package.json`, `app/package-lock.json` (modify) | `mp4box` 2.4.1 |
| Tests (create): `app/tests/fastDecode.test.ts`, `app/tests/mp4Index.test.ts`, `app/tests/decodePlan.test.ts`, `app/tests/frameCache.test.ts`, `app/tests/exportDecode.test.ts`, `app/tests/decodeCounter.test.ts`, `app/tests/helpers/fakeDecoder.ts`; (modify) `app/tests/exportProgress.test.ts`, `app/tests/store.test.ts` |

Task order and dependencies: 1 -> 2 -> 3 -> 4 -> 5 -> 6; 5 -> 7 -> 8 -> 9.

---

### Task 1: Frame lookup, qualify rules and the report line

**Files:**
- Create: `app/src/media/fastDecode.ts`
- Test: `app/tests/fastDecode.test.ts` (create)

**Interfaces:**
- Consumes: nothing.
- Produces (`media/fastDecode.ts`):
```ts
export interface IndexedSample { pts: number; dts: number; duration: number; offset: number; size: number; key: boolean; decode: number }
export interface Mp4Index {
  codec: string; codedWidth: number; codedHeight: number; displayWidth: number; displayHeight: number;
  rotated: boolean; fragmented: boolean; editListOk: boolean; description: Uint8Array | null;
  samples: IndexedSample[]; decodeOrder: number[];
}
export const PTS_EPS = 1e-6;
export const MIN_SAMPLES = 3;
export const SEEK_SELECTED = 'seek path selected';
export function ptsUs(s: { pts: number }): number;
export function frameIndexAt(samples: readonly { pts: number }[], t: number): number;
export function orderSamples(decodeOrdered: readonly Omit<IndexedSample, 'decode'>[]): { samples: IndexedSample[]; decodeOrder: number[] };
export function codecName(codec: string): string;
export function isMp4Container(name: string, mime: string): boolean;
export type Verdict = { ok: true } | { ok: false; reason: string };
export interface QualifyInput { name: string; mime: string; width: number; height: number; index: Mp4Index | null; readError: string | null }
export function qualifyClip(q: QualifyInput): Verdict;
export interface ClipDecode { id: string; name: string; fast: boolean; reason: string | null }
export function formatDecodeReport(clips: readonly ClipDecode[]): string | null;
```

- [ ] **Step 1: Write the failing test** `app/tests/fastDecode.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import {
  codecName, formatDecodeReport, frameIndexAt, isMp4Container, orderSamples, ptsUs, qualifyClip, SEEK_SELECTED,
  type Mp4Index, type QualifyInput,
} from '../src/media/fastDecode';

const fps30 = (n: number) => Array.from({ length: n }, (_, i) => ({ pts: i / 30 }));

function goodIndex(over: Partial<Mp4Index> = {}): Mp4Index {
  const { samples, decodeOrder } = orderSamples(Array.from({ length: 10 }, (_, i) => ({
    pts: i / 30, dts: i / 30, duration: 1 / 30, offset: 1000 + i * 100, size: 100, key: i % 5 === 0,
  })));
  return {
    codec: 'avc1.640028', codedWidth: 640, codedHeight: 368, displayWidth: 640, displayHeight: 360,
    rotated: false, fragmented: false, editListOk: true, description: new Uint8Array([1, 100, 0, 40, 255, 225, 0]),
    samples, decodeOrder, ...over,
  };
}
const q = (index: Mp4Index | null, over: Partial<QualifyInput> = {}) =>
  qualifyClip({ name: 'clip.mp4', mime: 'video/mp4', width: 640, height: 360, index, readError: null, ...over });
const no = (reason: string) => ({ ok: false, reason });

describe('frameIndexAt', () => {
  it('picks the frame with the greatest start at or before t', () => {
    const s = fps30(30);
    expect(frameIndexAt(s, 0)).toBe(0);
    expect(frameIndexAt(s, 0.5)).toBe(15);
    expect(frameIndexAt(s, 15 / 30 - 1e-4)).toBe(14);
  });
  it('a time exactly on a frame start is that frame (within a microsecond)', () => {
    const s = fps30(30);
    for (let i = 0; i < 30; i++) expect(frameIndexAt(s, i / 30)).toBe(i);
    expect(frameIndexAt(s, 7 / 30 - 5e-7)).toBe(7);
    expect(frameIndexAt(s, 7 / 30 - 5e-6)).toBe(6);
  });
  it('clamps to the first and the last frame', () => {
    const s = [{ pts: 0.04 }, { pts: 0.08 }, { pts: 0.12 }];
    expect(frameIndexAt(s, 0)).toBe(0);
    expect(frameIndexAt(s, -3)).toBe(0);
    expect(frameIndexAt(s, 99)).toBe(2);
    expect(frameIndexAt([], 1)).toBe(-1);
  });
  it('uses the sample times as they are (variable frame rate)', () => {
    const s = [{ pts: 0 }, { pts: 0.03 }, { pts: 0.1 }, { pts: 0.11 }];
    expect(frameIndexAt(s, 0.09)).toBe(1);
    expect(frameIndexAt(s, 0.105)).toBe(2);
  });
});

describe('orderSamples', () => {
  it('sorts frames stored out of order (B-frames) by presentation time and keeps the decode positions', () => {
    // decode order: I0 P3 B1 B2
    const r = orderSamples([0, 3, 1, 2].map((k, d) => ({ pts: k / 30, dts: d / 30, duration: 1 / 30, offset: d * 10, size: 10, key: d === 0 })));
    expect(r.samples.map((s) => Math.round(s.pts * 30))).toEqual([0, 1, 2, 3]);
    expect(r.samples.map((s) => s.decode)).toEqual([0, 2, 3, 1]);
    expect(r.decodeOrder).toEqual([0, 3, 1, 2]);
    expect(r.samples[2].offset).toBe(30);
    expect(frameIndexAt(r.samples, 2.5 / 30)).toBe(2);
  });
  it('ptsUs is the rounded microsecond time used for chunks and frames', () => {
    expect(ptsUs({ pts: 1 / 30 })).toBe(33333);
    expect(ptsUs({ pts: 2 / 30 })).toBe(66667);
  });
});

describe('qualify rules', () => {
  it('names codecs', () => {
    expect(codecName('avc1.64001f')).toBe('h264');
    expect(codecName('avc3.640028')).toBe('h264 (avc3)');
    expect(codecName('hev1.1.6.L93.B0')).toBe('hevc');
    expect(codecName('hvc1.2.4.L120')).toBe('hevc');
    expect(codecName('vp09.00.10.08')).toBe('vp9');
    expect(codecName('av01.0.04M.08')).toBe('av1');
    expect(codecName('mp4v.20.9')).toBe('mp4v');
    expect(codecName('')).toBe('unknown');
  });
  it('recognises MP4 and MOV by type, else by extension', () => {
    expect(isMp4Container('a.mp4', 'video/mp4')).toBe(true);
    expect(isMp4Container('a.mov', 'video/quicktime')).toBe(true);
    expect(isMp4Container('a.m4v', '')).toBe(true);
    expect(isMp4Container('a.MOV', '')).toBe(true);
    expect(isMp4Container('a.mp4', 'video/webm')).toBe(false);
    expect(isMp4Container('a.webm', '')).toBe(false);
    expect(isMp4Container('a.mkv', 'video/x-matroska')).toBe(false);
  });
  it('accepts an H.264 MP4 or MOV with a complete index', () => {
    expect(q(goodIndex())).toEqual({ ok: true });
    expect(q(goodIndex(), { name: 'a.MOV', mime: 'video/quicktime' })).toEqual({ ok: true });
    expect(q(goodIndex(), { name: 'a.mp4', mime: '' })).toEqual({ ok: true });
  });
  it('gives a reason for everything it cannot handle', () => {
    expect(q(goodIndex(), { name: 'a.webm', mime: 'video/webm' })).toEqual(no('not MP4 or MOV'));
    expect(q(null, { readError: 'bad box' })).toEqual(no('cannot read file (bad box)'));
    expect(q(null)).toEqual(no('no video track'));
    expect(q(goodIndex({ fragmented: true }))).toEqual(no('fragmented MP4'));
    expect(q(goodIndex({ codec: 'hvc1.1.6.L93.B0' }))).toEqual(no('codec hevc'));
    expect(q(goodIndex({ codec: 'avc3.640028' }))).toEqual(no('codec h264 (avc3)'));
    expect(q(goodIndex({ description: null }))).toEqual(no('missing H.264 setup (avcC)'));
    expect(q(goodIndex({ description: new Uint8Array([0, 1, 2, 3, 4, 5, 6]) }))).toEqual(no('missing H.264 setup (avcC)'));
    const g = goodIndex();
    expect(q(goodIndex({ samples: g.samples.slice(0, 2), decodeOrder: [0, 1] }))).toEqual(no('too few frames'));
    expect(q(goodIndex({ decodeOrder: g.decodeOrder.slice(1) }))).toEqual(no('incomplete index'));
    const z = goodIndex(); z.samples[4] = { ...z.samples[4], size: 0 };
    expect(q(z)).toEqual(no('incomplete index'));
    const nan = goodIndex(); nan.samples[4] = { ...nan.samples[4], pts: NaN };
    expect(q(nan)).toEqual(no('incomplete index'));
    const dup = goodIndex(); dup.samples[3] = { ...dup.samples[3], pts: dup.samples[2].pts };
    expect(q(dup)).toEqual(no('duplicate frame times'));
    const k = goodIndex(); k.samples[0] = { ...k.samples[0], key: false };
    expect(q(k)).toEqual(no('no keyframe at start'));
    expect(q(goodIndex({ rotated: true }))).toEqual(no('rotated video'));
    expect(q(goodIndex({ editListOk: false }))).toEqual(no('edit list'));
    expect(q(goodIndex(), { width: 360, height: 640 })).toEqual(no('size 640x360 differs from 360x640'));
  });
});

describe('formatDecodeReport', () => {
  it('is null without video clips', () => expect(formatDecodeReport([])).toBeNull());
  it('counts fast clips and names the ones on the seek path with their reasons', () => {
    expect(formatDecodeReport([{ id: 'a', name: 'a.mp4', fast: true, reason: null }])).toBe('Fast video decode: 1 of 1 clip.');
    expect(formatDecodeReport([
      { id: 'a', name: 'a.mp4', fast: true, reason: null },
      { id: 'b', name: 'Editor[15].mp4', fast: false, reason: 'codec hevc' },
      { id: 'c', name: 'c.webm', fast: false, reason: null },
    ])).toBe('Fast video decode: 1 of 3 clips. Seek path: Editor[15].mp4 (codec hevc), c.webm (unknown).');
  });
  it('says off when the seek path was selected for every clip', () => {
    expect(formatDecodeReport([
      { id: 'a', name: 'a.mp4', fast: false, reason: SEEK_SELECTED },
      { id: 'b', name: 'b.mp4', fast: false, reason: SEEK_SELECTED },
    ])).toBe('Fast video decode: off (seek path selected).');
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/fastDecode.test.ts`: module not found).
- [ ] **Step 3: Implement** `app/src/media/fastDecode.ts` (CRLF):
```ts
/**
 * Pure rules of the fast video decode path (export only): which source frame a time shows, how samples are
 * ordered, whether a clip qualifies, and the report line. No browser APIs, so all of it runs in node tests.
 */

/** One video sample. Times are seconds on the video element's timeline (the edit list already applied). */
export interface IndexedSample {
  pts: number; dts: number; duration: number;
  offset: number; size: number;
  key: boolean;
  /** Position in decode (file) order. */
  decode: number;
}

export interface Mp4Index {
  codec: string;
  codedWidth: number; codedHeight: number;
  displayWidth: number; displayHeight: number;
  rotated: boolean;
  fragmented: boolean;
  /** False when the edit list is more than leading empty edits plus one plain edit. */
  editListOk: boolean;
  /** The avcC payload (VideoDecoderConfig.description). */
  description: Uint8Array | null;
  /** Sorted by presentation time. */
  samples: IndexedSample[];
  /** decodeOrder[d] = the index in `samples` of the sample at decode position d. */
  decodeOrder: number[];
}

/** A time within a microsecond after a frame start counts as that frame (microsecond timestamps). */
export const PTS_EPS = 1e-6;
export const MIN_SAMPLES = 3;
export const SEEK_SELECTED = 'seek path selected';

/** The chunk and VideoFrame timestamp (microseconds) of a sample. */
export function ptsUs(s: { pts: number }): number {
  return Math.round(s.pts * 1e6);
}

/**
 * The frame a video element shows at media time t: the sample with the greatest presentation time <= t.
 * Before the first frame the first frame; an empty list gives -1. `samples` must be sorted by pts.
 */
export function frameIndexAt(samples: readonly { pts: number }[], t: number): number {
  if (samples.length === 0) return -1;
  let lo = 0, hi = samples.length; // first index whose pts is after t
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (samples[mid].pts <= t + PTS_EPS) lo = mid + 1; else hi = mid;
  }
  return Math.max(0, lo - 1);
}

/** Samples in decode (file) order -> sorted by presentation time, each remembering its decode position. */
export function orderSamples(decodeOrdered: readonly Omit<IndexedSample, 'decode'>[]): { samples: IndexedSample[]; decodeOrder: number[] } {
  const samples = decodeOrdered.map((s, decode) => ({ ...s, decode })).sort((a, b) => a.pts - b.pts || a.decode - b.decode);
  const decodeOrder = new Array<number>(samples.length);
  samples.forEach((s, i) => { decodeOrder[s.decode] = i; });
  return { samples, decodeOrder };
}

const CODEC_NAMES: Record<string, string> = {
  avc1: 'h264', avc3: 'h264 (avc3)', hvc1: 'hevc', hev1: 'hevc', vp09: 'vp9', vp08: 'vp8', av01: 'av1',
};

/** A short readable codec name from a codec string such as 'hvc1.1.6.L93.B0'. */
export function codecName(codec: string): string {
  const p = codec.split('.')[0].toLowerCase();
  return CODEC_NAMES[p] ?? (p || 'unknown');
}

const MP4_EXT = /\.(mp4|m4v|mov)$/i;
const MP4_MIME = /^video\/(mp4|quicktime|x-m4v)$/i;

/** MP4 or MOV: by the file type when the browser gives one, else by the extension. */
export function isMp4Container(name: string, mime: string): boolean {
  if (/^video\//i.test(mime)) return MP4_MIME.test(mime);
  return MP4_EXT.test(name);
}

export type Verdict = { ok: true } | { ok: false; reason: string };
export interface QualifyInput { name: string; mime: string; width: number; height: number; index: Mp4Index | null; readError: string | null }

/** Whether the fast path can decode this clip; otherwise the reason shown in the report. First failing rule wins. */
export function qualifyClip(q: QualifyInput): Verdict {
  const no = (reason: string): Verdict => ({ ok: false, reason });
  if (!isMp4Container(q.name, q.mime)) return no('not MP4 or MOV');
  if (q.readError !== null) return no(`cannot read file (${q.readError})`);
  const ix = q.index;
  if (!ix) return no('no video track');
  if (ix.fragmented) return no('fragmented MP4');
  if (!/^avc1(\.|$)/i.test(ix.codec)) return no(`codec ${codecName(ix.codec)}`);
  if (!ix.description || ix.description.length < 7 || ix.description[0] !== 1) return no('missing H.264 setup (avcC)');
  if (ix.samples.length < MIN_SAMPLES) return no('too few frames');
  if (ix.decodeOrder.length !== ix.samples.length) return no('incomplete index');
  for (const s of ix.samples) {
    if (!(s.size > 0) || !(s.offset >= 0) || !Number.isFinite(s.pts) || !Number.isFinite(s.dts)) return no('incomplete index');
  }
  for (let i = 1; i < ix.samples.length; i++) {
    if (ptsUs(ix.samples[i]) <= ptsUs(ix.samples[i - 1])) return no('duplicate frame times');
  }
  if (!ix.samples[ix.decodeOrder[0]].key) return no('no keyframe at start');
  if (ix.rotated) return no('rotated video');
  if (!ix.editListOk) return no('edit list');
  if (ix.displayWidth !== q.width || ix.displayHeight !== q.height) {
    return no(`size ${ix.displayWidth}x${ix.displayHeight} differs from ${q.width}x${q.height}`);
  }
  return { ok: true };
}

export interface ClipDecode { id: string; name: string; fast: boolean; reason: string | null }

/** "Fast video decode: N of M clips." plus the clips on the seek path and why; null without video clips. */
export function formatDecodeReport(clips: readonly ClipDecode[]): string | null {
  if (clips.length === 0) return null;
  if (clips.every((c) => !c.fast && c.reason === SEEK_SELECTED)) return 'Fast video decode: off (seek path selected).';
  const fast = clips.filter((c) => c.fast).length;
  const head = `Fast video decode: ${fast} of ${clips.length} clip${clips.length === 1 ? '' : 's'}`;
  const slow = clips.filter((c) => !c.fast).map((c) => `${c.name} (${c.reason ?? 'unknown'})`);
  return slow.length ? `${head}. Seek path: ${slow.join(', ')}.` : `${head}.`;
}
```
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, the ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: fast decode frame lookup, qualify rules and report line` (only `app/src/media/fastDecode.ts`, `app/tests/fastDecode.test.ts`).

---

### Task 2: mp4box.js dependency and the MP4 index

**Files:**
- Modify: `app/package.json`, `app/package-lock.json`
- Create: `app/src/media/mp4Index.ts` (pure), `app/src/media/mp4Read.ts` (browser)
- Test: `app/tests/mp4Index.test.ts` (create)

**Interfaces:**
- Consumes: `IndexedSample`, `Mp4Index`, `orderSamples` (Task 1); `mp4box` 2.4.1 (`createFile(keepMdatData?: boolean)`, `ISOFile.onReady?: (info: Movie) => void`, `ISOFile.onError?: (module: string, message: string) => void`, `appendBuffer(ab: MP4BoxBuffer, last?: boolean): number`, `flush()`, `getTrackById(id)`, `MP4BoxBuffer.fromArrayBuffer(buffer, fileStart)`, `Movie { timescale, isFragmented, videoTracks: Track[] }`, `Track { id, codec, timescale, track_width, track_height, video?: { width, height } }`, trak `samples: Sample[]` with `cts, dts, duration, offset, size, is_sync`).
- Produces (`media/mp4Index.ts`):
```ts
export interface ParsedSample { cts: number; dts: number; duration: number; offset: number; size: number; isSync: boolean }
export interface ParsedEdit { segmentDuration: number; mediaTime: number; rate: number }
export interface ParsedTrack {
  codec: string; codedWidth: number; codedHeight: number; displayWidth: number; displayHeight: number;
  matrix: readonly number[] | null; movieTimescale: number; mediaTimescale: number;
  edits: readonly ParsedEdit[]; fragmented: boolean; description: Uint8Array | null;
  samples: readonly ParsedSample[]; // decode order, media timescale units
}
export function editShift(edits: readonly ParsedEdit[], movieTimescale: number, mediaTimescale: number): { shift: number; ok: boolean };
export function isIdentityMatrix(m: readonly number[] | null): boolean;
export function indexFromParsed(p: ParsedTrack): Mp4Index;
export type ReadBytes = (offset: number, size: number) => Promise<Uint8Array>;
export function makeFileReader(file: Blob, blockBytes?: number): ReadBytes; // default 4 MB blocks
```
- Produces (`media/mp4Read.ts`): `export async function readMp4Track(file: Blob): Promise<ParsedTrack | null>` (null: no video track; throws on a parse error).

- [ ] **Step 1: Add the dependency.** From `app`: `npm install mp4box@2.4.1 --save-exact` (needs network). Confirm `package.json` shows `"mp4box": "2.4.1"` (no caret) under `dependencies` and `npm ls mp4box` prints `mp4box@2.4.1`. Run `npx vitest run` and `npm run build`: both still green (nothing imports it yet).
- [ ] **Step 2: Write the failing test** `app/tests/mp4Index.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { editShift, indexFromParsed, isIdentityMatrix, makeFileReader, type ParsedTrack } from '../src/media/mp4Index';

const ID = [65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824];
const ORDER = [0, 2, 1, 4, 3, 5]; // presentation frame of each decode position (B-frames)

function track(over: Partial<ParsedTrack> = {}): ParsedTrack {
  return {
    codec: 'avc1.640028', codedWidth: 640, codedHeight: 368, displayWidth: 640, displayHeight: 360, matrix: ID,
    movieTimescale: 1000, mediaTimescale: 15360, edits: [{ segmentDuration: 200, mediaTime: 1024, rate: 1 }], fragmented: false,
    description: new Uint8Array([1, 100, 0, 40, 255, 225, 0]),
    // 30 fps in a 15360 timescale is 512 per frame; the composition offset of 1024 is undone by the edit list.
    samples: ORDER.map((k, d) => ({ cts: k * 512 + 1024, dts: d * 512, duration: 512, offset: 48 + d * 1000, size: 1000, isSync: d === 0 })),
    ...over,
  };
}

describe('indexFromParsed', () => {
  it('applies the edit list so the first shown frame starts at 0 and sorts by presentation time', () => {
    const ix = indexFromParsed(track());
    expect(ix.samples.map((s) => Math.round(s.pts * 30))).toEqual([0, 1, 2, 3, 4, 5]);
    expect(ix.samples[0].pts).toBeCloseTo(0, 9);
    expect(ix.samples[1].pts).toBeCloseTo(1 / 30, 9);
    expect(ix.samples.map((s) => s.decode)).toEqual([0, 2, 1, 4, 3, 5]);
    expect(ix.decodeOrder).toEqual([0, 2, 1, 4, 3, 5]);
    expect(ix.samples[1].offset).toBe(2048);
    expect(ix.samples[0].key).toBe(true);
    expect(ix.samples[0].duration).toBeCloseTo(1 / 30, 9);
    expect(ix).toMatchObject({ codec: 'avc1.640028', codedWidth: 640, codedHeight: 368, displayWidth: 640, displayHeight: 360, rotated: false, fragmented: false, editListOk: true });
    expect(ix.description?.[0]).toBe(1);
  });
  it('without an edit list the times stay as stored', () => {
    expect(indexFromParsed(track({ edits: [] })).samples[0].pts).toBeCloseTo(1024 / 15360, 9);
  });
  it('a leading empty edit delays the clip', () => {
    const ix = indexFromParsed(track({ edits: [{ segmentDuration: 500, mediaTime: -1, rate: 1 }, { segmentDuration: 200, mediaTime: 1024, rate: 1 }] }));
    expect(ix.samples[0].pts).toBeCloseTo(0.5, 9);
    expect(ix.editListOk).toBe(true);
  });
  it('more than one plain edit or a dwell is not handled', () => {
    expect(indexFromParsed(track({ edits: [{ segmentDuration: 100, mediaTime: 0, rate: 1 }, { segmentDuration: 100, mediaTime: 3000, rate: 1 }] })).editListOk).toBe(false);
    expect(indexFromParsed(track({ edits: [{ segmentDuration: 100, mediaTime: 0, rate: 0 }] })).editListOk).toBe(false);
  });
  it('flags a rotated or mirrored track', () => {
    expect(indexFromParsed(track({ matrix: [0, 65536, 0, -65536, 0, 0, 0, 0, 1073741824] })).rotated).toBe(true);
    expect(indexFromParsed(track({ matrix: [-65536, 0, 0, 0, 65536, 0, 0, 0, 1073741824] })).rotated).toBe(true);
    expect(indexFromParsed(track({ matrix: null })).rotated).toBe(false);
  });
  it('editShift and isIdentityMatrix', () => {
    expect(editShift([], 1000, 90000)).toEqual({ shift: 0, ok: true });
    expect(editShift([{ segmentDuration: 1000, mediaTime: 9000, rate: 1 }], 1000, 90000)).toEqual({ shift: -0.1, ok: true });
    expect(isIdentityMatrix(ID)).toBe(true);
  });
});

describe('makeFileReader', () => {
  const bytes = new Uint8Array(1000).map((_, i) => i % 256);
  function counted() {
    const blob = new Blob([bytes]);
    const c = { slices: 0 };
    const file = { size: blob.size, slice: (a?: number, b?: number) => { c.slices++; return blob.slice(a, b); } } as unknown as Blob;
    return { file, c };
  }
  it('returns the requested bytes, reading whole blocks', async () => {
    const { file, c } = counted();
    const read = makeFileReader(file, 64);
    for (let k = 0; k < 10; k++) expect([...(await read(10 + k * 5, 5))]).toEqual([0, 1, 2, 3, 4].map((j) => 10 + k * 5 + j));
    expect(c.slices).toBe(1);
    expect([...(await read(60, 10))]).toEqual([60, 61, 62, 63, 64, 65, 66, 67, 68, 69]);
    expect([...(await read(500, 200))].slice(0, 3)).toEqual([500 % 256, 501 % 256, 502 % 256]);
    expect((await read(500, 200)).length).toBe(200);
  });
  it('rejects a read past the end of the file', async () => {
    const { file } = counted();
    await expect(makeFileReader(file, 64)(995, 10)).rejects.toThrow('past the end');
  });
});
```
- [ ] **Step 3: Run it, expect FAIL.**
- [ ] **Step 4: Implement** `app/src/media/mp4Index.ts` (CRLF):
```ts
import { orderSamples, type Mp4Index } from './fastDecode';

/** One sample as the MP4 sample table stores it: decode order, times in media timescale units. */
export interface ParsedSample { cts: number; dts: number; duration: number; offset: number; size: number; isSync: boolean }
/** One edit list entry: segmentDuration in the movie timescale, mediaTime in the media timescale (-1 = empty edit). */
export interface ParsedEdit { segmentDuration: number; mediaTime: number; rate: number }
/** What the browser reader (mp4Read.ts) extracts from the first video track. */
export interface ParsedTrack {
  codec: string; codedWidth: number; codedHeight: number; displayWidth: number; displayHeight: number;
  matrix: readonly number[] | null;
  movieTimescale: number; mediaTimescale: number;
  edits: readonly ParsedEdit[];
  fragmented: boolean;
  description: Uint8Array | null;
  samples: readonly ParsedSample[];
}

/**
 * The shift (seconds) that puts sample times on the video element's timeline: leading empty edits delay the clip,
 * one plain edit (rate 1) starts it at its media time. Anything else is not handled (ok false).
 */
export function editShift(edits: readonly ParsedEdit[], movieTimescale: number, mediaTimescale: number): { shift: number; ok: boolean } {
  let shift = 0;
  let i = 0;
  while (i < edits.length && edits[i].mediaTime === -1) { shift += edits[i].segmentDuration / movieTimescale; i++; }
  const rest = edits.slice(i);
  if (rest.length === 0) return { shift, ok: true };
  if (rest.length > 1 || rest[0].rate !== 1) return { shift, ok: false };
  return { shift: shift - rest[0].mediaTime / mediaTimescale, ok: true };
}

/** True for a missing matrix or the identity (no rotation, no mirroring). Values are 16.16 fixed point. */
export function isIdentityMatrix(m: readonly number[] | null): boolean {
  if (!m) return true;
  return m[0] === 65536 && m[1] === 0 && m[3] === 0 && m[4] === 65536;
}

export function indexFromParsed(p: ParsedTrack): Mp4Index {
  const ts = p.mediaTimescale > 0 ? p.mediaTimescale : 1;
  const { shift, ok } = editShift(p.edits, p.movieTimescale > 0 ? p.movieTimescale : ts, ts);
  const { samples, decodeOrder } = orderSamples(p.samples.map((s) => ({
    pts: s.cts / ts + shift, dts: s.dts / ts + shift, duration: s.duration / ts, offset: s.offset, size: s.size, key: s.isSync,
  })));
  return {
    codec: p.codec, codedWidth: p.codedWidth, codedHeight: p.codedHeight, displayWidth: p.displayWidth, displayHeight: p.displayHeight,
    rotated: !isIdentityMatrix(p.matrix), fragmented: p.fragmented, editListOk: ok, description: p.description,
    samples, decodeOrder,
  };
}

export type ReadBytes = (offset: number, size: number) => Promise<Uint8Array>;

/**
 * Reads sample bytes through one cached block (default 4 MB), so consecutive samples cost one file read. The
 * returned view is only valid until the next call (EncodedVideoChunk copies its data). Not safe for concurrent
 * calls: each decoder slot gets its own reader.
 */
export function makeFileReader(file: Blob, blockBytes = 4 * 1024 * 1024): ReadBytes {
  let block: { start: number; bytes: Uint8Array } | null = null;
  return async (offset, size) => {
    if (offset < 0 || offset + size > file.size) throw new Error('sample past the end of the file');
    if (size > blockBytes) return new Uint8Array(await file.slice(offset, offset + size).arrayBuffer());
    if (!block || offset < block.start || offset + size > block.start + block.bytes.length) {
      block = { start: offset, bytes: new Uint8Array(await file.slice(offset, Math.min(file.size, offset + blockBytes)).arrayBuffer()) };
    }
    return block.bytes.subarray(offset - block.start, offset - block.start + size);
  };
}
```
  `app/src/media/mp4Read.ts` (CRLF; browser only, never imported by node tests):
```ts
import type { Movie } from 'mp4box';
import type { ParsedEdit, ParsedTrack } from './mp4Index';

const CHUNK = 1024 * 1024;

interface BoxRange { start: number; size: number; hdr_size: number }
interface TrakLike {
  samples?: { cts: number; dts: number; duration: number; offset: number; size: number; is_sync: boolean }[];
  mdia?: { minf?: { stbl?: { stsd?: { entries?: unknown[] } } } };
  edts?: { elst?: { entries?: { segment_duration: number; media_time: number; media_rate_integer: number }[] } };
  tkhd?: { matrix?: ArrayLike<number> };
}

/**
 * Reads the first video track's sample table with mp4box.js (loaded on first use, its own chunk). Reads the file in
 * 1 MB pieces from the positions mp4box asks for and stops once the movie header is parsed (with keepMdatData false
 * the media data is not kept). Null when there is no video track; throws on a parse error or a file without a header.
 */
export async function readMp4Track(file: Blob): Promise<ParsedTrack | null> {
  const { createFile, MP4BoxBuffer } = await import('mp4box');
  const iso = createFile(false);
  const st: { info: Movie | null; error: string | null } = { info: null, error: null };
  iso.onReady = (info) => { st.info = info; };
  iso.onError = (_module, message) => { st.error = message; };
  let pos = 0;
  while (!st.info && !st.error && pos < file.size) {
    const end = Math.min(file.size, pos + CHUNK);
    const ab = await file.slice(pos, end).arrayBuffer();
    const next = iso.appendBuffer(MP4BoxBuffer.fromArrayBuffer(ab, pos), end >= file.size);
    pos = Number.isFinite(next) && next > pos ? next : end;
  }
  iso.flush();
  if (st.error) throw new Error(st.error);
  const info = st.info;
  if (!info) throw new Error('no movie header');
  const track = info.videoTracks[0];
  if (!track) return null;
  const trak = iso.getTrackById(track.id) as unknown as TrakLike;
  const entry = (trak.mdia?.minf?.stbl?.stsd?.entries?.[0] ?? {}) as { avcC?: BoxRange; width?: number; height?: number };
  let description: Uint8Array | null = null;
  const avcC = entry.avcC;
  if (avcC && avcC.size > avcC.hdr_size) {
    description = new Uint8Array(await file.slice(avcC.start + avcC.hdr_size, avcC.start + avcC.size).arrayBuffer());
  }
  const edits: ParsedEdit[] = (trak.edts?.elst?.entries ?? []).map((e) => ({
    segmentDuration: Number(e.segment_duration), mediaTime: Number(e.media_time), rate: Number(e.media_rate_integer),
  }));
  const m = trak.tkhd?.matrix;
  return {
    codec: track.codec,
    codedWidth: track.video?.width ?? entry.width ?? 0, codedHeight: track.video?.height ?? entry.height ?? 0,
    displayWidth: Math.round(track.track_width), displayHeight: Math.round(track.track_height),
    matrix: m ? Array.from(m) : null,
    movieTimescale: info.timescale, mediaTimescale: track.timescale,
    edits, fragmented: info.isFragmented, description,
    samples: (trak.samples ?? []).map((s) => ({ cts: s.cts, dts: s.dts, duration: s.duration, offset: s.offset, size: s.size, isSync: s.is_sync })),
  };
}
```
  The avcC bytes are read from the file at the box's own position (`start + hdr_size .. start + size`), which avoids depending on mp4box's writer. If the browser check (Step 6) shows `description[0] !== 1`, switch to mp4box's writer instead (`const s = new DataStream(undefined, 0, Endianness.BIG_ENDIAN); avcC.write(s); description = new Uint8Array(s.buffer, 8);`, importing what the package exports) and record it in the report. If TypeScript rejects a field name of `Movie`/`Track`, read the declarations in `node_modules/mp4box/dist/*.d.mts` and adapt with a narrow cast like `TrakLike` (record it).
- [ ] **Step 5: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`** (the build must show mp4box in a separate chunk; it is only dynamically imported), ASCII/CRLF checks.
- [ ] **Step 6: Browser check.** The user's real files are not in the repo; generate an H.264 MP4 in the page with the app's own encoder. On `http://127.0.0.1:5173/` run:
```js
const { encodeClip } = await import('/src/export/encode.ts');
const { readMp4Track } = await import('/src/media/mp4Read.ts');
const { indexFromParsed } = await import('/src/media/mp4Index.ts');
const { qualifyClip } = await import('/src/media/fastDecode.ts');
const blob = await encodeClip({ width: 320, height: 180, fps: 24, durationSec: 3, audio: null, target: { kind: 'memory' },
  drawFrame: (ctx, _t, i) => { ctx.fillStyle = '#000'; ctx.fillRect(0, 0, 320, 180); ctx.fillStyle = '#fff'; ctx.font = '80px sans-serif'; ctx.fillText(String(i), 20, 120); } });
const p = await readMp4Track(blob);
const ix = indexFromParsed(p);
const sup = await VideoDecoder.isConfigSupported({ codec: ix.codec, codedWidth: ix.codedWidth, codedHeight: ix.codedHeight, description: ix.description });
({ codec: ix.codec, n: ix.samples.length, keys: ix.samples.filter((s) => s.key).length, firstPts: ix.samples.slice(0, 3).map((s) => s.pts),
   desc0: ix.description?.[0], descLen: ix.description?.length, edits: p.edits, display: [ix.displayWidth, ix.displayHeight],
   verdict: qualifyClip({ name: 'x.mp4', mime: 'video/mp4', width: 320, height: 180, index: ix, readError: null }), supported: sup.supported })
```
  Expect: codec `avc1.64...`, 72 samples, 2 keyframes (encodeClip makes one every 2 s), first times 0, 1/24, 2/24, `desc0` 1, display 320x180, verdict ok, supported true. Also decode the first keyframe once with a real `VideoDecoder` (configure with the same config, decode an `EncodedVideoChunk` of sample 0 read with `makeFileReader(blob)`, `flush()`) and confirm one output frame with timestamp 0 (close it). Then confirm a non-MP4 gives a reason: `readMp4Track(new Blob([new Uint8Array(5000)]))` rejects or returns null (either is fine: the qualify rules turn both into a reason). Report the numbers. No debugging hooks left.
- [ ] **Step 7: Commit** `feat: read MP4 sample tables with mp4box.js for the fast decode path` (only `app/package.json`, `app/package-lock.json`, `app/src/media/mp4Index.ts`, `app/src/media/mp4Read.ts`, `app/tests/mp4Index.test.ts`).

---

### Task 3: Window and decode planners

**Files:**
- Create: `app/src/media/decodePlan.ts`
- Test: `app/tests/decodePlan.test.ts` (create)

**Interfaces:**
- Consumes: `Mp4Index`, `orderSamples` (Task 1).
- Produces (`media/decodePlan.ts`):
```ts
export const MAX_WINDOW_FRAMES = 48;
export const MAX_WINDOW_BYTES = 128 * 1024 * 1024; // per loop slot
export const MIN_WINDOW_FRAMES = 4;
export const REVERSE_BLOCK_S = 2;
export const FORWARD_REACH = 8;
export const LOOKAHEAD = 8;
export interface WindowLimits { maxFrames: number }
export function windowLimits(width: number, height: number): WindowLimits;
export type IndexOrder = Pick<Mp4Index, 'samples' | 'decodeOrder'>;
export function keyframeAtOrBefore(ix: IndexOrder, d: number): number; // decode position
export interface SlotState { cached: ReadonlySet<number>; inFlight: ReadonlySet<number>; next: number | null; lastTarget: number | null }
export type Plan =
  | { kind: 'hit'; keepFrom: number; keepTo: number }
  | { kind: 'forward'; keepFrom: number; keepTo: number; feedTo: number }
  | { kind: 'jump'; from: number; keepFrom: number; keepTo: number; feedTo: number }
  | { kind: 'reverse'; from: number; keepFrom: number; keepTo: number; feedTo: number };
export function planRequest(ix: IndexOrder, st: SlotState, target: number, limits: WindowLimits): Plan;
export function evictions(cached: Iterable<number>, keepFrom: number, keepTo: number, target: number, maxFrames: number): number[];
export function keepOutput(idx: number, keepFrom: number, keepTo: number, cachedCount: number, alreadyCached: boolean, maxFrames: number): boolean;
```
  Indexes (`target`, `keepFrom`, `keepTo`, cache keys) are presentation indexes into `samples`; `from`, `feedTo`, `next` are decode positions.

Rules (exact):
- `windowLimits`: `clamp(floor(MAX_WINDOW_BYTES / max(1, w * h * 1.5)), 4, 48)`.
- `planRequest`: `backwards = lastTarget !== null && target < lastTarget`; forward keep = `[target, min(last, target + maxFrames - 1)]`.
  1. `cached.has(target)`: hit; keep = forward keep, or `[max(0, target - maxFrames + 1), target]` when backwards.
  2. backwards: a reverse block ending at the target: `keepFrom` walks down from the target while the block has fewer than `maxFrames` frames and the previous frame's pts is `>= pts(target) - REVERSE_BLOCK_S`; `feedTo` = the largest decode position of the block's samples; `from` = the keyframe at or before the smallest.
  3. `inFlight.has(target)`: forward.
  4. `next !== null && d >= next && (keyframeAtOrBefore(d) <= next || d - next <= FORWARD_REACH)` (d = decode position of the target): forward (continuing costs no more than a jump).
  5. otherwise: jump from `keyframeAtOrBefore(d)`.
  Forward and jump use `feedTo = min(last, d + LOOKAHEAD)` (the pump keeps feeding past it when the decoder holds frames for reordering).
- `evictions`: everything outside the keep range, then the frames farthest from the target while more than `maxFrames` remain; sorted ascending.
- `keepOutput`: not already cached, inside the keep range and the cache below `maxFrames`.

- [ ] **Step 1: Write the failing test** `app/tests/decodePlan.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { orderSamples } from '../src/media/fastDecode';
import {
  evictions, FORWARD_REACH, keepOutput, keyframeAtOrBefore, LOOKAHEAD, planRequest, windowLimits, type SlotState,
} from '../src/media/decodePlan';

function makeIx(order: number[], keys: number[], fps = 30) {
  return orderSamples(order.map((k, d) => ({ pts: k / fps, dts: d / fps, duration: 1 / fps, offset: d * 100, size: 100, key: keys.includes(k) })));
}
const range = (n: number) => Array.from({ length: n }, (_, i) => i);
const linear = (n: number, keyEvery: number) => makeIx(range(n), range(n).filter((i) => i % keyEvery === 0));
const LIN = linear(90, 30);
// Decode order with B-frames; keyframes at presentation frames 0 and 7 (decode positions 0 and 7).
const BF = makeIx([0, 3, 1, 2, 6, 4, 5, 7, 10, 8, 9, 11], [0, 7]);
const st = (o: Partial<SlotState> = {}): SlotState => ({ cached: new Set(), inFlight: new Set(), next: null, lastTarget: null, ...o });
const L10 = { maxFrames: 10 };

describe('windowLimits', () => {
  it('bounds the window by frames and bytes', () => {
    expect(windowLimits(640, 360).maxFrames).toBe(48);
    expect(windowLimits(1920, 1080).maxFrames).toBe(43);
    expect(windowLimits(3840, 2160).maxFrames).toBe(10);
    expect(windowLimits(16000, 9000).maxFrames).toBe(4);
  });
});

describe('keyframeAtOrBefore', () => {
  it('finds the keyframe at or before a decode position', () => {
    expect(keyframeAtOrBefore(LIN, 45)).toBe(30);
    expect(keyframeAtOrBefore(LIN, 30)).toBe(30);
    expect(keyframeAtOrBefore(LIN, 29)).toBe(0);
    expect(keyframeAtOrBefore(BF, 6)).toBe(0);
    expect(keyframeAtOrBefore(BF, 9)).toBe(7);
  });
});

describe('planRequest', () => {
  it('a fresh decoder jumps to the keyframe', () => {
    expect(planRequest(LIN, st(), 0, L10)).toEqual({ kind: 'jump', from: 0, keepFrom: 0, keepTo: 9, feedTo: LOOKAHEAD });
    expect(planRequest(LIN, st(), 45, L10)).toEqual({ kind: 'jump', from: 30, keepFrom: 45, keepTo: 54, feedTo: 45 + LOOKAHEAD });
  });
  it('a cached frame is a hit and moves the window', () => {
    expect(planRequest(LIN, st({ cached: new Set([5, 6]), lastTarget: 5, next: 14 }), 6, L10)).toEqual({ kind: 'hit', keepFrom: 6, keepTo: 15 });
    expect(planRequest(LIN, st({ cached: new Set([50, 51, 52]), lastTarget: 52 }), 51, L10)).toEqual({ kind: 'hit', keepFrom: 42, keepTo: 51 });
    expect(planRequest(LIN, st({ cached: new Set([89]), lastTarget: 88 }), 89, L10)).toEqual({ kind: 'hit', keepFrom: 89, keepTo: 89 });
  });
  it('keeps decoding forward when that is no more work than a jump', () => {
    expect(planRequest(LIN, st({ next: 7, lastTarget: 6 }), 7, L10).kind).toBe('forward');
    expect(planRequest(LIN, st({ next: 7, lastTarget: 6 }), 12, L10)).toEqual({ kind: 'forward', keepFrom: 12, keepTo: 21, feedTo: 20 });
    expect(planRequest(LIN, st({ next: 28, lastTarget: 27 }), 28 + FORWARD_REACH, L10).kind).toBe('forward');
    expect(planRequest(LIN, st({ inFlight: new Set([40]), next: 41, lastTarget: 39 }), 40, L10).kind).toBe('forward');
  });
  it('jumps when a keyframe lies between the feed point and a far target, or the frame was lost', () => {
    expect(planRequest(LIN, st({ next: 7, lastTarget: 6 }), 45, L10)).toMatchObject({ kind: 'jump', from: 30 });
    expect(planRequest(LIN, st({ next: 41, lastTarget: 34 }), 35, L10)).toMatchObject({ kind: 'jump', from: 30 });
    expect(planRequest(LIN, st({ next: null, lastTarget: 9 }), 10, L10)).toMatchObject({ kind: 'jump', from: 0 });
  });
  it('going backwards decodes a block ending at the target, bounded by the window and 2 s', () => {
    expect(planRequest(LIN, st({ lastTarget: 60, next: 61 }), 59, L10)).toEqual({ kind: 'reverse', from: 30, keepFrom: 50, keepTo: 59, feedTo: 59 });
    expect(planRequest(LIN, st({ lastTarget: 81 }), 80, { maxFrames: 100 })).toEqual({ kind: 'reverse', from: 0, keepFrom: 20, keepTo: 80, feedTo: 80 });
    expect(planRequest(LIN, st({ lastTarget: 6 }), 5, L10)).toEqual({ kind: 'reverse', from: 0, keepFrom: 0, keepTo: 5, feedTo: 5 });
  });
  it('reverse blocks with B-frames feed every decode position the block needs', () => {
    // block frames 8, 9, 10 sit at decode positions 9, 10, 8
    expect(planRequest(BF, st({ lastTarget: 11 }), 10, { maxFrames: 3 })).toEqual({ kind: 'reverse', from: 7, keepFrom: 8, keepTo: 10, feedTo: 10 });
    // frame 2 sits at decode position 3
    expect(planRequest(BF, st(), 2, L10)).toEqual({ kind: 'jump', from: 0, keepFrom: 2, keepTo: 11, feedTo: 11 });
  });
});

describe('evictions and keepOutput', () => {
  it('closes frames outside the keep range, then the farthest from the target', () => {
    expect(evictions(range(13).slice(1), 5, 14, 5, 6)).toEqual([1, 2, 3, 4, 11, 12]);
    expect(evictions([20, 21, 22, 23, 24, 25, 26, 27, 28, 29], 15, 25, 25, 10)).toEqual([26, 27, 28, 29]);
    expect(evictions([3, 4], 0, 9, 3, 10)).toEqual([]);
  });
  it('keeps an output only inside the range, once, below the cap', () => {
    expect(keepOutput(5, 0, 9, 3, false, 10)).toBe(true);
    expect(keepOutput(10, 0, 9, 3, false, 10)).toBe(false);
    expect(keepOutput(5, 0, 9, 3, true, 10)).toBe(false);
    expect(keepOutput(5, 0, 9, 10, false, 10)).toBe(false);
  });
});
```
- [ ] **Step 2: Run it, expect FAIL.**
- [ ] **Step 3: Implement** `app/src/media/decodePlan.ts` (CRLF):
```ts
import type { Mp4Index } from './fastDecode';

/** Per loop slot: at most this many decoded frames held, and at most this many bytes of them (w x h x 1.5 each). */
export const MAX_WINDOW_FRAMES = 48;
export const MAX_WINDOW_BYTES = 128 * 1024 * 1024;
export const MIN_WINDOW_FRAMES = 4;
/** Reverse playback decodes blocks of about this length (or the window, whichever is smaller). */
export const REVERSE_BLOCK_S = 2;
/** A forward request at most this many decode positions past the feed point keeps decoding instead of jumping. */
export const FORWARD_REACH = 8;
/** Forward decoding stays this many decode positions ahead of the request. */
export const LOOKAHEAD = 8;

export interface WindowLimits { maxFrames: number }

export function windowLimits(width: number, height: number): WindowLimits {
  const frameBytes = Math.max(1, width * height * 1.5);
  return { maxFrames: Math.max(MIN_WINDOW_FRAMES, Math.min(MAX_WINDOW_FRAMES, Math.floor(MAX_WINDOW_BYTES / frameBytes))) };
}

export type IndexOrder = Pick<Mp4Index, 'samples' | 'decodeOrder'>;

/** The decode position of the last keyframe at or before decode position d (0 when there is none). */
export function keyframeAtOrBefore(ix: IndexOrder, d: number): number {
  for (let p = Math.min(d, ix.decodeOrder.length - 1); p >= 0; p--) {
    if (ix.samples[ix.decodeOrder[p]].key) return p;
  }
  return 0;
}

export interface SlotState {
  cached: ReadonlySet<number>;
  inFlight: ReadonlySet<number>;
  /** The next decode position to feed; null when the decoder needs a keyframe (new, reset or flushed). */
  next: number | null;
  lastTarget: number | null;
}

export type Plan =
  | { kind: 'hit'; keepFrom: number; keepTo: number }
  | { kind: 'forward'; keepFrom: number; keepTo: number; feedTo: number }
  | { kind: 'jump'; from: number; keepFrom: number; keepTo: number; feedTo: number }
  | { kind: 'reverse'; from: number; keepFrom: number; keepTo: number; feedTo: number };

/** What one slot must do to show presentation frame `target`. See the rules in the plan (Task 3). */
export function planRequest(ix: IndexOrder, st: SlotState, target: number, limits: WindowLimits): Plan {
  const last = ix.samples.length - 1;
  const backwards = st.lastTarget !== null && target < st.lastTarget;
  const keepFrom = target;
  const keepTo = Math.min(last, target + limits.maxFrames - 1);
  if (st.cached.has(target)) {
    return backwards ? { kind: 'hit', keepFrom: Math.max(0, target - limits.maxFrames + 1), keepTo: target } : { kind: 'hit', keepFrom, keepTo };
  }
  if (backwards) {
    const minPts = ix.samples[target].pts - REVERSE_BLOCK_S;
    let from = target;
    while (from > 0 && target - from + 1 < limits.maxFrames && ix.samples[from - 1].pts >= minPts - 1e-9) from--;
    let dMin = Infinity, dMax = -Infinity;
    for (let i = from; i <= target; i++) {
      const p = ix.samples[i].decode;
      if (p < dMin) dMin = p;
      if (p > dMax) dMax = p;
    }
    return { kind: 'reverse', from: keyframeAtOrBefore(ix, dMin), keepFrom: from, keepTo: target, feedTo: dMax };
  }
  const d = ix.samples[target].decode;
  const feedTo = Math.min(last, d + LOOKAHEAD);
  if (st.inFlight.has(target)) return { kind: 'forward', keepFrom, keepTo, feedTo };
  if (st.next !== null && d >= st.next && (keyframeAtOrBefore(ix, d) <= st.next || d - st.next <= FORWARD_REACH)) {
    return { kind: 'forward', keepFrom, keepTo, feedTo };
  }
  return { kind: 'jump', from: keyframeAtOrBefore(ix, d), keepFrom, keepTo, feedTo };
}

/** Cached frames to close: outside [keepFrom, keepTo], then the farthest from the target while more than maxFrames remain. */
export function evictions(cached: Iterable<number>, keepFrom: number, keepTo: number, target: number, maxFrames: number): number[] {
  const out: number[] = [];
  const kept: number[] = [];
  for (const i of cached) (i < keepFrom || i > keepTo ? out : kept).push(i);
  kept.sort((a, b) => Math.abs(a - target) - Math.abs(b - target) || a - b);
  out.push(...kept.slice(maxFrames));
  return out.sort((a, b) => a - b);
}

/** Whether a decoded frame is kept: not already held, inside the keep range, and the window not full. */
export function keepOutput(idx: number, keepFrom: number, keepTo: number, cachedCount: number, alreadyCached: boolean, maxFrames: number): boolean {
  return !alreadyCached && idx >= keepFrom && idx <= keepTo && cachedCount < maxFrames;
}
```
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** `feat: window, jump and reverse-block planners for the fast decode path` (only `app/src/media/decodePlan.ts`, `app/tests/decodePlan.test.ts`).

---

### Task 4: Slot decoder with backpressure, stall detection and frame release

**Files:**
- Create: `app/src/media/frameCache.ts`, `app/tests/helpers/fakeDecoder.ts`
- Test: `app/tests/frameCache.test.ts` (create)

**Interfaces:**
- Consumes: `IndexedSample`, `Mp4Index`, `ptsUs` (Task 1); `planRequest`, `evictions`, `keepOutput`, `LOOKAHEAD`, `WindowLimits` (Task 3).
- Produces (`media/frameCache.ts`):
```ts
export interface FrameLike { readonly timestamp: number; close(): void }
export interface DecoderLike {
  readonly state: string; readonly decodeQueueSize: number;
  configure(config: VideoDecoderConfig): void; decode(chunk: EncodedVideoChunk): void;
  flush(): Promise<void>; reset(): void; close(): void;
  addEventListener(type: 'dequeue', fn: () => void): void; removeEventListener(type: 'dequeue', fn: () => void): void;
}
export interface DecodeDeps {
  makeDecoder(output: (f: FrameLike) => void, error: (e: unknown) => void): DecoderLike;
  makeChunk(s: IndexedSample, data: Uint8Array): EncodedVideoChunk;
  readBytes(offset: number, size: number): Promise<Uint8Array>;
  now(): number;
}
export interface SlotOptions { maxQueue?: number; stallMs?: number; pollMs?: number }
export const MAX_DECODE_QUEUE = 8;
export const STALL_MS = 5000;
export const POLL_MS = 250;
export const REORDER_SLACK = 16;
export class DecodeStallError extends Error {}
export class SlotDecoder {
  constructor(index: Mp4Index, config: VideoDecoderConfig, limits: WindowLimits, deps: DecodeDeps, opts?: SlotOptions);
  readonly stats: { fed: number; resets: number; flushes: number };
  get held(): number;
  frame(target: number): Promise<FrameLike>; // valid until the next frame() on this slot or close()
  close(): void;
}
```
- Produces (`tests/helpers/fakeDecoder.ts`): `FrameLog`, `FakeFrame`, `FakeOptions { reorder?: number; silent?: boolean; failOnTs?: number; queued?: boolean }`, `FakeDecoder`, `fakeEnv(o?) => { log, decoders, deps }`, `indexFrom(order, keys, fps?)`, `linearIndex(n, keyEvery, fps?)` (640x360 indexes).

Behaviour (exact):
- `frame(target)`: plan with `planRequest`; set the keep range; close `evictions`; `jump`/`reverse` restart the decoder at `from` (a fresh decoder is created and configured; an existing one is `reset()` + `configure()` and counts in `stats.resets`); anything but a hit runs the pump; then, unless the request went backwards, top up: feed without waiting while the next decode position is `<= decode(target) + LOOKAHEAD`, the queue is at most `maxQueue` and fewer than `maxFrames` frames are held.
- Pump: until the target is held: throw when closed (`'decoder closed'`), failed (the stored error) or no output for `stallMs` (`DecodeStallError`, message `'decoder stalled'`). Feed the next decode position while it is within the limit (`feedTo` for a reverse block, else `min(last, feedTo + REORDER_SLACK)` with `REORDER_SLACK = 16`, the deepest H.264 reorder) and fewer than `maxFrames` frames are held (only held frames count: frames still inside the decoder are bounded by the queue and its reorder buffer, and outputs outside the keep range are closed at once, so counting them could deadlock a full reverse block with B-frames), waiting on `dequeue` (or `pollMs`) while `decodeQueueSize > maxQueue`. Otherwise wait for an output (or `pollMs`); a reverse block that has fed everything flushes at once; a forward pump that cannot feed and saw no output in `pollMs` flushes once. A flush that does not finish within `stallMs` is a stall; after a flush the decoder needs a keyframe (`next = null`). Nothing in flight and nothing left to feed: `'frame not produced'`.
- Output: the frame's timestamp maps back to its sample (`ptsUs`); kept when `keepOutput` says so, otherwise closed at once (frames before the target in a jump, frames outside a reverse block, any output after `close()`).
- Errors from the decoder (callback or a throwing `decode`) are sticky: every later `frame()` rejects with the same error.
- `close()`: closes every held frame and the decoder; pending outputs that still arrive are closed.

- [ ] **Step 1: Write the fake decoder** `app/tests/helpers/fakeDecoder.ts` (CRLF):
```ts
import type { DecodeDeps, DecoderLike, FrameLike } from '../../src/media/frameCache';
import { orderSamples, ptsUs, type Mp4Index } from '../../src/media/fastDecode';

export interface FrameLog { open: number; created: number }

export class FakeFrame implements FrameLike {
  closed = false;
  constructor(readonly timestamp: number, private readonly log: FrameLog) { log.open++; log.created++; }
  close(): void { if (!this.closed) { this.closed = true; this.log.open--; } }
}

export interface FakeOptions {
  /** Frames held back for reordering before output (like a decoder with B-frames). */
  reorder?: number;
  /** Never outputs anything and never finishes a flush. */
  silent?: boolean;
  /** Reports a decoder error when the chunk with this timestamp is decoded. */
  failOnTs?: number;
  /** Chunks wait in a queue (decodeQueueSize, 'dequeue' events) and are processed one per timer tick. */
  queued?: boolean;
}

/** A VideoDecoder stand-in: outputs in presentation order on a microtask, honours reset/flush/close like WebCodecs. */
export class FakeDecoder implements DecoderLike {
  state: 'unconfigured' | 'configured' | 'closed' = 'unconfigured';
  decodeQueueSize = 0;
  declare ondequeue?: null;
  /** Chunk timestamps in the order decode() accepted them (across resets). */
  readonly fed: number[] = [];
  resets = 0;
  maxQueueSeen = 0;
  private held: number[] = [];
  private pending: { timestamp: number; type: string }[] = [];
  private ticking = false;
  private gen = 0;
  private needKey = true;
  private readonly listeners = new Set<() => void>();
  constructor(private readonly output: (f: FrameLike) => void, private readonly error: (e: unknown) => void, private readonly log: FrameLog, private readonly o: FakeOptions) {
    if (o.queued) this.ondequeue = null;
  }
  configure(): void { this.state = 'configured'; this.needKey = true; }
  decode(chunk: EncodedVideoChunk): void {
    if (this.state !== 'configured') throw new Error(`decode in state ${this.state}`);
    const c = chunk as unknown as { timestamp: number; type: string };
    if (this.needKey && c.type !== 'key') throw new Error('key frame required');
    this.needKey = false;
    if (this.o.queued) {
      this.pending.push(c);
      this.decodeQueueSize = this.pending.length;
      this.maxQueueSeen = Math.max(this.maxQueueSeen, this.decodeQueueSize);
      this.tick();
      return;
    }
    this.accept(c.timestamp);
  }
  private tick(): void {
    if (this.ticking) return;
    this.ticking = true;
    const g = this.gen;
    setTimeout(() => {
      this.ticking = false;
      if (g !== this.gen) return;
      const c = this.pending.shift();
      this.decodeQueueSize = this.pending.length;
      if (c) this.accept(c.timestamp);
      for (const fn of [...this.listeners]) fn();
      if (this.pending.length) this.tick();
    }, 0);
  }
  private accept(ts: number): void {
    this.fed.push(ts);
    if (this.o.failOnTs !== undefined && ts === this.o.failOnTs) {
      const g = this.gen;
      queueMicrotask(() => { if (g === this.gen) { this.state = 'closed'; this.error(new Error('fake decode error')); } });
      return;
    }
    if (this.o.silent) return;
    this.held.push(ts);
    this.held.sort((a, b) => a - b);
    while (this.held.length > (this.o.reorder ?? 0)) this.emit(this.held.shift()!);
  }
  private emit(ts: number): void {
    const g = this.gen;
    queueMicrotask(() => { if (g === this.gen && this.state === 'configured') this.output(new FakeFrame(ts, this.log)); });
  }
  async flush(): Promise<void> {
    if (this.o.silent) return new Promise<void>(() => undefined);
    while (this.pending.length) await new Promise((r) => setTimeout(r, 1));
    while (this.held.length) this.emit(this.held.shift()!);
    this.needKey = true;
    await Promise.resolve();
    await Promise.resolve();
  }
  reset(): void { this.gen++; this.held = []; this.pending = []; this.decodeQueueSize = 0; this.resets++; this.state = 'unconfigured'; }
  close(): void { this.gen++; this.held = []; this.pending = []; this.decodeQueueSize = 0; this.state = 'closed'; }
  addEventListener(_type: 'dequeue', fn: () => void): void { this.listeners.add(fn); }
  removeEventListener(_type: 'dequeue', fn: () => void): void { this.listeners.delete(fn); }
}

export function fakeEnv(o: FakeOptions = {}) {
  const log: FrameLog = { open: 0, created: 0 };
  const decoders: FakeDecoder[] = [];
  const deps: DecodeDeps = {
    makeDecoder: (output, error) => { const d = new FakeDecoder(output, error, log, o); decoders.push(d); return d; },
    makeChunk: (s, _data) => ({ type: s.key ? 'key' : 'delta', timestamp: ptsUs(s) }) as unknown as EncodedVideoChunk,
    readBytes: async (_offset, size) => new Uint8Array(size),
    now: () => Date.now(),
  };
  return { log, decoders, deps };
}

/** An index whose decode position d holds presentation frame order[d]; `keys` are presentation frames. */
export function indexFrom(order: number[], keys: number[], fps = 30): Mp4Index {
  const { samples, decodeOrder } = orderSamples(order.map((k, d) => ({ pts: k / fps, dts: d / fps, duration: 1 / fps, offset: d * 100, size: 100, key: keys.includes(k) })));
  return {
    codec: 'avc1.640028', codedWidth: 640, codedHeight: 360, displayWidth: 640, displayHeight: 360,
    rotated: false, fragmented: false, editListOk: true, description: new Uint8Array([1, 100, 0, 40, 255, 225, 0]),
    samples, decodeOrder,
  };
}

export function linearIndex(n: number, keyEvery: number, fps = 30): Mp4Index {
  const all = Array.from({ length: n }, (_, i) => i);
  return indexFrom(all, all.filter((i) => i % keyEvery === 0), fps);
}
```
- [ ] **Step 2: Write the failing test** `app/tests/frameCache.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { ptsUs, type Mp4Index } from '../src/media/fastDecode';
import { SlotDecoder } from '../src/media/frameCache';
import { fakeEnv, indexFrom, linearIndex, type FakeOptions } from './helpers/fakeDecoder';

const CONFIG = { codec: 'avc1.640028' } as VideoDecoderConfig;
const FAST = { pollMs: 1, stallMs: 200 };
function slot(index: Mp4Index, maxFrames = 48, o: FakeOptions = {}, opts = FAST) {
  const env = fakeEnv(o);
  return { s: new SlotDecoder(index, CONFIG, { maxFrames }, env.deps, opts), ...env };
}
const ts = (ix: Mp4Index, i: number) => ptsUs(ix.samples[i]);

describe('SlotDecoder', () => {
  it('plays forward decoding every frame once and keeping a bounded window', async () => {
    const ix = linearIndex(90, 30);
    const { s, log, decoders } = slot(ix, 12);
    for (let i = 0; i < 90; i++) {
      const f = await s.frame(i);
      expect(f.timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(12);
    }
    expect(decoders).toHaveLength(1);
    expect(decoders[0].resets).toBe(0);
    expect(s.stats.fed).toBe(90);
    expect(decoders[0].fed).toEqual(ix.samples.map((x) => ptsUs(x)));
    s.close();
    expect(log.open).toBe(0);
  });
  it('a 60 fps export over 30 fps footage gets the same frame twice without extra decoding', async () => {
    const ix = linearIndex(90, 30);
    const { s } = slot(ix);
    for (let i = 0; i < 60; i += 2) {
      const a = await s.frame(i / 2);
      const b = await s.frame(i / 2);
      expect(b).toBe(a);
    }
    expect(s.stats.fed).toBeLessThanOrEqual(39);
  });
  it('a jump resets the decoder at the keyframe before the target', async () => {
    const ix = linearIndex(90, 30);
    const { s, decoders } = slot(ix);
    for (let i = 0; i <= 5; i++) await s.frame(i);
    const before = decoders[0].fed.length;
    expect((await s.frame(75)).timestamp).toBe(ts(ix, 75));
    expect(decoders[0].resets).toBe(1);
    expect(decoders[0].fed[before]).toBe(ts(ix, 60));
  });
  it('plays backwards from blocks, never one seek per frame', async () => {
    const ix = linearIndex(90, 30);
    const { s, log } = slot(ix, 48);
    for (let i = 89; i >= 0; i--) {
      expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(48);
    }
    expect(s.stats.fed).toBeLessThanOrEqual(140);
    s.close();
    expect(log.open).toBe(0);
  });
  it('a small window still serves every frame backwards and never holds more than it allows', async () => {
    const ix = linearIndex(60, 30);
    const { s } = slot(ix, 6);
    for (let i = 59; i >= 0; i--) {
      expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
      expect(s.held).toBeLessThanOrEqual(6);
    }
  });
  it('frames stored out of order (B-frames) come out right forwards and backwards', async () => {
    const ix = indexFrom([0, 3, 1, 2, 6, 4, 5, 7, 10, 8, 9, 11], [0, 7]);
    const fwd = slot(ix, 48, { reorder: 2 });
    for (let i = 0; i < 12; i++) expect((await fwd.s.frame(i)).timestamp).toBe(ts(ix, i));
    const back = slot(ix, 48, { reorder: 2 });
    for (let i = 11; i >= 0; i--) expect((await back.s.frame(i)).timestamp).toBe(ts(ix, i));
    fwd.s.close(); back.s.close();
    expect(fwd.log.open + back.log.open).toBe(0);
  });
  it('waits for the decoder queue instead of piling chunks into it', async () => {
    const ix = linearIndex(60, 30);
    const { s, decoders } = slot(ix, 48, { queued: true }, { ...FAST, maxQueue: 2 } as typeof FAST);
    for (let i = 0; i < 40; i++) expect((await s.frame(i)).timestamp).toBe(ts(ix, i));
    expect(decoders[0].maxQueueSeen).toBeLessThanOrEqual(3);
  });
  it('a decoder error rejects this and every later request, and everything is released', async () => {
    const ix = linearIndex(90, 30);
    const { s, log } = slot(ix, 48, { failOnTs: ts(ix, 10) });
    await expect(s.frame(20)).rejects.toThrow(/fake decode error|decode in state/);
    await expect(s.frame(0)).rejects.toThrow();
    s.close();
    expect(log.open).toBe(0);
  });
  it('a decoder that stops producing frames is reported as stalled', async () => {
    const { s } = slot(linearIndex(90, 30), 8, { silent: true });
    await expect(s.frame(3)).rejects.toThrow('decoder stalled');
  });
  it('close during a request rejects it and releases every frame', async () => {
    const ix = linearIndex(90, 30);
    const { s, log } = slot(ix);
    await s.frame(0);
    const p = s.frame(40);
    s.close();
    await expect(p).rejects.toThrow('decoder closed');
    expect(log.open).toBe(0);
    await expect(s.frame(1)).rejects.toThrow('decoder closed');
  });
});
```
- [ ] **Step 3: Run it, expect FAIL.**
- [ ] **Step 4: Implement** `app/src/media/frameCache.ts` (CRLF):
```ts
import { evictions, keepOutput, LOOKAHEAD, planRequest, type WindowLimits } from './decodePlan';
import { ptsUs, type IndexedSample, type Mp4Index } from './fastDecode';

/** The part of a VideoFrame the cache needs (fakes in tests). */
export interface FrameLike { readonly timestamp: number; close(): void }

/** The part of a VideoDecoder the cache needs (fakes in tests). */
export interface DecoderLike {
  readonly state: string;
  readonly decodeQueueSize: number;
  configure(config: VideoDecoderConfig): void;
  decode(chunk: EncodedVideoChunk): void;
  flush(): Promise<void>;
  reset(): void;
  close(): void;
  addEventListener(type: 'dequeue', fn: () => void): void;
  removeEventListener(type: 'dequeue', fn: () => void): void;
}

/** Everything browser-specific, injected so node tests can run the real cache logic. */
export interface DecodeDeps {
  makeDecoder(output: (f: FrameLike) => void, error: (e: unknown) => void): DecoderLike;
  makeChunk(s: IndexedSample, data: Uint8Array): EncodedVideoChunk;
  readBytes(offset: number, size: number): Promise<Uint8Array>;
  now(): number;
}

export interface SlotOptions { maxQueue?: number; stallMs?: number; pollMs?: number }

export const MAX_DECODE_QUEUE = 8;
export const STALL_MS = 5000;
export const POLL_MS = 250;
/** Forward pumping may feed this far past feedTo while a decoder holds frames back for reordering. */
export const REORDER_SLACK = 16;

export class DecodeStallError extends Error {
  constructor() { super('decoder stalled'); this.name = 'DecodeStallError'; }
}

const asError = (e: unknown): Error => (e instanceof Error ? e : new Error(String(e)));

/**
 * One decoder for one loop slot of one clip, with a window of decoded frames keyed by presentation index.
 * Forward requests keep decoding ahead; jumps restart at the keyframe before the target; backward requests decode
 * a block ending at the target and serve it backwards. Frames that leave the window are closed at once.
 */
export class SlotDecoder {
  readonly stats = { fed: 0, resets: 0, flushes: 0 };
  private dec: DecoderLike | null = null;
  private readonly cache = new Map<number, FrameLike>();
  private readonly inFlight = new Set<number>();
  private readonly usToIdx = new Map<number, number>();
  private next: number | null = null;
  private lastTarget: number | null = null;
  private keepFrom = 0;
  private keepTo = -1;
  private failure: Error | null = null;
  private closed = false;
  private lastProgress = 0;
  private progressMark = 0;
  private wake: (() => void) | null = null;
  private readonly maxQueue: number;
  private readonly stallMs: number;
  private readonly pollMs: number;

  constructor(
    private readonly index: Mp4Index,
    private readonly config: VideoDecoderConfig,
    private readonly limits: WindowLimits,
    private readonly deps: DecodeDeps,
    opts: SlotOptions = {},
  ) {
    this.maxQueue = opts.maxQueue ?? MAX_DECODE_QUEUE;
    this.stallMs = opts.stallMs ?? STALL_MS;
    this.pollMs = opts.pollMs ?? POLL_MS;
    index.samples.forEach((s, i) => this.usToIdx.set(ptsUs(s), i));
  }

  /** Frames currently held. */
  get held(): number { return this.cache.size; }

  /** The decoded frame for presentation index `target`. Valid until the next frame() on this slot or close(). */
  async frame(target: number): Promise<FrameLike> {
    if (this.closed) throw new Error('decoder closed');
    if (this.failure) throw this.failure;
    if (!(target >= 0 && target < this.index.samples.length)) throw new Error(`no frame ${target}`);
    const backwards = this.lastTarget !== null && target < this.lastTarget;
    const plan = planRequest(this.index, { cached: new Set(this.cache.keys()), inFlight: this.inFlight, next: this.next, lastTarget: this.lastTarget }, target, this.limits);
    this.lastTarget = target;
    this.keepFrom = plan.keepFrom;
    this.keepTo = plan.keepTo;
    for (const i of evictions(this.cache.keys(), plan.keepFrom, plan.keepTo, target, this.limits.maxFrames)) this.drop(i);
    if (plan.kind === 'jump' || plan.kind === 'reverse') this.restart(plan.from);
    if (plan.kind !== 'hit') await this.produce(target, plan.kind === 'reverse', plan.feedTo);
    const f = this.cache.get(target);
    if (!f) throw new Error('frame not produced');
    if (!backwards) await this.topUp(Math.min(this.index.samples.length - 1, this.index.samples[target].decode + LOOKAHEAD));
    if (this.closed) throw new Error('decoder closed');
    return f;
  }

  /** Closes every held frame and the decoder. Later requests reject. */
  close(): void {
    this.closed = true;
    for (const f of this.cache.values()) f.close();
    this.cache.clear();
    this.inFlight.clear();
    if (this.dec && this.dec.state !== 'closed') {
      try { this.dec.close(); } catch { /* already closed */ }
    }
    this.dec = null;
    this.signal();
  }

  private decoder(): DecoderLike {
    if (!this.dec) {
      this.dec = this.deps.makeDecoder((f) => this.onOutput(f), (e) => this.onError(e));
      this.dec.configure(this.config);
      this.next = null;
    }
    return this.dec;
  }

  private restart(from: number): void {
    const fresh = this.dec === null;
    const dec = this.decoder();
    if (!fresh) {
      dec.reset();
      dec.configure(this.config);
      this.stats.resets++;
    }
    this.inFlight.clear();
    this.next = from;
  }

  private drop(i: number): void {
    this.cache.get(i)?.close();
    this.cache.delete(i);
  }

  private onOutput(f: FrameLike): void {
    this.progressMark++;
    this.lastProgress = this.deps.now();
    const idx = this.usToIdx.get(f.timestamp);
    if (idx !== undefined) this.inFlight.delete(idx);
    if (this.closed || idx === undefined || !keepOutput(idx, this.keepFrom, this.keepTo, this.cache.size, this.cache.has(idx), this.limits.maxFrames)) f.close();
    else this.cache.set(idx, f);
    this.signal();
  }

  private onError(e: unknown): void {
    if (!this.failure) this.failure = asError(e);
    this.signal();
  }

  private signal(): void {
    const w = this.wake;
    this.wake = null;
    w?.();
  }

  private waitProgress(): Promise<void> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => { this.wake = null; resolve(); }, this.pollMs);
      this.wake = () => { clearTimeout(timer); resolve(); };
    });
  }

  /** One wait for the decoder's 'dequeue' event (or pollMs); the caller re-checks the queue and the stall clock. */
  private waitDequeue(dec: DecoderLike): Promise<void> {
    return new Promise((resolve) => {
      const done = () => { clearTimeout(timer); dec.removeEventListener('dequeue', done); resolve(); };
      const timer = setTimeout(done, this.pollMs);
      dec.addEventListener('dequeue', done);
    });
  }

  private async feed(pos: number): Promise<void> {
    const idx = this.index.decodeOrder[pos];
    const s = this.index.samples[idx];
    const data = await this.deps.readBytes(s.offset, s.size);
    if (this.closed || this.failure || this.next !== pos || !this.dec) return; // reset, failed or closed while reading
    this.inFlight.add(idx);
    this.next = pos + 1;
    this.stats.fed++;
    try {
      this.dec.decode(this.deps.makeChunk(s, data));
    } catch (e) {
      this.inFlight.delete(idx);
      if (!this.failure) this.failure = asError(e);
    }
  }

  private async flush(dec: DecoderLike): Promise<void> {
    this.stats.flushes++;
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      await Promise.race([
        dec.flush(),
        new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new DecodeStallError()), this.stallMs); }),
      ]);
    } catch (e) {
      if (this.closed) throw new Error('decoder closed');
      if (!this.failure) this.failure = asError(e);
      throw this.failure;
    } finally {
      if (timer !== undefined) clearTimeout(timer);
    }
    this.next = null; // a flushed decoder needs a keyframe next
  }

  private async produce(target: number, block: boolean, feedTo: number): Promise<void> {
    const limit = block ? feedTo : Math.min(this.index.samples.length - 1, feedTo + REORDER_SLACK);
    let flushed = false;
    this.lastProgress = this.deps.now();
    while (!this.cache.has(target)) {
      if (this.closed) throw new Error('decoder closed');
      if (this.failure) throw this.failure;
      if (this.deps.now() - this.lastProgress > this.stallMs) throw new DecodeStallError();
      const dec = this.decoder();
      // Only held frames count; the keep range (<= maxFrames wide) contains the target, so a full window holds it.
      const room = this.cache.size < this.limits.maxFrames;
      if (this.next !== null && this.next <= limit && room) {
        if (dec.decodeQueueSize > this.maxQueue) { await this.waitDequeue(dec); continue; }
        await this.feed(this.next);
        continue;
      }
      const allFed = this.next === null || this.next > limit;
      if (this.inFlight.size === 0 && allFed) throw new Error('frame not produced');
      const mark = this.progressMark;
      if (!(block && allFed && !flushed)) await this.waitProgress();
      if (this.progressMark !== mark) continue;
      if (!flushed && (allFed || !room)) {
        flushed = true;
        await this.flush(dec);
      }
    }
  }

  private async topUp(feedTo: number): Promise<void> {
    const dec = this.dec;
    if (!dec) return;
    while (!this.closed && !this.failure && this.next !== null && this.next <= feedTo
      && dec.decodeQueueSize <= this.maxQueue && this.cache.size < this.limits.maxFrames) {
      await this.feed(this.next);
    }
  }
}
```
  Note: in the backpressure test the options object is cast because `FAST` has no `maxQueue`; if TypeScript complains, type `FAST` as `SlotOptions` (import it) and drop the cast. If a test exposes a hang, debug with superpowers:systematic-debugging before changing a rule, and keep every rule listed above.
- [ ] **Step 5: Run the test, `npx tsc --noEmit`, the full suite (the new tests finish in well under 5 s), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 6: Commit** `feat: slot decoder with a bounded frame window, backpressure and stall detection` (only `app/src/media/frameCache.ts`, `app/tests/helpers/fakeDecoder.ts`, `app/tests/frameCache.test.ts`).

---

### Task 5: Fast decode in the export

**Files:**
- Create: `app/src/media/decodedVideo.ts`, `app/src/media/exportDecode.ts`, `app/src/media/decodeEnv.ts`
- Modify: `app/src/media/sources.ts`, `app/src/export/exportProject.ts`
- Test: `app/tests/exportDecode.test.ts` (create)

**Interfaces:**
- Consumes: `frameIndexAt`, `qualifyClip`, `isMp4Container`, `ptsUs`, `ClipDecode`, `formatDecodeReport`, `SEEK_SELECTED`, `Mp4Index` (Task 1); `readMp4Track` (Task 2), `indexFromParsed`, `makeFileReader` (Task 2); `windowLimits` (Task 3); `SlotDecoder`, `DecodeDeps`, `FrameLike`, `SlotOptions` (Task 4); `mediaTimeFor`, `exportLayers` (`media/sources.ts`); `LoopLayer` (`media/loop.ts`); `BackgroundLayer` (`renderer/renderFrame.ts`).
- Produces:
```ts
// media/decodedVideo.ts
export class DecodedVideo {
  constructor(item: MediaItem, index: Mp4Index, config: VideoDecoderConfig, makeDeps: () => DecodeDeps, opts?: SlotOptions);
  readonly item: MediaItem; readonly index: Mp4Index;
  targets(layers: readonly LoopLayer[]): number[];
  frames(layers: readonly LoopLayer[]): Promise<FrameLike[]>;
  release(): void;
  get live(): boolean;
}
// media/exportDecode.ts
export type VideoDecodeMode = 'auto' | 'seek';
export const MAX_LIVE_VIDEOS = 2;
export interface DecodeEnv { prepare(item: MediaItem): Promise<DecodedVideo | { reason: string }> }
export class ExportDecodeSession {
  constructor(mode: VideoDecodeMode, env: DecodeEnv, onChange?: (clips: ClipDecode[]) => void);
  layers(item: MediaItem, layers: readonly LoopLayer[]): Promise<BackgroundLayer[] | null>; // null: use the seek path
  report(): ClipDecode[];
  reportLine(): string | null;
  close(): void;
}
// media/decodeEnv.ts
export const DECODE_HW: HardwareAcceleration;
export function browserDecodeEnv(): DecodeEnv;
// media/sources.ts (changed signature, default keeps today's behaviour)
export async function exportLayers(item: MediaItem | null, layerTime: number, session?: ExportDecodeSession | null): Promise<BackgroundLayer[]>;
// export/exportProject.ts: ExportRequest gains
videoDecode?: VideoDecodeMode;                       // default 'auto'
onDecodeReport?: (clips: ClipDecode[]) => void;      // called whenever a clip's path is chosen or changes
```

- [ ] **Step 1: Write the failing test** `app/tests/exportDecode.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { DecodedVideo } from '../src/media/decodedVideo';
import { ExportDecodeSession, type DecodeEnv } from '../src/media/exportDecode';
import { ptsUs, SEEK_SELECTED, type ClipDecode } from '../src/media/fastDecode';
import type { MediaItem } from '../src/media/mediaTypes';
import { exportLayers } from '../src/media/sources';
import { fakeEnv, linearIndex, type FakeOptions } from './helpers/fakeDecoder';

const CONFIG = { codec: 'avc1.640028' } as VideoDecoderConfig;
const IX = linearIndex(90, 30);
const item = (id: string, over: Partial<MediaItem> = {}) => ({
  id, name: `${id}.mp4`, kind: 'video', file: {} as File, url: '', width: 640, height: 360, duration: 3,
  tags: [], thumb: '', inPoint: 0, outPoint: 3, ...over,
}) as MediaItem;
const at = (time: number, slot: 0 | 1 = 0, alpha = 1) => [{ time, alpha, slot }];
const tsOf = (layers: { source: CanvasImageSource }[] | null) => (layers ?? []).map((l) => (l.source as unknown as { timestamp: number }).timestamp);

function env(o: FakeOptions = {}, reasons: Record<string, string> = {}) {
  const fake = fakeEnv(o);
  const prepared: DecodedVideo[] = [];
  const e: DecodeEnv = {
    async prepare(it) {
      if (reasons[it.id]) return { reason: reasons[it.id] };
      const v = new DecodedVideo(it, IX, CONFIG, () => fake.deps, { pollMs: 1, stallMs: 200 });
      prepared.push(v);
      return v;
    },
  };
  return { e, fake, prepared };
}

describe('DecodedVideo', () => {
  it('maps layer time through the in point and clamps inside the out point', () => {
    const v = new DecodedVideo(item('a'), IX, CONFIG, () => fakeEnv().deps);
    expect(v.targets(at(1))).toEqual([30]);
    expect(new DecodedVideo(item('a', { inPoint: 0.5 }), IX, CONFIG, () => fakeEnv().deps).targets(at(1))).toEqual([45]);
    expect(v.targets(at(5))).toEqual([89]);
  });
});

describe('ExportDecodeSession', () => {
  it('serves decoded frames for a qualifying clip and reports it', async () => {
    const { e } = env();
    const changes: ClipDecode[][] = [];
    const s = new ExportDecodeSession('auto', e, (c) => changes.push(c));
    const r = await s.layers(item('a'), at(1));
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[30])]);
    expect(r![0]).toMatchObject({ width: 640, height: 360, alpha: 1 });
    expect(s.report()).toEqual([{ id: 'a', name: 'a.mp4', fast: true, reason: null }]);
    expect(s.reportLine()).toBe('Fast video decode: 1 of 1 clip.');
    expect(changes).toHaveLength(1);
    s.close();
  });
  it('the loop crossfade decodes both positions on their own slots', async () => {
    const { e, fake } = env();
    const s = new ExportDecodeSession('auto', e);
    const r = await s.layers(item('a'), [{ time: 2.9, alpha: 1, slot: 0 }, { time: 0.1, alpha: 0.2, slot: 1 }]);
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[87]), ptsUs(IX.samples[3])]);
    expect(r![1].alpha).toBe(0.2);
    expect(fake.decoders).toHaveLength(2);
    s.close();
    expect(fake.log.open).toBe(0);
  });
  it('the seek switch uses the seek path for every clip without preparing anything', async () => {
    const { e, prepared } = env();
    const s = new ExportDecodeSession('seek', e);
    expect(await s.layers(item('a'), at(1))).toBeNull();
    expect(prepared).toHaveLength(0);
    expect(s.report()).toEqual([{ id: 'a', name: 'a.mp4', fast: false, reason: SEEK_SELECTED }]);
    expect(s.reportLine()).toBe('Fast video decode: off (seek path selected).');
  });
  it('a clip that does not qualify falls back with its reason', async () => {
    const { e } = env({}, { b: 'codec hevc' });
    const s = new ExportDecodeSession('auto', e);
    expect(await s.layers(item('b'), at(1))).toBeNull();
    expect(await s.layers(item('a'), at(1))).not.toBeNull();
    expect(s.reportLine()).toBe('Fast video decode: 1 of 2 clips. Seek path: b.mp4 (codec hevc).');
    s.close();
  });
  it('a preparation error falls back too', async () => {
    const s = new ExportDecodeSession('auto', { prepare: async () => { throw new Error('boom'); } });
    expect(await s.layers(item('a'), at(1))).toBeNull();
    expect(s.report()[0]).toMatchObject({ fast: false, reason: 'cannot prepare (boom)' });
  });
  it('a decoder failure mid-export switches that clip to the seek path from then on and releases its frames', async () => {
    const { e, fake } = env({ failOnTs: ptsUs(IX.samples[70]) });
    const changes: ClipDecode[][] = [];
    const s = new ExportDecodeSession('auto', e, (c) => changes.push(c));
    expect(await s.layers(item('a'), at(0))).not.toBeNull();
    expect(await s.layers(item('a'), at(2.5))).toBeNull();
    expect(s.report()[0].fast).toBe(false);
    expect(s.report()[0].reason).toMatch(/^decoder failed \(/);
    expect(changes).toHaveLength(2);
    expect(fake.log.open).toBe(0);
    const fed = fake.decoders.reduce((n, d) => n + d.fed.length, 0);
    expect(await s.layers(item('a'), at(0.5))).toBeNull();
    expect(fake.decoders.reduce((n, d) => n + d.fed.length, 0)).toBe(fed);
  });
  it('keeps at most two clips decoding and releases the least recently used', async () => {
    const { e, prepared } = env();
    const s = new ExportDecodeSession('auto', e);
    await s.layers(item('a'), at(0));
    await s.layers(item('b'), at(0));
    await s.layers(item('c'), at(0));
    expect(prepared.map((v) => v.live)).toEqual([false, true, true]);
    expect(tsOf(await s.layers(item('a'), at(1)))).toEqual([ptsUs(IX.samples[30])]);
    expect(prepared.map((v) => v.live)).toEqual([true, false, true]);
    expect(s.report().every((c) => c.fast)).toBe(true);
    s.close();
  });
  it('close releases every frame and later requests use the seek path', async () => {
    const { e, fake } = env();
    const s = new ExportDecodeSession('auto', e);
    await s.layers(item('a'), at(1));
    s.close();
    expect(fake.log.open).toBe(0);
    expect(await s.layers(item('a'), at(1.5))).toBeNull();
  });
});

describe('exportLayers with a session', () => {
  it('uses the decoded frame for a video', async () => {
    const { e } = env();
    const s = new ExportDecodeSession('auto', e);
    const r = await exportLayers(item('a'), 1, s);
    expect(tsOf(r)).toEqual([ptsUs(IX.samples[30])]);
    s.close();
  });
});
```
- [ ] **Step 2: Run it, expect FAIL.**
- [ ] **Step 3: Implement.**
  `app/src/media/decodedVideo.ts` (CRLF):
```ts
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

  /** The source frame each layer shows: the same media time as the seek path (mediaTimeFor), then frameIndexAt. */
  targets(layers: readonly LoopLayer[]): number[] {
    return layers.map((l) => frameIndexAt(this.index.samples, mediaTimeFor(this.item, l.time)));
  }

  async frames(layers: readonly LoopLayer[]): Promise<FrameLike[]> {
    const targets = this.targets(layers);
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
```
  `app/src/media/exportDecode.ts` (CRLF):
```ts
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
      return layers.map((l, k) => ({ source: frames[k] as unknown as VideoFrame, width: item.width, height: item.height, alpha: l.alpha }));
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
```
  `app/src/media/decodeEnv.ts` (CRLF; browser only):
```ts
import { DecodedVideo } from './decodedVideo';
import type { DecodeEnv } from './exportDecode';
import { isMp4Container, ptsUs, qualifyClip, type Mp4Index } from './fastDecode';
import type { DecodeDeps } from './frameCache';
import { indexFromParsed, makeFileReader } from './mp4Index';
import { readMp4Track } from './mp4Read';

/**
 * Software decoding keeps decoded frames out of the small hardware picture pool, so holding a reverse block of
 * frames cannot stall the decoder. Measured against 'no-preference' on the soak page (see the spec's deviations).
 */
export const DECODE_HW: HardwareAcceleration = 'prefer-software';

export function browserDecodeEnv(): DecodeEnv {
  return {
    async prepare(item) {
      if (typeof VideoDecoder === 'undefined' || typeof EncodedVideoChunk === 'undefined') return { reason: 'WebCodecs not available' };
      if (!isMp4Container(item.name, item.file.type)) return { reason: 'not MP4 or MOV' };
      let index: Mp4Index | null = null;
      let readError: string | null = null;
      try {
        const parsed = await readMp4Track(item.file);
        index = parsed ? indexFromParsed(parsed) : null;
      } catch (e) {
        readError = e instanceof Error ? e.message : String(e);
      }
      const verdict = qualifyClip({ name: item.name, mime: item.file.type, width: item.width, height: item.height, index, readError });
      if (!verdict.ok) return { reason: verdict.reason };
      const ix = index!;
      const config: VideoDecoderConfig = {
        codec: ix.codec, codedWidth: ix.codedWidth, codedHeight: ix.codedHeight, description: ix.description!,
        hardwareAcceleration: DECODE_HW, optimizeForLatency: false,
      };
      const support = await VideoDecoder.isConfigSupported(config).catch(() => null);
      if (!support?.supported) return { reason: `decoder does not support ${ix.codec}` };
      const makeDeps = (): DecodeDeps => ({
        makeDecoder: (output, error) => new VideoDecoder({ output, error }),
        makeChunk: (s, data) => new EncodedVideoChunk({ type: s.key ? 'key' : 'delta', timestamp: ptsUs(s), duration: Math.max(0, Math.round(s.duration * 1e6)), data }),
        readBytes: makeFileReader(item.file),
        now: () => performance.now(),
      });
      return new DecodedVideo(item, ix, config, makeDeps);
    },
  };
}
```
  `app/src/media/sources.ts`: add `import type { ExportDecodeSession } from './exportDecode';` after the `sourceFps` import, and in `exportLayers` change the signature to `export async function exportLayers(item: MediaItem | null, layerTime: number, session: ExportDecodeSession | null = null): Promise<BackgroundLayer[]> {` and replace the three video lines
```ts
  const src = videoSource(item);
  const layers = loopLayers(layerTime, item.outPoint - item.inPoint, LOOP_FADE);
  await src.frameAt(layers);
```
  with
```ts
  const layers = loopLayers(layerTime, item.outPoint - item.inPoint, LOOP_FADE);
  if (session) {
    // The fast path answers the same question (the picture for these loop layers); null means this clip seeks.
    const fast = await session.layers(item, layers);
    if (fast) return fast;
  }
  const src = videoSource(item);
  await src.frameAt(layers);
```
  (Nothing else in `sources.ts` changes; the preview functions are untouched.)
  `app/src/export/exportProject.ts`: add imports `import { browserDecodeEnv } from '../media/decodeEnv';`, `import { ExportDecodeSession, type VideoDecodeMode } from '../media/exportDecode';`, `import type { ClipDecode } from '../media/fastDecode';`. In `ExportRequest` add after `signal: AbortSignal;`:
```ts
  /** 'seek' forces the seek path for every clip (internal switch for the check pages and timing). Default 'auto'. */
  videoDecode?: VideoDecodeMode;
  /** Called when a clip's frame source is chosen or a clip falls back to the seek path. */
  onDecodeReport?: (clips: ClipDecode[]) => void;
```
  Before `const written: string[] = [];` add `const session = new ExportDecodeSession(req.videoDecode ?? 'auto', browserDecodeEnv(), req.onDecodeReport);`; in `drawFrame` change `await exportLayers(item, bg.layerTime)` to `await exportLayers(item, bg.layerTime, session)`; make the outer `finally` start with `session.close();` (before `clearExportCache()`). The session spans every ratio, so a clip keeps its path across ratios. Cancel and errors reach the same `finally`, so every decoder is closed and every held `VideoFrame` released.
  `renderer/renderFrame.ts` needs no change: `BackgroundLayer.source` is a `CanvasImageSource`, which includes `VideoFrame`, and `drawImage` draws it at its display size (the item size, guaranteed by the size rule).
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite (all existing media and export tests unchanged), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Browser check** on `http://127.0.0.1:5173/` (page JS; a 3 s 10 fps clip whose frame i is grey level 8i):
```js
const { encodeClip } = await import('/src/export/encode.ts');
const { importFiles } = await import('/src/media/import.ts');
const { exportLayers, releaseMedia } = await import('/src/media/sources.ts');
const { ExportDecodeSession } = await import('/src/media/exportDecode.ts');
const { browserDecodeEnv } = await import('/src/media/decodeEnv.ts');
const blob = await encodeClip({ width: 320, height: 180, fps: 10, durationSec: 3, audio: null, target: { kind: 'memory' },
  drawFrame: (ctx, _t, i) => { ctx.fillStyle = `rgb(${i * 8},${i * 8},${i * 8})`; ctx.fillRect(0, 0, 320, 180); } });
const { items } = await importFiles([new File([blob], 'grey.mp4', { type: 'video/mp4' })]);
const item = items[0];
const c = new OffscreenCanvas(320, 180), g = c.getContext('2d', { willReadFrequently: true });
const read = (src) => { g.drawImage(src, 0, 0, 320, 180); return Math.round(g.getImageData(160, 90, 1, 1).data[0] / 8); };
const session = new ExportDecodeSession('auto', browserDecodeEnv());
const fwd = [...Array(40).keys()].map((i) => i / 10 + 0.05);
const times = fwd.concat([2.95, 2.0, 1.55, 0.35, 0.05], [...fwd].reverse());
const bad = [];
for (const t of times) {
  const f = await exportLayers(item, t, session), s = await exportLayers(item, t, null);
  for (let k = 0; k < s.length; k++) { const a = read(f[k].source), b = read(s[k].source); if (a !== b) bad.push([t, k, a, b]); }
}
const line = session.reportLine(); session.close(); releaseMedia(item.id);
({ line, bad, n: times.length })
```
  Expect `bad` empty (forward, past the loop crossfade, jumps and backwards) and the line `Fast video decode: 1 of 1 clip.` If anything differs, debug with superpowers:systematic-debugging, add a failing unit test for the cause, fix it in the module the rule lives in. Report the result. No debugging hooks left.
- [ ] **Step 6: Commit** `feat: decode export video backgrounds with WebCodecs, falling back per clip to the seek path` (only the three new media files, `app/src/media/sources.ts`, `app/src/export/exportProject.ts`, `app/tests/exportDecode.test.ts`).

---

### Task 6: Report line in the export panel and the finished notice

**Files:**
- Modify: `app/src/export/progress.ts`, `app/src/state/store.ts`, `app/src/ui/panels/ExportPanel.tsx`, `app/src/media/exportDecode.ts`
- Test: `app/tests/exportProgress.test.ts`, `app/tests/store.test.ts`, `app/tests/exportDecode.test.ts` (extend each)

**Interfaces:**
- Consumes: `formatDecodeReport` (Task 1), `ExportRequest.videoDecode` / `onDecodeReport` (Task 5).
- Produces: `withDecodeReport(text: string, line: string | null): string` (`export/progress.ts`); `videoDecodeFromSearch(search: string): VideoDecodeMode` (`media/exportDecode.ts`); store `exportDecodeLine: string | null; setExportDecodeLine: (line: string | null) => void`.

- [ ] **Step 1: Write the failing tests.** `exportProgress.test.ts`: add `withDecodeReport` to the `../src/export/progress` import and append:
```ts
describe('withDecodeReport', () => {
  it('appends the decode line to the finished notice', () => {
    expect(withDecodeReport('Exported a.mp4.', 'Fast video decode: 1 of 1 clip.')).toBe('Exported a.mp4. Fast video decode: 1 of 1 clip.');
    expect(withDecodeReport('Exported a.mp4.', null)).toBe('Exported a.mp4.');
  });
});
```
  `store.test.ts`: add `exportDecodeLine: null` to the `beforeEach` state, and in 'keeps the export session fields' add `expect(s.exportDecodeLine).toBeNull();` with the other initial checks and, after the setters, `s.setExportDecodeLine('Fast video decode: 1 of 1 clip.'); expect(useStore.getState().exportDecodeLine).toBe('Fast video decode: 1 of 1 clip.');`.
  `exportDecode.test.ts`: add `videoDecodeFromSearch` to the `exportDecode` import and append:
```ts
describe('videoDecodeFromSearch', () => {
  it('selects the seek path only with decode=seek in the page URL', () => {
    expect(videoDecodeFromSearch('?decode=seek')).toBe('seek');
    expect(videoDecodeFromSearch('?x=1&decode=seek')).toBe('seek');
    expect(videoDecodeFromSearch('')).toBe('auto');
    expect(videoDecodeFromSearch('?decode=fast')).toBe('auto');
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  `progress.ts` (append):
```ts
/** The finished notice with the fast video decode line, when the export had video clips. */
export function withDecodeReport(text: string, line: string | null): string {
  return line ? `${text} ${line}` : text;
}
```
  `exportDecode.ts` (append):
```ts
/** The page URL switch: '?decode=seek' makes the app export with the seek path (for timing both paths). */
export function videoDecodeFromSearch(search: string): VideoDecodeMode {
  return new URLSearchParams(search).get('decode') === 'seek' ? 'seek' : 'auto';
}
```
  `store.ts`: in the state interface after the `exportNames` line add `exportDecodeLine: string | null; setExportDecodeLine: (line: string | null) => void;` and in the initial state after `exportNames: {}, setExportNames: ...,` add `exportDecodeLine: null, setExportDecodeLine: (exportDecodeLine) => set({ exportDecodeLine }),`.
  `ExportPanel.tsx`:
  - imports: `formatDecodeReport` from `'../../media/fastDecode'`, `videoDecodeFromSearch` from `'../../media/exportDecode'`, and `withDecodeReport` added to the `'../../export/progress'` import.
  - hooks after `const setNames = ...`: `const decodeLine = useStore((s) => s.exportDecodeLine);` and `const setDecodeLine = useStore((s) => s.setExportDecodeLine);`.
  - in `start()`: change `transport.pause(); setExporting(true); setNotice(null);` to `transport.pause(); setExporting(true); setNotice(null); setDecodeLine(null);`; in the `exportProject({...})` call add after `signal: controller.signal,`:
```tsx
        videoDecode: videoDecodeFromSearch(window.location.search),
        onDecodeReport: (clips) => setDecodeLine(formatDecodeReport(clips)),
```
  - the success notice becomes `setNotice(withDecodeReport(formatExportDone({ names: written, clipSec, elapsedSec: (performance.now() - t0) / 1000, shapes: ratios.length }), useStore.getState().exportDecodeLine), 'success');`
  - in `finally` change `setExporting(false); setProgress(null); setAbort(null);` to `setExporting(false); setProgress(null); setAbort(null); setDecodeLine(null);`
  - in the progress block, after `<p className="kv">{progress.label}</p>` add `{decodeLine && <p className="kv">{decodeLine}</p>}`.
  The progress readout itself is unchanged.
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks. Browser check:**
  1. On `http://127.0.0.1:5173/` load a synthetic 20 s WAV through the Audio tab's file input (`DataTransfer` + bubbling `change`; build it in page JS: 22050 Hz, a 60 Hz click every 0.5 s, PCM16 header as in the earlier plans) and set Clip length to 15 s.
  2. Generate two clips in page JS with `encodeClip` (as in Task 5, 640x360, 24 fps, 6 s, frame number drawn as text) and a WebM with `MediaRecorder` (canvas `captureStream`, 2 s), then put all three on the Background tab's media file input (find `input[type=file]` whose `accept` mentions video, report what you used); pick the first MP4 as the background and switch Cuts on with all three in the pool.
  3. Replace the folder picker for this page session only (page JS, nothing in the code): `window.showDirectoryPicker = async () => navigator.storage.getDirectory();`. Click Export. While it runs, the line under the progress reads `Fast video decode: 2 of 3 clips. Seek path: <name>.webm (not MP4 or MOV).` (it appears when the clips are first used); the finished notice ends with the same line.
  4. Reload with `?decode=seek`, repeat steps 1 to 3: the line reads `Fast video decode: off (seek path selected).` Compare the two "rendered in" times and report them.
  Screenshot the panel during the export and the finished notice. No debugging hooks left in the code.
- [ ] **Step 5: Commit** `feat: show which clips used fast video decode in the export panel and the finished notice` (only the four source files and three tests).

---

### Task 7: Decode check page (seek vs fast, frame by frame)

**Files:**
- Create: `app/src/soak/counter.ts`, `app/src/soak/counterClip.ts`, `app/src/soak/decodeCheck.ts`, `app/decodecheck.html`
- Modify: `app/vite.config.ts`
- Test: `app/tests/decodeCounter.test.ts` (create)

**Interfaces:**
- Consumes: `exportProject` (`videoDecode`, `onDecodeReport`), `exportLayers(item, t, session)`, `ExportDecodeSession`, `browserDecodeEnv`, `formatDecodeReport` (Tasks 1 and 5); `createPlanner`, `backgroundAt`, `createClockPlanner`, `frameState`, `clipWindow`, `canvasSize`, `renderFrame`, `importFiles`, `releaseMedia`, `clearExportCache`, `computePeaks`, `createCountingDir`, `trendSummary`, `useStore`, `mp4-muxer`, `waitForQueue`.
- Produces (`soak/counter.ts`, pure):
```ts
export const COUNTER_BITS = 16;
export interface Cell { x: number; y: number; size: number }
export function counterCells(width: number, height: number): Cell[];
export function counterBits(n: number): boolean[];                 // most significant first
export function readCounter(rgba: ArrayLike<number>, width: number, height: number): number | null;
export function meanAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number; // RGB only, NaN on size mismatch
export interface CompareRow { frame: number; t: number; seekIdx: (number | null)[]; fastIdx: (number | null)[]; mad: number }
export interface CompareSummary { frames: number; differentFrame: number; unreadable: number; pictureDiffers: number; meanMad: number; maxMad: number; firstDiffs: CompareRow[] }
export function summarizeRows(rows: readonly CompareRow[], madLimit?: number): CompareSummary; // madLimit default 6
```
- Produces (`soak/counterClip.ts`): `export interface CounterClipOptions { seconds: number; fps: number; width: number; height: number; keyframeEverySec: number; hue: number; name: string; moovAtEnd?: boolean }` and `export async function makeCounterClip(o: CounterClipOptions): Promise<File>`.

- [ ] **Step 1: Write the failing test** `app/tests/decodeCounter.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { counterBits, counterCells, meanAbsDiff, readCounter, summarizeRows, type CompareRow } from '../src/soak/counter';

function paint(n: number | null, w = 320, h = 180, noise = 0): Uint8ClampedArray {
  const px = new Uint8ClampedArray(w * h * 4).fill(128);
  let seed = 3;
  const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
  const bits = n === null ? null : counterBits(n);
  counterCells(w, h).forEach((c, b) => {
    for (let y = c.y; y < c.y + c.size; y++) for (let x = c.x; x < c.x + c.size; x++) {
      const o = (y * w + x) * 4;
      const v = bits === null ? 128 : (bits[b] ? 255 : 0) + Math.round(rnd() * noise);
      px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
    }
  });
  return px;
}
const row = (seekIdx: (number | null)[], fastIdx: (number | null)[], mad = 0): CompareRow => ({ frame: 0, t: 0, seekIdx, fastIdx, mad });

describe('burned-in counter', () => {
  it('encodes most significant bit first', () => {
    const b = counterBits(5);
    expect(b).toHaveLength(16);
    expect(b.slice(-3)).toEqual([true, false, true]);
    expect(b.slice(0, 13).every((x) => !x)).toBe(true);
  });
  it('cells sit in one row inside the picture', () => {
    const cells = counterCells(320, 180);
    expect(cells).toHaveLength(16);
    expect(cells[15].x + cells[15].size).toBeLessThanOrEqual(320);
    expect(new Set(cells.map((c) => c.y)).size).toBe(1);
  });
  it('reads back what was painted, also with compression noise', () => {
    for (const n of [0, 1, 1234, 65535]) expect(readCounter(paint(n), 320, 180)).toBe(n);
    expect(readCounter(paint(4321, 320, 180, 40), 320, 180)).toBe(4321);
    expect(readCounter(paint(77, 1280, 720), 1280, 720)).toBe(77);
  });
  it('an unreadable picture gives null', () => {
    expect(readCounter(paint(null), 320, 180)).toBeNull();
  });
});

describe('picture comparison', () => {
  it('mean absolute difference over RGB', () => {
    const a = new Uint8ClampedArray([10, 10, 10, 255, 20, 20, 20, 255]);
    const b = new Uint8ClampedArray([10, 10, 40, 0, 20, 20, 20, 255]);
    expect(meanAbsDiff(a, a)).toBe(0);
    expect(meanAbsDiff(a, b)).toBe(5);
    expect(meanAbsDiff(a, new Uint8ClampedArray(4))).toBeNaN();
  });
  it('summarizes chosen-frame differences and picture differences', () => {
    const s = summarizeRows([row([3], [3], 1), row([4], [5], 2), row([6, 7], [6, 7], 0), row([null], [8], 9), row([1], [1, 2], 0)]);
    expect(s).toMatchObject({ frames: 5, differentFrame: 2, unreadable: 1, pictureDiffers: 1, maxMad: 9 });
    expect(s.meanMad).toBeCloseTo(12 / 5, 9);
    expect(s.firstDiffs.map((r) => r.seekIdx)).toEqual([[4], [1]]);
    expect(summarizeRows([])).toMatchObject({ frames: 0, meanMad: 0 });
  });
});
```
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement.**
  `app/src/soak/counter.ts` (CRLF):
```ts
// Pure helpers for the decode check page: a frame counter burned into test clips as a row of black and white
// squares, read back from pixels, and picture comparison.

export const COUNTER_BITS = 16;

export interface Cell { x: number; y: number; size: number }

/** One row of COUNTER_BITS squares near the top edge, most significant bit first. */
export function counterCells(width: number, height: number): Cell[] {
  const size = Math.floor(width / (COUNTER_BITS + 2));
  const y = Math.round(height * 0.04);
  return Array.from({ length: COUNTER_BITS }, (_, b) => ({ x: size * (b + 1), y, size }));
}

export function counterBits(n: number): boolean[] {
  const v = Math.max(0, Math.floor(n)) & 0xffff;
  return Array.from({ length: COUNTER_BITS }, (_, b) => ((v >> (COUNTER_BITS - 1 - b)) & 1) === 1);
}

/** The counter in an RGBA picture: the mean luma of each cell's centre half; null when any cell is in between. */
export function readCounter(rgba: ArrayLike<number>, width: number, height: number): number | null {
  let n = 0;
  for (const c of counterCells(width, height)) {
    const q = Math.max(1, Math.floor(c.size / 4));
    let sum = 0, count = 0;
    for (let y = c.y + q; y < c.y + c.size - q; y++) {
      for (let x = c.x + q; x < c.x + c.size - q; x++) {
        const o = (y * width + x) * 4;
        sum += 0.299 * rgba[o] + 0.587 * rgba[o + 1] + 0.114 * rgba[o + 2];
        count++;
      }
    }
    const luma = count ? sum / count : 128;
    if (luma > 160) n = n * 2 + 1;
    else if (luma < 96) n = n * 2;
    else return null;
  }
  return n;
}

/** Mean absolute difference of the R, G and B values (0..255); NaN when the sizes differ. */
export function meanAbsDiff(a: ArrayLike<number>, b: ArrayLike<number>): number {
  if (a.length !== b.length || a.length % 4 !== 0) return NaN;
  let sum = 0;
  for (let i = 0; i < a.length; i += 4) {
    sum += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]);
  }
  return a.length ? sum / ((a.length / 4) * 3) : 0;
}

export interface CompareRow { frame: number; t: number; seekIdx: (number | null)[]; fastIdx: (number | null)[]; mad: number }
export interface CompareSummary {
  frames: number; differentFrame: number; unreadable: number; pictureDiffers: number;
  meanMad: number; maxMad: number; firstDiffs: CompareRow[];
}

/** Counts frames whose chosen source frames differ (the bug this checks for), unreadable counters and big picture differences. */
export function summarizeRows(rows: readonly CompareRow[], madLimit = 6): CompareSummary {
  let differentFrame = 0, unreadable = 0, pictureDiffers = 0, sum = 0, max = 0;
  const firstDiffs: CompareRow[] = [];
  for (const r of rows) {
    sum += r.mad;
    if (r.mad > max) max = r.mad;
    if (r.mad > madLimit) pictureDiffers++;
    const differs = r.seekIdx.length !== r.fastIdx.length || r.seekIdx.some((x, k) => x !== null && r.fastIdx[k] !== null && x !== r.fastIdx[k]);
    if (differs) { differentFrame++; if (firstDiffs.length < 10) firstDiffs.push(r); continue; }
    if ([...r.seekIdx, ...r.fastIdx].some((x) => x === null)) unreadable++;
  }
  return { frames: rows.length, differentFrame, unreadable, pictureDiffers, meanMad: rows.length ? sum / rows.length : 0, maxMad: max, firstDiffs };
}
```
  `app/src/soak/counterClip.ts` (CRLF; browser only):
```ts
import { ArrayBufferTarget, Muxer } from 'mp4-muxer';
import { waitForQueue } from '../export/waits';
import { counterBits, counterCells } from './counter';

export interface CounterClipOptions {
  seconds: number; fps: number; width: number; height: number;
  /** A keyframe every this many seconds (sparse keyframes make jumps and reverse blocks expensive). */
  keyframeEverySec: number;
  hue: number; name: string;
  /** Write the movie header after the media data (like many camera files) instead of at the start. */
  moovAtEnd?: boolean;
}

/** An H.264 MP4 whose frame i shows i as a row of black and white squares (and as digits). Dev pages only. */
export async function makeCounterClip(o: CounterClipOptions): Promise<File> {
  const target = new ArrayBufferTarget();
  const muxer = new Muxer({ target, video: { codec: 'avc', width: o.width, height: o.height, frameRate: o.fps }, fastStart: o.moovAtEnd ? false : 'in-memory' });
  let failure: unknown = null;
  const enc = new VideoEncoder({ output: (chunk, meta) => muxer.addVideoChunk(chunk, meta), error: (e) => { failure = e; } });
  enc.configure({ codec: 'avc1.640028', width: o.width, height: o.height, framerate: o.fps, bitrate: 6_000_000 });
  const canvas = new OffscreenCanvas(o.width, o.height);
  const ctx = canvas.getContext('2d')!;
  const cells = counterCells(o.width, o.height);
  const total = Math.max(1, Math.round(o.seconds * o.fps));
  const keyEvery = Math.max(1, Math.round(o.keyframeEverySec * o.fps));
  try {
    for (let i = 0; i < total; i++) {
      if (failure) throw failure;
      ctx.fillStyle = `hsl(${(o.hue + i * 3) % 360}, 55%, 35%)`;
      ctx.fillRect(0, 0, o.width, o.height);
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(o.height / 4)}px sans-serif`;
      ctx.textBaseline = 'middle';
      ctx.fillText(String(i), o.width * 0.08, o.height * 0.55);
      const bits = counterBits(i);
      cells.forEach((c, b) => { ctx.fillStyle = bits[b] ? '#ffffff' : '#000000'; ctx.fillRect(c.x, c.y, c.size, c.size); });
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / o.fps), duration: Math.round(1e6 / o.fps) });
      enc.encode(frame, { keyFrame: i % keyEvery === 0 });
      frame.close();
      await waitForQueue(enc, 8);
    }
    await enc.flush();
    if (failure) throw failure;
    muxer.finalize();
  } finally {
    if (enc.state !== 'closed') enc.close();
  }
  return new File([target.buffer], o.name, { type: 'video/mp4' });
}
```
  (If mp4-muxer refuses `fastStart: false` with an `ArrayBufferTarget`, drop the header-at-end option, say so in the report and in the spec deviations.)
  `app/decodecheck.html` (CRLF):
```html
<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Decode check</title></head>
  <body style="font-family: monospace; padding: 24px">
    <h1>Fast video decode check</h1>
    <p>Renders the same export frames through the seek path and the fast path and compares the chosen source frames (burned-in counter) and the pictures. Dev tool; open in Chrome or Edge.</p>
    <p>
      <label>Song seconds <input id="secs" type="number" value="16" min="4" style="width: 5em" /></label>
      <label>Export FPS <select id="fps"><option>30</option><option>60</option></select></label>
      <label>Clip FPS <input id="clipfps" type="number" value="24" min="5" max="60" style="width: 4em" /></label>
      <label>Clip seconds <input id="clipsecs" type="number" value="5" min="1" style="width: 4em" /></label>
      <label>Keyframe every <input id="key" type="number" value="2" min="0.1" step="0.1" style="width: 4em" /> s</label>
      <label><input id="moovend" type="checkbox" /> Header at the end of the file</label>
    </p>
    <p><label>Your own clip instead of clip A (optional) <input id="own" type="file" accept="video/*" /></label></p>
    <button id="run">Compare</button>
    <button id="time">Time full export (seek, then fast)</button>
    <pre id="status"></pre>
    <pre id="out"></pre>
    <script type="module" src="/src/soak/decodeCheck.ts"></script>
  </body>
</html>
```
  `app/vite.config.ts`: `input: { main: 'index.html', spike: 'spike.html', soak: 'soak.html', decodecheck: 'decodecheck.html' }`.
  `app/src/soak/decodeCheck.ts` (CRLF):
```ts
// Dev-only check of the fast video decode path. For each scenario it walks every export frame, gets the background
// layers once through the seek path (exportLayers without a session) and once through the fast path (a session),
// reads the burned-in counter of every layer, renders both pictures and compares them. "Time" runs the real
// exportProject twice (seek, then fast) into a counting sink.
import { computePeaks } from '../audio/peaks';
import { createPlanner } from '../cuts/plan';
import { backgroundAt } from '../cuts/schedule';
import { createClockPlanner } from '../direction/clock';
import { frameState } from '../engine/frameState';
import { exportProject } from '../export/exportProject';
import { browserDecodeEnv } from '../media/decodeEnv';
import { ExportDecodeSession, type VideoDecodeMode } from '../media/exportDecode';
import { formatDecodeReport } from '../media/fastDecode';
import { importFiles } from '../media/import';
import type { MediaItem } from '../media/mediaTypes';
import { clearExportCache, exportLayers, releaseMedia } from '../media/sources';
import { clipWindow } from '../model/clip';
import { canvasSize } from '../model/ratio';
import { defaultProject, type Project, type Ratio } from '../model/types';
import { renderFrame, type BackgroundLayer } from '../renderer/renderFrame';
import { useStore, type AudioState } from '../state/store';
import { meanAbsDiff, readCounter, summarizeRows, type CompareRow } from './counter';
import { makeCounterClip } from './counterClip';
import { createCountingDir } from './sink';
import { trendSummary, type FrameSample } from './trend';

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const out = $<HTMLPreElement>('out');
const status = $<HTMLPreElement>('status');
const log = (s: string) => { out.textContent += s + '\n'; };
const RATE = 44100;
const BPM = 120;
const RATIO: Ratio = '16:9';

interface Scenario { name: string; project: (a: string, b: string) => Project }

function base(bg: string): Project {
  return { ...defaultProject, tempo: { bpm: BPM, offset: 0 }, clip: { start: 0, length: 'full' }, background: { ...defaultProject.background, mediaId: bg } };
}

const SCENARIOS: Scenario[] = [
  { name: 'forward across loops', project: (a) => base(a) },
  { name: 'reversed every 2 bars', project: (a) => ({ ...base(a), direction: { enabled: true, every: '2bars', minGap: 1 } }) },
  {
    name: 'cuts every bar, running, reversing',
    project: (a, b) => ({ ...base(a), cuts: { enabled: true, pool: [a, b], every: 'bar', minGap: 1, order: 'sequence', seed: 1, playback: 'running' }, direction: { enabled: true, every: '2bars', minGap: 1 } }),
  },
  {
    name: 'cuts every beat, restart',
    project: (a, b) => ({ ...base(a), cuts: { enabled: true, pool: [a, b], every: 'beat', minGap: 0.25, order: 'shuffle', seed: 3, playback: 'restart' } }),
  },
];

function inputs() {
  return {
    songSec: Math.max(4, Number($<HTMLInputElement>('secs').value) || 16),
    fps: Number($<HTMLSelectElement>('fps').value) === 60 ? 60 : 30,
    clipFps: Math.min(60, Math.max(5, Number($<HTMLInputElement>('clipfps').value) || 24)),
    clipSec: Math.max(1, Number($<HTMLInputElement>('clipsecs').value) || 5),
    keySec: Math.max(0.1, Number($<HTMLInputElement>('key').value) || 2),
    moovAtEnd: $<HTMLInputElement>('moovend').checked,
    own: $<HTMLInputElement>('own').files?.[0] ?? null,
  };
}

async function makeMedia(o: ReturnType<typeof inputs>): Promise<MediaItem[]> {
  const a = o.own ?? await makeCounterClip({ seconds: o.clipSec, fps: o.clipFps, width: 1280, height: 720, keyframeEverySec: o.keySec, hue: 0, name: 'counter-a.mp4', moovAtEnd: o.moovAtEnd });
  const b = await makeCounterClip({ seconds: o.clipSec + 1.3, fps: o.clipFps, width: 1280, height: 720, keyframeEverySec: o.keySec, hue: 180, name: 'counter-b.mp4', moovAtEnd: o.moovAtEnd });
  const { items, rejected } = await importFiles([a, b]);
  for (const r of rejected) log(`Rejected ${r.name}: ${r.reason}`);
  return items;
}

function freeMedia(media: MediaItem[]): void {
  for (const m of media) { releaseMedia(m.id); URL.revokeObjectURL(m.url); }
  clearExportCache();
}

async function compare(project: Project, media: MediaItem[], songSec: number, fps: number) {
  const { width, height } = canvasSize(RATIO);
  const w = clipWindow(project, songSec);
  const plan = createPlanner()(project.cuts, media, null, project.tempo, w.start, w.start + w.duration, project.markers);
  const clock = createClockPlanner()(project.direction, null, project.tempo, w.start, w.start + w.duration);
  const session = new ExportDecodeSession('auto', browserDecodeEnv());
  const ca = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const cb = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true })!;
  const probe = new OffscreenCanvas(16, 16);
  const cp = probe.getContext('2d', { willReadFrequently: true })!;
  const counters = (layers: BackgroundLayer[]) => layers.map((l) => {
    if (probe.width !== l.width || probe.height !== l.height) { probe.width = l.width; probe.height = l.height; }
    cp.drawImage(l.source, 0, 0, l.width, l.height);
    return readCounter(cp.getImageData(0, 0, l.width, l.height).data, l.width, l.height);
  });
  const rows: CompareRow[] = [];
  let seekMs = 0, fastMs = 0;
  const total = Math.round(w.duration * fps);
  try {
    for (let i = 0; i < total; i++) {
      const t = i / fps;
      const fs = frameState(w.start + t, project, RATIO, songSec, null);
      const bg = backgroundAt(plan, project.background.mediaId, project.cuts.playback, fs, clock);
      const item = media.find((m) => m.id === bg.mediaId) ?? null;
      let t0 = performance.now();
      const seek = await exportLayers(item, bg.layerTime, null);
      seekMs += performance.now() - t0;
      renderFrame(ca, width, height, fs, seek, []);
      const seekIdx = counters(seek);
      t0 = performance.now();
      const fast = await exportLayers(item, bg.layerTime, session);
      fastMs += performance.now() - t0;
      renderFrame(cb, width, height, fs, fast, []);
      const fastIdx = counters(fast);
      const mad = meanAbsDiff(ca.getImageData(0, 0, width, height).data, cb.getImageData(0, 0, width, height).data);
      rows.push({ frame: i, t, seekIdx, fastIdx, mad });
      if (i % 30 === 0) status.textContent = `frame ${i} / ${total}`;
    }
  } finally {
    session.close();
  }
  return { rows, seekMs, fastMs, report: session.reportLine() };
}

async function runCompare(): Promise<void> {
  out.textContent = '';
  const o = inputs();
  log(`Song ${o.songSec} s at ${o.fps} fps; clips ${o.clipFps} fps, keyframe every ${o.keySec} s${o.moovAtEnd ? ', header at the end' : ''}${o.own ? `; clip A is ${o.own.name}` : ''}`);
  status.textContent = 'Generating clips...';
  const media = await makeMedia(o);
  if (media.length < 2) { log('Need two clips.'); freeMedia(media); return; }
  log(`Media: ${media.map((m) => `${m.name} ${m.width}x${m.height} ${m.duration.toFixed(2)} s`).join(', ')}`);
  try {
    for (const sc of SCENARIOS) {
      const project = sc.project(media[0].id, media[1].id);
      const r = await compare(project, media, o.songSec, o.fps);
      const s = summarizeRows(r.rows);
      log('');
      log(`${sc.name}: ${s.frames} frames, chosen frame differs ${s.differentFrame}, unreadable ${s.unreadable}, picture MAD mean ${s.meanMad.toFixed(2)} max ${s.maxMad.toFixed(2)} (over 6: ${s.pictureDiffers})`);
      log(`  layers: seek ${(r.seekMs / Math.max(1, s.frames)).toFixed(2)} ms/frame, fast ${(r.fastMs / Math.max(1, s.frames)).toFixed(2)} ms/frame`);
      log(`  ${r.report ?? 'no video'}`);
      for (const d of s.firstDiffs) log(`  DIFF frame ${d.frame} t ${d.t.toFixed(3)}: seek ${JSON.stringify(d.seekIdx)} fast ${JSON.stringify(d.fastIdx)}`);
    }
  } finally {
    freeMedia(media);
    status.textContent = 'Done.';
  }
}

async function timeExport(project: Project, media: MediaItem[], songSec: number, fps: number, mode: VideoDecodeMode) {
  const buffer = new AudioBuffer({ length: Math.round(songSec * RATE), numberOfChannels: 2, sampleRate: RATE });
  const peaks = computePeaks([buffer.getChannelData(0), buffer.getChannelData(1)], RATE);
  const audio: AudioState = { fileName: 'silence.wav', duration: buffer.duration, sampleRate: RATE, peaks, buffer, file: new File([], 'silence.wav') };
  useStore.setState({ audio, media, analysis: null, project });
  const sink = createCountingDir();
  const rep = { line: null as string | null };
  const samples: FrameSample[] = [];
  let total = 0;
  const t0 = performance.now();
  await exportProject({
    project, audio, media, ratios: [RATIO], fps, fadeOutSec: 0,
    dir: sink.dir as unknown as FileSystemDirectoryHandle, fileNames: { '9:16': 'check.mp4', '16:9': 'check.mp4' },
    signal: new AbortController().signal,
    onProgress: (p) => { samples.push({ frame: p.frame, t: performance.now() }); total = p.total; },
    videoDecode: mode, onDecodeReport: (c) => { rep.line = formatDecodeReport(c); },
  });
  const tr = trendSummary(samples, total);
  return { sec: (performance.now() - t0) / 1000, report: rep.line, first: tr.firstMs, last: tr.lastMs };
}

async function runTime(): Promise<void> {
  out.textContent = '';
  const o = inputs();
  status.textContent = 'Generating clips...';
  const media = await makeMedia(o);
  try {
    const project = SCENARIOS[2].project(media[0].id, media[1].id);
    for (const mode of ['seek', 'auto'] as const) {
      status.textContent = `Exporting (${mode})...`;
      const r = await timeExport(project, media, o.songSec, o.fps, mode);
      log(`${mode}: ${r.sec.toFixed(1)} s for ${o.songSec} s (${(r.sec / o.songSec).toFixed(2)}x), first 5% ${r.first.toFixed(1)} ms/frame, last 5% ${r.last.toFixed(1)} ms/frame; ${r.report ?? 'no video'}`);
    }
  } finally {
    freeMedia(media);
    status.textContent = 'Done.';
  }
}

for (const [id, fn] of [['run', runCompare], ['time', runTime]] as const) {
  const btn = $<HTMLButtonElement>(id);
  btn.addEventListener('click', () => {
    btn.disabled = true;
    fn().catch((e: Error) => log(`ERROR: ${e.name}: ${e.message}\n${e.stack ?? ''}`)).finally(() => { btn.disabled = false; });
  });
}
```
  If a field of `Project`, `AudioState` or `frameState`'s signature differs from what this file assumes, follow `soak/main.ts` and `exportProject.ts` (they are the reference) and record the change.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build` (the build lists the new `decodecheck` page), ASCII/CRLF checks (including `decodecheck.html`).**
- [ ] **Step 5: Browser check** at `http://127.0.0.1:5173/decodecheck.html`. Run Compare with: (a) the defaults; (b) export 60 fps; (c) keyframe every 0.5 s; (d) keyframe every 4 s; (e) header at the end of the file; (f) clip fps 30 and song 40 s. Every scenario must show `chosen frame differs 0`, `unreadable 0` and `Fast video decode: 2 of 2 clips.` (1 of 1 where only clip A is used), and a small mean picture difference (report the numbers; anything above a mean of 2 needs an explanation). Then press Time and report both export times. Any chosen-frame difference is a bug: debug it with superpowers:systematic-debugging, reproduce it in a unit test of the module whose rule is wrong, fix, re-run all six configurations. Copy the full output into your report (it feeds the spec deviations). No debugging hooks left.
- [ ] **Step 6: Commit** `feat: decode check page comparing seek and fast export frames` (only `app/src/soak/counter.ts`, `app/src/soak/counterClip.ts`, `app/src/soak/decodeCheck.ts`, `app/decodecheck.html`, `app/vite.config.ts`, `app/tests/decodeCounter.test.ts`, plus any fix with its test).

---

### Task 8: Soak page drives the fast path; timing and memory

**Files:**
- Modify: `app/soak.html`, `app/src/soak/main.ts` (and `app/src/media/decodeEnv.ts` only if the measurement in Step 3 justifies changing `DECODE_HW`)

**Interfaces:**
- Consumes: `makeCounterClip` (Task 7), `ExportRequest.videoDecode` / `onDecodeReport`, `VideoDecodeMode` (Task 5), `formatDecodeReport` (Task 1).
- Produces: soak page options "H.264 MP4 video", "Video seconds", "Video decode"; the soak log gains the report line.

- [ ] **Step 1: Implement.** `soak.html`: in the second options paragraph, after the `keyframe` label, add:
```html
      <label><input id="mp4" type="checkbox" checked /> H.264 MP4 video (fast decode can use it; off = WebM, seek path)</label>
      <label>Video seconds <input id="vsecs" type="number" value="4" min="1" style="width: 4em" /></label>
      <label>Video decode <select id="decode"><option value="auto">fast (auto)</option><option value="seek">seek path</option></select></label>
```
  `soak/main.ts`: add imports `import type { VideoDecodeMode } from '../media/exportDecode';`, `import { formatDecodeReport } from '../media/fastDecode';`, `import { makeCounterClip } from './counterClip';`. In `run()` after `const wantOpfs = ...` add:
```ts
  const wantMp4 = $<HTMLInputElement>('mp4').checked;
  const vsecs = Math.max(1, Number($<HTMLInputElement>('vsecs').value) || 4);
  const decode: VideoDecodeMode = $<HTMLSelectElement>('decode').value === 'seek' ? 'seek' : 'auto';
```
  extend the first log line with `, video decode ${decode}`; replace `const video = wantVideo ? await syntheticVideo(4, keyframeMs) : null;` with
```ts
  const video = !wantVideo ? null : wantMp4
    ? await makeCounterClip({ seconds: vsecs, fps: 30, width: 1280, height: 720, keyframeEverySec: keyframeMs > 0 ? keyframeMs / 1000 : 2, hue: 200, name: 'soak-clip.mp4' })
    : await syntheticVideo(vsecs, keyframeMs);
```
  before `abort = new AbortController();` add `const decodeReport = { line: null as string | null };`, pass `videoDecode: decode, onDecodeReport: (c) => { decodeReport.line = formatDecodeReport(c); },` in the `exportProject({...})` call, and after the `Output:` log line add `log(decodeReport.line ?? 'Fast video decode: no video in this run');`.
- [ ] **Step 2: Run `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 3: Measure** at `http://127.0.0.1:5173/soak.html` (keep the tab visible unless stated; report every number):
  1. 120 s, 30 fps, 16:9, cuts on, direction on, Heavy on, MP4 on, video 60 s, keyframe 1000 ms, OPFS on: once with Video decode = seek path, once with fast. Report total time, x clip length, the trend table (first 5 % vs last 5 % ratio), the memory start/peak/final and curve, and the report line.
  2. Fast again with 240 s and video 120 s (the user's long-clip case): memory must stay flat (final minus start well under 200 MB, no upward trend in the curve) and the ms per frame ratio below 1.3.
  3. Fast with the tab hidden for most of the run (open another Browser tab in front after the run starts, return near the end): compare ms per frame with run 2; the hidden and progress sample counts show it was hidden.
  4. Temporarily set `DECODE_HW` to `'no-preference'` (do not commit yet), repeat run 1 (fast) and the decode check page's defaults and keyframe-4 s configurations. Keep `'no-preference'` only if it is faster by more than 15 %, the decode check still shows `chosen frame differs 0` everywhere and nothing stalled; otherwise restore `'prefer-software'`. Either way, update the `DECODE_HW` comment to state the measured numbers in one sentence if you change it.
- [ ] **Step 4: Commit** `feat: soak page drives the fast decode path with an MP4 clip` (only `app/soak.html`, `app/src/soak/main.ts`, and `app/src/media/decodeEnv.ts` if Step 3.4 changed it, with the numbers in the commit body).

---

### Task 9: Docs, checklist and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-09-fast-video-decode-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and measurements" section to the spec** (ASCII only, keep its line endings), recording what was built: the module split (`fastDecode.ts`, `mp4Index.ts`, `mp4Read.ts`, `decodePlan.ts`, `frameCache.ts`, `decodedVideo.ts`, `exportDecode.ts`, `decodeEnv.ts`) instead of only `mp4Index.ts` and `frameCache.ts`; mp4box.js 2.4.1 pinned and loaded lazily; the edit list rule (leading empty edits and one plain edit; anything else falls back), the rotation and size rules, fragmented MP4 and avc3 falling back, the avcC sanity check; the window (48 frames and 128 MB per slot, 2 live clips, reverse blocks of 2 s or the window) instead of 256 MB; `prefer-software` or the measured choice (Task 8); the inline dequeue wait instead of `waitForQueue` (so the stall timeout also covers a full queue); the `?decode=seek` URL switch and the "off (seek path selected)" wording; the report wording ("Seek path: name (reason), ..."); the decode check page; the measured numbers from Tasks 5 to 8 (decode check output, soak times seek vs fast, memory curves, hidden tab); generated test clips have no B-frames and no edit list, so those rules are covered by unit tests and by the user's own footage; anything else the implementers changed. Follow-ups: WebM and HEVC, a worker decoder, preview scrubbing, skipping decode work for frames covered by a cut, hardware decoding if the pool limits allow it.
- [ ] **Step 2: Add a "Fast video decode (export)" section to the manual checklist** (Chrome or Edge):
  - Export a 15 s clip with an MP4 phone or camera clip as the background: the line under the progress and the finished notice say "Fast video decode: 1 of 1 clip." and the video looks right (motion forwards, no jumps or freezes).
  - Put a WebM, an HEVC (for example an iPhone "High Efficiency" clip) and a rotated portrait phone clip in the cut pool: each is named on the "Seek path:" list with its reason, and the export still completes and looks right.
  - Direction flips on and Cuts on with two MP4 clips: reversed stretches play smoothly backwards in the export, and the loop crossfade looks the same as before.
  - Open `decodecheck.html` on the dev server, choose your own clip as clip A (for example the 137 s clip) and run Compare: every scenario shows "chosen frame differs 0" (counters are unreadable on real footage, so look at "picture MAD" and "over 6": both should be small) and note the ms per frame of both paths.
  - The real FullTrack project (2:17): export it once normally and once with `?decode=seek` added to the page URL (the line says "off (seek path selected)"). Write down both "rendered in" times and report them; previously about 25 minutes.
  - Cancel a long export halfway: "Export cancelled", no file kept, and a new export right after works.
  - Keep the tab in the background during part of a long export: it keeps going at a similar speed.
- [ ] **Step 3: Final verification.** Run `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan and the CRLF checks on every new source, test and html file; report real counts. On the final build, repeat the Task 5 browser check and one decode check run with the defaults. `git status` shows only `Docs/Josh-Update-Ideas.md` untracked. Commit `docs: fast video decode deviations and manual checklist` (only the two docs).

---

## Self-review

**Spec coverage.**
- Where it plugs in (one frame source per video item, `VideoFrame` drawn like an element, `exportProject` and the renderer unchanged in behaviour): Task 5 (`exportLayers` session argument, session per export; `renderFrame` already takes `VideoFrame`).
- Reading the file with mp4box.js in chunks, first video track, codec / sizes / description / samples with times, order, size, offset and keyframe flag, sorted by presentation time: Task 2 (plus Task 1 `orderSamples`).
- Qualify rules (MP4 or MOV, avc1, `isConfigSupported`, complete index, too few frames) with reason strings: Task 1 (`qualifyClip`) and Task 5 (`isConfigSupported`, WebCodecs missing, read errors); edit list, rotation, size and fragmented rules added and recorded in Task 9.
- Choosing the frame (`frameIndexAt`, clamped into in/out through `mediaTimeFor`, out-of-order storage, first/last frame, exact boundaries, variable rate): Tasks 1 and 5.
- Decoder per loop slot, window keyed by sample index, frames closed when they leave: Tasks 3 and 4; forward decoding ahead, jumps to the keyframe, reverse blocks of about 2 s, backpressure at 8 queued chunks, window bounded by frames and bytes, errors and timeouts falling back from the next frame with a report: Tasks 3, 4 and 5.
- Same picture as the seek path (frame choice, browser colour conversion, pixel diff): Tasks 5 and 7 (decode check page), user footage in Task 9.
- Reporting in the export panel and the finished notice, progress readout unchanged: Task 6.
- Errors and edge cases: unreadable file (Task 5 `readError`), clips not starting at a keyframe (jump rule, Task 3), variable frame rate (Task 1), zero or few samples (Task 1), cancel (Task 5 `finally` + `close`, Task 4 test), decoder creation failure (Task 4: `makeDecoder` throwing rejects the request, Task 5 falls back), hidden tab (Task 8).
- Testing: unit tests for `frameIndexAt`, window/eviction with a fake decoder, reverse and jump planners, qualify rules, report formatting (Tasks 1, 3, 4, 5, 6); browser checks with generated counter clips forward, reversed, across a loop and across cuts both ways against the seek path (Tasks 5, 7); soak page long clip with memory and per-frame time (Task 8); the user's project timing (Task 9); seek path selectable (`videoDecode`, `?decode=seek`).

**Placeholder scan.** Every code step contains the code. The edits to existing files (`sources.ts`, `exportProject.ts`, `store.ts`, `ExportPanel.tsx`, `soak/main.ts`, `soak.html`, `vite.config.ts`, the two existing tests) name the exact lines to change and give the new text. The two conditional fallbacks (mp4box writer for avcC, a d.ts shim) are fully specified and only apply if a check fails.

**Type consistency.** `IndexedSample`/`Mp4Index` (Task 1) are produced by `indexFromParsed` (Task 2) and consumed by `decodePlan.ts` (`IndexOrder`), `SlotDecoder`, `DecodedVideo` and the fake helpers. `planRequest(ix, SlotState, target, WindowLimits)` returns `Plan` with `keepFrom/keepTo` (presentation indexes) and `from/feedTo` (decode positions), used that way in `SlotDecoder.frame`. `DecodeDeps.makeDecoder(output: (f: FrameLike) => void, error: (e: unknown) => void): DecoderLike` is implemented by `FakeDecoder` and by `new VideoDecoder({ output, error })`. `DecodeEnv.prepare` returns `DecodedVideo | { reason: string }` in the fake and browser envs. `ExportDecodeSession.layers(item, layers)` returns `BackgroundLayer[] | null` and is what `exportLayers(item, layerTime, session)` calls. `ExportRequest.videoDecode: VideoDecodeMode` and `onDecodeReport: (clips: ClipDecode[]) => void` are used by `ExportPanel` (with `videoDecodeFromSearch` and `formatDecodeReport`), `decodeCheck.ts` and `soak/main.ts`. `withDecodeReport(text, line)` and the store's `exportDecodeLine` are produced and consumed in Task 6.
