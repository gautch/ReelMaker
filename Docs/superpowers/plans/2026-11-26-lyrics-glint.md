# Lyrics Glint Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A switch on each lyric line that runs one band of light across that line.

**Architecture:** `LyricLine` gains an optional `glint` flag. A pure module says where the band is at a time. The layer host passes that to `drawLine`, and the shared letter material paints the band as emissive light.

**Tech Stack:** TypeScript, React, three.js, vitest.

**Spec:** `Docs/superpowers/specs/2026-11-26-lyrics-glint-design.md`

## Global Constraints

- The glint is off by default, runs once, takes 0.9 s, and ends by the line's end.
- Strength is 0.5 at intensity 0 and 1 at intensity 1.
- Pure function of time: no clock, no random numbers. Preview and export match.
- Every click is one undo step (`runLyricsEdit`).
- Help strings are single-quoted: no apostrophes inside them.
- Commands run in `app/`. Each task ends with `npx tsc --noEmit && npx vite build` clean.

## Review Focus

- A line with glint that is shorter than its enter motion: no glint, no NaN, no throw.
- Editing the text of a glint line, then undo: the flag survives both.
- A saved file with `glint: "yes"` or `glint: 1`: loads as off.
- Two lines on screen in a crossover, one with glint: the other stays plain (the uniform is reset on every draw).
- A very wide one-row line and a tall four-row line: the band starts and ends fully off the letters.

---

### Task 1: The flag on a line

**Files:** Modify `src/model/lyrics.ts`, `src/project/load.ts`, `src/ui/panels/lyricsActions.ts`. Test `tests/lyricsModel.test.ts`, `tests/lyricsProject.test.ts`, `tests/lyricsActions.test.ts`.

**Interfaces:** Produces `LyricLine.glint?: true` (absent means off) and `toggleGlint(p: Project, id: string): Project`.

- [ ] **Step 1: Write failing tests**
  - model: `setLineText` keeps `glint`; `splitLine` leaves it on the first half only; `mergeLine` is on when either line was on, and absent when neither was; `retimeLine` keeps it.
  - project: a line saved with `glint: true` round trips; `glint: 'yes'`, `glint: 1` and `glint: false` load with no `glint` key.
  - actions: `toggleGlint` turns on, then off (key removed); an unknown id returns the same project object.
- [ ] **Step 2:** `npx vitest run tests/lyricsModel tests/lyricsProject tests/lyricsActions` fails for the missing behaviour.
- [ ] **Step 3: Implement.** `setLineText`, `splitLine` and `mergeLine` build new line objects today, so each must carry the flag.
- [ ] **Step 4:** the same command passes.
- [ ] **Step 5:** Commit `feat: a glint flag on a lyric line`.

### Task 2: The sweep

**Files:** Create `src/lyrics/glint.ts`, `tests/lyricsGlint.test.ts`. Modify `src/lyrics/motion.ts` (export the enter duration), `src/lyrics/layerHost.ts`, `src/lyrics/text3d.ts`, `tests/lyricsLayerHost.test.ts`.

**Interfaces:**
- Consumes `LyricLine.glint`.
- Produces `GLINT_SEC = 0.9`; `glintAt(line: LyricLine, t: number, m: MotionSettings, intensity: number): Glint | null` where `Glint = { pos: number; strength: number }`; `glintCentre(pos: number, w: number, h: number): number`; `GLINT_SLANT`, `GLINT_HALF`; `drawLine(rows, intensity, t, transform, sway, glint?: Glint | null)`.

- [ ] **Step 1: Write failing tests**
  - `glintAt` is null without the flag, before `line.start - leadIn + enterDuration`, and from 0.9 s after that.
  - With the default motion (Dissolve 0.5 s) and a line 10 to 14: `pos` is 0 at 10.5 and 0.5 at 10.95. With Instant it starts at 10.
  - A line 10 to 10.9 with the default motion: the sweep runs from 10.5 to 10.9 (`pos` 0.5 at 10.7). A line 10 to 10.3: always null.
  - `strength` is 0.5 at intensity 0, 1 at intensity 1, and stays in that range for -1, 2 and NaN.
  - `glintCentre`: for `(w, h)` of `(20, 1)` and `(4, 5)`, at `pos` 0 the band is wholly left of every point in the block, at `pos` 1 wholly right. A point is lit when `|x - y * GLINT_SLANT - centre| < GLINT_HALF`.
  - host: `drawLine` gets the glint for a flagged line and `null` for a plain one in the same crossover.
- [ ] **Step 2:** `npx vitest run tests/lyricsGlint tests/lyricsLayerHost` fails.
- [ ] **Step 3: Implement.** In `text3d.ts` add uniforms `uGlintPos` and `uGlintAmt` shared by the four materials (as `timeU` is), set on every `drawLine` (amount 0 when there is no glint). In the existing `emissivemap_fragment` replacement add, using block-local `vP`:

```glsl
if (uGlintAmt > 0.001) {
  float d = (vP.x - vP.y * SLANT - uGlintPos) / HALF;
  totalEmissiveRadiance += vec3(1.0, 0.97, 0.9) * max(0.0, 1.0 - d * d) * uGlintAmt * 2.5;
}
```

  `SLANT` and `HALF` are filled from the exported constants. 2.5 clears the bloom threshold of 1.0.
- [ ] **Step 4:** the same command passes.
- [ ] **Step 5:** Commit `feat: sweep a glint across flagged lines`.

### Task 3: The button, the star and the words about them

**Files:** Modify `src/ui/panels/LyricsPanel.tsx`, `src/ui/timeline/lyricsLane.ts`, `src/ui/timeline/LyricsTrack.tsx` (redraw is already keyed on `lines`), `src/help/content.ts`, `src/dev/LyricsMotion.tsx`, `Docs/manual-test-checklist.md`, the spec (Results). Test `tests/lyricsLane.test.ts`.

**Interfaces:** Consumes `toggleGlint`.

- [ ] **Step 1: Write the failing test:** `laneBlocks` gives text `'✦ Hi'` for a flagged line and `'Hi'` for a plain one.
- [ ] **Step 2:** `npx vitest run tests/lyricsLane` fails.
- [ ] **Step 3: Implement.** In `Row`, after Split and Merge: a `chip` labelled `✦ Glint` with `aria-pressed`, undo label `Changed glint`. Help (Lyrics tab) gets one sentence. The `#lyrics-motion` page gets a Glint checkbox that flags both sample lines. Checklist section "Lyrics glint": every look in both ratios, runs once, brighter with intensity, star on the timeline, export matches preview.
- [ ] **Step 4:** `npx vitest run --exclude "**/fontsWedges.test.ts"` passes; `tsc` and `vite build` clean.
- [ ] **Step 5:** Commit `feat: glint button per line, star on the timeline`.
