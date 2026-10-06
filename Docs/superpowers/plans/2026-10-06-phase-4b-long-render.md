# Phase 4b: Full-Song Render at Scale Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make 3-4 minute renders robust: waiting on encoder events instead of throttled timers, a screen wake lock with a fallback warning, clearer progress (frames, elapsed, remaining, output size), a reproducible soak-test page, and fixes for whatever the soak test finds.

**Architecture:** Small pure helpers (`export/waits.ts`, `export/wakeLock.ts`, `export/progress.ts`, `export/countingStream.ts`, `soak/trend.ts`) wired into the existing `encodeClip`, `exportProject` and `ExportPanel`. The soak page (`soak.html`) drives the REAL `exportProject` against a fake directory/stream sink, so it measures the real code path. Spec: `Docs/superpowers/specs/2026-10-06-phase-4b-long-render-design.md`.

**Tech Stack:** Vite 5, React, TypeScript (strict, noUnusedLocals), zustand, vitest 2 (test environment is `node`: no DOM, no WebCodecs; use fakes).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`. Windows + Git Bash; source files use CRLF line endings (match the file you edit; new files CRLF).
- Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin. No new dependencies.
- Export output and encoder settings must not change (same codecs, bitrates, key-frame interval, audio path); with the new waits and progress, a short export must produce the same file structure as before. Existing 633 tests and layout snapshots stay green and unchanged.
- Everything stays on the user's machine. All browser API access (`navigator.wakeLock`, `document`, `performance.measureUserAgentSpecificMemory`, `performance.memory`) is wrapped: absence or refusal never throws and never blocks an export.
- No debugging hooks left in app code. The soak page is dev-only (like `spike.html`) and is not linked from the app.
- Source files are ASCII only (use `\u` escapes in JSX text). Verify with a python byte scan; `grep -P` does not work in this shell. Do not run `tsc -b`; use `npx tsc --noEmit`.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`.
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Commit your own work; do not leave anything staged.
- UI reuses `.kv`, `.btn`, `SegBar` and existing tokens; no new colours.

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/export/waits.ts` (create) | `waitForQueue` - event-driven backpressure wait |
| `app/src/export/encode.ts` (modify) | use `waitForQueue`; `onProgress(fraction, frame, total)` |
| `app/src/export/wakeLock.ts` (create) | `acquireWakeLock`, `shouldWarnKeepAwake` |
| `app/src/export/countingStream.ts` (create) | byte-counting wrapper for the output stream |
| `app/src/export/progress.ts` (create) | `formatExportProgress` pure formatting |
| `app/src/export/exportProject.ts` (modify) | counting stream, richer progress |
| `app/src/ui/panels/ExportPanel.tsx` (modify) | wake lock, warning, progress text |
| `app/soak.html`, `app/src/soak/*` (create), `app/vite.config.ts` (modify) | soak page, fake sink, trend helper |

---

### Task 1: Event-driven waiting in the encode loop

**Files:**
- Create: `app/src/export/waits.ts`
- Modify: `app/src/export/encode.ts`
- Test: `app/tests/exportWaits.test.ts`

**Interfaces:**
- Produces:
```ts
export interface QueueLike {
  readonly encodeQueueSize: number;
  addEventListener(type: 'dequeue', fn: () => void): void;
  removeEventListener(type: 'dequeue', fn: () => void): void;
}
export function waitForQueue(enc: QueueLike, max: number, signal?: AbortSignal, safetyMs?: number): Promise<void>; // safetyMs default 2000
```
Semantics: while `enc.encodeQueueSize > max`, wait until the next `dequeue` event, OR `safetyMs` elapsed, OR the signal aborts (then return immediately); re-check the queue after each wake-up; always remove the listener and clear the timer it created; never reject.

- [ ] **Step 1: Write the failing test** `app/tests/exportWaits.test.ts`:
```ts
import { describe, it, expect, vi, afterEach } from 'vitest';
import { waitForQueue, type QueueLike } from '../src/export/waits';

afterEach(() => { vi.useRealTimers(); });

function fakeEncoder(initial: number) {
  const listeners = new Set<() => void>();
  const enc = {
    encodeQueueSize: initial,
    addEventListener: (_t: 'dequeue', fn: () => void) => { listeners.add(fn); },
    removeEventListener: (_t: 'dequeue', fn: () => void) => { listeners.delete(fn); },
    dequeue() { this.encodeQueueSize -= 1; [...listeners].forEach((f) => f()); },
    get listenerCount() { return listeners.size; },
  };
  return enc as QueueLike & { dequeue(): void; listenerCount: number; encodeQueueSize: number };
}

describe('waitForQueue', () => {
  it('returns immediately when the queue is already small', async () => {
    const enc = fakeEncoder(3);
    await expect(waitForQueue(enc, 6)).resolves.toBeUndefined();
    expect(enc.listenerCount).toBe(0);
  });
  it('waits for dequeue events until the queue is small enough', async () => {
    const enc = fakeEncoder(9);
    let done = false;
    const p = waitForQueue(enc, 6).then(() => { done = true; });
    await Promise.resolve();
    expect(done).toBe(false);
    enc.dequeue(); enc.dequeue(); await Promise.resolve();
    expect(done).toBe(false);          // 7 > 6
    enc.dequeue(); await p;
    expect(done).toBe(true);
    expect(enc.listenerCount).toBe(0); // listener removed
  });
  it('wakes on the safety timeout when no event arrives, and keeps waiting while still too big', async () => {
    vi.useFakeTimers();
    const enc = fakeEncoder(8);
    let done = false;
    const p = waitForQueue(enc, 6, undefined, 1000).then(() => { done = true; });
    await vi.advanceTimersByTimeAsync(1000);
    expect(done).toBe(false);          // queue still 8 after the first wake-up
    enc.encodeQueueSize = 2;           // queue drained without an event
    await vi.advanceTimersByTimeAsync(1000);
    await p;
    expect(done).toBe(true);
    expect(enc.listenerCount).toBe(0);
  });
  it('returns promptly when aborted', async () => {
    const enc = fakeEncoder(50);
    const ctl = new AbortController();
    const p = waitForQueue(enc, 6, ctl.signal);
    ctl.abort();
    await expect(p).resolves.toBeUndefined();
    expect(enc.listenerCount).toBe(0);
  });
  it('an already-aborted signal returns at once', async () => {
    const enc = fakeEncoder(50);
    const ctl = new AbortController(); ctl.abort();
    await expect(waitForQueue(enc, 6, ctl.signal)).resolves.toBeUndefined();
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/exportWaits.test.ts`).
- [ ] **Step 3: Implement** `waits.ts`, then in `encode.ts` replace the line `while (videoEncoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 0));` with `await waitForQueue(videoEncoder, 6, o.signal);` (the abort check at the top of the loop still throws the abort error). Audit the whole export path (`export/`, `media/sources.ts` `frameAt`/`seekTo`, `audio/resample.ts`) for any other `setTimeout`/`requestAnimationFrame` used for pacing and list what you find in your report (the 5-second seek-timeout in `sources.ts` is a safety net, not pacing: leave it, but note that late timers in a hidden tab only delay a failure, never cause one).
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`.**
- [ ] **Step 5: Commit** `feat: wait on encoder events instead of timers during export`.

---

### Task 2: Wake lock and the keep-awake warning

**Files:**
- Create: `app/src/export/wakeLock.ts`
- Modify: `app/src/ui/panels/ExportPanel.tsx`
- Test: `app/tests/exportWakeLock.test.ts`

**Interfaces:**
- Produces:
```ts
export interface WakeLockHandle { readonly held: boolean; release(): Promise<void> }
export interface WakeDeps {
  nav?: { wakeLock?: { request(type: 'screen'): Promise<{ release(): Promise<void>; addEventListener?(t: 'release', fn: () => void): void }> } };
  doc?: { visibilityState: string; addEventListener(t: 'visibilitychange', fn: () => void): void; removeEventListener(t: 'visibilitychange', fn: () => void): void };
}
export function acquireWakeLock(deps?: WakeDeps): Promise<WakeLockHandle>; // defaults to the real navigator/document when present; never rejects
export function shouldWarnKeepAwake(durationSec: number, held: boolean): boolean; // durationSec > 90 && !held
export const WARN_WHEN_HIDDEN = false; // flipped to true only if the soak test shows a hidden tab is still much slower (Task 5 decides)
```
Behaviour: request `'screen'`; `held` is true while a sentinel is active; when the sentinel fires `release` (the browser drops it when the tab is hidden) `held` becomes false; when `doc.visibilityState` becomes `'visible'` again and `release()` has not been called, request again; `release()` removes the visibility listener and releases the sentinel; missing API or a rejected request gives `held: false` and no error.

- [ ] **Step 1: Write the failing test** `app/tests/exportWakeLock.test.ts` with fakes for `nav` and `doc`: granted (held true; release called on `release()`), refused (request rejects -> held false, no throw), missing API (held false), sentinel released by the browser (fire its `release` event -> held false), visibility back to visible re-requests and held true again, `release()` stops re-requesting and removes the listener, `shouldWarnKeepAwake` truth table (89 s/held false -> false; 91 s/held false -> true; 300 s/held true -> false).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** `wakeLock.ts`. In `ExportPanel.start()`: after the folder is chosen and before `exportProject`, `const lock = await acquireWakeLock()` (a failure is already swallowed); in the `finally` call `await lock.release()`. Show the fallback line `Keep this tab visible and your computer awake during a full-song render.` (a `.kv` paragraph under the Export button area) when `shouldWarnKeepAwake(dur, held)` - before starting use `held = false` and `dur` from the clip window so the user sees it ahead of time for long renders only when the browser has no wake lock API (`typeof navigator.wakeLock === 'undefined'`); while exporting use the live `held`. If `WARN_WHEN_HIDDEN` is true, also set a warning notice once when `document.visibilityState` becomes hidden during a long export (no behaviour change when false).
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`.**
- [ ] **Step 5: Commit** `feat: screen wake lock and keep-awake warning for long exports`.

---

### Task 3: Progress: frames, elapsed, remaining, output size

**Files:**
- Create: `app/src/export/countingStream.ts`, `app/src/export/progress.ts`
- Modify: `app/src/export/encode.ts`, `app/src/export/exportProject.ts`, `app/src/ui/panels/ExportPanel.tsx`
- Test: `app/tests/exportProgress.test.ts`

**Interfaces:**
- Produces (`countingStream.ts`):
```ts
export interface WritableLike { write(chunk: unknown): Promise<void>; close(): Promise<void>; abort(reason?: unknown): Promise<void> }
export function countingStream<T extends WritableLike>(inner: T): T & { readonly bytes: number }; // forwards every call; `bytes` = the largest (position + data length) seen over `{ type: 'write', data, position }` chunks (the file size so far), or the running sum of data lengths when chunks have no position
```
- Produces (`progress.ts`):
```ts
export function formatBytes(n: number): string;       // '0 B', '512 B', '1.5 MB', '2.35 GB' (1024-based units B, KB, MB, GB; one decimal below 10 MB... see test)
export function formatExportProgress(p: { ratio: string; frame: number; total: number; elapsedSec: number; remainingSec: number | null; bytes: number | null }): string;
// e.g. '9:16 \u00b7 frame 4,200 / 14,400 \u00b7 12.4 MB \u00b7 elapsed 1:10 \u00b7 about 2:30 left'; omit size when bytes is null/0 and omit remaining when null
```
- `EncodeOptions.onProgress` becomes `(fraction: number, frame: number, total: number) => void` (existing callers keep working since extra arguments are ignored). `ExportRequest.onProgress` payload gains `frame`, `total`, `bytes` (the counting stream's current size); `exportProject` wraps the stream with `countingStream` before passing it to `encodeClip`.

- [ ] **Step 1: Write the failing test** `app/tests/exportProgress.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { countingStream } from '../src/export/countingStream';
import { formatBytes, formatExportProgress } from '../src/export/progress';

function sink() {
  const calls: unknown[] = [];
  return { calls, async write(c: unknown) { calls.push(c); }, async close() { calls.push('close'); }, async abort() { calls.push('abort'); } };
}

describe('countingStream', () => {
  it('forwards writes and tracks the file size by position', async () => {
    const s = sink(); const w = countingStream(s);
    await w.write({ type: 'write', data: new Uint8Array(100), position: 0 });
    await w.write({ type: 'write', data: new Uint8Array(50), position: 100 });
    expect(w.bytes).toBe(150);
    await w.write({ type: 'write', data: new Uint8Array(10), position: 20 }); // a patch inside the file
    expect(w.bytes).toBe(150);
    expect(s.calls).toHaveLength(3);
  });
  it('sums plain chunks and forwards close and abort', async () => {
    const s = sink(); const w = countingStream(s);
    await w.write(new Uint8Array(7)); await w.write(new Uint8Array(5));
    expect(w.bytes).toBe(12);
    await w.close(); await w.abort();
    expect(s.calls.slice(-2)).toEqual(['close', 'abort']);
  });
});

describe('formatBytes', () => {
  it('uses 1024-based units', () => {
    expect(formatBytes(0)).toBe('0 B');
    expect(formatBytes(512)).toBe('512 B');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(12.4 * 1024 * 1024)).toBe('12.4 MB');
    expect(formatBytes(2.35 * 1024 ** 3)).toBe('2.35 GB');
  });
});

describe('formatExportProgress', () => {
  const base = { ratio: '9:16', frame: 4200, total: 14400, elapsedSec: 70, remainingSec: 150, bytes: 12.4 * 1024 * 1024 };
  it('shows frames, size, elapsed and remaining', () => {
    const s = formatExportProgress(base);
    expect(s).toContain('9:16');
    expect(s).toContain('frame 4,200 / 14,400');
    expect(s).toContain('12.4 MB');
    expect(s).toContain('elapsed 1:10');
    expect(s).toContain('about 2:30 left');
  });
  it('omits size and remaining when unknown', () => {
    const s = formatExportProgress({ ...base, bytes: null, remainingSec: null });
    expect(s).not.toContain('MB');
    expect(s).not.toContain('left');
  });
});
```
(`formatBytes` rule: bytes < 1024 -> `N B`; < 1 MB -> one decimal KB; < 1 GB -> one decimal MB; otherwise two decimals GB. The test values above define it exactly. `formatTime` from `model/format` already formats m:ss; reuse it for elapsed/remaining and use `toLocaleString('en-US')` or a manual thousands separator for frame counts so the output is locale independent.)
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the two pure modules, the `encode.ts` callback change and the `exportProject` wrapper (`const counted = countingStream(stream)`; pass `counted` as the target stream; call `req.onProgress({ ratioIndex, ratio, fraction, frame, total, bytes: counted.bytes })`; abort/close the ORIGINAL stream exactly as today). In `ExportPanel` build the `label` with `formatExportProgress` (elapsed from `performance.now() - t0`). Keep the existing `SegBar` and cancel button.
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`.**
- [ ] **Step 5: Commit** `feat: export progress with frames, elapsed, remaining and output size`.

---

### Task 4: Soak page

**Files:**
- Create: `app/soak.html`, `app/src/soak/main.ts`, `app/src/soak/trend.ts`, `app/src/soak/sink.ts`
- Modify: `app/vite.config.ts` (add `soak: 'soak.html'` to `build.rollupOptions.input`)
- Test: `app/tests/soakHelpers.test.ts`

**Interfaces:**
- Produces (`trend.ts`):
```ts
export interface FrameSample { frame: number; t: number }   // t = performance.now() in ms when frame `frame` finished
export interface TrendSummary { buckets: { fromPct: number; toPct: number; msPerFrame: number }[]; firstMs: number; lastMs: number; ratio: number } // ratio = lastMs / firstMs
export function trendSummary(samples: FrameSample[], total: number, bucketCount?: number): TrendSummary; // 10 buckets by default; firstMs = first 5% of frames, lastMs = last 5%, each as mean ms per frame
```
- Produces (`sink.ts`): `createCountingDir(): { dir: FileSystemDirectoryHandle-like; bytes(): number; files: string[] }` - a fake directory whose `getFileHandle(name, { create })` rejects (NotFoundError) for unknown names when `create` is not set and resolves a handle otherwise; the handle's `createWritable()` returns an object with `write(chunk)` (counts `data.byteLength`, tracks the maximum position+length), `close()`, `abort()`; `removeEntry(name)`; cast to `FileSystemDirectoryHandle` where `exportProject` needs it. Pure and unit tested.

Soak page behaviour (`main.ts`, run from the page's Run button; all inputs on the page: seconds (default 240), fps (30/60), ratio, cuts on/off, direction on/off, Heavy reactions on/off):
1. Build a synthetic song: stereo AudioBuffer at 44100 Hz of `seconds` (kick every beat at 140 BPM, a noise burst on the off-beats, a long bass tone); `peaks = computePeaks(...)`; run the REAL `analyze(channelData, sampleRate)` on a mono mixdown to get an `AnalysisResult`.
2. Build media with the REAL `importFiles`: six 1920x1080 PNGs generated on canvases (different gradients and a counter label), plus, if `MediaRecorder` and `canvas.captureStream` exist, one 4 s WebM (driven by `setInterval`, not `requestAnimationFrame`); set the video item's `outPoint` to its measured duration when the importer reports `Infinity`.
3. Put it all in the REAL store (`useStore.setState({ audio, media, analysis, project })`) with `project = { ...defaultProject, tempo: { bpm: 140, offset: 0 }, clip: { start: 0, length: 'full' }, cuts: { enabled, pool: all media ids, every: 'bar', minGap: 1, order: 'shuffle', seed: 1, playback: 'running' }, direction: { enabled, every: '2bars', minGap: 1 }, reaction: presetReaction(heavy ? 'heavy' : 'subtle') }`.
4. Call the REAL `exportProject({ project, audio, media, ratios: [ratio], fps, fadeOutSec: 0.5, dir: countingDir.dir, fileNames: { '9:16': 'soak.mp4', '16:9': 'soak.mp4' }, signal, onProgress })` and record a `FrameSample` per progress callback. Also sample memory once per second (`performance.measureUserAgentSpecificMemory()` when `crossOriginIsolated`, else `performance.memory?.usedJSHeapSize`, else null) and whether `document.hidden` was true at each sample.
5. Print: total time, the ratio to clip length, the `trendSummary` buckets as a small table (ms per frame per 10% of the render), `firstMs`, `lastMs` and the ratio (a ratio above about 1.3 means slowdown over time), peak and final memory (MB) and the memory curve every 10%, the output size, and how many samples were taken while hidden. Provide a Cancel button wired to an `AbortController`. Failures print the error and stack.

- [ ] **Step 1: Write the failing test** `app/tests/soakHelpers.test.ts` for `trendSummary` (a flat series gives ratio close to 1; a series that doubles in cost gives ratio near 2; buckets cover 0..100 %; fewer frames than buckets does not crash; empty input returns zeros) and for `createCountingDir` (create then write counts bytes and the max position; a plain `getFileHandle` without `create` on an unknown name rejects with a `NotFoundError`-named error; `removeEntry` forgets the file; abort leaves the count but does not throw).
- [ ] **Step 2: Run, expect FAIL.**
- [ ] **Step 3: Implement** the helpers and the page. Read `spike.html` and `src/spike/main.ts` first (same pattern); read `export/exportProject.ts`, `state/store.ts`, `media/import.ts`, `audio/peaks.ts` and `analysis/analyze.ts` for the exact APIs. The soak page must not import UI components.
- [ ] **Step 4: Run the unit tests, `npx tsc --noEmit`, the full suite, `npm run build`** (the build must include `soak.html` without errors).
- [ ] **Step 5: Browser run.** Dev server at `http://127.0.0.1:5173/` (if blank or down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from `D:\ClaudeCoWork\MusicVideoTool 2\app` and wait about 10 s). Use the Browser tools (`mcp__Claude_Browser__*`) to open `http://127.0.0.1:5173/soak.html`. Run: 30 s, 1080x1920, 30 fps, cuts and Heavy reactions on (and direction on when the WebM was made); then 60 s at 60 fps. The Browser pane may throttle timers while hidden: take screenshots before reading results. Report: total time and ratio, the trend table (is the last-5% ms per frame close to the first-5%?), peak/final memory, output size, anything that failed. If the trend ratio is above about 1.3 or memory keeps climbing, STOP and investigate the cause (per frame allocations, bitmap/URL leaks, VideoSource elements, the cut plan, the seek path) and fix it in this task, with a test where possible; report what you found and fixed. Do not leave debugging hooks in app code.
- [ ] **Step 6: Commit** `feat: soak test page and long-render fixes` (several commits are fine).

---

### Task 5: Docs and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-06-phase-4b-long-render-design.md`, `Docs/manual-test-checklist.md`

- [ ] **Step 1: Add a "Deviations and follow-ups" section to the spec** (ASCII only, keep its line-ending style) recording what was built and measured: the results of the in-pane soak runs (times, trend, memory), the audit of other timer waits, the `WARN_WHEN_HIDDEN` decision (leave false unless the in-pane or the user's runs show a hidden tab is still much slower), anything the soak found and fixed, and follow-ups (pause and resume; a real long-run measurement by the user; reverse-playback preview steppiness on long videos remains from the earlier phase).
- [ ] **Step 2: Add a Phase 4b section to the manual checklist:** open `http://127.0.0.1:5173/soak.html` and run 240 s at 1080x1920 / 60 fps with cuts, direction and Heavy reactions: note total time, trend ratio and peak memory; repeat with another window in front for the whole run and compare; a real full-song export with cuts, Direction and Heavy reactions: progress shows frames, elapsed, remaining and size; Task Manager memory stays flat; the file plays in sync to the end; cancel mid-way leaves no partial file; screen stays awake; the keep-awake warning shows only when expected.
- [ ] **Step 3: Run** `npx tsc --noEmit`, `npx vitest run`, `npm run build` and the ASCII scan; report real counts. Commit `docs: phase 4b deviations and manual checklist`.
