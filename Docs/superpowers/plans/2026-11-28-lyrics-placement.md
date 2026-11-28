# Lyric Text Placement Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Place lyric text in one of nine spots, nudge it and size it.

**Architecture:** Pure placement maths in `app/src/lyrics/place.ts`, stored on `LyricsStyle`. The renderer shifts the camera's view offset for the text and moves the streak mesh; rows align to the chosen column in the geometry. Preview and export already share `layerHost`.

**Tech Stack:** Vite, React, TypeScript, three.js, vitest.

**Spec:** `Docs/superpowers/specs/2026-11-28-lyrics-placement-design.md`

## Global Constraints

- Nine spots (col, row each -1, 0, 1; row 1 is top); nudges -50 to +50 percent of the frame (+x right, +y up); size 25 to 100 percent.
- Default is middle centre, 0, 0, 100; the default is not stored, and with it frames look as they do now.
- At a side, top or bottom spot the face of the text sits 8% in from that edge.
- One project setting for both ratios; kept by a change of look and Reset look.
- Missing or bad saved values load as the default. Each slider drag is one undo step.

## Review Focus

- A saved file with `place` as junk, partial or out of range: loads clamped or default, never NaN on screen.
- A blank or zero-width line at a corner spot: nothing drawn, no NaN shift.
- Changing only the column with a cached line: rows re-align (the cache key includes it).
- A slide or zoom transition at a corner spot: nothing is cut off at a hard edge inside the frame.
- Placement drag during playback: no renderer reconfigure.

---

### Task 1: Placement maths, storage and actions

**Files:**
- Create: `app/src/lyrics/place.ts`, `app/tests/lyrics/place.test.ts`
- Modify: `app/src/model/lyrics.ts`, `app/src/project/load.ts`, `app/src/ui/panels/textStyleActions.ts`; tests `lyricsProject.test.ts`, `textStyleActions.test.ts`

**Interfaces:**
- Produces:
```ts
export interface Placement { col: -1 | 0 | 1; row: -1 | 0 | 1; x: number; y: number; size: number }
export const DEFAULT_PLACE: Placement;               // {0,0,0,0,100}
export const clampPlace: (p: unknown) => Placement;  // anything in, a valid placement out
export const isDefaultPlace: (p: Placement) => boolean;
// How far the line's centre moves, as fractions of the frame (+x right, +y up). block in world units before scale.
export function placeShift(p: Placement, block: { w: number; h: number }, scale: number, view: { w: number; h: number }): { x: number; y: number };
// LyricsStyle.place?: Placement
export function setPlace(p: Project, patch: Partial<Placement>): Project;
```

- [ ] **Step 1: Failing tests.** `placeShift`: default is `{x:0,y:0}`; view `{w:4,h:4}`, block `{w:2,h:1}`, scale 1: col -1 gives x -0.17 (0.42 - 0.25), row 1 gives y 0.295 (0.42 - 0.125); nudge `{x:10,y:-20}` adds 0.1 and -0.2; a block wider than the margins allow gives 0, never the opposite side; NaN block gives finite numbers. `clampPlace('x')` is default; `{col:5,row:-1,x:999,size:1}` is `{col:0,row:-1,x:50,y:0,size:25}`. Load: round trip, junk and default left out. `setPlace`: merges the patch, clamps, returns `p` on no change, removes `place` at default; `resetLook` and `setPreset` keep it.
- [ ] **Step 2: Run** `npx vitest run tests/lyrics/place.test.ts tests/lyricsProject.test.ts tests/textStyleActions.test.ts`; expect failures.
- [ ] **Step 3: Implement.** Shift on one axis: `side * Math.max(0, 0.42 - (blockSize * scale) / (2 * viewSize))`, plus nudge / 100.
- [ ] **Step 4: Run** the same command; expect pass.
- [ ] **Step 5: Commit** `feat: lyric placement setting`.

### Task 2: Drawing

**Files:**
- Modify: `app/src/lyrics/geometry.ts`, `app/src/lyrics/text3d.ts`, `app/src/lyrics/layerHost.ts`; tests `lyrics/rows.test.ts`, `lyricsLayerHost.test.ts`

**Interfaces:**
- Consumes: `Placement`, `DEFAULT_PLACE`, `placeShift`.
- Produces: `rowsLayers(font, rows, layers, skew, lineGap?, dropX?, align: -1|0|1 = 0)`; `TextRenderer.drawLine(..., glint?, place?)`, `prebuild(rows, intensity, place?)`, `drawExtras(intensity, t, place?, rows?)`.

- [ ] **Step 1: Failing tests.** Rows `['I','WWWWWW']` with align -1 share their left edge (within 0.05), with 1 their right edge, with 0 stay as before. Layer host: `drawLine` gets the project's placement (default when none), `prebuild` and `drawExtras` too, `drawExtras` also gets the rows of the most visible line; changing placement does not call `configure`.
- [ ] **Step 2: Run** `npx vitest run tests/lyrics/rows.test.ts tests/lyricsLayerHost.test.ts`; expect failures.
- [ ] **Step 3: Implement.** Rows move by `align * (maxW - rowW) / 2`. Renderer: scale is `fit * keep * size/100`; `camera.setViewOffset(W, H, -shift.x*W, shift.y*H, W, H)` around the text render only, then `clearViewOffset()`. The align is part of the geometry cache key. The streak is moved by the shift times the view size at its depth; sparkles are not moved.
- [ ] **Step 4: Run** the same command; expect pass.
- [ ] **Step 5: Render check** in headless Chrome: nine spots, a long and a short line, and a line mid-slide at a corner. Default spot is pixel-identical to the previous commit.
- [ ] **Step 6: Commit** `feat: draw lyrics at the chosen spot`.

### Task 3: Position group, help and checklist

**Files:**
- Create: `app/src/ui/panels/PositionGroup.tsx`
- Modify: `TextStylePanel.tsx`, `panels.css`, `app/src/help/content.ts`, `Docs/manual-test-checklist.md`

**Interfaces:**
- Consumes: `setPlace`, `DEFAULT_PLACE`, `runLyricsEdit`, `runLyricsDrag`.

- [ ] **Step 1: Implement** a "Position" group above "Camera": 3 x 3 buttons (`aria-pressed`, labels "Top left" ... "Bottom right", "Middle centre"), sliders "Size" (25–100, step 5), "Nudge across" and "Nudge up" (-50–50, step 1), and "Reset position" (disabled at default). Undo labels "Moved lyrics", "Resized lyrics".
- [ ] **Step 2: Help bullet and checklist section** covering the spec's behaviour.
- [ ] **Step 3: Run** `npx vitest run` and `npm run build`; expect all pass.
- [ ] **Step 4: Commit** `feat: Position controls for lyrics`.
