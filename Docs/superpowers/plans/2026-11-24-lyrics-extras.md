# Lyrics extras pass (sparkle points, streaks, Fire flame) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** The four looks draw their prototype extras (sparkle points, the light streak, the Fire flame), growing with the intensity value, deterministic between preview and export, with a Glow colour swatch.

**Architecture:** Pure maths (seeded points, their motion, counts, opacities, layout from the camera view) in `app/src/lyrics/extras.ts`, node-tested. The renderer (`text3d.ts`) owns the sprite, plane and shader objects, updates them from that maths each `draw`, and disposes them. Look data gains `streakColor`; the Glow role and tweak plumb through `look.ts`.

**Tech Stack:** TypeScript, three.js, vitest (from `app/`: `npx tsc --noEmit && npx vitest run && npx vite build`; the full run takes a few minutes because of the font sweeps).

**Spec:** `Docs/superpowers/specs/2026-11-24-lyrics-extras-design.md`. Reference: `Docs/lyrics-prototype/main.js` (functions `starTexture`, `streakTexture`, `makeMaterial` fire code, `animatePoints`, `applyMaterials`). Branch: create `lyrics-extras` from `master`.

## Global Constraints

- No `Math.random()` and no wall clock anywhere under `app/src/lyrics/` (a test guards this). Points come from a fixed seed (`POINT_SEED = 20261124`) through a small seeded generator (mulberry32).
- `POINT_COUNT = 180`. Drawn count `min(180, round(180 * fx.points))`; points opacity `min(1, fx.points * 2) * 0.95`; streak opacity `fx.streak` (the Glow tweak already scales it via `applyTweaks`).
- Extras draw only when the renderer draws rows (no rows: the canvas is cleared, so nothing). They sit in the scene, not in the swaying text group. The points box and the streak do not depend on the current line: they scale with the camera's visible size at the text plane.
- The extras share the text's canvas and additive blending (no separate layer; that is M6). No new geometry rebuilds, no per-frame allocation in the points update.
- Every new GPU resource (textures, geometry, materials) is disposed in `dispose()`.
- Reel behaviour and all existing tests stay green; run `npx vite build` before every task's final commit.

## Review Focus

1. Determinism: the same time, look and view give identical point positions from two separate calls and two separate renderers; the source has no `Math.random` or `Date` (Task 2 tests).
2. Seeks and extreme times: negative, zero, huge `t` and fractional `fx.points` keep every position finite and inside the box (Task 2 tests).
3. Saved projects: an edited look without `streakColor`, with a hostile `streakColor`, or with a role colour that is not hex loads safely and keeps the user's colour edits (Task 1 tests).
4. The Glow tweak scales bloom and the streak only, not points, depth or bevel; the Glow role recolours only point and streak colours, in both states' shared fields (Task 1 tests).
5. Resource lifetime: every texture, geometry and material the renderer creates for the extras is disposed, and repeated `configure` calls do not create new ones (code review; the maths is covered in Task 2).

---

### Task 1: Look data, Glow role and tweak

**Files:**
- Modify: `app/src/lyrics/blend.ts` (`Preset.streakColor`), `app/src/lyrics/presets/gold.ts`, `candy.ts`, `fire.ts`, `chrome.ts`, `app/src/lyrics/presetCheck.ts`, `app/src/lyrics/look.ts`, `app/src/project/load.ts`, `app/src/ui/panels/textStyleActions.ts`, `app/src/ui/panels/TextStylePanel.tsx`, `app/src/help/content.ts`
- Test: `app/tests/lyricsPresets.test.ts`, `app/tests/lyricsLook.test.ts`, `app/tests/lyricsProject.test.ts`, `app/tests/textStyleActions.test.ts`

**Interfaces:**
- Produces: `Preset.streakColor: string` (Gold `#ffd98a`, Candy, Fire and Chrome `#9ec1ff`, as the prototype's `streak.material.color` line); `validatePreset(v: unknown, defaults?: { streakColor?: string }): Preset | null` (a missing `streakColor` becomes `defaults?.streakColor ?? '#9ec1ff'`; a present but non-hex one makes the preset null); `Role` becomes `'face' | 'rim' | 'body' | 'glow'`; `ROLE_LAYERS: Record<'face' | 'rim' | 'body', number[]>` (unchanged values); `roleColour(p, 'glow')` returns `p.pointColor`; `setRoleColour(p, 'glow', hex)` returns a copy with `pointColor` and `streakColor` both `hex` and every layer untouched; `applyTweaks` additionally scales `fx.streak` by the Glow factor in both states (clamped 0..2); `setRole(p, 'glow', hex)` copies the shipped look into `style.preset` on first edit like the other roles and sets only the two colours.
- Loader: `lyricsStyle` calls `validatePreset(get(v, 'preset'), { streakColor: PRESETS[presetId].streakColor })`.
- UI: a fourth swatch `Glow` in the Text style tab (after Body), and the Help topic's bullet about Face, Rim and Body names Glow too (sparkles and streak).

- [ ] **Step 1: Failing tests.**
  - `lyricsPresets.test.ts`: `PRESETS.gold.streakColor` is `#ffd98a` and the other three `#9ec1ff`; `validatePreset(PRESETS.fire)` still deep-equals `PRESETS.fire`; a copy without `streakColor` validates with the given default and with `#9ec1ff` when no default; a copy with `streakColor: 'blue'` is null.
  - `lyricsLook.test.ts`: `setRoleColour(gold, 'glow', '#ff0000')` has `pointColor` and `streakColor` equal `#ff0000`, layers and `fx` deep-equal the input, and does not mutate it; `roleColour(p, 'glow')` reads `pointColor`; `applyTweaks(gold, { glow: 1.5 })` scales `fx.streak` and `fx.bloom` in both states by 1.5 (streak clamped to 2) and leaves `fx.points`, `d`, `bevT` and `bevS` equal to the input; `{ glow: 0.5 }` halves them; `{ depth: 1.5 }` leaves `fx.streak` alone.
  - `lyricsProject.test.ts`: a saved style whose `preset` lacks `streakColor` loads with the preset kept and `streakColor` equal to that look's shipped value (use `candy` with a role-edited copy; the edited face colour survives); a `preset` with `streakColor: 'x'` loads as null.
  - `textStyleActions.test.ts`: `setRole(withStyle(), 'glow', '#00ff00')` copies the shipped look with only the two colours changed; a second glow pick does not change the other fields; the same colour twice returns the same project.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsPresets.test.ts tests/lyricsLook.test.ts tests/lyricsProject.test.ts tests/textStyleActions.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the above. In `setRole` handle `'glow'` before the layer logic (it has no layers).
- [ ] **Step 4:** Run the whole suite except the long sweeps (`npx vitest run --exclude "**/fontsWedges.test.ts"`), then `npx tsc --noEmit` and `npx vite build`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: streak colour, Glow role and Glow tweak for streaks`.

### Task 2: Extras maths (seeded points and layout)

**Files:**
- Create: `app/src/lyrics/extras.ts`, `app/tests/lyricsExtras.test.ts`

**Interfaces:**
- Consumes: `Preset['points']` kind type from `blend.ts`.
- Produces in `extras.ts`:
  - `POINT_COUNT = 180`, `POINT_SEED = 20261124`.
  - `type PointKind = 'twinkle' | 'float' | 'rise' | 'streak'`.
  - `const POINT_SEEDS: { x: Float32Array; y: Float32Array; z: Float32Array; s: Float32Array; p: Float32Array }` (each length `POINT_COUNT`; `x`, `y`, `z` in [0,1), `s` in [0.4,1.4), `p` in [0, 2π)), built once from the seed with mulberry32 in the prototype's draw order (x, y, z, s, p per point).
  - `pointCount(fxPoints: number): number`, `pointOpacity(fxPoints: number): number`, `pointSize(kind: PointKind, t: number, k: number): number` (the prototype's base sizes: twinkle 0.2, rise 0.1, streak 0.1, float 0.2, times `k`; twinkle times `0.8 + 0.4 * sin(3t)`).
  - `extrasLayout(view: { w: number; h: number }): { box: { w: number; h: number }; k: number; streak: { w: number; h: number } }` where `view` is the camera's visible width and height at the text plane; `k = view.h / 2.3` (the prototype's visible height for one row, so sizes keep their proportion to the frame), `box = { w: view.w * 0.9, h: view.h * 0.55 }`, `streak = { w: view.w * 2, h: view.h * 0.24 }`.
  - `pointPositions(t: number, kind: PointKind, count: number, box: { w: number; h: number }, out: Float32Array): Float32Array`: writes `count * 3` numbers into `out` (which must hold `POINT_COUNT * 3`) and returns it, with no allocation. Per point `i` with seed values `x, y, z, s, p` and the base position `bx = (x - 0.5) * box.w`, `by = (y - 0.5) * box.h`, `bz = 0.1 + z * 0.9`: `twinkle` stays at the base; `float` adds `sin(0.6 t s + p) * 0.2 * k'` to y and `cos(0.5 t s + p) * 0.15 * k'` to x; `rise` sets `y = wrap(y + 0.08 t s) * box.h - box.h / 2 - box.h * 0.15` and adds `sin(0.9 t + p) * 0.15 * k'` to x; `streak` sets `x = wrap(x + 0.35 t s) * box.w - box.w / 2`. `wrap(v) = ((v % 1) + 1) % 1` so negative and huge `t` work. `k'` is `box.h / 1.7` so the drift scales with the frame (the prototype's box height for one row).

- [ ] **Step 1: Failing tests** in `lyricsExtras.test.ts`: the seeds have the right lengths and ranges, and calling the module twice (re-import with `vi.resetModules`) gives identical arrays (determinism); `pointCount(0)` is 0, `(1)` is 180, `(0.5)` is 90, `(2)` and `(9)` are 180, `(-1)` and `NaN` are 0; `pointOpacity(0)` is 0, `(0.25)` is `0.5 * 0.95`, `(1)` and `(2)` are 0.95; `pointSize('twinkle', 0, 1)` is `0.2 * 0.8`, at `t = Math.PI / 6` it is `0.2 * 1.2`; the other kinds are constant over time; `extrasLayout` scales linearly with the view (doubling the view doubles `box`, `k` and `streak`) and every value is positive; `pointPositions` returns the array it was given, writes only `count * 3` values (a sentinel past the end is untouched), is identical across two calls with the same inputs, and for each kind over `t` in `[-1000, 0, 0.5, 7.3, 1e6]` and counts 0, 1, 90, 180 every value is finite and x lies within `±(box.w / 2 + 0.2 * box.h)`, y within `±(box.h * 0.7)`, z in [0.1, 1.0]; `twinkle` positions do not change with `t`; `rise` moves upward over a short time and wraps after a long one (y of a point changes by about `0.08 * s * dt * box.h` and returns into range); `streak` moves right and wraps; `float` stays within its small radius of the base position (`≤ 0.2 * k' + 0.15 * k'`); two kinds give different positions at `t = 3`. A source guard test reads every `.ts` file under `app/src/lyrics` and fails if any contains `Math.random` or `Date.now` or `performance.now`.
- [ ] **Step 2:** Run `cd app && npx vitest run tests/lyricsExtras.test.ts`. Expected: FAIL (module missing).
- [ ] **Step 3:** Implement `extras.ts` to the interfaces above; fill `POINT_SEEDS` eagerly at import.
- [ ] **Step 4:** Run the test, then `npx tsc --noEmit`. Expected: PASS.
- [ ] **Step 5:** Commit `feat: seeded sparkle point maths`.

### Task 3: Draw the extras

**Files:**
- Modify: `app/src/lyrics/text3d.ts`, `app/src/dev/LyricsGallery.tsx`
- Test: none new (WebGL); the existing suite must stay green.

**Interfaces:**
- Consumes: `POINT_COUNT`, `pointCount`, `pointOpacity`, `pointSize`, `extrasLayout`, `pointPositions` (Task 2); `Preset.pointColor`, `streakColor`, `points`, `fx.points`, `fx.streak`, `fx.fire` (blend/Task 1).
- Produces: no new exports. `createTextRenderer`'s `draw(rows, intensity, t)` additionally draws, for non-empty rows only: the sparkle points, the streak and the Fire flame.

- [ ] **Step 1: Material.** Extend `makeMaterial` with uniforms `uFire` (number) and `uTime` (a single shared `{ value }` object across the four materials), and add the prototype's fire code to the fragment shader: the `h21`, `vn`, `fbm` helper functions after `#include <common>`, and the `if (uFire > 0.001) { ... totalEmissiveRadiance += r * uFire; }` block after `#include <emissivemap_fragment>`, copied from the prototype's `makeMaterial`. In `draw`, set `uTime.value = t` and `u.uFire.value = i === 0 ? cfg.fx.fire ?? 0 : 0`.
- [ ] **Step 2: Points and streak objects.** Create once per renderer, in the scene (not the group): a `THREE.Points` with a `BufferAttribute` of `POINT_COUNT * 3` floats (`frustumCulled = false`) and a `PointsMaterial` (`map` the star texture, `transparent: true`, `depthWrite: false`, `blending: THREE.AdditiveBlending`, `sizeAttenuation: true`); a `THREE.Mesh(PlaneGeometry(1, 1), MeshBasicMaterial({ map: streakTexture, transparent: true, depthWrite: false, blending: AdditiveBlending }))` at `z = -0.35`. Build the star texture (128 px: radial glow plus a horizontal and a vertical light bar) and the streak texture (512 by 64: a horizontal fade with a vertical fade) exactly as the prototype's `starTexture` and `streakTexture` do, on an `OffscreenCanvas`, as `THREE.CanvasTexture` with `SRGBColorSpace`.
- [ ] **Step 3: Per draw.** After the camera distance is set: compute the visible size at the text plane (`h = 2 * camera.position.z * tan(fov / 2)`, `w = h * aspect`), call `extrasLayout`, fill `pointPositions(t, preset.points, n, box, positions)` for `n = pointCount(cfg.fx.points)` (a preallocated array, no allocation), set the draw range to `n`, `needsUpdate`, `pointsMaterial.opacity = pointOpacity(cfg.fx.points)`, `pointsMaterial.size = pointSize(preset.points, t, k)`, `pointsMaterial.color` from `preset.pointColor`, the streak's scale from `streak.w` and `streak.h`, its `material.opacity = cfg.fx.streak`, its colour from `preset.streakColor`, and `visible` only when the opacity is above 0.001 (same for the points when `n` is 0). `configure(font, preset)` must update the colours without creating textures or materials.
- [ ] **Step 4: Dispose.** In `dispose()` dispose both textures, the points geometry and material, the streak geometry and material.
- [ ] **Step 5: Gallery.** In `LyricsGallery.tsx` render each look at intensity 0 and 1 over three backgrounds (dark `#101018`, grey `#6b6f7a`, bright `#e8e8ee`), so the additive extras can be judged on each, and add a time slider (0 to 20 s, default 3) and a Play checkbox that advances `t` in a `requestAnimationFrame` loop; one renderer per look, redrawn on each change. Keep the page dev-only (`#lyrics-looks`).
- [ ] **Step 6:** Run `cd app && npx tsc --noEmit && npx vitest run --exclude "**/fontsWedges.test.ts" && npx vite build`. Expected: PASS. Then start `npm run dev`, open `#lyrics-looks` and confirm in a browser what you can: the page renders without console errors, sparkles are visible on all three backgrounds (if they are invisible or very dim on the dark or transparent-looking background because the canvas alpha stays near zero, change the points and streak materials to `THREE.CustomBlending` with `blendSrc = THREE.OneFactor`, `blendDst = THREE.OneFactor`, `blendSrcAlpha = THREE.OneFactor`, `blendDstAlpha = THREE.OneFactor` and re-check). If you cannot open a browser, say so in the ledger; the user does it.
- [ ] **Step 7:** Commit `feat: draw sparkle points, streaks and the Fire flame`.

### Task 4: Checklist, Help and results

**Files:**
- Modify: `Docs/manual-test-checklist.md`, `app/src/help/content.ts`, `Docs/superpowers/specs/2026-11-24-lyrics-extras-design.md`

- [ ] **Step 1:** Add a checklist section `Lyrics extras` to `Docs/manual-test-checklist.md`: open `#lyrics-looks` and compare all four looks at Simple and Extreme with the prototype, extras included (Gold twinkling points and streak, Candy floating points, Fire rising embers and the flame, Chrome streak and sweeping points); check the extras are visible on the dark, grey and bright backgrounds and note how they look on bright; scrub and play the time slider and see them move; the extras grow from Simple to Extreme; play a Lyrics project and see the extras only while a line shows; export a frame and compare it with the preview at the same time; the Glow swatch changes the sparkle and streak colours; the Glow slider changes the streak; the Reel project is unchanged.
- [ ] **Step 2:** In `help/content.ts` mention in the Text style topic that the looks also draw sparkles, a light streak and (Fire) a flame that grow with Intensity, and that Glow recolours the sparkles and streak; keep plain ASCII and update `tests/helpContent.test.ts` only if its checks require it.
- [ ] **Step 3:** Append a `Results` section to the extras design doc: test count, and the calls the builder made beyond the design (all in the ledger).
- [ ] **Step 4:** Run the whole suite including the sweeps, `tsc` and `vite build`. Commit `docs: Lyrics extras checklist, Help and results`. Then stop: the gate (four looks match the prototype with extras at both intensities, preview equals export frame) is the user's check using the gallery and the checklist.
