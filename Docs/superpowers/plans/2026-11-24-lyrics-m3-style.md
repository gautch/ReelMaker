# Lyrics M3 (style engine and the four presets) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Lyrics project draws its active lyric line as 3D text in one of four looks (Gold Award, Candy, Fire, Chrome), in the live preview and in export, with a Text style tab for look, intensity, font, colours and a few tweaks.

**Architecture:** Pure code (presets, validation, role colours, tweaks, wrapping, cache, row geometry) is node-tested. A `LyricsLayer` host implements `renderer/renderFrame.ts`'s `LyricLayer`, owns one `createTextRenderer` for the current look, and is used by both the preview loop and the export loop. The project stores a small style block; the M2 plain preview line is removed.

**Tech Stack:** TypeScript, React, zustand, three.js, vitest (from `app/`: `npx tsc --noEmit && npx vitest run && npx vite build`).

**Spec:** `Docs/superpowers/specs/2026-11-24-lyrics-m3-style-design.md`. Branch: create `lyrics-m3` from `master`.

## Global Constraints

- Presets: `PresetId = 'gold' | 'candy' | 'fire' | 'chrome'`, default `'gold'`. Fonts: `FontId = 'bowlby' | 'lilita' | 'anton' | 'bungee'` (Gold, Candy, Fire, Chrome in that order).
- Intensity is one value 0 to 1 per project (default 0), constant for a whole preview and export; geometry keys use `quantizeIntensity` (20 steps).
- Text box: centred, a block at most 84% of the frame width and 50% of its height; one em at most 20% of the frame height (builder tunes the constants, tests pin the rules, not the numbers). Rows: at most 3.
- Row width limit in characters: 16 for ratio `'9:16'`, 28 for `'16:9'` (exported constant `ROW_CHARS`).
- Geometry cache holds at least 4 entries; an entry in use is never evicted or disposed.
- Preview renderer size is `previewSize(ratio)` (fixed per ratio: 720x1280 or 1280x720); export renderer size is `canvasSize(ratio)`. A window resize never rebuilds anything.
- Colours blend per channel in sRGB (`blend.ts`, M1 ruling). Keep `faceShift`, point merging and coordinate snapping in `geometry.ts` untouched in behaviour; every bundled font must pass the wedge sweep (Task 2).
- Sparkle points, streaks, the Fire shader, the backdrop, Glow role, motion and the intensity lane are out of scope. Preset fields `points`, `pointColor`, `bg`, `fx.streak`, `fx.points`, `fx.fire` stay in the format, unused.
- Reel behaviour and Reel snapshots are unchanged. Run `npx vite build` before every task's final commit (M2 lesson: tsc and vitest alone missed a broken build).

## Additions to the approved design (flag to the user at handoff)

- `style.tweaks: Partial<Record<TweakId, number>>` (multipliers 0.5 to 1.5, default 1) is added next to `preset`. `TweakId` is `'depth' | 'bevel' | 'glow' | 'light' | 'gloss'`. `preset` (the full copy) holds colour edits; tweaks are applied over `preset ?? shipped` at render time. This is the "Advanced" set; per-layer offset and light angle are deferred. Reason: absolute sliders over four differently-shaped presets have no single meaning, multipliers do.

## Review Focus

1. A gap or a blank/whitespace line: nothing is drawn, nothing from the previous line lingers, no throw (Task 5 test).
2. A very long single word, many words, non-Latin characters, emoji, a missing glyph: wrapping and geometry stay finite and never throw (Task 4 tests).
3. Switching look, font or ratio many times does not leak WebGL renderers: each replaced renderer is disposed exactly once (Task 5 test with a fake factory).
4. A corrupt or hostile style block in a project file (NaN, huge numbers, wrong types, prototype keys, a preset with 3 layers): loads with safe values, never crashes the renderer (Task 3 tests).
5. Wedge-free geometry for every bundled font and preset at both intensities and at tweak extremes, including Chrome's skew (Task 2 and Task 4 tests).

---

### Task 1: Presets as data

**Files:**
- Create: `app/src/lyrics/presets/candy.ts`, `fire.ts`, `chrome.ts`, `index.ts`, `app/src/lyrics/presetCheck.ts`
- Modify: `app/src/lyrics/presets/gold.ts` (only if its font needs the `FontId` type), `app/src/lyrics/blend.ts` (`Preset.font` becomes `FontId`)
- Test: `app/tests/lyricsPresets.test.ts`

**Interfaces:**
- Produces: `candy`, `fire`, `chrome: Preset` ported from `Docs/lyrics-prototype/main.js` PRESETS (lines 56 to 135; keep every value, including `skew: 0.22` for Chrome); `PRESET_IDS: readonly PresetId[]`, `PRESETS: Record<PresetId, Preset>`, `type PresetId` (in `presets/index.ts`); `validatePreset(v: unknown): Preset | null` in `presetCheck.ts` (returns a sanitised copy, or null when the shape is wrong: not exactly 4 layers in each state, a non-finite number, a non-hex colour, an unknown font id). Number ranges to clamp to: `off` 0..0.3, `zf` -1..0, `d` 0.01..1, `bevT` and `bevS` 0.001..0.15, `metal`, `rough`, `clear` 0..1, `fx.bloom` 0..1, `fx.env` 0..3, `fx.key` 0..4, `fx.streak`, `fx.points`, `fx.fire` 0..2, `skew` -0.5..0.5.
- Needs `FontId` from Task 2: declare `export type FontId = 'bowlby' | 'lilita' | 'anton' | 'bungee'` in `lyrics/blend.ts` now (types only) and have Task 2's `fonts.ts` import it.

- [ ] **Step 1: Failing tests** in `lyricsPresets.test.ts`: `PRESET_IDS` equals `['gold','candy','fire','chrome']` and `PRESETS` has exactly those keys; each preset has 4 layers in `simple` and in `extreme`, labels `Gold Award`, `Candy`, `Fire`, `Chrome`, fonts `bowlby`, `lilita`, `anton`, `bungee`; `blendPreset(p, 0)` deep-equals `p.simple` and `blendPreset(p, 1)` deep-equals `p.extreme` for all four; `blendPreset(p, 0.5)` has only finite numbers and hex colours; `PRESETS.chrome.skew` is 0.22; `validatePreset(PRESETS.fire)` deep-equals `PRESETS.fire`; `validatePreset` returns null for: 3 layers, a NaN number, `'red'` as a colour, font `'comic'`, a non-object, `null`; and clamps `bevS: 99` to 0.15 and `bloom: -3` to 0; a prototype-key payload (`JSON.parse('{"__proto__":{"x":1}}')`) returns null.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsPresets.test.ts`. Expected: FAIL (modules missing).
- [ ] **Step 3:** Port the three presets (copy the numbers from the prototype exactly) and write `index.ts` and `presetCheck.ts`.
- [ ] **Step 4:** Run the test again, then `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: Candy, Fire and Chrome presets and preset validation`.

### Task 2: Fonts and the wedge sweep (the font gate)

**Files:**
- Modify: `app/package.json` (add `@fontsource/lilita-one`, `@fontsource/anton`, `@fontsource/bungee`), `app/src/lyrics/fonts.ts`, `app/tests/lyrics/wedges.test.ts`
- Create: `app/tests/lyrics/wedgeHelpers.ts` (the probe functions moved out of `wedges.test.ts`), `app/tests/lyrics/fontsWedges.test.ts`

**Interfaces:**
- Produces in `fonts.ts`: `FONT_IDS: readonly FontId[]` (`['bowlby','lilita','anton','bungee']`), `FONT_LABELS: Record<FontId, string>` (`Bowlby One`, `Lilita One`, `Anton`, `Bungee`), `loadFont(id: FontId): Promise<Font>` (extends the existing function; same cache).
- Produces in `wedgeHelpers.ts`: `strayCount(font: Font, ch: string, q: number, layerIndex: number, preset: Preset): number` (the existing probe, parameterised on font and preset) and `loadNodeFont(id: FontId): Font` (reads the `.woff` from `node_modules/@fontsource/<pkg>/files/<pkg>-latin-400-normal.woff` the way `wedges.test.ts` does today).

- [ ] **Step 1:** `npm install @fontsource/lilita-one @fontsource/anton @fontsource/bungee` in `app/`; extend `URLS` and `FONT_IDS`/`FONT_LABELS` in `fonts.ts`. Refactor `wedges.test.ts` to import the helpers (its tests must still pass unchanged).
- [ ] **Step 2: Failing test** `fontsWedges.test.ts`: for each preset (its own font) at intensities 0, 0.5 and 1, for every character in `ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789&?!;:`, `strayCount` is 0 on layers 0 and 1; plus a position test per font (the triangle-count-is-the-sum-of-letters test from `wedges.test.ts` for the strings `'FGML'` and `'IB'`). Also each font loads (`generateShapes('A', 1).length > 0`). Run: expect FAIL only if a font misbehaves; if everything passes on the first run, say so in the ledger (it means the faceShift fix generalises, not that the test is wrong: confirm by temporarily setting `faceShift` to return 0 and seeing failures, then restore).
- [ ] **Step 3:** If a font fails: first try adjusting the preset's layer values (not the geometry code); if still failing, record a ruling and either fix `geometry.ts` with a new RED test, or replace the font and say so. Do not weaken the sweep.
- [ ] **Step 4:** Run `cd app && npx vitest run tests/lyrics && npx tsc --noEmit && npx vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: bundle Lilita One, Anton and Bungee with a wedge sweep over every font and preset`.

### Task 3: Style data, role colours, tweaks, loader

**Files:**
- Create: `app/src/lyrics/look.ts`, `app/tests/lyricsLook.test.ts`
- Modify: `app/src/model/lyrics.ts` (`LyricsStyle`, `LyricsData.style`, `defaultLyrics`), `app/src/project/load.ts`, `app/src/project/enums.ts` (add `PRESET_ID_LIST`, `TWEAK_IDS`, `FONT_ID_LIST` with `Exhaustive` entries), `app/tests/lyricsProject.test.ts`

**Interfaces:**
- Consumes: `PRESETS`, `PresetId`, `validatePreset` (Task 1); `FontId`, `FONT_IDS` (Task 2).
- Produces in `model/lyrics.ts`: `interface LyricsStyle { presetId: PresetId; intensity: number; preset: Preset | null; tweaks: Partial<Record<TweakId, number>>; font: FontId | null }`, `type TweakId = 'depth' | 'bevel' | 'glow' | 'light' | 'gloss'`, `LyricsData.style: LyricsStyle`, `defaultStyle: LyricsStyle` (`gold`, intensity 0, `preset: null`, `tweaks: {}`, `font: null`).
- Produces in `lyrics/look.ts`: `type Role = 'face' | 'rim' | 'body'`; `ROLE_LAYERS: Record<Role, number[]>` (`face: [0]`, `rim: [1, 2]`, `body: [3]`); `roleColour(p: Preset, role: Role): string` (the simple state's first layer of that role, its `color`); `setRoleColour(p: Preset, role: Role, hex: string): Preset` (recolours `color`, `colorB` and `mid` when present, of the role's layers in both states, keeping each stop's lightness offset from `color`; returns a new object, never mutates); `applyTweaks(p: Preset, t: Partial<Record<TweakId, number>>): Preset` (`depth` scales every layer's `d`, `bevel` scales `bevT` and `bevS`, `glow` scales `fx.bloom`, `light` scales `fx.key`, `gloss` divides `rough`; factors clamped to 0.5..1.5; results clamped to the Task 1 ranges); `effectivePreset(s: LyricsStyle): Preset` (`applyTweaks(s.preset ?? PRESETS[s.presetId], s.tweaks)` with `font` replaced by `s.font` when set); `isDefaultLook(s): boolean`.
- Loader: `lyrics.style` read with defaults for a missing block (no version bump); `presetId` via `oneOf`, `intensity` clamped 0..1, `preset` through `validatePreset` (null on failure), each tweak a finite number clamped 0.5..1.5 and unknown tweak keys dropped, `font` via `oneOf` or null.

- [ ] **Step 1: Failing tests** in `lyricsLook.test.ts`: `setRoleColour(gold, 'face', '#ff0000')` changes layer 0 `color` to `#ff0000` and changes `colorB` too, in `simple` and `extreme`; leaves layers 1 to 3 deep-equal; a stop that was darker than `color` stays darker; the input preset is not mutated; setting the colour a role already has returns a preset deep-equal to the input; `rim` changes layers 1 and 2 only; `roleColour` reads back what `setRoleColour` set; `applyTweaks(p, { depth: 2 })` multiplies by 1.5 (clamped); `{ glow: 0.5 }` halves `fx.bloom` in both states; empty tweaks return a deep-equal preset; `effectivePreset` uses the copy when `preset` is set, else the shipped one, and uses `font` when set. In `lyricsProject.test.ts`: a style block round trips through `serializeProject` and `loadProject`; a project without `lyrics.style` loads the defaults; `presetId: 'comic'` falls back to `'gold'`; `intensity: 7` clamps to 1 and `NaN` gives 0; a `preset` with 3 layers loads as `null`; `tweaks: { depth: 99, evil: 1, __proto__: {} }` loads as `{ depth: 1.5 }`; `font: 'comic'` loads as null.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLook.test.ts tests/lyricsProject.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the types, `look.ts` and the loader.
- [ ] **Step 4:** Run the whole suite, `tsc` and `vite build`. Expected: PASS. Existing tests that build a `LyricsData` literal need `style: defaultStyle`; fix them in this task.
- [ ] **Step 5:** Commit `feat: lyrics style data with role colours, tweaks and loader validation`.

### Task 4: Wrapping, cache and row geometry

**Files:**
- Create: `app/src/lyrics/wrap.ts`, `app/src/lyrics/geoCache.ts`, `app/tests/lyricsWrap.test.ts`, `app/tests/lyricsGeoCache.test.ts`, `app/tests/lyrics/rows.test.ts`
- Modify: `app/src/lyrics/geometry.ts` (add `rowsLayers`, `measureRow`)

**Interfaces:**
- Produces in `wrap.ts`: `ROW_CHARS: Record<Ratio, number>` (`'9:16': 16`, `'16:9': 28`); `wrapRows(text: string, maxChars: number, maxRows = 3): string[]`. Rules: collapse whitespace and trim; empty or whitespace-only gives `[]`; a line that fits is one row; otherwise split at word breaks into `min(maxRows, ceil(length / maxChars))` rows of balanced length; a word longer than `maxChars` stays whole on its own row; more rows than `maxRows` are folded into the last; never splits inside a word, an emoji or a surrogate pair.
- Produces in `geoCache.ts`: `class GeoCache<V> { constructor(min: number, dispose: (v: V) => void); get(key: string): V | undefined; set(key: string, v: V, keep: readonly string[]): void; size: number }`. `get` marks the key most recent. `set` evicts oldest-first, skipping keys in `keep`, while `size > min`, calling `dispose` on each evicted value. `clear()` disposes everything.
- Produces in `geometry.ts`: `measureRow(font: Font, text: string): { cx: number; cy: number; w: number; h: number }` (the existing `measure` of `text3d.ts`, moved; blank text gives zeros); `rowsLayers(font: Font, rows: string[], layers: Layer[], skew: number, lineGap = 1.15): THREE.BufferGeometry[]`. It returns one geometry per layer, each row built by `textLayers`, centred horizontally on its own `cx`, stacked downward with `lineGap` ems between baselines and the whole block centred on y = 0, `skew` applied afterwards as the shear `x += skew * y` to every vertex, empty `rows` giving empty geometry (count 0) per layer.

- [ ] **Step 1: Failing tests.** `lyricsWrap.test.ts`: `''` and `'   '` give `[]`; `'Hello world'` at 16 gives one row; `'I just wanna dance all night with you'` at 16 gives 3 rows that each use at most 16 characters except by the rule for long words, joined with spaces equals the input, lengths differ by at most 8; a 60-character single word gives one row containing it; 12 short words at 16 never exceed 3 rows and lose no word; `'  a   b '` gives `['a b']`; emoji `'love 😀😀😀 forever baby you are mine'` keeps every surrogate pair intact (the rejoined text equals the input and no row ends with a lone surrogate); text with Cyrillic and CJK returns rows unchanged in content. `lyricsGeoCache.test.ts`: filling past `min` evicts the oldest and disposes it exactly once; a key in `keep` is never evicted even when oldest; `get` refreshes recency; `clear` disposes all; disposing is not called for replaced-in-place sets of the same value. `rows.test.ts` (uses the Bowlby font as `wedges.test.ts` does): for rows `['AB', 'CD']`, each layer's vertex count equals the count of `'AB'` plus `'CD'` built alone; every position is finite; rows are separated in y (layer 0 bounding box height is about `1 + lineGap` ems, centred within 0.05 of y = 0); the block is centred horizontally for rows of different widths; `[]` and `['']` give count 0 without throwing; with `skew = 0.22` the top of the box shifts right and the bottom left relative to skew 0, and vertex counts are equal; a 60-character word does not throw; unknown glyphs (e.g. `'Ж'`) do not throw and give finite positions.
- [ ] **Step 2:** Run those three files. Expected: FAIL (modules or exports missing).
- [ ] **Step 3:** Implement. `rowsLayers` computes `faceShift` once over the whole `layers` list (call `textLayers` per row, which already does) and merges per-row geometries per layer with `mergeGeometries`, disposing the parts.
- [ ] **Step 4:** Run the files, then the whole suite. Expected: PASS. Run the existing `tests/lyrics/wedges.test.ts` unchanged: it must still pass.
- [ ] **Step 5:** Commit `feat: row wrapping, bounded geometry cache and multi-row skewed geometry`.

### Task 5: The lyrics layer host, preview and export wiring

**Files:**
- Create: `app/src/lyrics/layerHost.ts`, `app/tests/lyricsLayerHost.test.ts`
- Modify: `app/src/lyrics/text3d.ts`, `app/src/ui/preview/Preview.tsx`, `app/src/export/exportProject.ts`, `app/src/renderer/scene.ts`, `app/src/layouts/lyricsLayouts.ts`, `app/src/layouts/types.ts`, `app/tests/lyricsLayouts.test.ts`

**Interfaces:**
- Consumes: `wrapRows`, `ROW_CHARS`, `GeoCache`, `rowsLayers`, `measureRow` (Task 4); `effectivePreset` (Task 3); `loadFont` (Task 2); `activeLine` (M2); `LyricLayer` from `renderer/renderFrame.ts`.
- `text3d.ts` changes: `TextRenderer.draw(rows: string[], intensity: number, t: number): void` (rows from `wrapRows`; empty `rows` draws a cleared canvas and returns). It builds geometry with `rowsLayers(font, rows, blended.layers, preset.skew)` through a `GeoCache` (min 4, key `rows.join('\n') + '|' + step + '|' + presetHash`, `keep` = the current key), disposing as the cache evicts. Camera distance follows the Global Constraints box rules using the measured block (width and height of all rows) and one-em cap. It still disposes the bloom pass, composer, environment and the context (M1 fix).
- `layerHost.ts` produces: `interface LyricsLayerDeps { loadFont: (id: FontId) => Promise<Font>; createRenderer: typeof createTextRenderer }`, `createLyricsLayer(opts: { getProject: () => Project; getTime: () => number; ratio: Ratio; size: { width: number; height: number }; deps?: LyricsLayerDeps }): LyricLayer & { prepare(): Promise<void>; dispose(): void }`, and the pure `activeRows(project: Project, t: number, ratio: Ratio): string[]` (`[]` when the project is not a Lyrics project, no line is active, or the line text is blank; otherwise `wrapRows(line.text, ROW_CHARS[ratio])`).
- Host behaviour: `draw(ctx, w, h)` reads the project; computes `effectivePreset` and the font id (`style.font ?? preset.font`); when the look key (presetId, font, a hash of the effective preset with intensity excluded, ratio, size) differs from the renderer's, it starts one asynchronous rebuild (font load, then create), disposes the old renderer when the new one is ready (never two alive), and draws nothing meanwhile; when ready it calls `renderer.draw(rows, intensity, t)` then `drawTextLayer(ctx, renderer.canvas)` scaled to `w` by `h` through `ctx.drawImage`. `prepare()` resolves when a renderer for the current look exists (export awaits it before the first frame). A failed font load sets a notice once (`useStore.getState().setNotice`) and leaves the layer drawing nothing. `dispose()` disposes the renderer and ignores later rebuilds.
- Wiring: `Preview.tsx` creates one layer per ratio lazily with `size: previewSize(ratio)` and `getTime: () => fs.t` (keep the latest `fs` in a ref), passes it as the last argument of `renderFrame` for Lyrics projects, and disposes it when the ratio changes or the component unmounts. `exportProject.ts` creates a layer per ratio with `size: canvasSize(ratio)`, `await layer.prepare()` before `encodeClip`, passes it to `renderFrame` inside `drawFrame` using `getTime: () => clipStart + tSec` (a variable the draw callback sets), and disposes it in a `finally` after each ratio.
- Removal: delete `lyrics?: { line, placement }`'s `line` use: `LayoutInput.lyrics` becomes `{ placement: TitlePlacement }` (rename the field only if the type needs it), `scene.ts` stops computing the active line, `lyricsLayouts.ts` stops drawing the plain line, and the M2 tests that asserted the plain line are changed to assert it is NOT drawn.

- [ ] **Step 1: Failing tests** in `lyricsLayerHost.test.ts` with fake deps (`loadFont` resolving a stub, `createRenderer` returning an object that records `draw` calls and counts `dispose`, with a stub `canvas`) and a fake 2D context recording `drawImage`: `activeRows` is `[]` for a Reel project, before the first line, in a gap, at an exact `end`, for a line with text `'   '`, and `['Hello world']` inside a line at 9:16; a long line wraps to 3 rows at 9:16 and fewer at 16:9; `draw` before the font resolves calls neither `drawImage` nor the renderer; after `await prepare()` it draws once with the wrapped rows and the project's intensity; changing `presetId`, then `font`, then the ratio of the project 10 times in a loop (awaiting `prepare()` each time) results in exactly 10 `dispose` calls on replaced renderers and 1 alive (Review Focus 3); a change of only `intensity` or only the line text creates no new renderer; no active line means `renderer.draw` is called with `[]` or not at all but never with the previous line's rows (Review Focus 1); `dispose()` disposes the live renderer once and a rebuild that finishes afterwards disposes its result and draws nothing; a rejected `loadFont` sets a notice and does not throw from `draw`. Update `lyricsLayouts.test.ts`: a Lyrics project at a time inside a line does NOT draw that line's text from the layout.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsLayerHost.test.ts tests/lyricsLayouts.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement `text3d.ts` changes, `layerHost.ts` and the removals; then the wiring in `Preview.tsx` and `exportProject.ts`.
- [ ] **Step 4:** Run the whole suite, `tsc`, `vite build`. Expected: PASS. Then run the app (`npm run dev` in `app/`), make a Lyrics project, import an LRC, press play and confirm the 3D line appears, changes with the lyrics, and nothing throws in the console; do not judge looks yet (Task 6 and the user do that).
- [ ] **Step 5:** Commit `feat: draw the active lyric line as 3D text in the preview and in export`.

### Task 6: Text style tab, gallery, Help, checklist

**Files:**
- Create: `app/src/ui/panels/TextStylePanel.tsx`, `app/src/ui/panels/textStyleActions.ts`, `app/src/dev/LyricsGallery.tsx` (or the same pattern `src/dev/LayoutGallery.tsx` uses to be reached), `app/tests/textStyleActions.test.ts`
- Modify: `app/src/state/store.ts` (`TabId` gains `'textstyle'`), `app/src/ui/tabs.tsx`, `app/src/ui/Shell.tsx` (the tab shows for Lyrics projects only, like `'lyrics'`), `app/src/help/types.ts`, `app/src/help/content.ts`, `app/tests/helpContent.test.ts` (its hard-coded topic list), `Docs/manual-test-checklist.md`, `Docs/superpowers/specs/2026-11-24-lyrics-m3-style-design.md` (a Results section)

**Interfaces:**
- Consumes: `LyricsStyle`, `PRESETS`, `PRESET_IDS`, `FONT_IDS`, `FONT_LABELS`, `roleColour`, `setRoleColour`, `isDefaultLook`, `runLyricsEdit` (M2, `ui/panels/lyricsActions.ts`).
- Produces in `textStyleActions.ts` (each returns a `Project`; the panel wraps each in `runLyricsEdit` with a label, and slider and colour drags use one `newGestureKey()` per drag): `setPreset(p, id: PresetId)` (sets `presetId`, and resets `preset`, `tweaks` and `font` to defaults: a new look starts clean), `setIntensity(p, v: number)` (clamped 0..1), `setFont(p, f: FontId | null)`, `setRole(p, role: Role, hex: string)` (copies the effective base into `style.preset` on first edit, then `setRoleColour`), `setTweak(p, id: TweakId, v: number)` (clamped 0.5..1.5; a value of 1 removes the key), `resetLook(p)` (`preset: null, tweaks: {}, font: null`, keeps `presetId` and `intensity`).
- Panel: preset chips (labels from `PRESETS`), an Intensity range input (labelled `Simple` and `Extreme` at its ends), a Font select (`Preset default` plus the four faces), three colour inputs (Face, Rim, Body) showing `roleColour` of the effective preset, a Reset look button (disabled when `isDefaultLook`), and an Advanced toggle revealing five range inputs for the tweaks (labels: Depth, Bevel, Glow, Light, Gloss). Tab label `Text style`, placed after `Lyrics`.
- Gallery: a dev-only page (reach it the way `LayoutGallery` is reached) drawing, with the real `createTextRenderer`, each preset at intensity 0 and 1 using the prototype words (AWARD, Unicorn, FIRE, FURIOUS) on a mid-grey background, for comparing with `Docs/lyrics-prototype/template.html`.
- Help: a `Text style tab` topic (plain ASCII, as the other topics) and the matching entry in `HELP_TAB_IDS`; update the hard-coded list in `tests/helpContent.test.ts`.

- [ ] **Step 1: Failing tests** in `textStyleActions.test.ts`: `setPreset` to `'fire'` sets the id and clears an existing `preset`, `tweaks` and `font`; `setIntensity(p, 3)` is 1 and `(p, -1)` is 0 and `NaN` leaves it unchanged; `setRole` on a default look copies the shipped preset into `style.preset` with only that role's layers changed (compare with `setRoleColour`), and a second `setRole` for another role keeps the first edit; `setTweak(p, 'depth', 9)` stores 1.5, `setTweak(p, 'depth', 1)` removes the key; `resetLook` clears `preset`, `tweaks` and `font` but keeps `presetId` and `intensity`; each action returns the same project when nothing changes; each is one undo step through the real store (drive `runLyricsEdit` and assert `history.past.length` grows by one and `undo()` restores the previous style).
- [ ] **Step 2:** Run `cd app && npx vitest run tests/textStyleActions.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the actions, panel, tab wiring, Help topic and gallery. Add checklist items to `Docs/manual-test-checklist.md` under a new heading `Lyrics M3 (style engine)`: switch each preset and see the preview follow; intensity at 0 and 1 for each preset against the gallery and the prototype; change Face, Rim and Body colours; each Advanced slider; Reset look; long line on 9:16 wraps to rows; a line with no active lyric shows nothing; export 9:16 and 16:9 and play both, text visible and matching the preview; undo each change; switch presets 10 times quickly and check the browser console for WebGL context warnings; a Reel project is unchanged and has no Text style tab.
- [ ] **Step 4:** Run the whole suite, `tsc`, `vite build`. Record the test count in the spec's Results section, with the one measured number the gate needs: a full-song export time at 16:9 30 fps against the song length (measured by running an export; if the builder cannot run it, say so and leave the line for the user).
- [ ] **Step 5:** Commit `feat: Text style tab, gallery, Help topic and checklist for Lyrics M3`. Then stop: the gate (four presets match the prototype at both intensities, preview and export show the style) is the user's check using the gallery and the checklist.
