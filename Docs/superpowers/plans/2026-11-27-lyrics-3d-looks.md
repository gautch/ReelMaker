# Three New 3D Looks Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add the Dash, Violet and Active text looks, with a reflection line on the face and three new fonts.

**Architecture:** A look is data in `app/src/lyrics/presets/`. An optional `shine` field describes the reflection line; the face material in `text3d.ts` paints it, using a per-row vertex attribute built in `geometry.ts`. Preview and export already share this path.

**Tech Stack:** TypeScript, three.js, vitest (node), Vite, React.

**Spec:** `Docs/superpowers/specs/2026-11-27-lyrics-3d-looks-design.md`

## Global Constraints

- Paths below are relative to `app/` unless they start with `Docs/` or `README.md`. Run commands in `app/`.
- Work on branch `lyrics-3d-looks`, cut from `master`. Never stage `Export Tests/`.
- New ids: looks `dash`, `violet`, `active` (labels `Dash`, `Violet`, `Active`), listed after `gold, candy, fire, chrome`. Fonts `lobster`, `montserrat`, `montserrat-italic`.
- Only new dependency: `@fontsource/lobster`.
- The four current looks must draw exactly as before; saved projects must load unchanged.
- Preview and export keep one drawing path. Title and artist fonts do not change.

## Review Focus

1. A saved project with an edited look and no `shine` loads unchanged (Task 2 test).
2. Changing the Face colour on a shine look recolours the line; Reset look restores it (Task 2 test).
3. Switching from a shine look to Gold in the same renderer leaves no line behind (Task 3 test).
4. Wrapped rows and descenders (g, y): the line sits at the same height on every row, measured from the baseline (Task 3 test).
5. Joined script letters in Active overlap without flicker or seams (Task 1 visual gate, again in Task 4).

---

### Task 1: Three new fonts

**Files:**
- Modify: `package.json`, `src/lyrics/blend.ts` (`FontId`), `src/lyrics/fontIds.ts`, `src/lyrics/fonts.ts`, `src/lyrics/presets/index.ts` (`BLOCKED_FONTS`, only if the test demands)
- Test: `tests/lyrics/wedgeHelpers.ts`, `tests/lyrics/fontsWedges.test.ts` (unchanged, it iterates `FONT_IDS`), `tests/textStyleActions.test.ts`

**Interfaces:**
- Produces: `FontId = 'bowlby' | 'lilita' | 'anton' | 'bungee' | 'lobster' | 'montserrat' | 'montserrat-italic'`; `FONT_IDS` in that order; `FONT_LABELS` adds `Lobster`, `Montserrat Black`, `Montserrat Black Italic`.

- [ ] **Step 1:** `git switch -c lyrics-3d-looks`, then `npm install @fontsource/lobster`. Commit the spec and this plan: `docs: design and plan for three new 3D looks`.
- [ ] **Step 2:** In `wedgeHelpers.ts` add to `FILES`:

```ts
lobster: 'lobster/files/lobster-latin-400-normal.woff',
montserrat: 'montserrat/files/montserrat-latin-900-normal.woff',
'montserrat-italic': 'montserrat/files/montserrat-latin-900-italic.woff',
```

Update the `fontsFor` expectations in `textStyleActions.test.ts` to include the new ids (gold: all but `anton`; fire: all seven).
- [ ] **Step 3:** `npx vitest run tests/textStyleActions.test.ts`. Expected: FAIL on `fontsFor`.
- [ ] **Step 4:** Add the ids, URLs (same `?url` imports as the other faces) and labels.
- [ ] **Step 5:** `npx vitest run tests/textStyleActions.test.ts tests/lyrics/fontsWedges.test.ts` (slow: allow 10 minutes, run in the background). For each old look and new font pair that wedges, add the font to `BLOCKED_FONTS` for that look. Expected: PASS.
- [ ] **Step 6: Lobster gate.** Temporarily set `gold.font = 'lobster'` and `gold.text = 'Active'`, run `npm run dev`, open `#lyrics-looks`, press Play and look at both intensities. Expected: no flickering or visible seams where letters join. Revert the temporary edit. **If it fails and cannot be fixed in `geometry.ts`, stop and ask the user before choosing another script face.**
- [ ] **Step 7:** `npm run notices && npm test && npm run typecheck`. Commit: `feat: add Lobster and Montserrat Black faces`.

### Task 2: The `shine` field (data only)

**Files:**
- Modify: `src/lyrics/blend.ts`, `src/lyrics/presetCheck.ts`, `src/lyrics/look.ts` (`setRoleColour`), `src/ui/panels/textStyleActions.ts` (`setRole`)
- Test: `tests/lyricsPresets.test.ts`, `tests/lyricsLook.test.ts`, `tests/textStyleActions.test.ts`, `tests/lyricsProject.test.ts`

**Interfaces:**
- Produces, in `blend.ts`, and `shine?: Shine` on `Preset`:

```ts
/** A reflection line across the face, repeated on each row. Not blended with intensity. */
export interface Shine {
  height: number;   // 0..1 of cap height above the baseline, at the row's middle
  slant: number;    // -1..1, rise from the row's left end to its right end, in cap heights
  width: number;    // 0..1 cap heights the bright band fades out over, above the line
  softness: number; // 0..0.5 cap heights of blur on the line's hard edge
  color: string;    // band colour, #rrggbb
  strength: number; // 0..1
}
```

- [ ] **Step 1: Failing tests.** With `const S = { height: 0.5, slant: 0.3, width: 0.4, softness: 0.02, color: '#ffffff', strength: 1 }`:
  - `validatePreset({ ...gold, shine: S })` equals the input.
  - Each number out of range is clamped to the limits above.
  - `shine: { ...S, color: 'red' }`, `shine: 5` and a missing `height` give `null`.
  - `validatePreset(gold)` has no `shine` key.
  - `setRoleColour({ ...gold, shine: { ...S, color: gold.simple.layers[0].mat.color } }, 'face', '#ff0000').shine!.color` is `'#ff0000'`; roles `rim`, `body`, `glow` leave `shine` equal.
  - `setRole(project, 'face', '#ff0000')` on an edited copy with a `shine` changes `preset.shine.color`; a later `setRole(…, 'body', …)` keeps that colour; `resetLook` gives `preset: null`.
  - A project whose `style.preset` has a `shine` round-trips through the loader.
- [ ] **Step 2:** `npx vitest run tests/lyricsPresets.test.ts tests/lyricsLook.test.ts tests/textStyleActions.test.ts tests/lyricsProject.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `presetCheck.ts`: absent is fine, present but off-shape rejects the preset (as `mid` does). `setRoleColour` face: `shine.color = followStop(shine.color, oldSimpleFaceColour, hex)`. `setRole`: `setRoleColour` is derived from the shipped look, so for role `face` take `shine` from `fresh`, otherwise keep `base.shine`.
- [ ] **Step 4:** Same command. Expected: PASS.
- [ ] **Step 5:** `npm run typecheck`. Commit: `feat: reflection line in the look format`.

### Task 3: Draw the line

**Files:**
- Create: `src/lyrics/shine.ts`
- Modify: `src/lyrics/geometry.ts` (`rowsLayers`), `src/lyrics/text3d.ts`
- Test: `tests/lyrics/rows.test.ts`, `tests/lyrics/shine.test.ts`

**Interfaces:**
- Consumes: `Shine`, `Preset.shine`.
- Produces: every non-blank geometry from `rowsLayers` has attribute `shineUv` (2 floats): `x` = offset from the row's middle / row width (about -0.5..0.5), `y` = height above the row's baseline / cap height (`measureRow(font, 'H').h`). Computed before centring and skew.
- Produces: `shineFor(preset: Preset, layerIndex: number): Shine | null` in `shine.ts`: the preset's line for layer 0, else `null`.

- [ ] **Step 1: Failing tests.**
  - `rows.test.ts`: for `rowsLayers(font, ['HH', 'HH'], gold.simple.layers, 0)[0]`, split vertices by sign of `position.y`; both halves have the same `shineUv.y` min and max (within 1e-4), max within 0.1 of 1, and `shineUv.x` within -0.6..0.6.
  - `rows.test.ts`: `'Hg'` has the same `shineUv.y` max as `'HH'` (within 0.05) and a min below -0.1.
  - `rows.test.ts`: skew 0.22 leaves `shineUv` identical to skew 0.
  - `shine.test.ts`: `shineFor` returns the line for layer 0 of a preset that has one, `null` for layers 1 to 3, and `null` for every layer of `PRESETS.gold`.
- [ ] **Step 2:** `npx vitest run tests/lyrics/rows.test.ts tests/lyrics/shine.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement the attribute and `shineFor`.
- [ ] **Step 4:** In `text3d.ts` pass `shineUv` to the fragment shader and add uniforms `uShineOn`, `uShineH`, `uShineSlant`, `uShineWidth`, `uShineSoft`, `uShineColor`, `uShineAmt`. Set them for **every** material on **every** `drawLine` from `shineFor(preset, i)` (`uShineOn = 0` when null). When on, this replaces the block gradient:

```glsl
float s = vShine.y;
float d = s - (uShineH + uShineSlant * vShine.x);
vec3 below = mix(uBot, uMid, clamp(s / max(uShineH, 0.001), 0., 1.));
vec3 above = mix(uTop, uShineColor, uShineAmt * (1. - smoothstep(0., max(uShineWidth, 0.001), max(d, 0.))));
float e = max(uShineSoft, fwidth(d));
diffuseColor.rgb = mix(below, above, smoothstep(-e, e, d));
```

- [ ] **Step 5:** `npx vitest run tests/lyrics && npm run typecheck`. Expected: PASS. Commit: `feat: draw the reflection line on the face`.

### Task 4: The three looks

**Files:**
- Create: `src/lyrics/presets/dash.ts`, `violet.ts`, `active.ts`
- Modify: `src/lyrics/presets/index.ts`, `src/help/content.ts` (Text style topic), `README.md` (Lyrics mode line), `Docs/manual-test-checklist.md`
- Test: `tests/lyricsPresets.test.ts`

**Interfaces:**
- Consumes: the new `FontId`s and `Preset.shine`.
- Produces: `PresetId` and `PRESET_IDS` gain `'dash' | 'violet' | 'active'`.

Starting values (tune by eye against the spec's references; layers are face, rim1, rim2, body; all `skew: 0`, `bg.speckle: false`):

| | dash | violet | active |
|---|---|---|---|
| font / sample text | `montserrat-italic` / `Dash` | `montserrat` / `DEVIL` | `lobster` / `Active` |
| face color, mid, colorB | `#ffffff`, `#c9c9cf`, `#f2f2f4` | `#b48cff`, `#c486f2`, `#4326f0` | `#ffd21a`, `#f09c00`, `#ffe045` |
| rim1, rim2, body | `#f26a0a`, `#e63a0a`, `#8c1404` | `#ffffff`, `#8a22d8`, `#b01ec8`→`#4a0a78` | `#1d4fb8`, `#ffffff`, `#ff9a10`→`#d86a00` |
| shine height, slant, width, softness, color, strength | 0.5, 0.45, 0.5, 0.01, `#ffffff`, 1 | 0.45, 0, 0.3, 0.01, `#f6d8ff`, 1 | 0.48, 0, 0.25, 0.01, `#fff6a8`, 1 |
| points, pointColor, streakColor | `twinkle`, `#ffffff`, `#ffffff` | `twinkle`, `#f0c8ff`, `#c04cff` | `twinkle`, `#fff0b0`, `#ffd070` |

Materials: low metal (0 to 0.2) so the flat colours stay bright. Take layer sizes from `candy.ts` as the start. Simple: `streak: 0`, `points: 0`, shallow depth. Extreme: deeper body, more bloom; only `violet` gets `streak` (about 0.8), and `violet` gets `points` (about 0.3).

- [ ] **Step 1: Failing test.** Extend `lyricsPresets.test.ts` to the seven ids, labels and fonts; run the per-look cases over `PRESET_IDS`; `streakColor` expectations per the table; `shine` present exactly on the three new looks; every `simple.fx.streak` and `simple.fx.points` of the new looks is 0.
- [ ] **Step 2:** `npx vitest run tests/lyricsPresets.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Write the three presets and register them.
- [ ] **Step 4:** `npx vitest run tests/lyrics/fontsWedges.test.ts` (background, slow). A wedge with a look's own font: adjust its `off`/`bevS`/`d`. A wedge with another font: add it to `BLOCKED_FONTS`. If a look cannot be made clean with its own font, stop and ask.
- [ ] **Step 5:** Open `#lyrics-looks` and compare each new look with its reference at both intensities; tune. Check a two-row lyric in a 9:16 project, and that Gold, Candy, Fire and Chrome look as on `master`. Take a screenshot for the user.
- [ ] **Step 6:** Update Help (seven looks by name; the streak sentence says Gold, Chrome and Violet), README ("one of seven looks"), and add a checklist section: compare the three looks with their references, two-row 9:16 lyric, Face recolour moves the line, export and play.
- [ ] **Step 7:** `npm test && npm run build`. Expected: PASS. Commit: `feat: Dash, Violet and Active looks`.
