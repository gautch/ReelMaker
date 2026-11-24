# Lyrics mode - M1 spike results

Status: measured on the user's machine, 2026-11-23. Gate decision: PASS on speed, determinism and edge compositing; two gate items are not yet confirmed (see section 7). Plan: `Docs/superpowers/plans/2026-11-23-lyrics-m0-m1-spike.md`. Design: `Docs/superpowers/specs/2026-11-23-lyrics-mode-design.md`. Code: branch `lyrics-spike`, `app/src/lyrics/`, page `app/lyricspike.html`.

## 1. What was built

A Three.js 3D text layer (Gold preset, Bowlby One) drawn to its own transparent `OffscreenCanvas`, composited into Reel Maker's existing frame path through one optional step in `renderFrame` (after the flash, before the layout commands), and exported through the unchanged `encodeClip`. No project schema, UI or `frameState` changes.

## 2. Measurements

Machine: AMD Radeon RX 6600 (ANGLE, Direct3D11), Windows 10, Brave. Content: 60 s synthetic song, eight lyric lines, intensity ramping 0 to 1 to 0 every 10 s, background "image" (gradient). Per frame times in ms as median / 95th percentile. Three.js time includes waiting for the GPU (`gl.finish`).

| Run | Total | x clip | Three.js | drawImage | encode + wait | Peak JS heap |
|---|---|---|---|---|---|---|
| 16:9 30 fps ramp, run 1 | 20.5 s | 0.34 | 1.4 / 30.6 | 0.1 / 0.1 | 5.0 / 18.0 | 1068 MB |
| 16:9 30 fps ramp, run 2 | 20.4 s | 0.34 | 1.4 / 30.3 | 0.1 / 0.1 | 4.8 / 17.9 | 1347 MB |
| 16:9 30 fps ramp, run 3 | 22.9 s | 0.38 | 1.5 / 31.6 | 0.1 / 0.2 | 5.4 / 20.6 | 1286 MB |
| 9:16 30 fps ramp, run 1 | 19.4 s | 0.32 | 1.4 / 29.4 | 0.0 / 0.1 | 4.4 / 17.9 | 1283 MB |
| 9:16 30 fps ramp, run 2 | 19.4 s | 0.32 | 1.4 / 30.0 | 0.0 / 0.1 | 4.5 / 17.7 | 1294 MB |
| 9:16 30 fps ramp, run 3 | 19.4 s | 0.32 | 1.4 / 29.1 | 0.1 / 0.1 | 4.5 / 18.0 | 1263 MB |
| 16:9 60 fps ramp | 34.0 s | 0.57 | 1.4 / 3.1 | 0.1 / 0.1 | 4.9 / 14.7 | 1155 MB |
| 16:9 30 fps pinned 0 (Simple) | 16.2 s | 0.27 | 1.4 / 2.6 | 0.1 / 0.2 | 5.8 / 14.1 | 1258 MB |
| 16:9 30 fps pinned 1 (Extreme) | 16.7 s | 0.28 | 1.6 / 2.7 | 0.1 / 0.2 | 5.9 / 14.2 | 227 MB |
| 9:16 30 fps pinned 0 | 15.8 s | 0.26 | 1.5 / 2.4 | 0.1 / 0.2 | 5.7 / 13.9 | 218 MB |
| 9:16 30 fps pinned 1 | 15.9 s | 0.26 | 1.4 / 2.5 | 0.1 / 0.2 | 5.7 / 14.0 | 231 MB |

- **Speed.** Worst ratio 0.38x clip at 30 fps and 0.57x at 60 fps. A 3.5 minute song at 0.38x is about 80 s. The gate allows about 2x (7 minutes).
- **Simple versus Extreme cost** is the same to within noise (1.4 versus 1.4 to 1.6 ms median Three.js).
- **The 30 ms 95th percentile in ramp runs** (about 2.5 ms when pinned) is the geometry rebuild each time the intensity crosses one of the 20 steps. It shows as an occasional slow frame, not as total time.
- **Heap.** Ramp runs peak at 1.1 to 1.35 GB of JS heap, pinned runs about 0.22 GB (one pinned-0 run read 1.26 GB, probably an earlier run's leftover). The geometry cache is capped at 120 entries, so growth is bounded, but a full-song export on a smaller machine could be at risk.

## 3. Edge compositing and halos

Method: the transparent render is composited over a flat colour through `renderFrame`, and the colour of pixels on the glyph edge (alpha 5 to 95 percent, within 2 px of a solid pixel) is compared with the same frame rendered by Three.js directly onto that colour. Limit 5 percent.

| Setting | Over white | Over grey |
|---|---|---|
| bloom off, premultipliedAlpha true | 0.0% | 0.0% |
| bloom off, premultipliedAlpha false | -9.9% | -16.0% |
| bloom on, premultipliedAlpha true | +5.2% | +21.0% |
| bloom on, premultipliedAlpha false | -10.2% | -24.6% |

- Letter edges composite cleanly with the default `premultipliedAlpha: true` and no bloom. `premultipliedAlpha: false` is worse in every case, so the plan's first fix is not needed and not used.
- The bloom glow does not composite correctly over a bright background. Glow is additive light, and one straight-over layer cannot carry it. This is a finding for M2, not a halo on the letter edges. Likely fix: render the glow as a separate layer and composite it with `lighter`.
- An earlier version of the test measured against the nearest solid pixel and gave misleading numbers (the gold has a naturally darker outer rim). The first version also composited over `renderFrame`'s own `#0A0A0A` fill by mistake. Both were test bugs, fixed.

## 4. Determinism

Frames 0, 150 and 299 redrawn after drawing 40 other frames: mean absolute difference 0.0000 per channel (limit 1). The layer is a pure function of time. The check is done in the page on the drawn pixels, not by decoding two MP4 files.

## 5. Other results

- **Green screen:** the user exported a test on `#00FF00` and keyed it. The letters key well, but the bloom glow does not key (it is tinted by the green behind it and cannot be removed). Decision: force bloom off on green screen exports. Glow-on-black keeps bloom, because additive light over black is correct. A keyed export with bloom off has not been checked yet, and which editor was used was not recorded.
- **WebM alpha:** `VideoEncoder.isConfigSupported` with VP9 and `alpha: 'keep'` reports not supported in the tested browser (Brave on Windows). So a transparent WebM export cannot be relied on, and the glow-on-black and green screen exports are the route for compositing.
- **MP4 playback and audio sync:** the user ran an export (60 s, 16:9): it plays and the lyric changes are in sync with the audio. A second-player check was not reported.
- **Glyph wedges (L, then M, G, F, N):** the face layer filled wedges across notches and counters at some intensities (M at 0.20 to 0.45, G from 0.70, F from 0.80, N from 0.35). Cause: three.js insets the cap when the bevel offset is negative, and on this font that inset folds, so earcut spans a wide triangle across empty space. Merging short outline segments fixed only the L. Fix: every layer is moved outward by the same amount (faceShift in geometry.ts, at most 0.045 em) so no bevel offset is negative. Cost: letters are a little bolder and counters a little smaller; the relative look of the layers is unchanged. Covered by tests/lyrics/wedges.test.ts (13 letter and intensity cases, red before the fix). Open: with the shift, the back layers at intensity 0.85 and above show long tips at sharp corners of N, E, T, A, Y and M. They are hidden behind the face from the front but may show when the text turns; check in the browser.
- **Ragged last letter (FGML):** the L at the end of FGML had a jagged foot that a lone L did not. Earcut triangulated near-collinear font points differently depending on the glyph's x offset (rounding noise). Fix: each outline is extruded around its own origin with coordinates snapped to 1e-6, then moved back and merged. Test: a string's triangle count equals the sum of its letters'. Confirmed fixed in the browser by the user. Wedge scans must use whole strings, not only single letters. Streaky garbage seen in some screenshots was not visible to the user on screen (capture artefact).

## 6. Reel Maker seams touched

- `app/src/renderer/renderFrame.ts`: one optional last parameter, `lyricLayer`, called between the flash and the layout commands. With no layer the draw calls are identical (tested).
- New: `app/src/lyrics/` (text layer, geometry, blend, fonts, composite, Gold preset, spike page code), `app/lyricspike.html`, new Vite input `lyricspike`, tests under `app/tests/lyrics/` and `app/tests/renderFrame.test.ts`.
- Dependencies added: `three`, `@types/three`, `opentype.js` (2.0.0), `@fontsource/bowlby-one`.
- Not touched: `export/encode.ts`, project schema, UI, `frameState`. No bitrate option was needed.

## 7. Gate decision

Gate (from the PRD): both files play and are in sync; no edge halos; full-song export no slower than about 2x the song length on an RX 6600 class GPU; two exports of the same input match.

- Export speed: PASS (0.38x worst, measured on an RX 6600).
- Same input gives same frames: PASS (0.0000).
- Edge halos: PASS for letter edges (0.0%). Bloom glow over bright backgrounds is an open M2 item.
- Files play and are in sync: PASS for the 60 s 16:9 export (user check). Not checked: 9:16, a second player.
- Green screen: partly verified. Letters key cleanly, bloom does not key; bloom goes off for green screen.
- Glyph wedges: fixed with faceShift (see section 5); sharp-corner tips on back layers at high intensity to be checked by eye.

Decision: PASS on the measured criteria. Before M2: eyeball the fixed glyphs in the browser, and re-check a green screen export with bloom off.

## 8. Notes for M2

- Bloom glow needs its own additive layer (section 3).
- Cap or shrink the geometry cache, or build geometry ahead of time at the step boundaries, to flatten both the heap and the 30 ms slow frames (section 2).
- three.js bevel insets fold on this font: outline points closer than 0.02 em are merged and all layers are shifted outward so none insets (`app/src/lyrics/geometry.ts`, with tests). A different font, or a polygon-offset library for the outline, would remove the need; check any new font with the wedge tests first.
- Gold only has the gradient material; the prototype's sparkle points, light streak and fire shader were not ported.
- Spike-only debug switches (layer, wireframe, no bloom, GPU finish) exist in `text3d.ts` and the spike page, and should not ship.

## Deviations and decisions

- Colours blend per channel in sRGB hex rather than in linear light, to keep the blend a pure function testable in node.
- opentype.js resolved to 2.0.0 (named `parse` export, no types), so a local type file and a TypeScript port of the TTF loader are used.
- Determinism is checked on drawn pixels in the page, not by decoding two files.
- The WebM alpha check is a probe only; there is no WebM muxer in the project.
- The Lyrics docs commit included `Docs/Josh-Update-Ideas.md`, which the plan said not to commit, at the user's request.
