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
