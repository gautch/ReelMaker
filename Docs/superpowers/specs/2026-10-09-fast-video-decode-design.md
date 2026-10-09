# Fast video decode for export - design

Status: draft for user review. Date: 2026-10-09.

Builds on: Phase 4b (long renders), loose ends batch 1 (the seek skip). Background: the user's full-song project (about 2:17, four short 24 fps clips and one 137 s 30 fps clip, cuts on kick, direction flips) takes about 25 minutes to export, roughly 11 times the song length. Each export frame seeks a hidden video element and waits for the picture; the browser re-decodes from the previous keyframe every time. The seek skip only helps when source frames are provably regular and the export is faster than the source.

Decisions made with the user: decode with WebCodecs; read the file with `mp4box.js` (one new dependency, consistent with `mp4-muxer`); export only, the preview keeps playing real video elements; anything the fast path cannot handle falls back, clip by clip, to today's seek path; the result reports which path ran.

## Goals

- A full-song export with video backgrounds runs well under real time instead of about 11x, with the true source frame for every export frame (the seek path's frame, except at most one source frame next to a keyframe; see Choosing the frame).
- Memory stays flat however long the song is.
- Nothing that renders today stops rendering: any clip the fast path cannot handle uses the seek path.
- The user sees which path ran for each clip.

## Non-goals

WebM, HEVC or other codecs (they fall back), a faster preview, exporting audio from a video, multi-threaded decode, changing the encoder.

## Design

### Where it plugs in

`exportLayers(item, layerTime)` in `app/src/media/sources.ts` returns the layers (a drawable plus size and alpha) for one export frame; for videos it calls `VideoSource.frameAt`. For each video item the export picks a frame source once: a `DecodedVideo` (new) when the clip qualifies, otherwise the existing `VideoSource`. Both answer the same question, "the picture to draw for source time t on loop slot s", so `exportProject` and the renderer do not change. `DecodedVideo` returns a `VideoFrame` (valid until released), drawn by `renderFrame` like a video element.

### Reading the file

`app/src/media/mp4Index.ts` wraps `mp4box.js`: it reads the file in chunks, finds the first video track and returns `{ codec, codedWidth, codedHeight, description, samples[] }` where each sample has its presentation time (seconds), decode order, size, offset, keyframe flag. Samples are sorted by presentation time for lookup (frames can be stored out of order). A clip qualifies only when: it is MP4 or MOV, the track codec is H.264 (`avc1`), `VideoDecoder.isConfigSupported` says yes, and the index is complete (no zero-length or missing samples). Anything else records a reason string and falls back.

### Choosing the frame

The frame for source time `t` is the true frame by presentation time: the sample with the greatest presentation time `<= t` (within a microsecond), with `t` clamped into the clip's in/out range. This pure function (`frameIndexAt(samples, t)`) is unit tested, including out-of-order storage, the first and last frame, and times exactly on a frame boundary.

This is the frame a video element shows at `t` almost everywhere. The exception (measured in Chrome during Task 5): Chrome rounds a seek time to the track's timescale and starts decoding at the last keyframe at or before that tick, so for `t` within half a timescale tick before a keyframe the element shows the keyframe, one source frame early. With mp4-muxer files the timescale is the frame rate, so that is the last half frame before each keyframe; with common camera timescales (600, 15360, 90000) it is under a millisecond. The seek path is not a stable reference there either (its grid-based seek skip can keep the earlier frame where a fresh seek shows the keyframe). Decision: the fast path does not copy this quirk; it shows the true frame.

### Decoding and the cache

`app/src/media/frameCache.ts` owns one `VideoDecoder` per loop slot (the loop crossfade needs two positions at the same time). It keeps a small window of decoded `VideoFrame`s keyed by sample index and always closes frames that leave the window.

- Forward: continue decoding ahead of the request in decode order; frames behind the request are closed.
- Jump (a cut, a loop restart, any request outside the window): find the keyframe at or before the target, reset the decoder, decode from there, discard output until the target, continue.
- Reverse: decode a block of about 2 s of frames ending at the target (starting from the keyframe at or before the block start, discarding frames before the block), serve it backwards, then decode the block before it. Clips with sparse keyframes decode some frames more than once, but never seek a video element.
- Backpressure: at most about 8 chunks queued in the decoder; the pump waits for the `dequeue` event (the existing `waitForQueue` pattern) so memory stays flat.
- Window size is bounded by frame count and bytes (for example 48 frames and 256 MB); a request that would exceed it evicts the oldest frames first.
- Decoder errors or a timeout (no output for several seconds) mark the clip as failed for this export and the frame source switches that clip to the seek path from the next frame on, with a one-time notice.

### Same picture as the seek path

Frame choice is defined above; colour conversion is the browser's own `drawImage(VideoFrame)`, measured in the frame's own display size (the decoder is configured with the track's display aspect). Small colour rounding differences from the video-element path are possible and acceptable. Equivalence checks: the fast path's frame must equal the true frame by presentation time exactly, and must be within one source frame of what the seek path shows, with any such difference only within half a timescale tick before a keyframe (the count of differing frames is reported). Verified by a side-by-side export on the user's footage and a pixel diff (see Testing).

### Reporting

The export panel and the finished notice add one line: "Fast video decode: N of M clips" and, when some clips fell back, which clips and why (for example "Editor[15].mp4: codec hevc"). The progress readout is unchanged.

## Errors and edge cases

- File cannot be read or indexed: fall back, reason recorded.
- A clip whose in/out points do not start at a keyframe: handled by the jump rule.
- Variable frame rate: the sample times are used as they are; there is no fixed-grid assumption (unlike the seek skip).
- Zero or one sample, or a clip shorter than a few frames: fall back.
- Cancel during export: decoders are closed and every held `VideoFrame` released in the existing `finally`.
- Two clips decoding at once on a machine with a limited decoder count: `VideoDecoder` creation failure falls back for that clip.
- Hidden tab: decoder callbacks are not throttled like timers, so the fast path should not slow down; measured in the soak page.

## Testing

- Unit (node): `frameIndexAt`, the window and eviction logic with a fake decoder, the reverse block planner, the jump/keyframe planner, the qualify-or-fall-back rules with fake indexes, the report line formatting.
- Browser (me): a generated test clip with a burned-in frame counter (MediaRecorder or canvas capture to MP4 where available; otherwise a small fixed fixture committed under the tests' assets, if one can be made legally and small) exported forward, reversed, across a loop and across a cut; the counter proves the right frame; compare with the seek path.
- The user's project: export a stretch of the real project both ways, compare pictures (mean absolute difference per frame, count of frames where the chosen source frame differs), then time the full export and report both times.
- Soak page: extended to drive the fast path for a long clip and record memory and per-frame time.
- All existing tests stay green; layout snapshots unchanged; the seek path stays selectable (an internal switch used by tests and the diff).

## Follow-ups

WebM and HEVC; decoding with a worker; using the fast path to speed up the preview scrubbing; skipping decode work for frames that are fully covered by a cut.

## Deviations and measurements

Written after Tasks 1 to 8 (branch `fast-decode`). This records what was built, where it differs from the design above, and what was and was not measured.

### What was built

- Modules (instead of only `mp4Index.ts` and `frameCache.ts`): `media/fastDecode.ts` (frame lookup, sample ordering, qualify rules, report line), `media/mp4Index.ts` (parsed track to index, edit list, rotation, block file reader), `media/mp4Read.ts` (mp4box.js, browser only), `media/decodePlan.ts` (window limits, forward, jump and reverse-block planning, eviction), `media/frameCache.ts` (`SlotDecoder`, one decoder per loop slot, driven through an injected decoder interface so node tests use a fake), `media/decodedVideo.ts` (loop layers to frames for one clip), `media/exportDecode.ts` (`ExportDecodeSession`: fast or seek per clip, mid-export fallback, live decoder limit, report), `media/decodeEnv.ts` (browser-only `VideoDecoder` wiring). `exportLayers` takes an optional session; `exportProject` creates one per export and closes it first thing in its `finally`.
- `mp4box` 2.4.1 is pinned (no caret) and loaded lazily with a dynamic `import()`, so it is its own 184 kB chunk (45 kB gzip) that nothing loads until the first export with a video. The main chunk is unchanged; the export chunk grew by about 18 kB.
- Window: at most 48 frames and 128 MB per loop slot (1080p 43 frames, 4K 10 frames), not 256 MB; reverse blocks of 2 s or the window, whichever is smaller; at most 2 clips keep live decoders (least recently used released first).
- Backpressure: at most 8 queued chunks. The pump waits for the decoder's `dequeue` event or a short poll, written inline instead of using `waitForQueue`, so the 5 s stall timeout also covers a full queue that never drains.
- Seek-path switch: `?decode=seek` on the app URL (and `videoDecode: 'seek'` internally). The report then reads "Fast video decode: off (seek path selected)." The report wording is "Fast video decode: N of M clips." plus "Seek path: name (reason), ..." for clips that fell back.
- Tools: `decodecheck.html` (seek vs fast comparison per scenario, a "Check my file" button for your own MP4, and a timed full export) and the soak page with an MP4 video option, a video length and a decode mode switch. The check page's overall verdict is PASS only when every scenario was checked on the fast path with nothing wrong or unidentified; scenarios that fell back make it INCONCLUSIVE, a wrong frame makes it FAIL.

### Frame rule: the true frame by presentation time

The frame for media time `t` is the sample with the greatest presentation time `<= t + 1e-6` (before the first frame, the first frame), with `t` clamped into the clip's in/out range by `mediaTimeFor`. A first version (`seekFrameIndex`, Task 5) copied the video element's behaviour next to keyframes: Chrome rounds a seek time to the track timescale and starts decoding at the last keyframe at or before that tick, so within half a tick before a keyframe the element shows the keyframe, one source frame early. That version was dropped in review (reverted, commit 92848a2): the seek path is not a stable reference there (its grid-based seek skip can keep the earlier frame where a fresh seek shows the keyframe), it needed a timescale field in the index, and it was unverified for B-frames and edit lists. The fast path shows the true frame, and the check page tests against the true frame (computed independently of `frameIndexAt`), not against the seek path.

### New exports legitimately differ from older ones

Besides the keyframe case, the fast path differs from the old seek path by one source frame on frames whose media time falls exactly on a frame start: the seek path shows the previous frame there. The check page measured this in every configuration (a pure frame-start difference, nothing unexplained). How often depends on how the export and clip frame rates line up: 13% of frames for a 24 fps clip in a 30 fps export (64 of 480 steps), about 46% for a 30 fps clip in a 30 fps export (554 of 1200 steps), and 13% at 60 fps (128 of 960). So an export made with this version is not frame-identical to one from an older version, and where they differ, the new one shows the true frame. Picture difference between the two paths (mean absolute difference at 160x90) was 0.4 to 1.2 on the 24 fps clips and 2 to 2.6 in the 30 in 30 case; the largest single frame difference was 5 to 10 levels, with one 52.9 outlier on a 4 s keyframe clip in a cuts scenario that was not investigated further (the fast frame was the true frame in every scenario).

### Seek path: first draw fix and a remaining quirk

- Fixed during this work (e2aa781): on a freshly loaded video element `seeked` can fire before the frame is presented, so the first export draw after the seek drew nothing (a dark background at a cut onto a clip not yet used). `VideoSource.frameAt` now waits once per element for `requestVideoFrameCallback`, raced with a 100 ms timeout (the callback does not fire in a hidden tab).
- Still there, not fixed (fallback path only, backlog): after a long backward seek over sparse keyframes the seek path can show the previous frame. It only matters for clips that fall back or when `?decode=seek` is used.

### Display size

Decoded frames are measured in their own `displayWidth` x `displayHeight` (the cover/crop rectangle of `drawImage` for a `VideoFrame` is in those units), falling back to the item size. The decoder is configured with the track's display aspect so a non-square pixel aspect looks like the video element. `qualifyClip` requires the track's display size to equal the imported item's size ("size AxB differs from CxD" otherwise) and an identity `tkhd` matrix ("rotated video" otherwise): decoded frames are not rotated.

### Software decode by default

`DECODE_HW = 'prefer-software'`. Measured on the decode check page against `'no-preference'` (hardware allowed; Chrome 152, Windows 10): hardware was 4.6x slower in the forward scenario (1.16 vs 0.25 ms per step) and 21x slower on cuts that restart (16.3 vs 0.77 ms). In the reverse, cuts-while-reversing and keyframe-jump scenarios the hardware decoder stalled ("decoder failed (decoder stalled)") and the clips fell back to the seek path, with 2 s and with 4 s keyframe spacing. A soak run with hardware decode fell back entirely (0 of 1 clip). The likely cause is the small picture pool of hardware decoders while the app holds a block of reverse frames; this was not investigated further. Hardware decode remains a follow-up if pool limits allow it.

### Forward allowance and memory

A decoder that holds back frames (deep reorder) would otherwise starve a forward request. Forward requests widen the keep range by a per-slot allowance: it starts at 4 frames and grows when a forward pump still starves. The allowance is capped so the whole forward window (window plus allowance) stays within the 128 MB per-slot budget (frame bytes = coded width x height x 1.5), but it never drops below 3 frames (the smallest allowance that keeps a decoder holding 12 frames back at decode speed in the 10 frame 4K window) and never exceeds 16. Reverse blocks stay within the window. Worst case per slot: 4K 10 + 3 = 13 frames x 12.4 MB = 162 MB; 1080p 43 + 3 = 46 frames x 3.1 MB = 143 MB; 640x360 48 + 16 = 64 frames = 22 MB. These are slightly over 128 MB (by the 3 frame minimum) at 4K and 1080p. With 2 live clips x 2 slots the decoded-frame worst case is 4K 647 MB and 1080p 572 MB (previously 4K 26 frames, 1.29 GB). A slot left idle when a loop crossfade ends is released at once (all its frames and its decoder closed), so outside a crossfade each live clip holds one slot: 4K 323 MB and 1080p 286 MB for 2 clips. Measured: the JS heap stayed flat (below). Not measured: GPU and decoded frame memory, which `usedJSHeapSize` does not include, and decoder-internal pictures.

A poll that oversleeps (more than 4 poll intervals, for example under Chrome's timer throttling in a hidden tab) restarts the stall clock instead of counting toward the 5 s stall, so throttling alone does not drop a clip to the seek path. A stuck decoder still fails after 5 s of polls that ran on time.

### Fallback rules and reasons

A clip falls back to the seek path, with the reason in the report, when: it is not MP4 or MOV ("not MP4 or MOV"); WebCodecs is missing ("WebCodecs not available"); the file cannot be read or indexed ("cannot read file (...)", "cannot prepare (...)", "no video track"); it is a fragmented MP4 ("fragmented MP4"); the codec is not `avc1` (for example "codec hevc", "codec vp9", and "codec avc3" for H.264 with parameter sets in the stream); the avcC setup is missing; `VideoDecoder.isConfigSupported` says no; it has too few frames, an incomplete index or duplicate frame times; the first sample is not a keyframe; the track is rotated; the edit list is not handled; or the track's display size differs from the item's. At run time a decoder error, a stall (no output for 5 s), a failed read or a failed decoder creation switches that clip to the seek path from the next frame ("decoder failed (...)"); the render never fails because of this. If the second loop slot fails after the first succeeded, both layers of that frame are drawn by the seek path.

Edit lists: leading empty edits and at most one plain edit (rate 1) are applied to put sample times on the video element's timeline (a plain edit with a media time is what files with B-frames use). Anything else (several non-empty edits, a rate other than 1) falls back as "edit list". Rotation, fragmented MP4 and avc3 fall back.

### Verification limits

Chrome's `VideoEncoder` produced no B-frames with any configuration tried, so the generated check clips have no B-frames and no edit list. B-frames were verified only with files made locally with ffmpeg and x264 (`-bf 3`: 97 B, 41 P and 6 I frames; a second clip with an x264 edit list), fed through "Check my file" (the files were not kept or committed): the fast path showed the true frame in every scenario. One caveat from that run: on the B-frame counter clip a few jump-probe steps (2 flagged) differed from the seek path in a way the checker does not classify (a second-slot layer one frame early at 0.8 of a half tick after a non-key frame start; the seek path rounds to the tick). These are seek path differences, not fast path errors. Real camera or phone footage with B-frames has not been checked by this work. Edit list handling for a shift that is not a whole number of ticks is covered by unit tests only.

### Measured results (Chrome 152 in the Claude desktop Browser pane, Windows 10, software decode)

Decode check page (true frame check): "fast path shows the true frame: PASS (wrong 0, unidentified 0)" in every scenario of every configuration: defaults (16 s, 30 fps export, 24 fps clips, 2 s keyframes), 60 fps export, 0.5 s keyframes, 4 s keyframes, header at the end, 30 fps clips in a 40 s song, and the two x264 files. Layer time per step, seek vs fast, defaults: forward 17.9 vs 0.26 ms, reversed 7.4 vs 0.48, cuts reversing 8.2 vs 0.54, cuts restart 2.1 vs 0.79. Keyframe jump probes are slower on the fast path (6.8 vs 12.2 ms) because every probe step is a jump that decodes from the keyframe (not an export pattern).

Soak page, 120 s at 30 fps, 16:9, cuts, direction flips, Heavy, a 60 s MP4 clip with keyframes every 1 s among 7 cut pool items (the other 6 are images):

| Run | Seek path | Fast path |
| --- | --- | --- |
| Total time (3600 frames) | 40.1 s (0.33x clip length; a repeat was identical) | 34.1 s (0.28x); repeats 38.1 s and 34.1 s |
| ms per frame, first 5% / last 5% | 12.6 / 11.9 | 12.2 / 9.1 |
| JS heap start / peak / final | 119.6 / 162.2 / 162.2 MB | 161.0 / 170.1 / 170.1 MB |

The speedup on this project is only 1.18x (40.1 s vs 34.1 s): rendering and encoding dominate, and only one of the seven pool items is a video. When the video dominates (decode check page, "Time full export", generated clips, cuts every bar with reversing, 16 s at 30 fps): seek 18.1 s (1.13x clip length) vs fast 5.4 s (0.34x), 3.35x faster.

Long clip, fast path, 240 s song with a 120 s video (7200 frames): 68.2 s (0.28x clip length), 11.0 ms per frame in the first 5% and 8.95 in the last, JS heap start 281.9, peak 382.0, final 275.5 MB (final minus start -6.4 MB), no upward trend: memory flat.

Background tab (same 240 s run with another Browser pane tab in front during it): 98.2 s, 1.44x slower than visible (68.2 s), correct output, flat memory (start 322.4, peak 418.4, final 275.5 MB). This is not a true hidden-tab measurement: the pane never sets `document.hidden` for a background tab. A truly hidden tab or minimised window and real user footage were not measured.

The pane also alternated with a throttled state when the desktop window was not in front (soak seek 197.1 s vs fast 73.3 s, 2.7x; the seek path's slowdown there is throttling of video element seeks, not a leak). The comparisons above are paired runs in the same state. Memory numbers are `usedJSHeapSize` only.

### Not measured: the case this is meant to fix

The user's real full-song project (about 2:17, four short 24 fps clips and one 137 s 30 fps clip with sparse keyframes, cuts on kick, direction flips; about 25 minutes to export before this work) has NOT been timed with the fast path. Every measurement above uses generated clips or the soak project with 1 s keyframes, where the seek path is not slow. The sparse-keyframe case is where the seek path re-decodes the most, so the real gain is expected to be larger than the 1.18x measured on the soak project, but that is not shown yet. The manual checklist ("Fast video decode (export)") asks for that test, and for the check page run on the user's own clips.

### Follow-ups

WebM and HEVC; decoding in a worker; faster preview scrubbing with the same decoder; skipping decode work for frames covered by a cut; hardware decoding if the picture pool limits allow it; a B-frame check on real camera footage; fixing the seek path's previous-frame quirk after a long backward seek over sparse keyframes.
