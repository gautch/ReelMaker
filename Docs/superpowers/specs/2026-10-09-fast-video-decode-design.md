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
