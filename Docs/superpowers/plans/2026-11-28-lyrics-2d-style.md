# 2D Lyric Text Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A flat "2D" lyric style with outline, boxes, glow, light, gloss and glint.

**Architecture:** `LyricsStyle.flat` present means 2D is the look; the 3D preset fields stay untouched under it. A second renderer (`flatText.ts`) with the `TextRenderer` shape draws flat geometry built by `flatGeometry.ts`; `layerHost` switches renderers and adds the glow as a canvas shadow when compositing.

**Tech Stack:** Vite, React, TypeScript, three.js, vitest.

**Spec:** `Docs/superpowers/specs/2026-11-28-lyrics-2d-style-design.md`

**Crispness check (done before this plan):** engine edges match browser text from 100% to 35% size. Growing letters by `bevelOffset` leaves black wedges in notches; a round stroke (segment quads plus vertex discs over the fill) does not. Use the round stroke.

## Global Constraints

- Defaults: Inter, white text, black outline at 30%, box off at 60% opacity, black box, glow/light/gloss 0, glow colour `#ffd54a` (so glint and glow show on white text).
- Outline 100% is 0.12 em-units. At Extreme letters grow 0.03 (0.01 for Anton, Montserrat Black, Lobster) and skew 0.2; none at Simple.
- No lighting or tone mapping on flat colours. No camera, extrusion, sparkles or streak.
- Stored with the project; bad values load as defaults; existing projects unchanged.
- No new dependency without the user's permission: Merriweather waits for it.

## Review Focus

- A saved `flat` that is junk or partial: defaults, no crash.
- Blank and zero-width lines with the box on: nothing drawn, no empty box.
- Switching 3D to 2D and back repeatedly: one renderer alive at a time, 3D camera and extrusion kept.
- A fading line with a translucent box: box and text fade together.
- A character the font lacks (emoji, non-Latin): no crash.

---

### Task 1: Settings, storage, actions and fonts

**Files:** Create `app/src/lyrics/flat.ts`, `app/tests/lyrics/flat.test.ts`. Modify `model/lyrics.ts`, `project/load.ts`, `ui/panels/textStyleActions.ts`, `lyrics/look.ts`, `lyrics/fonts.ts`.

**Interfaces (produces):**
```ts
export type FlatFontId = 'inter' | 'oswald' | 'montserrat' | 'anton' | 'lobster';
export const FLAT_FONTS: readonly { id: FlatFontId; label: string }[];
export interface FlatStyle { font: FlatFontId; text: string; outline: string; box: string; glow: string; outlineWidth: number; boxOn: boolean; boxOpacity: number; glowAmount: number; light: number; gloss: number } // numbers 0..100
export const DEFAULT_FLAT: FlatStyle;
export const clampFlat: (v: unknown) => FlatStyle;
// LyricsStyle.flat?: FlatStyle
export function setFlatLook(p: Project): Project;            // choose 2D (defaults); no change if already 2D
export function setFlat(p: Project, patch: Partial<FlatStyle>): Project; // no change unless 2D
// setPreset removes flat; resetLook returns flat to DEFAULT_FLAT; isDefaultLook compares flat to the default when present
```

- [ ] Failing tests for `clampFlat` (junk, partial, out of range, bad hex), load round trip and absence, and each action rule above including camera and tweaks surviving `setFlatLook`.
- [ ] Implement, run, commit `feat: settings for the 2D lyric style`.

### Task 2: Geometry, renderer and host

**Files:** Create `lyrics/flatGeometry.ts`, `lyrics/flatText.ts`, `tests/lyrics/flatGeometry.test.ts`. Modify `lyrics/layerHost.ts`, `lyrics/composite.ts`, `lyricsLayerHost.test.ts`, `lyricsComposite.test.ts`.

**Interfaces (produces):**
```ts
export function flatLayers(font: Font, rows: string[], o: { grow: number; outline: number; skew: number; box: boolean; align: -1|0|1 }): { face: BufferGeometry; outline: BufferGeometry | null; box: BufferGeometry | null };
export function flatShape(style: FlatStyle, intensity: number): { grow: number; outline: number; skew: number };
export function createFlatRenderer(opts: { width; height; font; style: FlatStyle; premultipliedAlpha? }): TextRenderer<FlatStyle>;
export function drawTextLayer(ctx, canvas, width?, height?, opacity?, glow?: { color: string; blur: number }): void;
// LyricsLayerDeps.createFlatRenderer
```

- [ ] Failing tests: face grows with `grow`; outline wider than face by about `outline` each side and null at 0; no black-wedge shape (outline of "w" never reaches more than `outline` beyond the face); one box per row that covers its row and not its neighbour; blank rows give empty geometry and no box; align lines the rows up. Host: a `flat` project creates the flat renderer, disposes the 3D one on switch and back, passes no camera, and composites with the glow.
- [ ] Implement, run, render check in headless Chrome (looks, box with fade, glow, light, gloss, glint, 9:16), commit `feat: draw the 2D lyric style`.

### Task 3: Panel, help and checklist

**Files:** Create `ui/panels/FlatGroup.tsx`. Modify `TextStylePanel.tsx`, `help/content.ts`, `Docs/manual-test-checklist.md`, `README.md`.

- [ ] A "2D" chip after the seven looks. When on: hide Base extrusion, Camera, 3D Font, 3D Colours and Advanced; show Font, four colours, Outline width, Box toggle and opacity, Glow, Light, Gloss, Reset look. Each slider drag is one undo step.
- [ ] Run `npx vitest run` and `npm run build`; try it in the app; commit `feat: 2D lyric style controls`.
