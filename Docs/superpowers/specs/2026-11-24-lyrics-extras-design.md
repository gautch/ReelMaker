# Lyrics extras pass: sparkle points, streaks and the Fire flame

Status: draft for user review. Date: 2026-11-24. Builds on `2026-11-24-lyrics-m3-style-design.md` (M3 deferred these on purpose) and the prototype in `Docs/lyrics-prototype/main.js`. It comes before M4 (the intensity lane) so that "Extreme" can be judged on the real look. M4 gets its own design afterwards.

## Intent

In M3 each look had its materials and shape but none of the prototype's extra effects. This pass draws them: sparkle points (all four looks, each moving its own way), the light streak (Gold and Chrome mostly), and the animated flame across the letters (Fire). Each look's Simple and Extreme parameter sets already hold amounts for them (`fx.points`, `fx.streak`, `fx.fire`), so they grow with the intensity value without any new data. Someone looking at a lyric video should see a clearly richer picture at Extreme than at Simple, not only bolder letters.

Gate: all four looks match the prototype at intensity 0 and 1, including the extras (checked by the user on the `#lyrics-looks` gallery against the prototype page), and a frame at a given time is identical in the preview and in an export.

## Goals

- Sparkle points: up to 180 additive sprites per look, moving as the look's `points` kind says (`twinkle`, `float`, `rise`, `streak`), count and brightness following `fx.points`, colour from the look's `pointColor`.
- Streak: one stretched additive light bar behind the text, brightness following `fx.streak`, wide enough for the text block.
- Fire flame: the prototype's noise shader on the front (face) layer's emissive channel, strength following `fx.fire`, animated by time.
- Everything is a pure function of time and the look: the same frame is the same pixels in the preview and in export, and a seek lands on the same picture.
- A Glow colour role (Text style tab) that recolours the points and the streak.
- The Glow tweak (Advanced) also scales the streak brightness, as in the prototype (it already scales bloom). It does not scale the points.

## Non-goals

- A separate additive layer, and bloom over bright backgrounds, stay in M6 (decided with the user: extras share the text's canvas for now). Over a dark or transparent background they look right; over a bright background the glow looks washed out, as bloom already does.
- User controls for point count, size or speed; new motion kinds; per-word effects.
- The intensity lane, ranges and sources (M4).

## Anti-goals

- No `Math.random()` or wall clock anywhere in the drawing: the prototype scatters its points with `Math.random()`, which would make every export different. Seeded numbers only.
- No new geometry rebuilds: the extras are sprites, a plane and a shader uniform, so they must not make intensity changes more expensive than in M3.
- Reel projects and the Reel path are unchanged.

## Approaches

One real choice, decided with the user: **the extras draw in the same canvas as the text** (simple, proven) rather than in a separate additive layer (right over any background, but a bigger renderer change that M6 already plans). Anything that is built now should keep the effects in their own scene objects, so M6 can move them to another layer without redoing them.

## How it works

- **Points.** A fixed set of 180 seeded points (position fractions, speed, phase) per renderer, created from a fixed seed so every renderer makes the same ones. Each frame the host-side maths `pointPositions(t, kind, block)` places them inside a box around the text block (a pure function, unit-tested), moving per kind: `twinkle` (steady positions, size pulsing with `0.8 + 0.4 sin(3t)`), `float` (slow sine drift), `rise` (rising and wrapping, with side sway), `streak` (sweeping across and wrapping). The prototype's formulas are the reference. The number drawn is `round(180 * fx.points)`, opacity `min(1, fx.points * 2) * 0.95`, sprite size per kind as in the prototype.
- **Streak.** One plane behind the text at the prototype's depth, scaled to `max(blockWidth * 2.6, 6)` by `0.55 * max(1, blockHeight)`, opacity `fx.streak` (times `min(1.4, glow tweak)`), colour from the look (`streakColor`).
- **Fire.** The prototype's fragment code (noise, two octaves of fbm, a black to red to orange to yellow ramp) added to the existing gradient material, driven by uniforms `uFire` (only on layer 0, as in the prototype) and `uTime`.
- **Time.** `draw(rows, intensity, t)` already receives the song time in both preview and export; the extras use it. The existing text sway stays.
- **Look data.** The preset format gains `streakColor` (Gold `#ffd98a`, the others `#9ec1ff`, as the prototype hard-codes). `pointColor` already exists. Edited copies in saved projects that lack `streakColor` load with the shipped look's value.
- **Glow role.** `Role` gains `'glow'`: `setRoleColour` sets `pointColor` and `streakColor` (both states have the same colours). The Text style tab gets a fourth swatch, Glow.

## Calls made by the designer (builder-check answers, not by the user)

1. **Glow tweak** scales bloom and the streak, not the points (the prototype's behaviour).
2. **Gaps and line changes.** The extras are drawn only while a lyric line is on screen, like the text: a gap or a Reel project shows nothing, and the Blank-marker fade already applies because it is set on the canvas opacity in `renderFrame`. The points box and the streak size do not depend on the current line: they use a fixed box for the frame (the text box of the M3 design, 84% of the width by 50% of the height, in world units at the camera distance) so the sparkles do not jump when a line changes.
3. **"Match the prototype"** means the same look, density and motion, not the same random positions (the points are seeded here, random there). The gate is judged by eye on the gallery.
4. **Additive blending on a transparent canvas.** Sprites and the streak add into a transparent premultiplied canvas, so they leave some alpha and show as light over the video. The builder's first step is to check this on the gallery over a dark, a mid-grey and a bright background and to confirm the sparkles are visible on all three; if they are too dim or invisible because the alpha stays near zero, switch the extras to premultiplied-friendly custom blending (source weight one, destination one minus source alpha). Brightness over a bright background is a known limit (M6), visibility is not.
5. **Scene graph.** The points and the streak live in the scene, not in the swaying text group, as in the prototype, so they stay fixed against the camera while the text sways.

## Constraints

- `renderer.draw` must stay cheap: the points update per frame and must not allocate per frame.
- Preview and export use the same code (the M3 host already guarantees one drawing path).
- Colour handling: the same sRGB hex colours as the rest of the look.
- All M1/M3 rules stay: dispose every new GPU resource (textures, geometry, materials) in `dispose()`, `faceShift` and the geometry code are not touched.

## Tests

Unit (node): `pointPositions` is deterministic (same inputs, same output), finite, stays inside its box for all four kinds over a long time range (including very large `t`), `rise` and `streak` wrap, `twinkle` positions are constant while size varies, different kinds give different motion, the seeded set is identical across calls; count and opacity maths (`fx.points` 0 gives none, 1 gives 180); the streak scale and opacity maths; the preset check accepts and clamps `streakColor` and falls back for a missing one; the Glow role recolours only point and streak colours; the Glow tweak scales streak and bloom but leaves points, depth and bevel alone. Browser, by the user: the gallery against the prototype for all four looks at both intensities (Gold twinkle plus streak, Candy floating points, Fire rising embers and the flame, Chrome streak and sweeping points); play a Lyrics project and see the extras move; an export frame at a time equals the preview frame at that time; the Glow swatch changes the sparkle and streak colours; Reel unchanged.

## Left to the builder

File layout, the exact sprite textures (the prototype draws them on a canvas; reproduce them), the exact point box and sprite sizes (read the prototype), how the 180 points are stored on the GPU, and the seed.

## Open items carried on

A separate additive layer and bloom over bright backgrounds (M6); the intensity lane (M4, next); the M3 and M2 deferred minors.

## Results (filled in by the builder)

Built on branch `lyrics-extras`. `tsc` and `vite build` are clean and the suite passes (the count is in the final message). Calls beyond the design, all in the ledger: the streak material opacity is capped at 1 (the Glow tweak can push the amount to 2); the textures are typed as plain textures with a cast because three accepts an OffscreenCanvas while its types do not say so; the test shim for node modules gained `readdirSync`, `statSync` and `path.join`. Not done: the browser check. The Chrome extension was not connected, so nobody has looked at the sparkles and streak yet. The additive-blending fallback of the design (custom blending that also adds alpha) was therefore not applied; the checklist asks you to tell me if the sparkles are invisible or too dim.
