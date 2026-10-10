# Player Controls and Text Colour Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Three new transport buttons (Section start, Previous marker, Next marker) that seek while playing or paused, sharing one helper with the `[` and `]` keys; and a project-wide text colour that reaches every layout's text and the waveform's unplayed part, chosen in the Style tab like the accent.

**Architecture:** Pure target finding in a new `app/src/model/jumpTargets.ts` (section starts from section markers, else analysed sections on the bar grid, always the clip start, only inside the clip window; neighbour markers inside the clip window through `neighbourMarker`). A small pure UI helper `app/src/ui/preview/transportJump.ts` turns store state plus a transport-like object into a seek; `TransportBar.tsx` (buttons) and `MarkersLane.tsx` (keys) both call it. `Project.textColor` (`#RRGGBB`, default `#FFFFFF`) is validated by the loader like the accent, passed by `renderer/scene.ts` as `LayoutInput.textColor`, and used by the layouts through two helpers in `layouts/helpers.ts` (`textFill` for text, `waveColors` for the waveform). The Style tab gets a "Text colour" row. Spec: `Docs/superpowers/specs/2026-10-10-player-controls-and-text-colour-design.md`.

**Tech Stack:** Vite 5, React 19, TypeScript (strict, noUnusedLocals), zustand 5, vitest 2 (test environment is `node`).

## Global Constraints

- Work in `D:\ClaudeCoWork\MusicVideoTool 2\app`: run every `npm`/`npx` command from there. Windows + Git Bash.
- Source and test files are CRLF and ASCII only (match the file you edit; new source and test files CRLF). Use `\u` escapes for any non-ASCII JSX text. Verify with a python byte scan (`grep -P` does not work in this shell):
  `python -c "import pathlib;b=[str(p) for d in ('src','tests') for p in pathlib.Path(d).rglob('*') if p.is_file() and any(c>127 for c in p.read_bytes())];print(b or 'ASCII OK')"`
  and check new files are CRLF: `python -c "import sys;d=open(sys.argv[1],'rb').read();print(d.count(b'\n')==d.count(b'\r\n'))" <file>`.
- Type check with `npx tsc --noEmit`; never run `tsc -b`. The full suite `npx vitest run` (1096 tests before this plan) and `npm run build` must stay green after every task. Report the real test counts.
- Layout snapshots (`tests/__snapshots__/layouts.snapshot.test.ts.snap`) stay unchanged: with the default text colour every layout's output is bit-for-bit today's. Never run vitest with `-u`.
- No new dependencies. Node is v20.10: do not upgrade Vite, Vitest, TypeScript or the React plugin.
- Everything the picture shows stays a pure function of `(project, analysis, t)` so preview and export are identical (`scene.ts` is shared by `Preview.tsx` and `export/exportProject.ts`). No `Date.now()`, `Math.random()` or module state in `model/jumpTargets.ts`, `layouts/*`, `renderer/scene.ts`.
- Project files are untrusted input: old project files (no `textColor`) load unchanged with white text; `sanitizeProject` never throws; an invalid colour falls back to white.
- Reuse existing UI classes and tokens (`.btn`, `.btn.ghost`, `.swatches`, `.swatch`, `.group`, `.time`); no new colours in the app chrome.
- Never copy, commit or upload anything from `Docs/Sample Tracks/`. The untracked `Docs/Josh-Update-Ideas.md` is the user's own file: never add or commit it (always `git add` explicit paths, never `git add -A` or `git add .`).
- Commit messages end with the trailer line exactly: `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`. Implementers commit their own work and leave nothing staged (`git status` clean apart from `Docs/Josh-Update-Ideas.md`).
- Browser verification (Tasks 2 and 4) uses the Browser tools (`mcp__Claude_Browser__*`) at `http://127.0.0.1:5173/`. If the page is blank or the server is down: stop the process on port 5173, delete `app/node_modules/.vite`, run `npm run dev -- --host 127.0.0.1 --port 5173 --strictPort` in the background from `D:\ClaudeCoWork\MusicVideoTool 2\app` and wait about 10 s. Take a screenshot first to wake a hidden pane. Load audio by generating a synthetic WAV in page JS and setting it on the audio file input with `DataTransfer` + a bubbling `change` event (snippet below). For test setup and reads, page JS may import the app's own modules by URL (Vite serves the same module instance the app uses), for example `const { useStore } = await import('/src/state/store.ts')` and `const { transport } = await import('/src/audio/transport.ts')`. If that ever yields a second instance (state does not match the UI), add a temporary `window.__store = useStore` in `src/main.tsx` and remove it before committing. Remove every debugging hook before committing and check `git diff`. Do not run a real export that saves a file (that is a download; the manual checklist covers it).

Synthetic track snippet (60 s, 120 BPM, a click on every beat, a louder noisy second half so analysis finds two sections):
```js
const sr = 22050, secs = 60, bpm = 120, n = sr * secs, d = new Float32Array(n);
let seed = 7; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296) * 2 - 1;
for (let b = 0; b * 60 / bpm < secs; b++) { const i0 = Math.round(b * 60 / bpm * sr); for (let k = 0; k < 2500 && i0 + k < n; k++) d[i0 + k] += Math.sin(2 * Math.PI * 60 * k / sr) * Math.exp(-k / 500) * 0.8; }
for (let i = n / 2; i < n; i++) d[i] += rnd() * 0.12;
const buf = new ArrayBuffer(44 + n * 2), v = new DataView(buf), w = (o, s) => [...s].forEach((c, j) => v.setUint8(o + j, c.charCodeAt(0)));
w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
v.setUint32(24, sr, true); v.setUint32(28, sr * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true); w(36, 'data'); v.setUint32(40, n * 2, true);
for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i])) * 32767, true);
const file = new File([buf], 'synthetic.wav', { type: 'audio/wav' });
const input = [...document.querySelectorAll('input[type=file]')].find((x) => (x.accept || '').includes('audio')) ?? document.querySelector('input[type=file]');
const dt = new DataTransfer(); dt.items.add(file); input.files = dt.files; input.dispatchEvent(new Event('change', { bubbles: true }));
```
(Open the Audio tab first so its input is mounted. If the audio input is identified differently, find it with `document.querySelectorAll('input[type=file]')` and report what you used.)

## Decisions taken while reading the code

- The spec calls the layout input field `text`, but `LayoutInput.text` already holds the `TextFields`. The field is `LayoutInput.textColor?: string` (optional like `nudge` and `thickness`; omitted means `WHITE`, so `tests/fixtures.ts`, `src/dev/LayoutGallery.tsx` and the snapshots need no change).
- "If there are none" means the project has no section markers at all (anywhere in the track). Then the analysed sections are used, placed with `sectionsFromDetected` (the first at 0, later ones on the nearest bar line), so the targets match the SECTIONS lane and "Use detected sections". Only starts with `clip.start <= t < clip.end` count; the clip start always counts.
- The `[` and `]` keys move to the shared helper, so they now also ignore markers outside the clip window (today they jump to any marker). They still select the marker they land on; the buttons do not.
- Tooltip times are clip-relative and formatted with `formatTime`, matching the time readout beside the buttons.
- The dots style draws its unlit dots in the base colour (alpha 0.16), so those take the text colour too; that is the existing meaning of "base".

## File Structure

| File | Responsibility |
| --- | --- |
| `app/src/model/jumpTargets.ts` (create) | `SECTION_BACK_GRACE`, `ClipSpan`, `JumpSources`, `markersInClip`, `sectionStarts`, `sectionStartTarget`, `markerTarget` |
| `app/src/ui/preview/transportJump.ts` (create) | `JumpKind`, `JumpState`, `Jump`, `SeekTarget`, `jumpSources`, `jumpEnabled`, `jumpTarget`, `runJump` (shared by buttons and keys) |
| `app/src/ui/preview/TransportBar.tsx`, `app/src/ui/preview/preview.css` (modify) | Three buttons, immediate readout refresh, wrap |
| `app/src/ui/timeline/MarkersLane.tsx` (modify) | `[` and `]` use `runJump` |
| `app/src/model/types.ts` (modify) | `Project.textColor`, `defaultProject.textColor = '#FFFFFF'` |
| `app/src/project/load.ts` (modify) | Shared hex validation for `accent` and `textColor` |
| `app/src/state/history.ts` (modify) | Default label `textColor: 'Changed text colour'` |
| `app/src/layouts/types.ts`, `app/src/layouts/helpers.ts` (modify) | `LayoutInput.textColor`, `textFill`, `waveColors`, `T` uses `textFill` |
| `app/src/layouts/{captionBox,editorial,headline,letterbox,minimal,poster,specSheet,vinyl,waveformCard}.ts` (modify) | Waveform base from `waveColors(i)`; shapes keep `WHITE` |
| `app/src/renderer/scene.ts` (modify) | Passes `project.textColor` |
| `app/src/layouts/accents.ts`, `app/src/ui/panels/helpers.ts`, `app/src/ui/panels/StylePanel.tsx` (modify) | `textColorPresets`, `sameColor`, `withTextColor`, `TEXT_COLOUR_LABEL`, the "Text colour" row |
| Tests | `tests/jumpTargets.test.ts`, `tests/transportJump.test.ts`, `tests/textColour.test.ts` (create); `tests/projectLoad.test.ts`, `tests/history.test.ts`, `tests/layouts.test.ts`, `tests/reactionFrame.test.ts`, `tests/storeHistory.test.ts` (extend) |
| `Docs/superpowers/specs/2026-10-10-player-controls-and-text-colour-design.md`, `Docs/manual-test-checklist.md` (modify) | Deviations, checklist |

Task order and dependencies: 1 -> 2; 3 -> 4; all -> 5. Tasks 1 and 3 are independent.

---

### Task 1: Pure section and marker targets

**Files:**
- Create: `app/src/model/jumpTargets.ts`
- Test: `app/tests/jumpTargets.test.ts` (create)

**Interfaces:**
- Consumes (`model/markers.ts`): `MERGE_EPS` (0.001), `neighbourMarker(ms, t, dir)` (next = first marker with `m.t > t + MERGE_EPS`, previous = last with `m.t < t - MERGE_EPS`; expects sorted markers, which the loader and every edit helper guarantee), `sectionsFromDetected(sections, tempo, duration)` (first at 0, later ones at `nearestBar`, drops starts within 1 ms of the previous and at or after `duration`), `type Marker`. `Tempo` from `model/types.ts`. `analysis.sections` is `SectionGuess[]` (`{ start, label, confidence }`, raw starts) from `analysis/types.ts`.
- Produces (`model/jumpTargets.ts`):
```ts
export const SECTION_BACK_GRACE = 1;
export interface ClipSpan { start: number; end: number } // track seconds, end exclusive
export interface JumpSources {
  markers: readonly Marker[];
  sections: readonly { start: number; label: string }[];
  tempo: Tempo | null;
  duration: number;
  clip: ClipSpan;
}
export function markersInClip(ms: readonly Marker[], clip: ClipSpan): Marker[];
export function sectionStarts(s: JumpSources): number[];           // ascending, first is clip.start
export function sectionStartTarget(t: number, s: JumpSources): number;
export function markerTarget(t: number, ms: readonly Marker[], clip: ClipSpan, dir: -1 | 1): Marker | null;
```

Rules (exact):
- Inside the clip means `clip.start <= t < clip.end`. A range counts at its start (`m.t`), a point at its time, a section at its start.
- `sectionStarts`: if the project has at least one section marker, the raw list is their times; otherwise it is `sectionsFromDetected(s.sections, s.tempo, s.duration)` times. Result: `[clip.start]` followed by the raw times sorted ascending that are inside the clip and more than `MERGE_EPS` after the last kept start.
- `sectionStartTarget`: `k` = index of the last start `<= t + MERGE_EPS` (0 when none, so a playhead before the clip goes to the clip start); if `t - starts[k] < SECTION_BACK_GRACE` and `k > 0`, use `k - 1`; return `starts[k]`.
- `markerTarget` = `neighbourMarker(markersInClip(ms, clip), t, dir)`.

- [ ] **Step 1: Write the failing test** `app/tests/jumpTargets.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import type { Marker, PointAction } from '../src/model/markers';
import {
  SECTION_BACK_GRACE, markerTarget, markersInClip, sectionStarts, sectionStartTarget, type JumpSources,
} from '../src/model/jumpTargets';

const pt = (id: string, t: number, action: PointAction = 'flash'): Marker => ({ id, kind: 'point', t, action });
const rg = (id: string, t: number, end: number): Marker => ({ id, kind: 'range', t, end, state: 'drop' });
const sc = (id: string, t: number, label = 'Verse'): Marker => ({ id, kind: 'section', t, label });
const src = (over: Partial<JumpSources> = {}): JumpSources => ({ markers: [], sections: [], tempo: null, duration: 60, clip: { start: 0, end: 60 }, ...over });
const detected = [{ start: 0.4, label: 'intro' }, { start: 8.3, label: 'drop' }, { start: 15.9, label: 'outro' }];

describe('sectionStarts', () => {
  it('uses the section markers inside the clip plus the clip start', () => {
    expect(sectionStarts(src({ markers: [sc('a', 4), pt('p', 6), sc('b', 10), sc('c', 50)], clip: { start: 2, end: 30 } }))).toEqual([2, 4, 10]);
  });
  it('does not repeat a section marker at the clip start', () => {
    expect(sectionStarts(src({ markers: [sc('a', 2)], clip: { start: 2, end: 30 } }))).toEqual([2]);
  });
  it('falls back to the analysed sections, placed like the SECTIONS lane, when the project has no section markers', () => {
    expect(sectionStarts(src({ sections: detected, tempo: { bpm: 120, offset: 0 }, markers: [pt('p', 5)] }))).toEqual([0, 8, 16]);
    expect(sectionStarts(src({ sections: detected, tempo: null }))).toEqual([0, 8.3, 15.9]);
  });
  it('section markers win over analysed sections even when none is inside the clip', () => {
    expect(sectionStarts(src({ markers: [sc('a', 50)], sections: detected, clip: { start: 0, end: 30 } }))).toEqual([0]);
  });
  it('with no sections at all only the clip start counts', () => {
    expect(sectionStarts(src({ clip: { start: 12, end: 42 } }))).toEqual([12]);
  });
  it('drops starts before the clip and at or after the clip end', () => {
    expect(sectionStarts(src({ markers: [sc('z', 1), sc('b', 29.9), sc('a', 30)], clip: { start: 2, end: 30 } }))).toEqual([2, 29.9]);
  });
});

describe('sectionStartTarget', () => {
  const s = src({ markers: [sc('a', 10), sc('b', 20)] });
  it('jumps to the start of the current section', () => {
    expect(sectionStartTarget(15, s)).toBe(10);
    expect(sectionStartTarget(25, s)).toBe(20);
    expect(sectionStartTarget(5, s)).toBe(0);
  });
  it('within 1 s after a start goes to the previous start', () => {
    expect(SECTION_BACK_GRACE).toBe(1);
    expect(sectionStartTarget(10, s)).toBe(0);
    expect(sectionStartTarget(10.99, s)).toBe(0);
    expect(sectionStartTarget(11, s)).toBe(10);
    expect(sectionStartTarget(20.5, s)).toBe(10);
  });
  it('never goes before the clip start', () => {
    expect(sectionStartTarget(0.5, s)).toBe(0);
    const c = src({ markers: [sc('a', 3), sc('b', 20)], clip: { start: 8, end: 38 } });
    expect(sectionStartTarget(8.4, c)).toBe(8);
    expect(sectionStartTarget(2, c)).toBe(8); // playhead before the clip
    expect(sectionStartTarget(25, c)).toBe(20);
  });
  it('jumps to the clip start with no sections', () => {
    expect(sectionStartTarget(25, src({ clip: { start: 12, end: 42 } }))).toBe(12);
  });
  it('uses the analysed sections when there are no section markers', () => {
    const a = src({ sections: detected, markers: [pt('p', 3)] });
    expect(sectionStartTarget(12, a)).toBe(8.3);
    expect(sectionStartTarget(9, a)).toBe(0);
  });
});

describe('markersInClip and markerTarget', () => {
  const ms = [pt('a', 1), rg('r', 3, 8), sc('s', 7), pt('b', 12), pt('z', 40)];
  const clip = { start: 2, end: 30 };
  it('keeps markers whose start is inside the clip (a range counts at its start)', () => {
    expect(markersInClip(ms, clip).map((m) => m.id)).toEqual(['r', 's', 'b']);
    expect(markersInClip([rg('r0', 1, 5)], clip)).toEqual([]);
  });
  it('finds the next and previous marker of any kind inside the clip', () => {
    expect(markerTarget(3, ms, clip, 1)?.id).toBe('s');
    expect(markerTarget(3, ms, clip, -1)).toBeNull(); // 'a' is before the clip
    expect(markerTarget(10, ms, clip, -1)?.id).toBe('s');
    expect(markerTarget(12, ms, clip, 1)).toBeNull(); // 'z' is after the clip
    expect(markerTarget(20, ms, clip, -1)?.id).toBe('b');
    expect(markerTarget(2.5, ms, clip, 1)?.id).toBe('r');
  });
  it('uses the neighbour rule of the [ and ] keys (1 ms tolerance)', () => {
    expect(markerTarget(7.0005, ms, clip, -1)?.id).toBe('r');
    expect(markerTarget(6.9995, ms, clip, 1)?.id).toBe('b');
  });
  it('steps through markers at the same time in sorted order', () => {
    const ms2 = [pt('p', 5), sc('q', 5), pt('n', 9)];
    expect(markerTarget(2, ms2, clip, 1)?.id).toBe('p');
    expect(markerTarget(5, ms2, clip, 1)?.id).toBe('n');
    expect(markerTarget(9, ms2, clip, -1)?.id).toBe('q');
  });
  it('returns null with no markers in the clip', () => {
    expect(markerTarget(10, [pt('z', 40)], clip, 1)).toBeNull();
    expect(markerTarget(10, [], clip, -1)).toBeNull();
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (`npx vitest run tests/jumpTargets.test.ts`: module not found).
- [ ] **Step 3: Implement** `app/src/model/jumpTargets.ts` (CRLF):
```ts
import { MERGE_EPS, neighbourMarker, sectionsFromDetected, type Marker } from './markers';
import type { Tempo } from './types';

/** Within this many seconds after a section start, Section start goes to the previous start instead. */
export const SECTION_BACK_GRACE = 1;

/** The clip window in track seconds; `end` is exclusive. */
export interface ClipSpan { start: number; end: number }

export interface JumpSources {
  markers: readonly Marker[];
  /** The analysed sections (raw starts), used only when the project has no section markers. */
  sections: readonly { start: number; label: string }[];
  tempo: Tempo | null;
  /** Track length in seconds. */
  duration: number;
  clip: ClipSpan;
}

const inClip = (t: number, clip: ClipSpan) => t >= clip.start && t < clip.end;

/** Markers whose start (a range at its start) lies inside the clip window, in input order. */
export function markersInClip(ms: readonly Marker[], clip: ClipSpan): Marker[] {
  return ms.filter((m) => inClip(m.t, clip));
}

/** Section starts inside the clip, ascending; the clip start always comes first. */
export function sectionStarts(s: JumpSources): number[] {
  const own = s.markers.filter((m) => m.kind === 'section').map((m) => m.t);
  const raw = own.length > 0 ? own : sectionsFromDetected(s.sections, s.tempo, s.duration).map((d) => d.t);
  const out = [s.clip.start];
  for (const t of [...raw].sort((a, b) => a - b)) {
    if (inClip(t, s.clip) && t > out[out.length - 1] + MERGE_EPS) out.push(t);
  }
  return out;
}

/** The start of the section the playhead is in, or the previous one within SECTION_BACK_GRACE after a start. */
export function sectionStartTarget(t: number, s: JumpSources): number {
  const starts = sectionStarts(s);
  let k = 0;
  for (let i = 0; i < starts.length; i++) if (starts[i] <= t + MERGE_EPS) k = i;
  if (k > 0 && t - starts[k] < SECTION_BACK_GRACE) k -= 1;
  return starts[k];
}

/** The previous or next marker of any kind inside the clip window (the rule of the [ and ] keys). */
export function markerTarget(t: number, ms: readonly Marker[], clip: ClipSpan, dir: -1 | 1): Marker | null {
  return neighbourMarker(markersInClip(ms, clip), t, dir);
}
```
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, the ASCII scan and the CRLF check on both new files.**
- [ ] **Step 5: Commit** (`git add app/src/model/jumpTargets.ts app/tests/jumpTargets.test.ts`) with message `feat: section start and marker jump targets` and the trailer.

---

### Task 2: Transport buttons and the shared jump helper

**Files:**
- Create: `app/src/ui/preview/transportJump.ts`
- Modify: `app/src/ui/preview/TransportBar.tsx`, `app/src/ui/preview/preview.css`, `app/src/ui/timeline/MarkersLane.tsx`
- Test: `app/tests/transportJump.test.ts` (create)

**Interfaces:**
- Consumes: Task 1's `JumpSources`, `markersInClip`, `markerTarget`, `sectionStartTarget`; `clipWindow(project: { clip; tempo }, trackDuration)` from `model/clip.ts` (the same window `frameState` and `useTransportSync` use); `Transport.time()`, `Transport.seek(t)` (seeks and keeps playing when playing: it restarts the source at the new time), `Transport.isPlaying`; `useStore` state `project`, `analysis: AnalysisResult | null`, `audio: AudioState | null` (has `duration`), `exporting: boolean`; `formatTime(sec)` from `model/format.ts`.
- Produces (`ui/preview/transportJump.ts`, pure, no import of `audio/transport` so it loads in node tests):
```ts
export type JumpKind = 'section' | 'prev' | 'next';
export interface JumpState {
  project: Pick<Project, 'markers' | 'clip' | 'tempo'>;
  analysis: Pick<AnalysisResult, 'sections'> | null;
  audio: { duration: number } | null;
  exporting: boolean;
}
export interface Jump { t: number; marker: Marker | null }
export interface SeekTarget { time(): number; seek(t: number): void }
export function jumpSources(s: JumpState): JumpSources | null;      // null without audio
export function jumpEnabled(kind: JumpKind, s: JumpState): boolean;
export function jumpTarget(kind: JumpKind, s: JumpState, t: number): Jump | null;
export function runJump(kind: JumpKind, s: JumpState, tr: SeekTarget): Jump | null; // seeks tr when there is a target
```
- `useStore.getState()` satisfies `JumpState` structurally, and the real `transport` satisfies `SeekTarget`.

Rules: all three are disabled with no audio and while exporting; Previous/Next are also disabled when no marker lies inside the clip window. A click with no target in that direction does nothing. The buttons never change the marker selection; the keys select the marker they land on (as today).

- [ ] **Step 1: Write the failing test** `app/tests/transportJump.test.ts`
```ts
import { describe, it, expect } from 'vitest';
import type { AnalysisResult } from '../src/analysis/types';
import { clipWindow } from '../src/model/clip';
import type { Marker } from '../src/model/markers';
import { jumpEnabled, jumpSources, jumpTarget, runJump, type JumpKind, type JumpState } from '../src/ui/preview/transportJump';

const pt = (id: string, t: number): Marker => ({ id, kind: 'point', t, action: 'flash' });
const sc = (id: string, t: number): Marker => ({ id, kind: 'section', t, label: 'Verse' });
const st = (over: Partial<JumpState> = {}): JumpState => ({
  project: { markers: [sc('s', 10), pt('p', 14)], clip: { start: 0, length: 'full' }, tempo: null },
  analysis: null, audio: { duration: 60 }, exporting: false, ...over,
});
const fake = (t: number) => {
  const f = { now: t, seeks: [] as number[], time: () => f.now, seek: (x: number) => { f.seeks.push(x); f.now = x; } };
  return f;
};
const KINDS: JumpKind[] = ['section', 'prev', 'next'];

describe('transport jumps', () => {
  it('derives the sources from the clip window', () => {
    expect(jumpSources(st({ audio: null }))).toBeNull();
    expect(jumpSources(st())).toMatchObject({ duration: 60, clip: { start: 0, end: 60 }, sections: [] });
  });
  it('section start seeks the transport and reports no marker', () => {
    const f = fake(12);
    expect(runJump('section', st(), f)).toEqual({ t: 10, marker: null });
    expect(f.seeks).toEqual([10]);
    expect(runJump('section', st(), f)).toEqual({ t: 0, marker: null }); // pressed again within 1 s
  });
  it('previous and next seek to the neighbour marker and return it', () => {
    const f = fake(12);
    expect(runJump('next', st(), f)?.marker?.id).toBe('p');
    expect(f.seeks).toEqual([14]);
    expect(runJump('prev', st(), f)?.marker?.id).toBe('s');
    expect(f.seeks).toEqual([14, 10]);
  });
  it('does nothing when there is no marker in that direction', () => {
    const f = fake(20);
    expect(runJump('next', st(), f)).toBeNull();
    expect(f.seeks).toEqual([]);
  });
  it('everything is disabled with no audio and during an export', () => {
    for (const k of KINDS) {
      for (const s of [st({ audio: null }), st({ exporting: true })]) {
        expect(jumpEnabled(k, s)).toBe(false);
        const f = fake(12);
        expect(runJump(k, s, f)).toBeNull();
        expect(f.seeks).toEqual([]);
      }
    }
  });
  it('marker buttons are disabled with no marker inside the clip window', () => {
    const s = st({ project: { markers: [pt('late', 50)], clip: { start: 0, length: 30 }, tempo: null } });
    expect(jumpEnabled('prev', s)).toBe(false);
    expect(jumpEnabled('next', s)).toBe(false);
    expect(jumpEnabled('section', s)).toBe(true);
    expect(jumpTarget('section', s, 20)).toEqual({ t: 0, marker: null });
  });
  it('uses the bar-snapped clip window with a tempo', () => {
    const project = { markers: [] as Marker[], clip: { start: 7, length: 15 as const }, tempo: { bpm: 120, offset: 0 } };
    const w = clipWindow(project, 60);
    const s = st({ project: { ...project, markers: [pt('in', w.start + 3), pt('out', w.start + w.duration + 1)] } });
    expect(jumpTarget('section', s, w.start + 5)).toEqual({ t: w.start, marker: null });
    expect(jumpTarget('next', s, w.start + 3)).toBeNull();
    expect(jumpTarget('prev', s, w.start + 5)?.marker?.id).toBe('in');
  });
  it('uses the analysed sections when there are no section markers', () => {
    const analysis = { sections: [{ start: 0, label: 'intro', confidence: 1 }, { start: 20, label: 'drop', confidence: 1 }] } as Pick<AnalysisResult, 'sections'>;
    const s = st({ analysis, project: { markers: [pt('p', 14)], clip: { start: 0, length: 'full' }, tempo: null } });
    expect(jumpTarget('section', s, 25)?.t).toBe(20);
  });
});
```
- [ ] **Step 2: Run it, expect FAIL** (module not found).
- [ ] **Step 3: Implement.**
  `app/src/ui/preview/transportJump.ts` (CRLF):
```ts
import type { AnalysisResult } from '../../analysis/types';
import { clipWindow } from '../../model/clip';
import { markersInClip, markerTarget, sectionStartTarget, type JumpSources } from '../../model/jumpTargets';
import type { Marker } from '../../model/markers';
import type { Project } from '../../model/types';

export type JumpKind = 'section' | 'prev' | 'next';

/** The store fields a jump needs; useStore.getState() satisfies it. */
export interface JumpState {
  project: Pick<Project, 'markers' | 'clip' | 'tempo'>;
  analysis: Pick<AnalysisResult, 'sections'> | null;
  audio: { duration: number } | null;
  exporting: boolean;
}

export interface Jump { t: number; marker: Marker | null }

/** The transport as far as a jump uses it (the real transport satisfies it). */
export interface SeekTarget { time(): number; seek(t: number): void }

export function jumpSources(s: JumpState): JumpSources | null {
  if (!s.audio) return null;
  const w = clipWindow(s.project, s.audio.duration);
  return {
    markers: s.project.markers, sections: s.analysis?.sections ?? [], tempo: s.project.tempo,
    duration: s.audio.duration, clip: { start: w.start, end: w.start + w.duration },
  };
}

export function jumpEnabled(kind: JumpKind, s: JumpState): boolean {
  const src = s.exporting ? null : jumpSources(s);
  if (!src) return false;
  return kind === 'section' || markersInClip(src.markers, src.clip).length > 0;
}

export function jumpTarget(kind: JumpKind, s: JumpState, t: number): Jump | null {
  const src = jumpEnabled(kind, s) ? jumpSources(s) : null;
  if (!src) return null;
  if (kind === 'section') return { t: sectionStartTarget(t, src), marker: null };
  const m = markerTarget(t, src.markers, src.clip, kind === 'prev' ? -1 : 1);
  return m ? { t: m.t, marker: m } : null;
}

/** Seeks to the jump target (playing stays playing). Shared by the transport buttons and the [ and ] keys. */
export function runJump(kind: JumpKind, s: JumpState, tr: SeekTarget): Jump | null {
  const j = jumpTarget(kind, s, tr.time());
  if (j) tr.seek(j.t);
  return j;
}
```
  `app/src/ui/preview/TransportBar.tsx` (replace the whole file; keep CRLF):
```tsx
import { useEffect, useState } from 'react';
import './preview.css';
import { transport } from '../../audio/transport';
import { frameState } from '../../engine/frameState';
import { cropTightness } from '../../media/crop';
import { clipWindow } from '../../model/clip';
import { previewSize } from '../../model/ratio';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';
import { jumpEnabled, jumpTarget, runJump, type JumpKind, type JumpState } from './transportJump';

const JUMPS: JumpKind[] = ['section', 'prev', 'next'];
const JUMP_NAME: Record<JumpKind, string> = { section: 'Back to section start', prev: 'Previous marker', next: 'Next marker' };
const JUMP_TEXT: Record<JumpKind, string> = { section: 'Section start', prev: 'Previous marker', next: 'Next marker' };
const JUMP_NONE: Record<JumpKind, string> = { section: 'no section start', prev: 'no earlier marker in the clip', next: 'no later marker in the clip' };

export function TransportBar() {
  const audio = useStore((s) => s.audio);
  const exporting = useStore((s) => s.exporting);
  const markers = useStore((s) => s.project.markers);
  const clip = useStore((s) => s.project.clip);
  const tempo = useStore((s) => s.project.tempo);
  const analysis = useStore((s) => s.analysis);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState({ t: 0, cur: 0, total: 0 });
  const ratio = useStore((s) => s.ratio);
  const mediaId = useStore((s) => s.project.background.mediaId);
  const item = useStore((s) => s.media.find((m) => m.id === mediaId));

  /** Reads the transport into the readout (every 100 ms, and at once after a jump). Uses only getState and setters. */
  const refresh = () => {
    const { project, audio: a, ratio: r, analysis: an } = useStore.getState();
    setPlaying(transport.isPlaying);
    if (!a) return;
    const t = transport.time();
    const fs = frameState(t, project, r, a.duration, an);
    setNow({ t, cur: fs.clipT, total: fs.clipDur });
  };

  useEffect(() => {
    const id = setInterval(refresh, 100);
    return () => clearInterval(id);
  }, []);

  const size = previewSize(ratio);
  const tight = item ? cropTightness(item.width, item.height, size.width, size.height) < 0.4 : false;
  const js: JumpState = { project: { markers, clip, tempo }, analysis, audio, exporting };
  const clipStart = audio ? clipWindow({ clip, tempo }, audio.duration).start : 0;

  const jumpButton = (kind: JumpKind) => {
    const enabled = jumpEnabled(kind, js);
    const target = enabled ? jumpTarget(kind, js, now.t) : null;
    const title = !enabled ? JUMP_NAME[kind] : target ? `${JUMP_NAME[kind]} (${formatTime(target.t - clipStart)})` : `${JUMP_NAME[kind]}: ${JUMP_NONE[kind]}`;
    return (
      <button
        key={kind} className="btn ghost" aria-label={JUMP_NAME[kind]} title={title} disabled={!enabled}
        onClick={(e) => { runJump(kind, useStore.getState(), transport); refresh(); e.currentTarget.blur(); }}
      >{JUMP_TEXT[kind]}</button>
    );
  };

  return (
    <div className="transport-bar">
      <button className="btn" disabled={!audio || exporting} onClick={() => (transport.isPlaying ? transport.pause() : void transport.play())}>{playing ? 'Pause' : 'Play'}</button>
      {JUMPS.map(jumpButton)}
      {tight && <span className="warn">Tight crop: drag the preview to reposition</span>}
      <span className="time">{formatTime(now.cur)} / {formatTime(now.total)}</span>
    </div>
  );
}
```
  `app/src/ui/preview/preview.css`: in the existing `.transport-bar { ... }` rule add `flex-wrap: wrap;` after `gap: var(--space-3);` (nothing else changes).
  `app/src/ui/timeline/MarkersLane.tsx`:
  - In the `../../model/markers` import remove `neighbourMarker, ` (it becomes unused; `noUnusedLocals` fails the build otherwise).
  - Add `import { runJump } from '../preview/transportJump';` after the `../shortcuts` import.
  - Replace the prev/next branch of the key handler
```tsx
      else if (action === 'prev' || action === 'next') {
        const m = neighbourMarker(useStore.getState().project.markers, transport.time(), action === 'prev' ? -1 : 1);
        if (m) { transport.seek(m.t); setSelected(m.id); }
      }
```
  with
```tsx
      else if (action === 'prev' || action === 'next') {
        const j = runJump(action, useStore.getState(), transport); // the same helper as the transport buttons
        if (j?.marker) setSelected(j.marker.id);
      }
```
  (`transport` stays imported: the `drop` branch still uses `transport.time()`.)
- [ ] **Step 4: Run the test, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks. Browser check** (load the synthetic track, wait for analysis, set Clip length Full in the preview bar):
  1. Before loading audio (fresh reload) all three new buttons and Play are disabled; their accessible names are "Back to section start", "Previous marker", "Next marker" (`find` or `read_page`).
  2. Place markers: in the Markers lane pick Section and click near 10 s and 30 s, pick Flash and click near 14 s and 40 s (or set them from page JS: `useStore.getState().updateProject((p) => ({ ...p, markers: [...] }))` with sorted markers and ids `k901`.. so they do not clash). Paused, seek the transport to 33 s (`transport.seek(33)` from page JS). Click Section start: the readout shows 00:30 at once (read the `.time` text right after the click, before the next 100 ms tick), click again: 00:10 (within 1 s rule), again: 00:00. Hover titles name the target time.
  3. From 12 s click Next marker: 00:14; Next: 00:30; Previous: 00:14. The Markers inspector selection does not change on button clicks. Press `]` with the focus on the page body: the time moves and the inspector selects the marker (keys still select).
  4. Click Play, then Next marker while playing: the button still reads Pause, the time continues from the marker (read `.time` twice 0.5 s apart), audio keeps playing.
  5. Set Clip length 15 s and move the clip so 30 s and 40 s are outside it: Previous/Next skip them; with every marker outside the clip both are disabled and Section start goes to the clip start. Check `[`/`]` also ignore markers outside the clip.
  6. Set `useStore.setState({ exporting: true })` from page JS: all three disabled; set it back to false.
  7. Remove the markers again (Undo or page JS) and with no section markers confirm Section start lands on the analysed section start shown in the SECTIONS lane (the noisy second half starts near 30 s).
  Take a screenshot of the transport bar at the normal window width and at a narrow width (the buttons wrap, the readout stays readable). No debugging hooks left.
- [ ] **Step 5: Commit** (`git add app/src/ui/preview/transportJump.ts app/src/ui/preview/TransportBar.tsx app/src/ui/preview/preview.css app/src/ui/timeline/MarkersLane.tsx app/tests/transportJump.test.ts`) with message `feat: section start and previous/next marker transport buttons` and the trailer.

---

### Task 3: Project text colour through the loader, scene and layouts

**Files:**
- Modify: `app/src/model/types.ts`, `app/src/project/load.ts`, `app/src/state/history.ts`, `app/src/layouts/types.ts`, `app/src/layouts/helpers.ts`, `app/src/renderer/scene.ts`, `app/src/layouts/captionBox.ts`, `editorial.ts`, `headline.ts`, `letterbox.ts`, `minimal.ts`, `poster.ts`, `specSheet.ts`, `vinyl.ts`, `waveformCard.ts` (`plainCaption.ts` needs no change: it has no waveform and its text goes through `T`)
- Test: `app/tests/projectLoad.test.ts`, `app/tests/history.test.ts`, `app/tests/layouts.test.ts`, `app/tests/reactionFrame.test.ts` (extend)

**Interfaces:**
- Consumes: `get(raw, key)` own-property reader in `load.ts`; `serializeProject` / `loadProject` (a session draft stores the same serialized file and is restored through `loadProject`, so the round trip covers drafts); `T(i, text, x, y, size, o)` in `helpers.ts` (every layout text command is made by `T`); `waveformCmds(style, box, columns, progress, colors: { base; played }, thickness)`.
- Produces:
```ts
// model/types.ts
interface Project { ...; accent: string; textColor: string; ... }   // '#RRGGBB'
defaultProject.textColor === '#FFFFFF'
// layouts/types.ts
interface LayoutInput { ...; accent: string; textColor?: string; ... } // omitted means WHITE
// layouts/helpers.ts
export const textFill: (i: LayoutInput) => string;                              // i.textColor ?? WHITE
export const waveColors: (i: LayoutInput) => { base: string; played: string };  // { base: textFill(i), played: i.accent }
// state/history.ts TOP_LABELS
textColor: 'Changed text colour'
```

- [ ] **Step 1: Write the failing tests.**
  `app/tests/projectLoad.test.ts`, append at the end of the file:
```ts
describe('text colour', () => {
  const none = new Set<string>();
  it('defaults to white', () => expect(defaultProject.textColor).toBe('#FFFFFF'));
  it('keeps a valid six-digit hex colour', () => {
    expect(sanitizeProject({ textColor: '#1a2B3c' }, none).textColor).toBe('#1a2B3c');
  });
  it('falls back to white for invalid values and for old files without it', () => {
    for (const v of ['red', '#fff', '#12345g', '#1234567', ' #123456', 12, null, true, ['#123456'], { c: '#123456' }]) {
      expect(sanitizeProject({ textColor: v }, none).textColor).toBe('#FFFFFF');
    }
    expect(sanitizeProject({ accent: '#112233' }, none).textColor).toBe('#FFFFFF');
    expect(sanitizeProject({}, none).textColor).toBe('#FFFFFF');
  });
  it('the accent validation is unchanged', () => {
    expect(sanitizeProject({ accent: '#112233' }, none).accent).toBe('#112233');
    expect(sanitizeProject({ accent: '#123' }, none).accent).toBe(defaultProject.accent);
  });
  it('survives save and reopen (a session draft stores the same file)', () => {
    const r = roundTrip({ ...defaultProject, textColor: '#0A0A0A' });
    expect(r.ok && r.project.textColor).toBe('#0A0A0A');
  });
});
```
  `app/tests/history.test.ts`, inside `it('has default labels for common edits', ...)` add:
```ts
    expect(defaultLabel('textColor')).toBe('Changed text colour');
```
  `app/tests/layouts.test.ts`: change the imports `import type { LayoutDef } from '../src/layouts/types';` to `import type { LayoutDef, LayoutInput } from '../src/layouts/types';`, `import { shiftCmds } from '../src/layouts/helpers';` to `import { WHITE, shiftCmds } from '../src/layouts/helpers';` and `import type { Position, Ratio } from '../src/model/types';` to `import type { Position, Ratio, WaveformStyle } from '../src/model/types';`, then append:
```ts
describe('text colour', () => {
  const C = '#123456', ACC = '#00FF00';
  const has = (c: DrawCmd, col: string) => ('fill' in c && c.fill === col) || ('stroke' in c && c.stroke === col);
  for (const def of layouts) {
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      // progress 0: every waveform command is drawn in the base colour
      const inp = (over: Partial<LayoutInput> = {}, style: WaveformStyle = 'bars') =>
        makeInput({ position: def.defaultPosition, accent: ACC, waveform: { ...makeInput().waveform, style, progress: 0 }, ...over }, ratio);
      it(`${def.id} ${ratio} white text colour reproduces the default output exactly`, () => {
        expect(def.render(inp({ textColor: '#FFFFFF' }))).toEqual(def.render(inp()));
      });
      it(`${def.id} ${ratio} draws the text and the waveform base in the text colour, shapes keep theirs`, () => {
        const plain = def.render(inp());
        const colored = def.render(inp({ textColor: C }));
        const texts = colored.filter((c) => c.op === 'text');
        const waveCount = plain.length - def.render(inp({}, 'none')).length;
        expect(colored).toHaveLength(plain.length);
        expect(texts.length).toBeGreaterThan(0);
        for (const t of texts) expect(t.op === 'text' ? t.fill : null).toBe(C);
        if (def.id !== 'plain-caption') expect(waveCount).toBeGreaterThan(0);
        expect(colored.filter((c) => has(c, C))).toHaveLength(texts.length + waveCount);
        expect(colored.filter((c) => has(c, WHITE))).toHaveLength(plain.filter((c) => has(c, WHITE)).length - texts.length - waveCount);
      });
    }
  }
});
```
  `app/tests/reactionFrame.test.ts`, inside `describe('scene', ...)` add:
```ts
  it('passes the project text colour to the layout (text and waveform base)', () => {
    const p = { ...project, waveformStyle: 'bars' as const, textColor: '#123456' };
    const fs = { ...frameState(0, p, '9:16', 100), progress: 0 };
    const cols = new Float32Array(120).fill(0.3);
    const cmds = buildLayoutCommands(p, '9:16', 540, 960, fs, cols);
    const texts = cmds.filter((c) => c.op === 'text');
    expect(texts.length).toBeGreaterThan(0);
    expect(texts.every((c) => c.op === 'text' && c.fill === '#123456')).toBe(true);
    expect(cmds.some((c) => c.op === 'rect' && c.fill === '#123456')).toBe(true);
    const white = JSON.stringify(buildLayoutCommands({ ...p, textColor: defaultProject.textColor }, '9:16', 540, 960, fs, cols));
    expect(white).not.toContain('#123456');
  });
```
- [ ] **Step 2: Run them, expect FAIL** (`npx vitest run tests/projectLoad.test.ts tests/history.test.ts tests/layouts.test.ts tests/reactionFrame.test.ts`; type errors on `textColor` count as the failure).
- [ ] **Step 3: Implement.**
  `app/src/model/types.ts`: in `interface Project` after `accent: string;` add `textColor: string; // #RRGGBB: the layouts' text and the waveform's unplayed part`; in `defaultProject` after `accent: '#8C8CFF',` add `textColor: '#FFFFFF',`.
  `app/src/project/load.ts`: below the `bool` helper add
```ts
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const hexColor = (v: unknown, fallback: string): string => (typeof v === 'string' && HEX6.test(v) ? v : fallback);
```
  in `sanitizeProject` delete the line `const accent = get(raw, 'accent');` and replace
  `accent: typeof accent === 'string' && /^#[0-9a-fA-F]{6}$/.test(accent) ? accent : d.accent,` with
```ts
    accent: hexColor(get(raw, 'accent'), d.accent),
    textColor: hexColor(get(raw, 'textColor'), d.textColor),
```
  `app/src/state/history.ts`: in `TOP_LABELS` after `accent: 'Changed accent',` add `textColor: 'Changed text colour',`.
  `app/src/layouts/types.ts`: after `text: TextFields; typeface: Typeface; accent: string;` add a line `textColor?: string; // text and the waveform's unplayed part (default WHITE)`.
  `app/src/layouts/helpers.ts`: after `export const INK = '#0A0A0A';` add
```ts
/** The colour of the layout's text and the waveform's unplayed part (white when not given). */
export const textFill = (i: LayoutInput): string => i.textColor ?? WHITE;
/** Waveform colours: unplayed in the text colour, played in the accent. */
export const waveColors = (i: LayoutInput): { base: string; played: string } => ({ base: textFill(i), played: i.accent });
```
  and in `T` change `fill: o.fill ?? WHITE` to `fill: o.fill ?? textFill(i)`.
  `app/src/renderer/scene.ts`: change `text, typeface: getTypeface(project.typefaceId), accent: project.accent,` to `text, typeface: getTypeface(project.typefaceId), accent: project.accent, textColor: project.textColor,`.
  Every layout: replace the argument `{ base: WHITE, played: i.accent }` with `waveColors(i)` (one occurrence each in `captionBox`, `editorial`, `headline`, `letterbox`, `minimal`, `poster`, `specSheet`, `vinyl`, `waveformCard`) and add `waveColors` to the `./helpers` import. Keep every other `WHITE` (shapes: the Caption Box outline, the Editorial, Minimal and Spec Sheet rules, the Spec Sheet brackets, the Vinyl grooves) and every `INK` and `'#000000'` (boxes, card, record, Letterbox bars). `WHITE` becomes unused in four layouts; their import lines become exactly:
  - `headline.ts`: `import { T, contentBox, drawLines, fitTitle, nudgePx, positionY, shiftCmds, unit, waveColors } from './helpers';`
  - `letterbox.ts`: `import { T, contentBox, fitTitle, metaText, nudgePx, unit, waveColors } from './helpers';`
  - `poster.ts`: `import { T, contentBox, drawLines, fitTitle, metaText, nudgePx, positionY, shiftBlock, unit, waveColors } from './helpers';`
  - `waveformCard.ts`: `import { INK, T, contentBox, drawLines, fitTitle, metaText, nudgePx, positionY, shiftCmds, unit, waveColors } from './helpers';`
  and in the other five append `, waveColors` to the existing list (`captionBox`, `editorial`, `minimal`, `specSheet`, `vinyl` keep `WHITE`).
  Check with `git grep -n "base: WHITE" app/src` (no hits) and `git grep -n "textColor" app/src` (types, load, history, layouts/types, helpers, scene).
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite (the snapshot file must be unchanged: `git status` must not list `tests/__snapshots__`), `npm run build`, ASCII/CRLF checks.**
- [ ] **Step 5: Commit** (`git add` the 15 source files and 4 test files by path) with message `feat: project text colour for layout text and the waveform base` and the trailer.

---

### Task 4: Text colour row in the Style tab

**Files:**
- Modify: `app/src/layouts/accents.ts`, `app/src/ui/panels/helpers.ts`, `app/src/ui/panels/StylePanel.tsx`
- Test: `app/tests/textColour.test.ts` (create), `app/tests/storeHistory.test.ts` (extend)

**Interfaces:**
- Consumes: Task 3's `Project.textColor`; `updateProject(fn, opts?: { label?: string; key?: string; record?: boolean })` (an edit returning the same project records nothing; edits with the same change key within 500 ms merge into one undo step that keeps the first label); `accentPresets`, the `.swatches` / `.swatch` row of the Accent group.
- Produces:
```ts
// layouts/accents.ts
export const textColorPresets: readonly string[]; // ['#FFFFFF', '#F2EBDD', '#FFCF40', '#0A0A0A', '#1B2A4A']
// ui/panels/helpers.ts
export const TEXT_COLOUR_LABEL = 'Changed text colour';
export function sameColor(a: string, b: string): boolean;          // case-insensitive (the colour input reports lower case)
export function withTextColor(p: Project, color: string): Project; // same object when the colour is the same
```

- [ ] **Step 1: Write the failing tests.**
  `app/tests/textColour.test.ts` (create, CRLF):
```ts
import { describe, it, expect } from 'vitest';
import { textColorPresets } from '../src/layouts/accents';
import { defaultProject } from '../src/model/types';
import { TEXT_COLOUR_LABEL, sameColor, withTextColor } from '../src/ui/panels/helpers';

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((k) => parseInt(hex.slice(k, k + 2), 16) / 255);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

describe('text colour presets and helpers', () => {
  it('presets are valid hex colours, start with the default white and include dark colours for light footage', () => {
    for (const c of textColorPresets) expect(c).toMatch(/^#[0-9A-F]{6}$/);
    expect(textColorPresets[0]).toBe(defaultProject.textColor);
    expect(new Set(textColorPresets).size).toBe(textColorPresets.length);
    expect(textColorPresets.filter((c) => luminance(c) < 0.2).length).toBeGreaterThanOrEqual(2);
  });
  it('sameColor ignores case', () => {
    expect(sameColor('#ffffff', '#FFFFFF')).toBe(true);
    expect(sameColor('#0a0a0a', '#0A0A0B')).toBe(false);
  });
  it('withTextColor returns the same project for the same colour and a new one otherwise', () => {
    expect(withTextColor(defaultProject, '#ffffff')).toBe(defaultProject);
    const p = withTextColor(defaultProject, '#0a0a0a');
    expect(p.textColor).toBe('#0a0a0a');
    expect({ ...p, textColor: defaultProject.textColor }).toEqual(defaultProject);
  });
  it('labels the edit', () => expect(TEXT_COLOUR_LABEL).toBe('Changed text colour'));
});
```
  `app/tests/storeHistory.test.ts`: add `import { TEXT_COLOUR_LABEL, withTextColor } from '../src/ui/panels/helpers';` after the `markerLane` import, and append:
```ts
describe('text colour edits', () => {
  it('a colour picker drag is one undo step labelled Changed text colour', () => {
    for (const c of ['#101010', '#202020', '#303030']) {
      st().updateProject((p) => withTextColor(p, c), { label: TEXT_COLOUR_LABEL });
      now += 100;
    }
    expect(st().history.past).toHaveLength(1);
    expect(st().history.past[0].label).toBe('Changed text colour');
    st().undo();
    expect(st().project.textColor).toBe('#FFFFFF');
    st().redo();
    expect(st().project.textColor).toBe('#303030');
  });
  it('picking the current colour records nothing', () => {
    st().updateProject((p) => withTextColor(p, '#ffffff'), { label: TEXT_COLOUR_LABEL });
    expect(st().history.past).toHaveLength(0);
  });
});
```
- [ ] **Step 2: Run them, expect FAIL.**
- [ ] **Step 3: Implement.**
  `app/src/layouts/accents.ts` append:
```ts
// Text colour presets: white and cream for dark footage, gold, and ink and navy for light footage
export const textColorPresets: readonly string[] = ['#FFFFFF', '#F2EBDD', '#FFCF40', '#0A0A0A', '#1B2A4A'];
```
  `app/src/ui/panels/helpers.ts` append:
```ts
export const TEXT_COLOUR_LABEL = 'Changed text colour';

/** Hex colours compared without case (the colour input reports lower case). */
export function sameColor(a: string, b: string): boolean {
  return a.toLowerCase() === b.toLowerCase();
}

/** The project with this text colour; the same object when it is already that colour (so nothing is recorded). */
export function withTextColor(p: Project, color: string): Project {
  return sameColor(p.textColor, color) ? p : { ...p, textColor: color };
}
```
  `app/src/ui/panels/StylePanel.tsx`: change `import { accentPresets } from '../../layouts/accents';` to `import { accentPresets, textColorPresets } from '../../layouts/accents';` and `import { isOverridden } from './helpers';` to `import { TEXT_COLOUR_LABEL, isOverridden, sameColor, withTextColor } from './helpers';`; after `const d = resolveDials(project, ratio);` add
```tsx
  const setTextColor = (c: string) => update((p) => withTextColor(p, c), { label: TEXT_COLOUR_LABEL });
```
  and directly after the Accent group (`</div>` closing `<div className="group">` with `<h4>Accent</h4>`) insert:
```tsx
      <div className="group">
        <h4>Text colour</h4>
        <div className="swatches">
          {textColorPresets.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Text colour ${c}`} aria-pressed={sameColor(project.textColor, c)} onClick={() => setTextColor(c)} />)}
          <input type="color" aria-label="Custom text colour" value={project.textColor} onChange={(e) => setTextColor(e.target.value)} />
        </div>
      </div>
```
- [ ] **Step 4: Run the tests, `npx tsc --noEmit`, the full suite, `npm run build`, ASCII/CRLF checks. Browser check** (synthetic track loaded, a background image is optional; Style tab):
  1. The "Text colour" row sits under Accent with five swatches and a colour input; white is pressed by default.
  2. Layout Spec Sheet: pick the ink swatch `#0A0A0A`. In the preview canvas read pixels with `getImageData` inside a title glyph (find a pixel row through the title) and inside an unplayed waveform dot: both near `#0A0A0A` (allow antialiasing; look for the darkest pixels in the title box); the bracket corners and the hairline rule stay white; played dots stay in the accent. Screenshot.
  3. Layout Caption Box: the text and unplayed waveform are ink, the box fill stays dark and its outline stays white. Layout Letterbox: the bars stay black, the bar text and waveform follow the colour. Screenshot each. Try the custom picker (set the input's value from page JS and dispatch `input`/`change`, or click it and pick): the swatch highlight clears and the preview follows.
  4. Undo (header button or Ctrl+Z with the focus outside text fields): the text returns to white in one step; the Undo tooltip read before undoing says "Undo: Changed text colour".
  5. Export frame check (no file is written): with the ink colour on Spec Sheet, in page JS import `/src/state/store.ts`, `/src/engine/frameState.ts`, `/src/renderer/scene.ts` and `/src/renderer/renderFrame.ts`; build an `OffscreenCanvas` at the export size for the ratio (`canvasSize` from `/src/model/ratio.ts`), call `renderFrame(ctx, w, h, fs, [], buildLayoutCommands(project, ratio, w, h, fs, columns))` with `fs = frameState(t, project, ratio, audio.duration, analysis)` and `columns = new Float32Array(120).fill(0.5)`, then confirm that the title pixels are the ink colour and that the commands' text fills equal `project.textColor` (this is the exact path `exportProject` uses). Report the sampled values.
  6. Switch back to white and confirm the preview looks exactly as before the change (compare a screenshot with step 1).
  No debugging hooks left.
- [ ] **Step 5: Commit** (`git add app/src/layouts/accents.ts app/src/ui/panels/helpers.ts app/src/ui/panels/StylePanel.tsx app/tests/textColour.test.ts app/tests/storeHistory.test.ts`) with message `feat: text colour row in the Style tab` and the trailer.

---

### Task 5: Docs, checklist and final verification

**Files:**
- Modify: `Docs/superpowers/specs/2026-10-10-player-controls-and-text-colour-design.md` (LF, ASCII), `Docs/manual-test-checklist.md` (CRLF; keep its line endings)

- [ ] **Step 1: Add a "Deviations and decisions" section to the spec** (ASCII only, keep its line endings): the layout field is `LayoutInput.textColor` (optional, default `WHITE`) because `LayoutInput.text` already holds the text fields; analysed sections are used only when the project has no section markers at all, and they are placed with `sectionsFromDetected` (bar grid) so the targets match the SECTIONS lane; the `[` and `]` keys now share `runJump` and therefore ignore markers outside the clip window (they still select the marker; the buttons do not); Previous/Next with no marker in that direction do nothing (enabled while any marker is inside the clip); tooltip times are clip-relative like the readout; the dots style's unlit dots take the text colour (they are the waveform base); colour comparisons ignore case; anything else the implementers changed (from the Task 2 to 4 reports). Follow-ups: per-layout colour defaults, separate title and small caps colours, keyboard shortcuts for Section start.
- [ ] **Step 2: Add a "Player controls and text colour" section to the manual checklist** (Chrome or Edge, a real track): with section markers, without (detected sections) and with none at all, press Section start paused and playing, twice quickly (goes one further back), at the clip start; Previous/Next marker over points, ranges (land at the start) and sections, with markers outside a 15 s clip (skipped) and none inside (disabled); the readout updates at once; audio keeps playing; `[`/`]` still jump and select; all disabled during an export. Text colour: pick each preset and a custom colour on at least three layouts (Spec Sheet, Caption Box, Letterbox) and judge readability; shapes, boxes and bars keep their colours; export a 15 s clip and compare a frame with the preview; save, reopen: the colour is kept; open an old project: white text; undo/redo of a colour change.
- [ ] **Step 3: Final verification.** Run `npx tsc --noEmit`, `npx vitest run`, `npm run build`, the ASCII scan and the CRLF checks on every new source and test file; report the real counts (1096 before this plan plus the new tests). Confirm `git status` shows no change under `app/tests/__snapshots__`. In the browser repeat a short smoke test of Task 2 step 2 and Task 4 step 2 on the final code. Commit only the two docs (`git add` both paths) with message `docs: player controls and text colour deviations and manual checklist` and the trailer.

---

## Self-review

**Spec coverage.**
- Section start (current section, previous within 1 s, section markers first, else analysed sections, clip start always, only inside the clip, clip start with no sections): Task 1 rules and tests; buttons in Task 2.
- Previous/Next marker of any kind (range at its start), inside the clip window, the `neighbourMarker` rule, disabled with no markers in the clip, no selection change: Task 1 (`markerTarget`) and Task 2 (`jumpEnabled`, buttons do not select; keys do).
- Works playing and paused (transport.seek keeps playing), readout at once (`refresh()` after the jump), disabled with no audio and during an export, one helper for buttons and keys: Task 2 (`runJump` used by `TransportBar` and `MarkersLane`).
- Accessible names "Back to section start", "Previous marker", "Next marker", tooltips with the target time, existing button classes, no new shortcuts: Task 2.
- `Project.textColor` default `#FFFFFF`, saved, old files white, loader validation shared with the accent: Task 3 (load tests incl. round trip; drafts reuse the same file).
- Layouts use the colour for text and the waveform base, shapes unchanged, preview and export identical, snapshots unchanged with the default: Task 3 (per-layout tests, scene test; `scene.ts` is shared by preview and export).
- Style tab row with swatches (dark ones included) and a custom picker, `updateProject` with "Changed text colour", one undo step: Task 4 (store history test).
- Testing list (targets, loader, layout colour and default identity, waveform base) and browser checks (buttons paused/playing, three layouts, an export frame), manual checklist: Tasks 1 to 5.

**Placeholder scan.** Every code step has the code. Task 3's per-layout edits name the exact argument to replace and give the four import lines that change shape; the other five only append `waveColors`. Task 2 gives the whole `TransportBar.tsx` and the exact `MarkersLane.tsx` lines.

**Type consistency.** `JumpSources`, `ClipSpan`, `markersInClip`, `markerTarget`, `sectionStartTarget` (Task 1) are what `transportJump.ts` imports (Task 2). `JumpState` accepts `useStore.getState()` (its `project: Project`, `analysis: AnalysisResult | null`, `audio: AudioState | null`, `exporting: boolean`) and the tests' literals; `SeekTarget` matches `Transport.time()`/`seek()`. `runJump(kind, state, transport)` is called with `'prev' | 'next'` from `markerShortcut` in `MarkersLane`. `Project.textColor: string` (Task 3) is read by `scene.ts` into `LayoutInput.textColor?: string`, consumed by `textFill`/`waveColors`, and written by `withTextColor` (Task 4). `TEXT_COLOUR_LABEL` equals the `TOP_LABELS` default added in Task 3.
