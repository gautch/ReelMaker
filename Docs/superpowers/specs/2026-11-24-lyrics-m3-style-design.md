# Lyrics M3: style engine and the four presets

Status: draft for user review. Date: 2026-11-24. Builds on `2026-11-23-lyrics-mode-design.md` (section 4), the PRD milestone M3, the M1 spike results (`2026-11-23-lyrics-m1-spike-results.md`) and the merged M2 (`2026-11-24-lyrics-m2-data-design.md`).

## Intent

A Lyrics project shows its lyrics as 3D text. The user picks one of four looks (Gold Award, Candy, Fire, Chrome), changes a few named colours, moves one intensity slider between that look's Simple and Extreme states, and sees the result in the live preview. The exported file shows the same picture.

M1 proved the 3D layer can be composited into the frame and exported fast enough, but only on a throwaway page, only for Gold, and only for its material. M3 makes it the real thing: all four looks, wired into the real preview and export, with the style stored in the project.

Gate (from the PRD, adjusted): all four presets match the prototype at both intensities, apart from the extras deferred below; the preview shows the style and an export contains it.

## Goals

- Four presets as data (`simple` and `extreme` parameter sets of identical shape): Gold Award, Candy, Fire, Chrome, ported from `Docs/lyrics-prototype/main.js`.
- Three named colour roles (Face, Rim, Body) that recolour every layer that uses them. Advanced controls behind a toggle.
- One intensity value per project, 0 to 1, as a slider on the style tab.
- The 3D text drawn in the real preview and in export through `renderFrame`'s `lyricLayer`, the same code path in both.
- Long lyric lines wrap into 2 to 3 rows so they stay readable on 9:16.
- The geometry cache is bounded.

## Non-goals (a later pass, on purpose)

- Sparkle points, light streaks, and the Fire flame shader. Fire ships with its colours and shape only. The `points`, `pointColor` and `fx.streak`/`fx.points`/`fx.fire` fields stay in the preset format, unused, so the later pass needs no format change.
- The prototype's speckled gradient backdrop: dropped for good. The project's own background (or the transparent layer) sits behind the text.
- A Glow colour role (it belongs with the sparkle and streak pass).
- The intensity lane, ranges and fades (M4). Motion between lines (M5): in M3 a line simply appears at its start and disappears at its end. Compositing exports, green screen, bloom as a separate additive layer (M6): M3 keeps M1's behaviour, so the known bloom-over-bright-backgrounds issue stays.
- A Plain (2D text) style: decided against. The M2 plain preview line is removed once the 3D text works.
- User-saved presets, per-word styling, a font upload.

## Anti-goals

- Reel projects must not change: the Reel layouts, panels, snapshots and export stay as they are.
- Preview and export must not use two different drawing paths for the text (they would drift apart).
- No second WebGL renderer left alive per edit: switching style or size disposes the old one.

## Approaches

The one real choice was where the 3D layer lives. **Chosen: extend the M1 seam.** A shared renderer (`createTextRenderer`) draws on its own canvas, and `renderFrame` receives it through the existing `lyricLayer` parameter, in the preview and in export alike. Rejected: an HTML or canvas overlay on top of the preview only (the export would not match, and compositing exports in M6 need the layer inside the frame), and a worker-based renderer (more machinery than a 30 fps lyric layer needs; it can come later if frame time demands it).

Scope of extras (decided with the user): **materials only** now, extras in a later pass, over the alternative of porting every prototype effect now (too large, and Fire's shader is the riskiest part).

## Data

- `Project.lyrics.style: { presetId: PresetId; intensity: number; preset: Preset | null; font: FontId | null }`.
  - `presetId`: `'gold' | 'candy' | 'fire' | 'chrome'`, default `'gold'`.
  - `intensity`: 0 to 1, default 0.
  - `preset`: null while the user has not edited the look; once they edit a colour or an advanced value the full preset is copied here and used instead of the shipped one. A "Reset look" button sets it back to null.
  - `font`: null means the preset's own font; otherwise one of the four bundled faces.
- Presets ship in the app as TypeScript or JSON modules under `app/src/lyrics/presets/` (gold exists). Shipped presets are never mutated.
- The loader validates the new block like the M2 lyrics block: unknown ids fall back, numbers are clamped, a `preset` that fails validation is dropped to null.
- `Layer`, `LayerMat`, `Fx` and `Preset` in `lyrics/blend.ts` are the format. Colour roles map as: Face = layer 0, Rim = layers 1 and 2, Body = layer 3 (the prototype's four shells). Picking a role colour recolours all of that layer's colour stops (`color`, `colorB` and `mid` when present) in both Simple and Extreme, keeping the preset's own lightness relationship between the stops (call 4). The `skew` field is ported as a shear of the text group (Chrome uses 0.22). Only per-preset values (`fx`, layers, skew, font) come from the prototype; the camera, lights, environment map and tone mapping stay M1's global ones (call 5).

## Fonts

Bundle Lilita One (Candy), Anton (Fire) and Bungee (Chrome) next to Bowlby One (Gold), as the prototype uses. They load lazily when a preset needs them. Fonts must pass the existing wedge tests (`tests/lyrics/wedges.test.ts`) before they ship: the face shift and point merging were tuned on Bowlby One. A font that fails them gets a note in the results doc and is fixed or replaced before M3 is called done. The six Reel typefaces stay in use for the title and artist block only.

## Rendering and wiring

- One `LyricsLayer` host owns the renderer for a given (font, preset, size). It loads the font asynchronously (preview shows no text until ready; export awaits it before the first frame), creates the renderer, and disposes it when the preset, font, size or project changes. It exposes `draw(lineText | null, intensity)` and the canvas for `renderFrame`'s `lyricLayer`.
- The preview creates one at preview size; export creates one per ratio at export size and disposes it with the export session. `scene.ts`'s plain `lyrics.line` from M2 is removed, and the Lyrics layouts keep only the title and artist block.
- The host implements the existing `LyricLayer` (`draw(ctx, width, height)` from `renderer/renderFrame.ts`) and reads the project and song time from the loop that calls it. The preview already repaints every animation frame, so a finished font load or prefetch shows by itself.
- Placement (call 1): the text block is centred in the frame and fits a box 84% of the frame width (the Reel content box) by 50% of the frame height. The title and artist block sits in the outer margins (bottom or top), so they rarely meet; where they do, the layout commands draw over the text, as `renderFrame` already orders them.
- Resolution (call 2): the renderer has a fixed internal size per ratio (the export size for export; for the preview, that size scaled so its long side is at most 960 px) and `drawImage` scales it to whatever the preview canvas is. A window resize never rebuilds the renderer or the geometry; only a change of ratio, preset or font does. Size is not part of the geometry cache key.
- The text is the active line (`activeLine` at the frame's song time); no line means nothing drawn. Rows: text longer than fits is split into at most 3 rows at word breaks, balanced in length; the camera fits the whole block. A single very long word shrinks to fit rather than overflowing.
- Geometry cache: keyed by (text, intensity step, preset parameters hash), bounded (at least 4 entries: the current line, the next, and neighbours at a shared boundary; oldest evicted and disposed). The preview builds the next line's geometry ahead of its start when the frame budget allows, so a line change does not cost a visible hitch; export just builds on demand.
- The M1 export timing (about 0.34 to 0.57 times real time) must not get worse by more than the cost of line changes; the builder re-measures a full-song export once.

## UI

- A new tab **Text style**, shown only for Lyrics projects (like the Lyrics tab). It has: a preset picker (four chips; each shows the preset's label), an Intensity slider (Simple to Extreme), a Font select (four faces), the three colour swatches (Face, Rim, Body), a Reset look button, and an Advanced toggle revealing sliders for extrude depth, bevel size, bevel thickness, per-layer offset, metalness, roughness, clearcoat, key light and bloom (with their ranges chosen by the builder so that no combination breaks the geometry: the wedge tests run across the slider extremes).
- Every change is one labelled undo step through `updateProject`; dragging a slider is one step per drag (gesture key).
- A Help topic and a checklist section are added.
- A dev-only reference gallery page (like `src/dev/LayoutGallery`) draws each preset at intensity 0 and 1 with the prototype's sample word (AWARD, Unicorn, FIRE, FURIOUS) so the gate can be checked side by side with `Docs/lyrics-prototype/template.html`.

## Calls made by the designer (builder-check answers, not by the user)

1. Text box: centred, 84% of frame width by 50% of frame height; title block lives in the margins. 2. Fixed internal resolution per ratio, scaled by `drawImage`; resize never rebuilds. 3. The host implements `LyricLayer`; the preview repaints every frame already. 4. A role colour recolours all stops of its layers, keeping the preset's lightness relationship. 5. Prototype parity covers per-preset values only; lights, camera, environment and tone mapping stay M1's. 6. Intensity is constant for a whole preview and export in M3; the cache holds at least 4 entries. 7. Characters a font lacks show the font's own fallback glyph (usually a "?" shape) with no notice in M3. 8. A project with no `lyrics.style` loads with the defaults and the version is not bumped; the full preset is stored in the file only once the user has edited the look (otherwise `preset` is null).

## Constraints

- M1 findings stay true: three.js bevel insets fold on fonts, so geometry keeps `faceShift` and point merging; GPU resources are disposed (bloom pass, context loss) on every renderer change; coordinates are snapped before merging.
- Colours blend per channel in sRGB (M1 ruling) so `blendPreset` stays pure and node-testable. Pure code (blend, role mapping, wrapping, cache keys, the data loader) is unit-tested in node; WebGL drawing is checked by the user.
- Existing tests, including Reel layout snapshots and the M1 wedge tests, keep passing.

## Tests

Unit: blend endpoints exact for all four presets (t=0 is simple, t=1 is extreme) and mid values finite; every preset has four layers with valid ranges; role mapping (setting Face changes layer 0 in both states, Rim layers 1 and 2, Body layer 3, and nothing else; Reset restores the shipped preset); wrapping (short line stays one row, long line gives 2 to 3 balanced rows, one very long word stays whole, empty and whitespace give no rows, punctuation and non-Latin characters survive); cache keys and eviction (bounded, evicted entries are disposed, the current line's geometry is never evicted); loader (valid style round trips, unknown preset id falls back, intensity clamped, corrupt preset becomes null); wedge tests run for every bundled font and every preset at both intensities and at slider extremes. Browser, by the user: compare the gallery with the prototype for all four presets at both intensities; change style, colour and intensity and see the preview follow; export both ratios and play them; check a long lyric line on 9:16; undo each change.

## Left to the builder

Module layout under `app/src/lyrics/`, the exact role-to-colour mapping (how `colorB` follows a chosen colour), row-balancing details, the cache size, the advanced slider ranges and grouping, how the preview prefetches the next line, and how the gallery page is reached.

## Open items carried from earlier milestones

Bloom as a separate additive layer and green screen (M6); the 30 ms geometry rebuild spikes and heap use on intensity ramps (M4, when intensity moves during a song); back-layer corner tips at high intensity (check by eye in the gallery); `MIN_SEGMENT` (remove only after a sweep without it); a notice for characters a font lacks; the M2 deferred minors.

## Results (filled in by the builder)

Built on branch `lyrics-m3`. Unit and integration tests pass (the count is in the final message), `tsc` and `vite build` are clean, Reel snapshots and `renderFrame` are untouched. Deviations from this design, all in the ledger: the host keeps one renderer per layer and reconfigures it when the look changes (a slider drag must not create WebGL contexts), so the old look keeps drawing until the new font has loaded; the Advanced set is five multipliers (Depth, Bevel, Glow, Light, Gloss, 50% to 150%) stored in `style.tweaks`, applied over `preset ?? shipped`, with per-layer offset and light angle deferred; one role swatch recolours Simple and Extreme to the same hue, keeping each state's lightness steps; the gallery page is `#lyrics-looks`. The wedge sweep passed for all four fonts at intensities 0, 0.5 and 1 on the first run; with the face shift forced off Gold fails it, so the probe works. Not measured: a full-song export time (it needs a real export in the browser) and the look of the four presets against the prototype, which are the user's gate.
