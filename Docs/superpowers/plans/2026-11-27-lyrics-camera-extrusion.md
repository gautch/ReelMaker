# Camera Pad and Base Extrusion Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A Base extrusion slider (replacing Advanced > Depth) and a drag pad that sets the angle the 3D lyrics are seen from.

**Architecture:** Extrusion is the existing `depth` tweak with a wider range, now also scaling layer positions. The camera angle is stored in `lyrics.style.camera` and added to each line's rotation in `layerHost`, so the renderer does not change and preview and export share it.

**Tech Stack:** TypeScript, React, three.js, vitest.

**Spec:** `Docs/superpowers/specs/2026-11-27-lyrics-camera-extrusion-design.md`

## Global Constraints

- Paths are relative to `app/` unless they start with `Docs/`. Branch `lyrics-3d-looks`; never stage `Export Tests/`.
- Base extrusion 50% to 250%, default 100%; the other tweaks stay 50% to 150%.
- Camera -30 to +30 degrees each, default 0. Negative X shows the underside; negative Y shows the left side.
- Camera 0 and extrusion 100% draw exactly as now. No second drawing path for export. No new dependency.

## Review Focus

1. A saved project with no camera, or `camera: "x"` / `NaN` / 500, loads as 0 or clamped (Task 2 test).
2. An emptied or half-typed number field ("", "-") must not snap the angle to 0 (Task 3 test).
3. Reset look and a change of look keep the camera and return extrusion to 100% (Task 2 test).
4. Extrusion at 250% on Extreme stays wedge-free and finite (Task 1 test).
5. One drag of the pad is one undo step (Task 3, `runLyricsDrag`).

---

### Task 1: Base extrusion (data)

**Files:** Modify `src/lyrics/look.ts`, `src/ui/panels/textStyleActions.ts`, `src/project/load.ts`. Test: `tests/lyricsLook.test.ts`, `tests/textStyleActions.test.ts`, `tests/lyricsProject.test.ts`, `tests/lyrics/fontsWedges.test.ts`.

**Interfaces:** Produces `tweakRange(id: TweakId): { min: number; max: number }` in `look.ts` (replaces `TWEAK_RANGE`): `depth` is `{0.5, 2.5}`, others `{0.5, 1.5}`.

- [ ] **Step 1: Failing tests.** `applyTweaks(gold, { depth: 9 })` equals `applyTweaks(gold, { depth: 2.5 })`; with `depth: 2`, every layer's `d` is `min(2, d*2)` and `zf` is `max(-2, zf*2)` in both states; `bevel: 9` still equals `bevel: 1.5`. `setTweak(p, 'depth', 9)` stores 2.5; the loader turns `depth: 99` into 2.5. Update the old expectations that pin 1.5 for depth. In `fontsWedges.test.ts` the tweak-extreme cases use depth and bevel at their own `min` and `max`.
- [ ] **Step 2:** `npx vitest run tests/lyricsLook.test.ts tests/textStyleActions.test.ts tests/lyricsProject.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. In `applyTweaks`: `d: clamp(l.d * depth, 0.01, 2)`, `zf: clamp(l.zf * depth, -2, 0)`.
- [ ] **Step 4:** Same command, then `npx vitest run tests/lyrics/fontsWedges.test.ts` (slow). Expected: PASS.
- [ ] **Step 5:** Commit `feat: wider extrusion that scales the whole layer stack`.

### Task 2: Camera setting (data and drawing)

**Files:** Create `src/lyrics/camera.ts`. Modify `src/model/lyrics.ts`, `src/project/load.ts`, `src/ui/panels/textStyleActions.ts`, `src/lyrics/layerHost.ts`. Test: `tests/lyrics/camera.test.ts`, `tests/textStyleActions.test.ts`, `tests/lyricsProject.test.ts`, `tests/lyricsLayerHost.test.ts`.

**Interfaces:** Produces

```ts
// camera.ts
export interface CameraAngle { x: number; y: number } // degrees: x up/down, y left/right
export const CAMERA_MAX = 30;
export const clampCamera: (c: CameraAngle) => CameraAngle;           // clamps; non-finite becomes 0
export const withCamera: (t: LineTransform, c?: CameraAngle) => LineTransform; // rotX + rad(x), rotY - rad(y)
```

`LyricsStyle.camera?: CameraAngle` (absent means 0, 0; never stored as 0, 0) and `setCamera(p: Project, c: CameraAngle): Project` in `textStyleActions.ts`.

- [ ] **Step 1: Failing tests.** `clampCamera({x: 500, y: NaN})` is `{x: 30, y: 0}`; `withCamera(REST)` returns `REST` itself; `withCamera(REST, {x: -30, y: -30})` has `rotX` -π/6 and `rotY` +π/6. `setCamera` clamps, removes the key at 0, 0 and returns `p` when unchanged; `resetLook` and `setPreset` keep `camera` (and `resetLook` works when only tweaks differ). Loader: round trip; `'x'`, `{x: NaN}` and missing give no `camera`; 500 gives 30. Layer host: with `camera {x: 10, y: -5}` the `drawLine` transform includes those radians, and a camera change does not call `configure` again.
- [ ] **Step 2:** `npx vitest run tests/lyrics/camera.test.ts tests/textStyleActions.test.ts tests/lyricsProject.test.ts tests/lyricsLayerHost.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. In `layerHost`: `renderer.drawLine(rows, level, t, withCamera(transform, p.lyrics.style.camera), …)`. Sparkles and streak are not turned.
- [ ] **Step 4:** Same command and `npm run typecheck`. Expected: PASS. Commit `feat: camera angle for the 3D lyrics`.

### Task 3: Controls

**Files:** Create `src/ui/controls/CameraPad.tsx`, `src/ui/controls/cameraPadMath.ts`. Modify `src/ui/controls/controls.css`, `src/ui/panels/TextStylePanel.tsx`, `src/help/content.ts`, `Docs/manual-test-checklist.md`. Test: `tests/cameraPad.test.ts`.

**Interfaces:** Consumes `CameraAngle`, `clampCamera`, `setCamera`, `tweakRange`, `setTweak`. Produces

```ts
// cameraPadMath.ts
export const dragCamera: (start: CameraAngle, dx: number, dy: number, padWidth: number) => CameraAngle; // a full width is 60°; down lowers x, left lowers y; whole degrees
export const keyCamera: (c: CameraAngle, key: string) => CameraAngle | null;   // arrows move 1°, other keys null
export const typedAngle: (text: string) => number | null;                      // null for '', '-', non-numbers
export const cubeTransform: (c: CameraAngle) => string;                        // `rotateX(${-x}deg) rotateY(${-y}deg)`
```

`CameraPad({ value, onDrag, onEdit })` with `onDrag`/`onEdit: (c: CameraAngle) => void`.

- [ ] **Step 1: Failing tests.** `dragCamera({x:0,y:0}, -60, 60, 240)` is `{x:-15, y:-15}` and a huge drag clamps to ±30; `keyCamera` for the four arrows (`ArrowDown` lowers x, `ArrowLeft` lowers y) and `null` for `'a'`; `typedAngle('')`, `('-')`, `('abc')` are null and `('-12')` is -12; `cubeTransform({x:-10,y:5})` is `rotateX(10deg) rotateY(-5deg)`.
- [ ] **Step 2:** `npx vitest run tests/cameraPad.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. Pad: a focusable box with an `aria-label` that states both angles, pointer capture, a six-face CSS 3D cube with a dot on the front, and a reset button in the corner. Two number fields labelled `X (up / down)` and `Y (left / right)`, committing on blur or Enter. In the panel: `Base extrusion` `RailSlider` (50 to 250, step 5, `%`) directly under Base intensity; a `Camera` group under it; remove `Depth` from Advanced. Drags use `runLyricsDrag`, typed values and reset use `runLyricsEdit`.
- [ ] **Step 4:** Help (Text style topic): describe both controls and drop Depth from the Advanced bullet. Checklist section: drag, type, arrows, reset, one undo per drag, play, export.
- [ ] **Step 5:** `npm test && npm run build`. Expected: PASS. Then try the pad in the running app and screenshot it. Commit `feat: camera pad and Base extrusion slider`.
