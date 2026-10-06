# Phase 4b: Full-song render at scale - design

Status: draft for user review. Date: 2026-10-06.

Phase 4 sub-phases: 4a Save and reopen (merged), **4b Full-song render at scale (this spec)**, 4c Stems. The user chose to make long renders robust (option A) and to show a "keep this tab visible and your computer awake" warning only as a fallback where the robustness work cannot guarantee full speed.

## What the export already does

Full-song export writes straight into the folder the user picks (File System Access stream, `mp4-muxer` with `fastStart: false`), the video encoder queue is bounded (waits while `encodeQueueSize > 6`), audio is resampled once per clip (about 90 MB for a 4-minute stereo song) and fed in 0.1 s blocks, frames are drawn on an `OffscreenCanvas`, per-frame video seeks wait on `seeked`, export bitmaps are decoded at most 1920 px on the short edge and cleared when the export ends. Memory per frame is small and constant by design; the risk is long-run behaviour, not peak size.

## Goals

- A 3-4 minute 1080p render at 30 or 60 fps, with cuts, reverse playback and reactions on, completes at roughly the speed measured for 60 s clips (0.21x at 30 fps, about 0.45x at 60 fps of clip length) without exhausting memory.
- The user can start a render and work in other windows or tabs while it runs, without it slowing to a crawl, and the machine does not sleep or dim away from it.
- Progress is clear on a long render (frames, elapsed, remaining, output size so far) and cancel works at any frame.
- A reproducible soak test exists so long-run behaviour can be measured, and what it finds is fixed.

## Non-goals

Pause and resume, a render queue, new quality options, background rendering when the browser is closed.

## Changes

1. **Event-driven waiting (`export/encode.ts`).** Replace `while (videoEncoder.encodeQueueSize > 6) await new Promise(r => setTimeout(r, 0))` with a wait on the encoder's `dequeue` event (`videoEncoder.addEventListener('dequeue', ..., { once: true })`, checking the queue size again after it fires, with a safety timeout so a missed event cannot hang). Background tabs throttle timers (to one per second and worse after several minutes) but not encoder events. Audit the rest of the export path for other timer waits and replace any found.
2. **Screen wake lock (`export/wakeLock.ts`).** `acquireWakeLock(): Promise<{ held: boolean; release(): void }>` using `navigator.wakeLock.request('screen')`; re-request on `visibilitychange` to visible while the export runs (the browser releases it when the tab is hidden); all failures non-fatal and reported as `held: false`. Held for the duration of the export, released in a `finally`.
3. **Fallback warning.** For full-song renders and renders over about 90 s of video, when the wake lock is not held, show in the Export panel: "Keep this tab visible and your computer awake during a full-song render." If the soak test shows a hidden tab is still much slower after change 1, the warning also shows when the tab becomes hidden during an export (a notice, not a block), and the spec's deviations section records it.
4. **Progress.** Export panel shows frame count (`i / total`), elapsed, estimated remaining (existing `estimateRemainingSec`), and output size so far (bytes written through the stream target; add a counting wrapper around the stream). Cancel stays available throughout; cancel and failure keep today's behaviour (the partial file is removed).
5. **Soak test (`app/soak.html` + `app/src/soak/`).** A dev-only page like `spike.html`, listed in `vite.config.ts` inputs. It builds a synthetic project: a generated song (kick pattern at 140 BPM plus noise, length selectable, default 240 s), several generated images, one generated short video (via MediaRecorder or a canvas-captured WebM if available, otherwise images only), cuts every bar, Direction every 2 bars if a video exists, Heavy reactions; renders 1080x1920 or 1920x1080 at 30 or 60 fps into a counting sink (a `WritableStream` that discards data and counts bytes, standing in for the file stream). Reports: total time and the ratio to clip length, ms per frame for the first and last 5% of frames and every 10% in between (a rising trend means a leak or slowdown), peak memory (`performance.measureUserAgentSpecificMemory` where available, otherwise `performance.memory.usedJSHeapSize` sampled every second), and whether the tab was hidden during the run. Pure helpers (`trendSummary(samples)`, sink counting) are unit tested.
6. **Fixes from the soak test.** Findings are fixed in this sub-phase and recorded in the spec's deviations section.

## Errors and edge cases

- Wake lock unsupported or refused: continue; show the fallback warning.
- `dequeue` event never fires (encoder stuck): safety timeout (a few seconds) rechecks the queue and the abort signal; an encoder error already stops the loop.
- Tab hidden then shown: wake lock re-requested; no user action needed.
- Disk full: the stream write rejects; the export fails with a clear message and removes the partial file (existing path).
- Progress with a stream that cannot report bytes: show frames and time only.

## Testing

- Unit tests: the `dequeue` wait helper (resolves on an event, on a safety timeout, on abort) with a fake encoder; `acquireWakeLock` with fake `navigator.wakeLock` (granted, refused, missing, re-request on visibility); the byte-counting stream wrapper; `trendSummary`; the progress formatting helper.
- All existing tests stay green; output of short exports is unchanged byte-for-byte in structure (same encoder settings).
- Manual (user): run the soak page for 240 s at 1080x1920/60 in the foreground and again while another tab or window is in front; run a real full-song export with cuts, Direction and Heavy reactions, check progress and the output plays in sync, check Task Manager memory stays flat; confirm the warning appears or not as designed.

## Deviations and follow-ups

### What was built

- Encode pacing: `waitForQueue` (src/export/waits.ts) waits for the encoder's `dequeue` event with a safety timeout and an abort check, replacing the fixed timer wait in the encode loop.
- Wake lock: `acquireWakeLock` (src/export/wakeLock.ts) requests a screen wake lock for the length of an export, polls whether it is still held (the browser drops it when the tab is hidden) and requests it again when the tab is visible. The pre-flight warning "Keep this tab visible and your computer awake during a full-song render." shows only when the render is longer than 90 s and the lock is not held (no wake lock API, refused, or dropped).
- Output size: `countingStream` (src/export/countingStream.ts) wraps the file stream and tracks the file size. It is a Proxy, not a subclass or a plain wrapper, because mp4-muxer checks `instanceof FileSystemWritableFileStream` and a wrapper object would fail that check and change the muxer's write path.
- Progress label: built in one place (`formatExportProgress`): ratio, shape n of m (only with more than one ratio), frame count, output size, elapsed and remaining, with m:ss and h:mm:ss formatting.
- Soak page (soak.html, src/soak/*): generates a synthetic song, images and optionally a video, then drives the real `exportProject` into an OPFS file through the counting Proxy (a real FileSystemWritableFileStream, including disk writes). It reports start-up apart from the per-frame trend (ms per frame in 10% buckets), memory samples, hidden-tab sample counts and the output size.

### Measured soak results

All runs were in the foreground browser pane. Hidden-tab behaviour was NOT measured. Memory is the JS heap only (not GPU or encoder memory).

| Run | Time vs clip length | Memory |
| --- | --- | --- |
| 30 s at 30 fps | 0.36-0.43x | heap about 70 MB |
| 60 s at 60 fps, 1 s keyframes in the video | 0.70x | heap peak 117 MB |
| 240 s at 30 fps | 0.35x | heap 233-264 MB; output 331.7 MB |

In the 240 s / 30 fps foreground run the JS heap stayed at 233-264 MB and the per-10% buckets were flat (11.1-11.6 ms), so that run showed no slowdown or heap growth. GPU and encoder memory, 60 fps at 240 s, and hidden tabs were not measured. 0.35x matches the 30 s soak run (0.36-0.43x), which includes OPFS writes and Heavy reactions.

soak.html ships in dist like spike.html (it is not linked from the app).

### Measured by the user (Opera, Chromium 152)

- Soak page, 240 s at 30 fps 9:16 with cuts, Direction and Heavy reactions and a 1 s-keyframe WebM, foreground: 69.1 s = 0.29x clip length (7200 frames). Trend flat (first 5% 11.13 ms, last 5% 9.83 ms, ratio 0.88). JS heap 142-282 MB. Output 331.7 MB.
- Same run with the tab hidden for almost the whole export (6908 of 7200 progress callbacks hidden): 131.1 s = 0.55x clip length, about 1.9x slower than foreground. Trend flat (ratio 0.84). JS heap peak 271 MB, final 140 MB. Output identical in size.
- Conclusion: a hidden tab is slower but does not collapse, so WARN_WHEN_HIDDEN stays false.
- The user's real full-song exports (with and without a video background) completed smoothly, Task Manager memory stayed flat and the files played in sync to the end.
- The soak page's own media generation (MediaRecorder driven by setInterval) stalls or crawls when the page is hidden, so start a soak run in the foreground and only then switch away. This is a dev-tool quirk, not an app issue.
- The export success notice now includes the video length and the render time ("Video length m:ss, rendered in m:ss.", "each" with several shapes).

### Audit of other timers

The encode queue wait was the only pacing timer in the export path. The 5 s seek timeout in sources.ts is not a pacing wait but it is a hard failure: a seek that never completes would abort a long render with "Video seek failed". It is now retried once (the seek is assigned again and waited on for up to the same 5 s) before the render fails.

The remaining unknown is how a hidden tab treats paused video elements, and whether Chromium energy-saver tab freezing can stop a hidden render. Hidden-tab behaviour with a video background has NOT been tested.

### WARN_WHEN_HIDDEN

Left false. Hidden-tab behaviour was not measured, so the user's own run decides. If a hidden tab is still much slower than a foreground one, flip it to true.

### Main remaining risk

The per-frame seek cost of a video background depends on the source file's keyframe spacing: 10-92 ms per seek with sparse keyframes against about 13 ms with 1 s keyframes. A full-song render with a video background can therefore be much slower than one with image backgrounds.

Estimate: 240 s at 60 fps with a typical 2 s keyframe interval is about 14,400 seeks at roughly 50 ms each, about 15 minutes in total (3.7x song length). The worst case at 92 ms per seek is about 25 minutes.

A "skip the seek" mitigation using requestVideoFrameCallback was rejected for now: the callback is tied to the render loop and does not fire in a hidden tab, and MediaItem has no source fps. Safe follow-up design: store sourceFps on MediaItem, measured at import while the tab is visible; keep a per-slot lastIdx in VideoSource.frameAt with idx = floor(t * sourceFps + 1e-6); skip the seek when idx is unchanged, the element is not seeking and readyState >= 2; clear lastIdx in dispose and whenever preview code touches the element; unknown fps means always seek. WebCodecs decoding is the real fix.

### Follow-ups

- Skip the seek when the export frame is still inside the source frame already presented (use requestVideoFrameCallback mediaTime). This helps when the export fps is higher than the source fps.
- The real fix for video backgrounds is WebCodecs demux plus decode instead of seeking a video element.
- Pause and resume of a long export.
- A real long-run measurement by the user (full song, hidden and foreground).
- mp4-muxer buffers its output in 16 MiB chunks, so the size readout moves in 16 MiB steps.
- The 'seeked' acceptance in sources.ts is loose (|currentTime - t| < 0.1); tighten it once the seek path is reworked.
- Reverse-playback preview steppiness on long videos remains from the earlier phase.
