# Phase 1 (Foundation) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build the Phase 1 beat-reactive music video tool: load a mix, pick layout/background/waveform/typeface/accent, preview in 9:16 and 16:9 with a scrubbable timeline, and export 15s/30s/60s/full-song MP4s.

**Architecture:** A static, browser-only Vite + React + TypeScript app. A pure engine computes dial values from time and project data; layouts are pure functions that return draw commands; a Canvas 2D renderer executes them. Preview and export call the same engine and renderer, so frames match. Export runs frame by frame through WebCodecs into an MP4 muxer.

**Tech Stack:** Vite, TypeScript, React, zustand, vitest, mp4-muxer, @fontsource packages (bundled fonts), WebCodecs, Web Audio, File System Access API.

Spec: `Docs/superpowers/specs/2026-10-04-phase-1-foundation-design.md`. Read it and `Docs/Design/NASA Punk × Braun — Style Guide.md` before starting.

## Global Constraints

- App lives in `app/`; `Docs/` is not modified except where a task says so.
- No network requests at runtime: no Google Fonts, no CDN, no analytics. All fonts are bundled through `@fontsource/*` npm packages.
- Relative asset paths only (`base: './'` in Vite); no absolute file paths; no server-side state.
- Supported browser: Chromium on Windows. Unsupported browsers get a clear message before any work starts.
- App UI follows NASA Punk × Braun: sharp corners (2px components, 2–4px cards, pills/chips 40px only), max font weight 700, 14px minimum for readable or interactive text, 16px body, 11px captions only for non-essential metadata, no italics, text labels only (no icons in nav or buttons), no gradients/glows/text shadows, explicit solid button backgrounds, only kit color tokens plus the documented data-viz tokens.
- All app colors, sizes, spacing and radii come from CSS variables in `app/src/tokens/`. No hard-coded colors in app components. (Video layouts are exempt: they have their own color rules.)
- Video layouts are isolated from the app theme and never read app CSS variables.
- Export: MP4, H.264 + AAC, 1080×1920 (9:16) and 1920×1080 (16:9), 30 fps default, 60 fps optional, no watermark. Audio is the final mix trimmed to the clip, optional short fade-out.
- Preview and export must show identical frames: both call `frameState()` and `renderFrame()`.
- Nothing the user loads is uploaded or stored server-side. Media is read in place.
- Tests: vitest. Pure modules are test-first. Run `npx vitest run` and `npx tsc --noEmit` from `app/` before each commit.
- Commit messages end with the trailer line `Co-Authored-By: Claude Sonnet 5.5 <noreply@anthropic.com>`.
- `.superpowers/`, `node_modules/` and `dist/` are git-ignored (already in `.gitignore`).

## File Structure

```
app/
  index.html
  spike.html                         render-time spike page (Task 3)
  package.json, tsconfig.json, vite.config.ts
  src/
    main.tsx, App.tsx
    tokens/tokens.css                kit tokens + data-viz tokens
    tokens/fonts.ts                  imports bundled UI + video fonts
    support/browserCheck.ts          unsupported-browser gate
    model/types.ts                   Project and related types, defaultProject
    model/ratio.ts                   canvas sizes per ratio
    model/clip.ts                    clip duration, available lengths, snapping
    model/format.ts                  formatTime, buildFileName
    model/resolve.ts                 per-ratio dial/focus resolution
    audio/peaks.ts                   computePeaks, clipPeaks
    audio/decode.ts                  decode file -> AudioBuffer + peaks
    audio/resample.ts                resample a slice to 48 kHz for export
    audio/transport.ts               PlaybackClock + Transport (Web Audio)
    media/mediaTypes.ts              MediaItem
    media/crop.ts                    coverRect, cropTightness
    media/loop.ts                    loopLayers (crossfade math)
    media/import.ts                  file/folder import, thumbnails
    media/sources.ts                 image + video drawable sources
    engine/frameState.ts             frameState(t, project, ratio, trackDuration)
    renderer/commands.ts             DrawCmd type + executeCommands
    renderer/renderFrame.ts          background -> darken -> layout
    renderer/waveform.ts             6 waveform styles -> DrawCmd[]
    layouts/types.ts, helpers.ts, typefaces.ts, registry.ts
    layouts/{specSheet,minimal,plainCaption,headline,poster,editorial,vinyl,captionBox,letterbox,waveformCard}.ts
    export/encode.ts                 encodeClip (WebCodecs + muxer)
    export/exportProject.ts          orchestrates export per ratio
    state/store.ts                   zustand store
    ui/                              Header, Tabs, panels, Preview, Transport, Timeline, controls
    ui/controls/                     RailSlider, SegBar, RotaryDial, sliderMath, ControlsGallery
    ui/timeline/                     viewport math + Timeline + Minimap
  tests/                             vitest specs mirroring src/
```

---

### Task 1: Scaffold, tokens, local fonts, browser gate

**Files:**
- Create: `app/package.json`, `app/tsconfig.json`, `app/vite.config.ts`, `app/index.html`, `app/src/main.tsx`, `app/src/App.tsx`
- Create: `app/src/tokens/tokens.css`, `app/src/tokens/fonts.ts`, `app/src/support/browserCheck.ts`
- Create: `Docs/Design/data-viz-tokens.md`
- Test: `app/tests/browserCheck.test.ts`

**Interfaces:**
- Produces: `checkBrowserSupport(env: unknown): { ok: true } | { ok: false; missing: string[] }`; CSS variables from the kit plus `--viz-*` tokens.

- [ ] **Step 1: Create the project and install dependencies**

Node on the target machine is v20.10, so Vite, Vitest and the React plugin are pinned to versions that support it (newer majors need Node 20.19+ or 22.12+).

Run from the repo root:
```bash
mkdir -p app && cd app
npm init -y
npm install react react-dom zustand mp4-muxer @fontsource/barlow @fontsource/barlow-condensed @fontsource/share-tech-mono @fontsource/space-grotesk @fontsource/oswald @fontsource/playfair-display @fontsource/jetbrains-mono @fontsource/inter @fontsource/montserrat
npm install -D vite@^5 @vitejs/plugin-react@^4 typescript@^5 vitest@^2 @types/react @types/react-dom @types/wicg-file-system-access
```

- [ ] **Step 2: Write config files**

`app/package.json` — replace the `scripts` block (keep the installed dependency versions) with:
```json
"type": "module",
"scripts": {
  "dev": "vite",
  "build": "tsc --noEmit && vite build",
  "preview": "vite preview",
  "test": "vitest run",
  "typecheck": "tsc --noEmit"
}
```

`app/vite.config.ts`:
```ts
import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

export default defineConfig({
  base: './',
  plugins: [react()],
  build: {
    rollupOptions: { input: { main: 'index.html', spike: 'spike.html' } },
  },
  test: { environment: 'node', include: ['tests/**/*.test.ts'] },
});
```

`app/tsconfig.json`:
```json
{
  "compilerOptions": {
    "target": "ES2022",
    "lib": ["ES2022", "DOM", "DOM.Iterable"],
    "module": "ESNext",
    "moduleResolution": "bundler",
    "jsx": "react-jsx",
    "strict": true,
    "noUnusedLocals": true,
    "noUnusedParameters": true,
    "skipLibCheck": true,
    "isolatedModules": true,
    "types": ["vite/client", "wicg-file-system-access"]
  },
  "include": ["src", "tests", "vite.config.ts"]
}
```

`app/index.html`:
```html
<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1.0" />
    <title>Reel Maker</title>
  </head>
  <body>
    <div id="root"></div>
    <script type="module" src="/src/main.tsx"></script>
  </body>
</html>
```

- [ ] **Step 3: Write the failing test for the browser check**

`app/tests/browserCheck.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { checkBrowserSupport } from '../src/support/browserCheck';

describe('checkBrowserSupport', () => {
  it('passes when every required API exists', () => {
    const env = { VideoEncoder: class {}, AudioEncoder: class {}, OffscreenCanvas: class {}, showDirectoryPicker: () => {}, AudioContext: class {} };
    expect(checkBrowserSupport(env)).toEqual({ ok: true });
  });
  it('lists every missing API', () => {
    const r = checkBrowserSupport({ OffscreenCanvas: class {}, AudioContext: class {} });
    expect(r).toEqual({ ok: false, missing: ['VideoEncoder', 'AudioEncoder', 'showDirectoryPicker'] });
  });
});
```

- [ ] **Step 4: Run it and confirm it fails**

Run: `cd app && npx vitest run tests/browserCheck.test.ts`
Expected: FAIL (cannot resolve `../src/support/browserCheck`).

- [ ] **Step 5: Implement the check**

`app/src/support/browserCheck.ts`:
```ts
const REQUIRED = ['VideoEncoder', 'AudioEncoder', 'OffscreenCanvas', 'showDirectoryPicker', 'AudioContext'] as const;

export function checkBrowserSupport(env: unknown): { ok: true } | { ok: false; missing: string[] } {
  const e = env as Record<string, unknown>;
  const missing = REQUIRED.filter((k) => typeof e[k] === 'undefined');
  return missing.length === 0 ? { ok: true } : { ok: false, missing: [...missing] };
}
```

- [ ] **Step 6: Run the test and confirm it passes**

Run: `npx vitest run tests/browserCheck.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 7: Write the tokens**

`app/src/tokens/tokens.css` — copy the `:root` token block from `Docs/Design/nasa-punk-braun-ui-kit.html` lines 21–99 verbatim (colors, surfaces, fonts, sizes, weights, spacing, radii, borders, shadows, transitions), then append the data-viz tokens:
```css
:root {
  /* data-viz tokens (documented in Docs/Design/data-viz-tokens.md) */
  --viz-playhead:      var(--color-red);
  --viz-clip-fill:     rgba(0, 79, 226, 0.12);
  --viz-clip-edge:     var(--color-blue);
  --viz-wave:          var(--color-black);
  --viz-wave-dim:      var(--color-grey-200);
  --viz-grid-beat:     var(--color-grey-100);
  --viz-grid-bar:      var(--color-grey-200);
  --viz-lane-kick:     var(--color-red);
  --viz-lane-snare:    var(--color-blue);
  --viz-lane-hat:      var(--color-grey-400);
  --viz-section-intro: var(--color-grey-100);
  --viz-section-build: var(--color-grey-200);
  --viz-section-drop:  var(--color-gold);
  --viz-marker-section: var(--color-black);
  --viz-marker-point:  var(--color-red);
  --viz-marker-range:  var(--color-blue);
  --viz-stem-drums:    var(--color-red);
  --viz-stem-bass:     var(--color-blue);
  --viz-stem-vocals:   var(--color-gold);
  --viz-stem-other:    #6B4FD8; /* new hue: violet */
  --viz-stem-extra:    #0E8F8F; /* new hue: teal */
}

*, *::before, *::after { box-sizing: border-box; }
html, body, #root { height: 100%; margin: 0; }
body { background: var(--surface-page); color: var(--color-black); font-family: var(--font-body); font-size: var(--text-body); }
```

`Docs/Design/data-viz-tokens.md`:
```markdown
# Data-visualization tokens

Extra tokens for the timeline, markers and lanes, layered on the NASA Punk × Braun kit. Most map to existing kit colors; only two new hues exist.

| Token | Value | Use |
| --- | --- | --- |
| --viz-playhead | Red | Playhead line |
| --viz-clip-fill / --viz-clip-edge | Blue 12% / Blue | Clip window |
| --viz-wave / --viz-wave-dim | Black / Grey 200 | Mix waveform, outside-clip waveform |
| --viz-grid-beat / --viz-grid-bar | Grey 100 / Grey 200 | Beat and bar lines |
| --viz-lane-kick / snare / hat | Red / Blue / Grey 400 | Drum hit lanes |
| --viz-section-intro / build / drop | Grey 100 / Grey 200 / Gold | Section bands |
| --viz-marker-section / point / range | Black / Red / Blue | Marker flags |
| --viz-stem-drums / bass / vocals | Red / Blue / Gold | Stem lanes |
| --viz-stem-other | #6B4FD8 (new) | Fourth stem lane |
| --viz-stem-extra | #0E8F8F (new) | Spare |

Status green for "Nominal" is the kit's `--color-success` (#1A8A3A). Labels on the timeline stay at 14px minimum.
```

- [ ] **Step 8: Bundle fonts and write the app entry**

`app/src/tokens/fonts.ts`:
```ts
// UI fonts (style guide)
import '@fontsource/barlow/400.css';
import '@fontsource/barlow/600.css';
import '@fontsource/barlow/700.css';
import '@fontsource/barlow-condensed/700.css';
import '@fontsource/share-tech-mono/400.css';
// Video typeface stand-ins (swap for final fonts later)
import '@fontsource/space-grotesk/400.css';
import '@fontsource/space-grotesk/700.css';
import '@fontsource/oswald/400.css';
import '@fontsource/oswald/700.css';
import '@fontsource/playfair-display/400.css';
import '@fontsource/playfair-display/700.css';
import '@fontsource/jetbrains-mono/400.css';
import '@fontsource/jetbrains-mono/700.css';
import '@fontsource/inter/400.css';
import '@fontsource/inter/700.css';
import '@fontsource/montserrat/400.css';
import '@fontsource/montserrat/800.css';
```

`app/src/main.tsx`:
```tsx
import { createRoot } from 'react-dom/client';
import './tokens/tokens.css';
import './tokens/fonts';
import { checkBrowserSupport } from './support/browserCheck';
import { App } from './App';

const root = createRoot(document.getElementById('root')!);
const support = checkBrowserSupport(window);
if (support.ok) {
  root.render(<App />);
} else {
  root.render(
    <div style={{ padding: 'var(--space-8)', maxWidth: 640 }}>
      <h1 style={{ fontFamily: 'var(--font-display)', textTransform: 'uppercase' }}>Unsupported browser</h1>
      <p>This tool needs a Chromium-based browser (Chrome or Edge) on Windows. Missing: {support.missing.join(', ')}.</p>
    </div>,
  );
}
```

`app/src/App.tsx`:
```tsx
export function App() {
  return <div style={{ padding: 'var(--space-6)' }}>Reel Maker</div>;
}
```

- [ ] **Step 9: Verify and commit**

Run: `npx tsc --noEmit && npx vitest run && npx vite build` (from `app/`)
Expected: all pass; build output in `app/dist/` with relative `./assets/` paths and `.woff2` font files inside `dist/assets` (confirms fonts are bundled).

```bash
cd .. && git add app Docs/Design/data-viz-tokens.md && git commit -m "feat: scaffold app with tokens, bundled fonts and browser gate"
```

---

### Task 2: Project model and pure helpers

**Files:**
- Create: `app/src/model/types.ts`, `ratio.ts`, `clip.ts`, `format.ts`, `resolve.ts`
- Test: `app/tests/model.test.ts`

**Interfaces:**
- Produces:
  - Types `Ratio = '9:16' | '16:9'`, `Position`, `ClipLength = 15 | 30 | 60 | 'full'`, `LayoutId`, `TypefaceId`, `WaveformStyle`, `Dials`, `TextFields`, `Project`, and `defaultProject: Project`.
  - `canvasSize(ratio: Ratio): { width: number; height: number }`
  - `clipDuration(length: ClipLength, trackDuration: number): number`
  - `availableLengths(trackDuration: number): ClipLength[]`
  - `snapClipStart(start: number, duration: number, trackDuration: number): number`
  - `formatTime(sec: number): string` (mm:ss)
  - `buildFileName(title: string, ratio: Ratio, length: ClipLength): string`
  - `resolveDials(project: Project, ratio: Ratio): Dials & { focus: { x: number; y: number } }`

- [ ] **Step 1: Write the failing tests**

`app/tests/model.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { canvasSize } from '../src/model/ratio';
import { clipDuration, availableLengths, snapClipStart } from '../src/model/clip';
import { formatTime, buildFileName } from '../src/model/format';
import { resolveDials } from '../src/model/resolve';
import { defaultProject } from '../src/model/types';

describe('canvasSize', () => {
  it('returns export sizes', () => {
    expect(canvasSize('9:16')).toEqual({ width: 1080, height: 1920 });
    expect(canvasSize('16:9')).toEqual({ width: 1920, height: 1080 });
  });
});

describe('clip helpers', () => {
  it('clipDuration caps at track length and handles full', () => {
    expect(clipDuration(30, 200)).toBe(30);
    expect(clipDuration(60, 45)).toBe(45);
    expect(clipDuration('full', 222.5)).toBe(222.5);
  });
  it('availableLengths only offers lengths that fit, plus full', () => {
    expect(availableLengths(200)).toEqual([15, 30, 60, 'full']);
    expect(availableLengths(20)).toEqual([15, 'full']);
    expect(availableLengths(10)).toEqual(['full']);
  });
  it('snapClipStart rounds to whole seconds and clamps', () => {
    expect(snapClipStart(12.4, 30, 200)).toBe(12);
    expect(snapClipStart(12.6, 30, 200)).toBe(13);
    expect(snapClipStart(-5, 30, 200)).toBe(0);
    expect(snapClipStart(190, 30, 200)).toBe(170);
    expect(snapClipStart(5, 200, 200)).toBe(0);
  });
});

describe('format', () => {
  it('formatTime gives mm:ss', () => {
    expect(formatTime(0)).toBe('00:00');
    expect(formatTime(4.9)).toBe('00:04');
    expect(formatTime(75)).toBe('01:15');
  });
  it('buildFileName slugs the title', () => {
    expect(buildFileName('Track Name', '9:16', 30)).toBe('track-name_9x16_30s.mp4');
    expect(buildFileName('  Ünïcode!! Mix ', '16:9', 'full')).toBe('n-code-mix_16x9_full.mp4');
    expect(buildFileName('', '16:9', 15)).toBe('untitled_16x9_15s.mp4');
  });
});

describe('resolveDials', () => {
  it('uses base values when there is no override', () => {
    const d = resolveDials(defaultProject, '9:16');
    expect(d.darken).toBe(defaultProject.dials.darken);
    expect(d.focus).toEqual({ x: 0.5, y: 0.5 });
  });
  it('applies per-ratio overrides only to that ratio', () => {
    const p = { ...defaultProject, overrides: { '16:9': { textScale: 1.5, focus: { x: 0.2, y: 0.8 } } } };
    expect(resolveDials(p, '16:9').textScale).toBe(1.5);
    expect(resolveDials(p, '16:9').focus).toEqual({ x: 0.2, y: 0.8 });
    expect(resolveDials(p, '9:16').textScale).toBe(defaultProject.dials.textScale);
  });
});
```

- [ ] **Step 2: Run and confirm failure**

Run: `npx vitest run tests/model.test.ts`
Expected: FAIL (modules not found).

- [ ] **Step 3: Implement**

`app/src/model/types.ts`:
```ts
export type Ratio = '9:16' | '16:9';
export type Position = 'top' | 'center' | 'bottom';
export type ClipLength = 15 | 30 | 60 | 'full';
export type LayoutId =
  | 'poster' | 'headline' | 'minimal' | 'vinyl' | 'editorial'
  | 'spec-sheet' | 'caption-box' | 'plain-caption' | 'letterbox' | 'waveform-card';
export type TypefaceId = 'grotesk' | 'condensed' | 'serif' | 'mono' | 'clean' | 'tiktok';
export type WaveformStyle = 'none' | 'bars' | 'mirror' | 'oscilloscope' | 'dots' | 'radial';

export interface Dials { darken: number; textScale: number; position: Position } // darken 0..1, textScale 0.5..2
export interface Focus { x: number; y: number } // 0..1 within the source media
export interface TextFields { smallCaps: string; title: string; artist: string; tempo: string; key: string; showTempo: boolean }
export interface BackgroundRef { mediaId: string | null; focus: Focus }
export type RatioOverride = Partial<Dials> & { focus?: Focus };

export interface Project {
  text: TextFields;
  layoutId: LayoutId;
  typefaceId: TypefaceId;
  waveformStyle: WaveformStyle;
  accent: string;
  dials: Dials;
  overrides: Partial<Record<Ratio, RatioOverride>>;
  clip: { start: number; length: ClipLength };
  background: BackgroundRef;
}

export const defaultProject: Project = {
  text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true },
  layoutId: 'spec-sheet',
  typefaceId: 'grotesk',
  waveformStyle: 'dots',
  accent: '#8C8CFF',
  dials: { darken: 0.35, textScale: 1, position: 'center' },
  overrides: {},
  clip: { start: 0, length: 30 },
  background: { mediaId: null, focus: { x: 0.5, y: 0.5 } },
};
```

`app/src/model/ratio.ts`:
```ts
import type { Ratio } from './types';

export function canvasSize(ratio: Ratio): { width: number; height: number } {
  return ratio === '9:16' ? { width: 1080, height: 1920 } : { width: 1920, height: 1080 };
}
```

`app/src/model/clip.ts`:
```ts
import type { ClipLength } from './types';

export function clipDuration(length: ClipLength, trackDuration: number): number {
  return length === 'full' ? trackDuration : Math.min(length, trackDuration);
}

export function availableLengths(trackDuration: number): ClipLength[] {
  const fixed = ([15, 30, 60] as const).filter((l) => l <= trackDuration);
  return [...fixed, 'full'];
}

export function snapClipStart(start: number, duration: number, trackDuration: number): number {
  const max = Math.max(0, trackDuration - duration);
  return Math.min(max, Math.max(0, Math.round(start)));
}
```

`app/src/model/format.ts`:
```ts
import type { ClipLength, Ratio } from './types';

export function formatTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  return `${String(m).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
}

export function buildFileName(title: string, ratio: Ratio, length: ClipLength): string {
  const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'untitled';
  const r = ratio === '9:16' ? '9x16' : '16x9';
  const len = length === 'full' ? 'full' : `${length}s`;
  return `${slug}_${r}_${len}.mp4`;
}
```

`app/src/model/resolve.ts`:
```ts
import type { Dials, Focus, Project, Ratio } from './types';

export function resolveDials(project: Project, ratio: Ratio): Dials & { focus: Focus } {
  const o = project.overrides[ratio] ?? {};
  return {
    darken: o.darken ?? project.dials.darken,
    textScale: o.textScale ?? project.dials.textScale,
    position: o.position ?? project.dials.position,
    focus: o.focus ?? project.background.focus,
  };
}
```

- [ ] **Step 4: Run tests and confirm pass**

Run: `npx vitest run tests/model.test.ts && npx tsc --noEmit`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add app && git commit -m "feat: project model, clip helpers, formatting, per-ratio resolution"
```

---

### Task 3: Render-time spike (encode pipeline)

This builds the real encode function and measures it on the user's machine. It comes before polish because it confirms or revises the render-time target.

**Files:**
- Create: `app/src/audio/resample.ts`, `app/src/export/encode.ts`, `app/spike.html`, `app/src/spike/main.ts`
- Modify: `Docs/superpowers/specs/2026-10-04-phase-1-foundation-design.md` (record result)

**Interfaces:**
- Produces:
  - `resampleSlice(buffer: AudioBuffer, startSec: number, durSec: number, targetRate?: number): Promise<AudioBuffer>` (default 48000)
  - `encodeClip(o: EncodeOptions): Promise<Blob | null>` where
```ts
export interface EncodeOptions {
  width: number; height: number; fps: number; durationSec: number;
  audio: { buffer: AudioBuffer; startSec: number; fadeOutSec: number } | null;
  drawFrame: (ctx: OffscreenCanvasRenderingContext2D, tSec: number, index: number) => void | Promise<void>;
  target: { kind: 'memory' } | { kind: 'stream'; stream: FileSystemWritableFileStream };
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}
```
  Returns a `Blob` for the memory target, `null` for the stream target. Throws `DOMException('Aborted', 'AbortError')` on cancel and an `Error` with a readable message if a codec is unsupported.

- [ ] **Step 1: Write resample**

`app/src/audio/resample.ts`:
```ts
export async function resampleSlice(buffer: AudioBuffer, startSec: number, durSec: number, targetRate = 48000): Promise<AudioBuffer> {
  const channels = Math.min(2, buffer.numberOfChannels);
  const length = Math.max(1, Math.ceil(durSec * targetRate));
  const ctx = new OfflineAudioContext(channels, length, targetRate);
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.connect(ctx.destination);
  src.start(0, startSec, durSec);
  return ctx.startRendering();
}
```

- [ ] **Step 2: Write encodeClip**

`app/src/export/encode.ts`:
```ts
import { Muxer, ArrayBufferTarget, FileSystemWritableFileStreamTarget } from 'mp4-muxer';
import { resampleSlice } from '../audio/resample';

export interface EncodeOptions {
  width: number; height: number; fps: number; durationSec: number;
  audio: { buffer: AudioBuffer; startSec: number; fadeOutSec: number } | null;
  drawFrame: (ctx: OffscreenCanvasRenderingContext2D, tSec: number, index: number) => void | Promise<void>;
  target: { kind: 'memory' } | { kind: 'stream'; stream: FileSystemWritableFileStream };
  onProgress?: (fraction: number) => void;
  signal?: AbortSignal;
}

const AUDIO_RATE = 48000;
const AUDIO_BLOCK = 4800; // 0.1 s

function abortError() { return new DOMException('Aborted', 'AbortError'); }

export async function encodeClip(o: EncodeOptions): Promise<Blob | null> {
  const { width, height, fps, durationSec } = o;
  const videoCodec = fps > 30 ? 'avc1.64002A' : 'avc1.640028';
  const videoConfig: VideoEncoderConfig = {
    codec: videoCodec, width, height, framerate: fps,
    bitrate: fps > 30 ? 16_000_000 : 12_000_000,
  };
  const vSupport = await VideoEncoder.isConfigSupported(videoConfig);
  if (!vSupport.supported) throw new Error('This browser cannot encode H.264 video at this size. Try Chrome or Edge on Windows.');

  let audioBuf: AudioBuffer | null = null;
  let audioConfig: AudioEncoderConfig | null = null;
  if (o.audio) {
    audioBuf = await resampleSlice(o.audio.buffer, o.audio.startSec, durationSec, AUDIO_RATE);
    audioConfig = { codec: 'mp4a.40.2', sampleRate: AUDIO_RATE, numberOfChannels: audioBuf.numberOfChannels, bitrate: 192_000 };
    const aSupport = await AudioEncoder.isConfigSupported(audioConfig);
    if (!aSupport.supported) throw new Error('This browser cannot encode AAC audio.');
  }

  const memory = o.target.kind === 'memory';
  const target = o.target.kind === 'memory' ? new ArrayBufferTarget() : new FileSystemWritableFileStreamTarget(o.target.stream);
  const muxer = new Muxer({
    target: target as ArrayBufferTarget,
    video: { codec: 'avc', width, height, frameRate: fps },
    audio: audioConfig ? { codec: 'aac', numberOfChannels: audioConfig.numberOfChannels, sampleRate: AUDIO_RATE } : undefined,
    fastStart: memory ? 'in-memory' : false,
  });

  let encoderError: Error | null = null;
  const videoEncoder = new VideoEncoder({
    output: (chunk, meta) => muxer.addVideoChunk(chunk, meta),
    error: (e) => { encoderError = e; },
  });
  videoEncoder.configure(videoConfig);

  let audioEncoder: AudioEncoder | null = null;
  if (audioConfig) {
    audioEncoder = new AudioEncoder({
      output: (chunk, meta) => muxer.addAudioChunk(chunk, meta),
      error: (e) => { encoderError = e; },
    });
    audioEncoder.configure(audioConfig);
  }

  let audioFrameOffset = 0;
  const totalAudioFrames = audioBuf ? audioBuf.length : 0;
  const fade = o.audio?.fadeOutSec ?? 0;
  const pumpAudio = (upToSec: number) => {
    if (!audioBuf || !audioEncoder) return;
    const target = Math.min(totalAudioFrames, Math.floor(upToSec * AUDIO_RATE));
    while (audioFrameOffset < target) {
      const n = Math.min(AUDIO_BLOCK, target - audioFrameOffset);
      const ch = audioBuf.numberOfChannels;
      const data = new Float32Array(n * ch);
      for (let c = 0; c < ch; c++) {
        const src = audioBuf.getChannelData(c);
        for (let i = 0; i < n; i++) {
          const frame = audioFrameOffset + i;
          const tLeft = durationSec - frame / AUDIO_RATE;
          const gain = fade > 0 && tLeft < fade ? Math.max(0, tLeft / fade) : 1;
          data[c * n + i] = src[frame] * gain;
        }
      }
      const ad = new AudioData({
        format: 'f32-planar', sampleRate: AUDIO_RATE, numberOfFrames: n, numberOfChannels: ch,
        timestamp: Math.round((audioFrameOffset / AUDIO_RATE) * 1e6), data,
      });
      audioEncoder.encode(ad);
      ad.close();
      audioFrameOffset += n;
    }
  };

  const canvas = new OffscreenCanvas(width, height);
  const ctx = canvas.getContext('2d')!;
  const total = Math.max(1, Math.round(durationSec * fps));
  try {
    for (let i = 0; i < total; i++) {
      if (o.signal?.aborted) throw abortError();
      if (encoderError) throw encoderError;
      await o.drawFrame(ctx, i / fps, i);
      const frame = new VideoFrame(canvas, { timestamp: Math.round((i * 1e6) / fps), duration: Math.round(1e6 / fps) });
      videoEncoder.encode(frame, { keyFrame: i % (fps * 2) === 0 });
      frame.close();
      pumpAudio((i + 1) / fps);
      while (videoEncoder.encodeQueueSize > 6) await new Promise((r) => setTimeout(r, 0));
      o.onProgress?.((i + 1) / total);
    }
    pumpAudio(durationSec);
    await videoEncoder.flush();
    if (audioEncoder) await audioEncoder.flush();
    if (encoderError) throw encoderError;
    muxer.finalize();
  } finally {
    if (videoEncoder.state !== 'closed') videoEncoder.close();
    if (audioEncoder && audioEncoder.state !== 'closed') audioEncoder.close();
  }
  return memory ? new Blob([(target as ArrayBufferTarget).buffer], { type: 'video/mp4' }) : null;
}
```

- [ ] **Step 3: Write the spike page**

`app/spike.html`:
```html
<!doctype html>
<html lang="en">
  <head><meta charset="UTF-8" /><title>Render spike</title></head>
  <body style="font-family: monospace; padding: 24px">
    <h1>Render-time spike</h1>
    <p>Renders a placeholder layout with synthetic audio. Open in Chrome or Edge on the target machine.</p>
    <label>Seconds <input id="secs" type="number" value="60" /></label>
    <label>FPS <select id="fps"><option>30</option><option>60</option></select></label>
    <label>Ratio <select id="ratio"><option>9:16</option><option>16:9</option></select></label>
    <button id="run">Run</button>
    <pre id="out"></pre>
    <script type="module" src="/src/spike/main.ts"></script>
  </body>
</html>
```

`app/src/spike/main.ts`:
```ts
import { encodeClip } from '../export/encode';

const out = document.getElementById('out') as HTMLPreElement;
const log = (s: string) => { out.textContent += s + '\n'; };

function syntheticAudio(seconds: number): AudioBuffer {
  const rate = 44100;
  const buf = new AudioBuffer({ length: seconds * rate, numberOfChannels: 2, sampleRate: rate });
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < d.length; i++) d[i] = Math.sin((2 * Math.PI * (220 + c * 3) * i) / rate) * 0.2 * (i % rate < rate / 8 ? 1 : 0.3);
  }
  return buf;
}

document.getElementById('run')!.addEventListener('click', async () => {
  out.textContent = '';
  const secs = Number((document.getElementById('secs') as HTMLInputElement).value);
  const fps = Number((document.getElementById('fps') as HTMLSelectElement).value);
  const ratio = (document.getElementById('ratio') as HTMLSelectElement).value;
  const [width, height] = ratio === '9:16' ? [1080, 1920] : [1920, 1080];
  log(`Running ${secs}s @ ${fps}fps ${width}x${height}`);
  const t0 = performance.now();
  const blob = await encodeClip({
    width, height, fps, durationSec: secs,
    audio: { buffer: syntheticAudio(secs), startSec: 0, fadeOutSec: 0.5 },
    target: { kind: 'memory' },
    drawFrame: (ctx, t) => {
      ctx.fillStyle = '#08090d'; ctx.fillRect(0, 0, width, height);
      for (let i = 0; i < 64; i++) {
        const h = (0.2 + 0.8 * Math.abs(Math.sin(t * 3 + i * 0.4))) * height * 0.3;
        ctx.fillStyle = '#8C8CFF'; ctx.fillRect(40 + i * ((width - 80) / 64), height / 2 - h / 2, (width - 80) / 64 - 4, h);
      }
      ctx.fillStyle = '#fff'; ctx.font = '700 96px sans-serif'; ctx.fillText(`t=${t.toFixed(2)}`, 60, 140);
    },
    onProgress: (f) => { if (Math.round(f * 100) % 10 === 0) out.textContent = out.textContent!.split('\n').slice(0, 1).join('\n') + `\nprogress ${Math.round(f * 100)}%`; },
  });
  const ms = performance.now() - t0;
  log(`Done in ${(ms / 1000).toFixed(1)}s = ${(ms / 1000 / secs).toFixed(2)}x clip length. Output ${(blob!.size / 1e6).toFixed(1)} MB`);
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob!); a.download = 'spike.mp4'; a.textContent = 'Download spike.mp4'; out.append(a);
});
```

- [ ] **Step 4: Typecheck and start the dev server**

Run: `cd app && npx tsc --noEmit` then start `npm run dev` in the background (use the project's preview/terminal tooling, not a blocking call).
Expected: tsc passes; dev server prints a local URL.

- [ ] **Step 5: Run the spike on the user's machine**

Ask the user to open `http://localhost:<port>/spike.html` in Chrome or Edge, run 60s at 30 fps for both 9:16 and 16:9 (and optionally 60 fps), and paste the output lines. Also ask them to open the downloaded `spike.mp4` and confirm picture and audio play together.
Expected: results of the form `Done in Ns = X.XXx clip length`. Target from the PRD: about 2x clip length or less. If H.264 or AAC is reported unsupported, stop and report to the user before continuing, since this changes the export plan.

- [ ] **Step 6: Record the result**

Add a "Spike result" section to the end of the spec file with the measured numbers, the machine (AMD Radeon RX 6600, Windows, browser/version) and whether the target holds. If it does not, add the proposed new target and ask the user to confirm it.

- [ ] **Step 7: Commit**

```bash
git add app Docs && git commit -m "feat: WebCodecs encode pipeline and render-time spike with measured result"
```

---

### Task 4: Audio — peaks, decode, playback transport

**Files:**
- Create: `app/src/audio/peaks.ts`, `decode.ts`, `clock.ts`, `transport.ts`
- Test: `app/tests/peaks.test.ts`, `app/tests/clock.test.ts`

**Interfaces:**
- Produces:
  - `interface Peaks { data: Float32Array; perSecond: number }`
  - `computePeaks(channels: Float32Array[], sampleRate: number, perSecond?: number): Peaks` (default 100)
  - `clipPeaks(peaks: Peaks, startSec: number, durSec: number, columns: number): Float32Array`
  - `decodeAudioFile(file: File, ctx: AudioContext): Promise<{ buffer: AudioBuffer; peaks: Peaks }>`
  - `class PlaybackClock(now: () => number, duration: number)` (in `clock.ts`) with `isPlaying`, `time()`, `play()`, `pause()`, `seek(t)`
  - `class Transport` and the singleton `transport` (in `transport.ts`) with `load(buffer)`, `play()`, `pause()`, `seek(t)`, `time()`, `isPlaying`, `setRange(start, end)`, `tick()`

- [ ] **Step 1: Write failing tests**

`app/tests/peaks.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { computePeaks, clipPeaks } from '../src/audio/peaks';

describe('computePeaks', () => {
  it('takes max abs per window across channels', () => {
    const l = new Float32Array([0, 0.5, 0, 0.1, 0, 0.2, 0, 0.3]);
    const r = new Float32Array([0, 0, -0.9, 0, 0, 0, 0, 0]);
    const p = computePeaks([l, r], 8, 2); // window = 4 samples
    expect(p.perSecond).toBe(2);
    expect(Array.from(p.data)).toEqual([expect.closeTo(0.9, 5), expect.closeTo(0.3, 5)]);
  });
});

describe('clipPeaks', () => {
  const data = new Float32Array([0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8]);
  const peaks = { data, perSecond: 2 }; // 4 seconds
  it('max-pools the clip range into columns', () => {
    const c = clipPeaks(peaks, 1, 2, 2); // indices 2..5 -> [0.3,0.4],[0.5,0.6]
    expect(Array.from(c)).toEqual([expect.closeTo(0.4, 5), expect.closeTo(0.6, 5)]);
  });
  it('returns zeros past the end of the track', () => {
    const c = clipPeaks(peaks, 3, 2, 2);
    expect(c[1]).toBe(0);
  });
});
```

`app/tests/clock.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { PlaybackClock } from '../src/audio/clock';

describe('PlaybackClock', () => {
  it('advances only while playing', () => {
    let now = 100;
    const c = new PlaybackClock(() => now, 10);
    expect(c.time()).toBe(0);
    c.play(); now = 103;
    expect(c.time()).toBe(3);
    c.pause(); now = 120;
    expect(c.time()).toBe(3);
  });
  it('seeks while playing and clamps to the duration', () => {
    let now = 0;
    const c = new PlaybackClock(() => now, 10);
    c.play(); c.seek(8); now = 5;
    expect(c.time()).toBe(10);
    c.seek(-4);
    expect(c.time()).toBe(0);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/peaks.test.ts tests/clock.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement peaks**

`app/src/audio/peaks.ts`:
```ts
export interface Peaks { data: Float32Array; perSecond: number }

export function computePeaks(channels: Float32Array[], sampleRate: number, perSecond = 100): Peaks {
  const length = channels[0]?.length ?? 0;
  const win = Math.max(1, Math.floor(sampleRate / perSecond));
  const count = Math.ceil(length / win);
  const data = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const end = Math.min(length, (i + 1) * win);
    let max = 0;
    for (const ch of channels) {
      for (let s = i * win; s < end; s++) {
        const v = Math.abs(ch[s]);
        if (v > max) max = v;
      }
    }
    data[i] = max;
  }
  return { data, perSecond: sampleRate / win };
}

export function clipPeaks(peaks: Peaks, startSec: number, durSec: number, columns: number): Float32Array {
  const out = new Float32Array(columns);
  const first = startSec * peaks.perSecond;
  const span = (durSec * peaks.perSecond) / columns;
  for (let c = 0; c < columns; c++) {
    const a = Math.floor(first + c * span);
    const b = Math.max(a + 1, Math.floor(first + (c + 1) * span));
    let max = 0;
    for (let i = a; i < b && i < peaks.data.length; i++) if (peaks.data[i] > max) max = peaks.data[i];
    out[c] = max;
  }
  return out;
}
```

- [ ] **Step 4: Implement decode and transport**

`app/src/audio/decode.ts`:
```ts
import { computePeaks, type Peaks } from './peaks';

export async function decodeAudioFile(file: File, ctx: AudioContext): Promise<{ buffer: AudioBuffer; peaks: Peaks }> {
  const bytes = await file.arrayBuffer();
  const buffer = await ctx.decodeAudioData(bytes);
  const channels = Array.from({ length: buffer.numberOfChannels }, (_, i) => buffer.getChannelData(i));
  return { buffer, peaks: computePeaks(channels, buffer.sampleRate, 100) };
}
```

`app/src/audio/clock.ts` (pure, so it can be tested without a browser):
```ts
export class PlaybackClock {
  private playing = false;
  private anchorMedia = 0;
  private anchorWall = 0;
  constructor(private now: () => number, private duration: number) {}
  get isPlaying() { return this.playing; }
  time(): number {
    if (!this.playing) return this.anchorMedia;
    return Math.min(this.duration, this.anchorMedia + (this.now() - this.anchorWall));
  }
  play() { if (this.playing) return; this.anchorWall = this.now(); this.playing = true; }
  pause() { if (!this.playing) return; this.anchorMedia = this.time(); this.playing = false; }
  seek(t: number) { this.anchorMedia = Math.min(this.duration, Math.max(0, t)); this.anchorWall = this.now(); }
}
```

`app/src/audio/transport.ts` (creates an `AudioContext`, so tests must not import it):
```ts
import { PlaybackClock } from './clock';

export class Transport {
  readonly ctx = new AudioContext();
  private clock: PlaybackClock | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private rangeStart = 0;
  private rangeEnd = Infinity;

  load(buffer: AudioBuffer) {
    this.stopSource();
    this.buffer = buffer;
    this.clock = new PlaybackClock(() => this.ctx.currentTime, buffer.duration);
    this.rangeStart = 0; this.rangeEnd = buffer.duration;
  }
  get isPlaying() { return this.clock?.isPlaying ?? false; }
  time(): number { return this.clock?.time() ?? 0; }
  setRange(start: number, end: number) { this.rangeStart = start; this.rangeEnd = end; }

  async play() {
    if (!this.clock || !this.buffer || this.clock.isPlaying) return;
    await this.ctx.resume();
    const t = this.clock.time();
    if (t < this.rangeStart || t >= this.rangeEnd - 0.05) this.clock.seek(this.rangeStart);
    this.clock.play();
    this.startSource(this.clock.time());
  }
  pause() { if (!this.clock) return; this.clock.pause(); this.stopSource(); }
  seek(t: number) {
    if (!this.clock) return;
    const was = this.clock.isPlaying;
    this.clock.seek(t);
    if (was) { this.stopSource(); this.startSource(this.clock.time()); }
  }
  /** Call every animation frame; loops back to the range start when the range ends. */
  tick(): number {
    if (this.clock?.isPlaying && this.clock.time() >= this.rangeEnd) this.seek(this.rangeStart);
    return this.time();
  }

  private startSource(offset: number) {
    if (!this.buffer) return;
    const s = this.ctx.createBufferSource();
    s.buffer = this.buffer;
    s.connect(this.ctx.destination);
    s.start(0, offset);
    this.source = s;
  }
  private stopSource() {
    if (this.source) { try { this.source.stop(); } catch { /* already stopped */ } this.source.disconnect(); this.source = null; }
  }
}

export const transport = new Transport();
```

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS.

```bash
git add app && git commit -m "feat: waveform peaks, audio decode and playback transport"
```

---

### Task 5: Controls — rail slider, segmented bar, rotary dial

**Files:**
- Create: `app/src/ui/controls/sliderMath.ts`, `RailSlider.tsx`, `SegBar.tsx`, `RotaryDial.tsx`, `controls.css`, `ControlsGallery.tsx`
- Modify: `app/src/App.tsx` (render the gallery when `location.hash === '#controls'`)
- Test: `app/tests/sliderMath.test.ts`

**Interfaces:**
- Produces:
  - `fraction(value, min, max): number`, `valueFromPointer(clientX, left, width, min, max, step): number`, `dialAngle(frac): number` (−135..135 degrees), `valueFromDrag(startValue, deltaY, min, max, step, pxPerRange?): number`
  - `<RailSlider label value min max step onChange format? />`, `<SegBar value segments? label? />` (value 0..1), `<RotaryDial label value min max step onChange format? />`

- [ ] **Step 1: Write failing tests**

`app/tests/sliderMath.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { fraction, valueFromPointer, dialAngle, valueFromDrag } from '../src/ui/controls/sliderMath';

describe('sliderMath', () => {
  it('fraction clamps to 0..1', () => {
    expect(fraction(5, 0, 10)).toBe(0.5);
    expect(fraction(-1, 0, 10)).toBe(0);
    expect(fraction(20, 0, 10)).toBe(1);
  });
  it('valueFromPointer maps x to a stepped value', () => {
    expect(valueFromPointer(150, 100, 200, 0, 100, 5)).toBe(25);
    expect(valueFromPointer(50, 100, 200, 0, 100, 5)).toBe(0);
    expect(valueFromPointer(999, 100, 200, 0, 100, 5)).toBe(100);
  });
  it('dialAngle spans -135..135', () => {
    expect(dialAngle(0)).toBe(-135);
    expect(dialAngle(0.5)).toBe(0);
    expect(dialAngle(1)).toBe(135);
  });
  it('valueFromDrag moves up to increase, clamped and stepped', () => {
    expect(valueFromDrag(50, -50, 0, 100, 1, 200)).toBe(75);
    expect(valueFromDrag(50, 500, 0, 100, 1, 200)).toBe(0);
    expect(valueFromDrag(0.5, -20, 0, 1, 0.01, 200)).toBeCloseTo(0.6, 5);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/sliderMath.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the math**

`app/src/ui/controls/sliderMath.ts`:
```ts
export function fraction(value: number, min: number, max: number): number {
  return Math.min(1, Math.max(0, (value - min) / (max - min)));
}

function snap(v: number, min: number, max: number, step: number): number {
  const stepped = Math.round((v - min) / step) * step + min;
  const decimals = (String(step).split('.')[1] ?? '').length;
  return Math.min(max, Math.max(min, Number(stepped.toFixed(decimals))));
}

export function valueFromPointer(clientX: number, left: number, width: number, min: number, max: number, step: number): number {
  const f = Math.min(1, Math.max(0, (clientX - left) / width));
  return snap(min + f * (max - min), min, max, step);
}

export function dialAngle(frac: number): number {
  return -135 + frac * 270;
}

export function valueFromDrag(startValue: number, deltaY: number, min: number, max: number, step: number, pxPerRange = 200): number {
  return snap(startValue - (deltaY / pxPerRange) * (max - min), min, max, step);
}
```

- [ ] **Step 4: Implement components and styles**

`app/src/ui/controls/controls.css` (tokens only):
```css
.ctl-row { display: grid; grid-template-columns: 96px 1fr 56px; align-items: center; gap: var(--space-3); margin: var(--space-3) 0; font: 600 var(--text-label) var(--font-body); }
.rail { position: relative; height: 4px; background: var(--color-grey-200); cursor: pointer; touch-action: none; }
.rail:focus-visible { outline: 3px solid rgba(0, 79, 226, 0.35); outline-offset: 8px; }
.rail-fill { position: absolute; left: 0; top: 0; bottom: 0; background: var(--color-black); }
.rail-thumb { position: absolute; top: -8px; width: 10px; height: 20px; margin-left: -5px; background: var(--color-black); border-radius: var(--radius-sm); }
.rail-thumb::after { content: ''; position: absolute; left: 4px; top: 4px; width: 2px; height: 12px; background: var(--color-white); }
.readout { font: 400 var(--text-label) var(--font-mono); background: var(--color-grey-50); border: var(--border-default); padding: 2px var(--space-2); text-align: right; border-radius: var(--radius-sm); }
.seg-bar { display: flex; gap: 2px; }
.seg-bar i { flex: 1; height: 16px; background: var(--color-grey-100); }
.seg-bar i.on { background: var(--color-blue); }
.dial { text-align: center; font: 600 var(--text-label) var(--font-body); user-select: none; }
.dial-face { position: relative; width: 64px; height: 64px; margin: 0 auto var(--space-1); border-radius: 50%; border: 2px solid var(--color-black); background: var(--color-white); cursor: ns-resize; touch-action: none; }
.dial-face:focus-visible { outline: 3px solid rgba(0, 79, 226, 0.35); outline-offset: 3px; }
.dial-needle { position: absolute; left: 50%; top: 6px; width: 3px; height: 26px; margin-left: -1.5px; background: var(--color-red); transform-origin: 50% 26px; }
.dial-hub { position: absolute; left: 50%; top: 50%; width: 6px; height: 6px; margin: -3px; border-radius: 50%; background: var(--color-black); }
.dial-tick { position: absolute; left: 50%; top: 2px; width: 1px; height: 5px; margin-left: -0.5px; background: var(--color-grey-400); transform-origin: 50% 30px; }
.gallery { padding: var(--space-8); display: grid; gap: var(--space-8); max-width: 640px; }
```

`app/src/ui/controls/RailSlider.tsx`:
```tsx
import { useRef } from 'react';
import './controls.css';
import { fraction, valueFromPointer } from './sliderMath';

interface Props { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }

export function RailSlider({ label, value, min, max, step, onChange, format }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  const f = fraction(value, min, max) * 100;
  const set = (clientX: number) => {
    const r = ref.current!.getBoundingClientRect();
    onChange(valueFromPointer(clientX, r.left, r.width, min, max, step));
  };
  return (
    <div className="ctl-row">
      <span>{label}</span>
      <div
        ref={ref} className="rail" role="slider" tabIndex={0}
        aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); set(e.clientX); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId)) set(e.clientX); }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowRight' || e.key === 'ArrowUp' ? step : e.key === 'ArrowLeft' || e.key === 'ArrowDown' ? -step : 0;
          if (d) { e.preventDefault(); onChange(Math.min(max, Math.max(min, Number((value + d).toFixed(6))))); }
        }}
      >
        <div className="rail-fill" style={{ width: `${f}%` }} />
        <div className="rail-thumb" style={{ left: `${f}%` }} />
      </div>
      <span className="readout">{format ? format(value) : String(value)}</span>
    </div>
  );
}
```

`app/src/ui/controls/SegBar.tsx`:
```tsx
import './controls.css';

export function SegBar({ value, segments = 20, label }: { value: number; segments?: number; label?: string }) {
  const on = Math.round(Math.min(1, Math.max(0, value)) * segments);
  return (
    <div role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(value * 100)} className="seg-bar">
      {Array.from({ length: segments }, (_, i) => <i key={i} className={i < on ? 'on' : ''} />)}
    </div>
  );
}
```

`app/src/ui/controls/RotaryDial.tsx`:
```tsx
import { useRef } from 'react';
import './controls.css';
import { dialAngle, fraction, valueFromDrag } from './sliderMath';

interface Props { label: string; value: number; min: number; max: number; step: number; onChange: (v: number) => void; format?: (v: number) => string }

export function RotaryDial({ label, value, min, max, step, onChange, format }: Props) {
  const drag = useRef<{ y: number; v: number } | null>(null);
  const angle = dialAngle(fraction(value, min, max));
  return (
    <div className="dial">
      <div
        className="dial-face" role="slider" tabIndex={0}
        aria-label={label} aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); drag.current = { y: e.clientY, v: value }; }}
        onPointerMove={(e) => { if (drag.current) onChange(valueFromDrag(drag.current.v, e.clientY - drag.current.y, min, max, step)); }}
        onPointerUp={() => { drag.current = null; }}
        onKeyDown={(e) => {
          const d = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? step : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -step : 0;
          if (d) { e.preventDefault(); onChange(Math.min(max, Math.max(min, Number((value + d).toFixed(6))))); }
        }}
      >
        {Array.from({ length: 11 }, (_, i) => <span key={i} className="dial-tick" style={{ transform: `rotate(${-135 + i * 27}deg)` }} />)}
        <div className="dial-needle" style={{ transform: `rotate(${angle}deg)` }} />
        <div className="dial-hub" />
      </div>
      {label}<br /><span className="readout">{format ? format(value) : String(value)}</span>
    </div>
  );
}
```

`app/src/ui/controls/ControlsGallery.tsx`:
```tsx
import { useState } from 'react';
import { RailSlider } from './RailSlider';
import { SegBar } from './SegBar';
import { RotaryDial } from './RotaryDial';

export function ControlsGallery() {
  const [a, setA] = useState(55);
  const [d, setD] = useState(0.6);
  return (
    <div className="gallery">
      <RailSlider label="Darken" value={a} min={0} max={100} step={1} onChange={setA} />
      <SegBar value={a / 100} label="Meter" />
      <div style={{ display: 'flex', gap: 16 }}>
        <RotaryDial label="Amount" value={d} min={0} max={1} step={0.01} onChange={setD} format={(v) => v.toFixed(2)} />
      </div>
    </div>
  );
}
```

`app/src/App.tsx`:
```tsx
import { ControlsGallery } from './ui/controls/ControlsGallery';

export function App() {
  if (location.hash === '#controls') return <ControlsGallery />;
  return <div style={{ padding: 'var(--space-6)' }}>Reel Maker</div>;
}
```

- [ ] **Step 5: Verify in the browser**

Run: `npx vitest run && npx tsc --noEmit`, then open `http://localhost:<port>/#controls` in the preview browser.
Expected: tests pass. Dragging the rail moves the thumb and readout and the segmented bar follows; dragging the dial up/down turns the needle; arrow keys work after focusing. Compare against the approved mockup in `.superpowers/brainstorm/*/content/app-screen-v1.html`.

- [ ] **Step 6: Commit**

```bash
git add app && git commit -m "feat: rail slider, segmented bar and rotary dial controls"
```

---

### Task 6: Draw commands, frame state, crop math, frame renderer

**Files:**
- Create: `app/src/renderer/commands.ts`, `app/src/engine/frameState.ts`, `app/src/media/crop.ts`, `app/src/renderer/renderFrame.ts`
- Test: `app/tests/commands.test.ts`, `app/tests/frameState.test.ts`, `app/tests/crop.test.ts`

**Interfaces:**
- Produces:
  - `type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D`
  - `type DrawCmd` (rect | line | circle | path | text; see code) and `executeCommands(ctx: Ctx2D, cmds: DrawCmd[]): void`
  - `interface FrameState { t; clipStart; clipDur; clipT; progress; darken; textScale; position; focus }` and `frameState(t: number, project: Project, ratio: Ratio, trackDuration: number): FrameState`
  - `coverRect(srcW, srcH, dstW, dstH, focus: Focus): { sx; sy; sw; sh }`, `cropTightness(srcW, srcH, dstW, dstH): number` (visible fraction of the source, 0..1)
  - `interface BackgroundLayer { source: CanvasImageSource; width: number; height: number; alpha: number }` and `renderFrame(ctx: Ctx2D, width: number, height: number, fs: FrameState, layers: BackgroundLayer[], layoutCmds: DrawCmd[]): void`

- [ ] **Step 1: Write failing tests**

`app/tests/crop.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { coverRect, cropTightness } from '../src/media/crop';

describe('coverRect', () => {
  it('crops a landscape source to portrait around the focus point', () => {
    const r = coverRect(1920, 1080, 1080, 1920, { x: 0.5, y: 0.5 });
    expect(r.sh).toBeCloseTo(1080, 5);
    expect(r.sw).toBeCloseTo(607.5, 5);
    expect(r.sx).toBeCloseTo(656.25, 5);
    expect(r.sy).toBeCloseTo(0, 5);
  });
  it('clamps the crop inside the source', () => {
    expect(coverRect(1920, 1080, 1080, 1920, { x: 0, y: 0.5 }).sx).toBe(0);
    const right = coverRect(1920, 1080, 1080, 1920, { x: 1, y: 0.5 });
    expect(right.sx + right.sw).toBeCloseTo(1920, 5);
  });
});

describe('cropTightness', () => {
  it('is low when a landscape clip fills a portrait frame', () => {
    expect(cropTightness(1920, 1080, 1080, 1920)).toBeCloseTo(0.316, 2);
  });
  it('is 1 when aspect ratios match', () => {
    expect(cropTightness(1080, 1920, 540, 960)).toBeCloseTo(1, 5);
  });
});
```

`app/tests/frameState.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { frameState } from '../src/engine/frameState';
import { defaultProject } from '../src/model/types';

const p = { ...defaultProject, clip: { start: 10, length: 30 as const } };

describe('frameState', () => {
  it('maps song time to clip time and progress', () => {
    const fs = frameState(25, p, '9:16', 200);
    expect(fs.clipStart).toBe(10);
    expect(fs.clipDur).toBe(30);
    expect(fs.clipT).toBe(15);
    expect(fs.progress).toBe(0.5);
  });
  it('clamps outside the clip', () => {
    expect(frameState(2, p, '9:16', 200).clipT).toBe(0);
    expect(frameState(100, p, '9:16', 200).progress).toBe(1);
  });
  it('uses the whole track for full length', () => {
    const fs = frameState(50, { ...p, clip: { start: 10, length: 'full' } }, '16:9', 120);
    expect(fs.clipStart).toBe(0);
    expect(fs.clipDur).toBe(120);
  });
  it('is deterministic and applies per-ratio overrides', () => {
    const q = { ...p, overrides: { '16:9': { darken: 0.9 } } };
    expect(frameState(30, q, '16:9', 200)).toEqual(frameState(30, q, '16:9', 200));
    expect(frameState(30, q, '16:9', 200).darken).toBe(0.9);
    expect(frameState(30, q, '9:16', 200).darken).toBe(p.dials.darken);
  });
});
```

`app/tests/commands.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { executeCommands, type Ctx2D, type DrawCmd } from '../src/renderer/commands';

function fakeCtx() {
  const calls: Array<[string, unknown[]]> = [];
  const props: Record<string, unknown> = {};
  const ctx = new Proxy({}, {
    get: (_t, k: string) => (k in props ? props[k] : (...a: unknown[]) => { calls.push([k, a]); }),
    set: (_t, k: string, v) => { props[k] = v; calls.push([`set:${k}`, [v]]); return true; },
  }) as unknown as Ctx2D;
  return { ctx, calls };
}

describe('executeCommands', () => {
  it('fills a rect with alpha then restores state', () => {
    const { ctx, calls } = fakeCtx();
    executeCommands(ctx, [{ op: 'rect', x: 1, y: 2, w: 3, h: 4, fill: '#fff', alpha: 0.5 }]);
    const names = calls.map((c) => c[0]);
    expect(names).toContain('fillRect');
    expect(calls.find((c) => c[0] === 'fillRect')![1]).toEqual([1, 2, 3, 4]);
    expect(calls.find((c) => c[0] === 'set:globalAlpha')![1]).toEqual([0.5]);
    expect(names[0]).toBe('save');
    expect(names[names.length - 1]).toBe('restore');
  });
  it('draws text with top baseline and letter spacing', () => {
    const { ctx, calls } = fakeCtx();
    const cmd: DrawCmd = { op: 'text', text: 'Hi', x: 5, y: 6, font: '700 20px "Inter"', fill: '#000', align: 'center', letterSpacing: 2 };
    executeCommands(ctx, [cmd]);
    expect(calls.find((c) => c[0] === 'set:textBaseline')![1]).toEqual(['top']);
    expect(calls.find((c) => c[0] === 'set:textAlign')![1]).toEqual(['center']);
    expect(calls.find((c) => c[0] === 'set:letterSpacing')![1]).toEqual(['2px']);
    expect(calls.find((c) => c[0] === 'fillText')![1]).toEqual(['Hi', 5, 6]);
  });
  it('strokes a path through its points', () => {
    const { ctx, calls } = fakeCtx();
    executeCommands(ctx, [{ op: 'path', points: [0, 0, 10, 5, 20, 0], stroke: '#fff', lineWidth: 2 }]);
    expect(calls.filter((c) => c[0] === 'lineTo')).toHaveLength(2);
    expect(calls.some((c) => c[0] === 'stroke')).toBe(true);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/crop.test.ts tests/frameState.test.ts tests/commands.test.ts`
Expected: FAIL (modules missing).

- [ ] **Step 3: Implement**

`app/src/media/crop.ts`:
```ts
import type { Focus } from '../model/types';

export function coverRect(srcW: number, srcH: number, dstW: number, dstH: number, focus: Focus) {
  const scale = Math.max(dstW / srcW, dstH / srcH);
  const sw = dstW / scale;
  const sh = dstH / scale;
  const sx = Math.min(srcW - sw, Math.max(0, focus.x * srcW - sw / 2));
  const sy = Math.min(srcH - sh, Math.max(0, focus.y * srcH - sh / 2));
  return { sx, sy, sw, sh };
}

export function cropTightness(srcW: number, srcH: number, dstW: number, dstH: number): number {
  const { sw, sh } = coverRect(srcW, srcH, dstW, dstH, { x: 0.5, y: 0.5 });
  return (sw * sh) / (srcW * srcH);
}
```

`app/src/engine/frameState.ts`:
```ts
import { clipDuration } from '../model/clip';
import { resolveDials } from '../model/resolve';
import type { Focus, Position, Project, Ratio } from '../model/types';

export interface FrameState {
  t: number; clipStart: number; clipDur: number; clipT: number; progress: number;
  darken: number; textScale: number; position: Position; focus: Focus;
}

export function frameState(t: number, project: Project, ratio: Ratio, trackDuration: number): FrameState {
  const clipDur = clipDuration(project.clip.length, trackDuration);
  const clipStart = project.clip.length === 'full' ? 0 : Math.min(project.clip.start, Math.max(0, trackDuration - clipDur));
  const clipT = Math.min(clipDur, Math.max(0, t - clipStart));
  const d = resolveDials(project, ratio);
  return { t, clipStart, clipDur, clipT, progress: clipDur > 0 ? clipT / clipDur : 0, darken: d.darken, textScale: d.textScale, position: d.position, focus: d.focus };
}
```

`app/src/renderer/commands.ts`:
```ts
export type Ctx2D = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

export type DrawCmd =
  | { op: 'rect'; x: number; y: number; w: number; h: number; fill?: string; stroke?: string; lineWidth?: number; radius?: number; alpha?: number }
  | { op: 'line'; x1: number; y1: number; x2: number; y2: number; stroke: string; lineWidth: number; alpha?: number; cap?: 'butt' | 'round' }
  | { op: 'circle'; cx: number; cy: number; r: number; fill?: string; stroke?: string; lineWidth?: number; alpha?: number }
  | { op: 'path'; points: number[]; stroke: string; lineWidth: number; alpha?: number }
  | { op: 'text'; text: string; x: number; y: number; font: string; fill: string; align?: 'left' | 'center' | 'right'; letterSpacing?: number; alpha?: number };

export function executeCommands(ctx: Ctx2D, cmds: DrawCmd[]): void {
  for (const c of cmds) {
    ctx.save();
    ctx.globalAlpha = c.alpha ?? 1;
    switch (c.op) {
      case 'rect':
        if (c.radius) {
          ctx.beginPath(); ctx.roundRect(c.x, c.y, c.w, c.h, c.radius);
          if (c.fill) { ctx.fillStyle = c.fill; ctx.fill(); }
          if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth ?? 1; ctx.stroke(); }
        } else {
          if (c.fill) { ctx.fillStyle = c.fill; ctx.fillRect(c.x, c.y, c.w, c.h); }
          if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth ?? 1; ctx.strokeRect(c.x, c.y, c.w, c.h); }
        }
        break;
      case 'line':
        ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth; ctx.lineCap = c.cap ?? 'butt';
        ctx.beginPath(); ctx.moveTo(c.x1, c.y1); ctx.lineTo(c.x2, c.y2); ctx.stroke();
        break;
      case 'circle':
        ctx.beginPath(); ctx.arc(c.cx, c.cy, c.r, 0, Math.PI * 2);
        if (c.fill) { ctx.fillStyle = c.fill; ctx.fill(); }
        if (c.stroke) { ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth ?? 1; ctx.stroke(); }
        break;
      case 'path':
        ctx.strokeStyle = c.stroke; ctx.lineWidth = c.lineWidth; ctx.lineJoin = 'round';
        ctx.beginPath(); ctx.moveTo(c.points[0], c.points[1]);
        for (let k = 2; k < c.points.length; k += 2) ctx.lineTo(c.points[k], c.points[k + 1]);
        ctx.stroke();
        break;
      case 'text':
        ctx.font = c.font; ctx.fillStyle = c.fill; ctx.textBaseline = 'top'; ctx.textAlign = c.align ?? 'left';
        (ctx as unknown as { letterSpacing: string }).letterSpacing = `${c.letterSpacing ?? 0}px`;
        ctx.fillText(c.text, c.x, c.y);
        break;
    }
    ctx.restore();
  }
}
```

`app/src/renderer/renderFrame.ts`:
```ts
import type { FrameState } from '../engine/frameState';
import { coverRect } from '../media/crop';
import { executeCommands, type Ctx2D, type DrawCmd } from './commands';

export interface BackgroundLayer { source: CanvasImageSource; width: number; height: number; alpha: number }

/** Draw order: background layers -> darken overlay -> layout commands. A WebGL grade pass will slot in after the layers (Phase 3). */
export function renderFrame(ctx: Ctx2D, width: number, height: number, fs: FrameState, layers: BackgroundLayer[], layoutCmds: DrawCmd[]): void {
  ctx.globalAlpha = 1;
  ctx.fillStyle = '#0A0A0A';
  ctx.fillRect(0, 0, width, height);
  for (const l of layers) {
    const r = coverRect(l.width, l.height, width, height, fs.focus);
    ctx.globalAlpha = l.alpha;
    ctx.drawImage(l.source, r.sx, r.sy, r.sw, r.sh, 0, 0, width, height);
  }
  ctx.globalAlpha = Math.min(1, Math.max(0, fs.darken));
  ctx.fillStyle = '#000000';
  ctx.fillRect(0, 0, width, height);
  ctx.globalAlpha = 1;
  executeCommands(ctx, layoutCmds);
}
```

- [ ] **Step 4: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS.

```bash
git add app && git commit -m "feat: draw commands, frame state, crop math and frame renderer"
```

---

### Task 7: Typefaces, layout helpers, waveform styles

**Files:**
- Create: `app/src/layouts/typefaces.ts`, `app/src/layouts/types.ts`, `app/src/layouts/helpers.ts`, `app/src/renderer/waveform.ts`
- Modify: `app/src/model/types.ts` (default position becomes `'top'`)
- Test: `app/tests/helpers.test.ts`, `app/tests/waveform.test.ts`

**Interfaces:**
- Produces:
  - `interface Typeface { id: TypefaceId; label: string; family: string; regular: number; bold: number; charW: number }`, `typefaces: Typeface[]`, `getTypeface(id): Typeface`, `META_FAMILY`, `fontString(tf, weight: 'regular' | 'bold', size: number): string`, `loadTypeface(tf): Promise<void>`
  - `interface LayoutInput { width; height; ratio; text: TextFields; typeface: Typeface; accent: string; textScale: number; position: Position; waveform: { style: WaveformStyle; columns: Float32Array; progress: number }; timeCurrent: string; timeTotal: string }`, `interface LayoutDef { id: LayoutId; label: string; defaultPosition: Position; render(i: LayoutInput): DrawCmd[] }`
  - Helpers: `WHITE`, `INK`, `interface Box`, `unit(w,h)`, `contentBox(w,h)`, `positionY(position, box, blockH)`, `wrapLines(text, size, maxW, charW)`, `fitTitle(text, startSize, maxW, charW, maxLines): { size; lines }`, `metaText(i)`, `T(i, text, x, y, size, opts)`, `drawLines(i, lines, x, y, size, opts)`, `shiftCmds(cmds, dy)`, `brackets(box, len, lineWidth, color)`
  - `waveformCmds(style, box, columns, progress, colors: { base: string; played: string }): DrawCmd[]`

- [ ] **Step 1: Write failing tests**

`app/tests/helpers.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { wrapLines, fitTitle, positionY, shiftCmds, unit } from '../src/layouts/helpers';

describe('wrapLines', () => {
  it('wraps greedily by estimated width', () => {
    expect(wrapLines('a bb ccc', 10, 50, 1)).toEqual(['a bb', 'ccc']);
  });
  it('keeps a single long word on its own line', () => {
    expect(wrapLines('supercalifragilistic', 10, 50, 1)).toEqual(['supercalifragilistic']);
  });
});

describe('fitTitle', () => {
  it('shrinks until the title fits the line budget', () => {
    const r = fitTitle('Hello world', 100, 400, 0.5, 1);
    expect(r.lines).toEqual(['Hello world']);
    expect(r.size).toBeLessThan(73);
    expect(r.size).toBeGreaterThan(65);
  });
  it('never exceeds maxLines', () => {
    expect(fitTitle('one two three four five six seven eight nine ten', 100, 300, 0.6, 2).lines.length).toBeLessThanOrEqual(2);
  });
});

describe('positionY', () => {
  const B = { x: 0, y: 100, w: 500, h: 1000 };
  it('places a block at top, center or bottom of the box', () => {
    expect(positionY('top', B, 200)).toBe(100);
    expect(positionY('center', B, 200)).toBe(500);
    expect(positionY('bottom', B, 200)).toBe(900);
  });
});

describe('shiftCmds', () => {
  it('moves every command vertically', () => {
    const out = shiftCmds([
      { op: 'rect', x: 0, y: 1, w: 2, h: 3, fill: '#fff' },
      { op: 'line', x1: 0, y1: 1, x2: 5, y2: 2, stroke: '#fff', lineWidth: 1 },
      { op: 'circle', cx: 0, cy: 4, r: 2, fill: '#fff' },
      { op: 'path', points: [0, 1, 2, 3], stroke: '#fff', lineWidth: 1 },
      { op: 'text', text: 'x', x: 0, y: 7, font: '10px a', fill: '#fff' },
    ], 10);
    expect(out[0]).toMatchObject({ y: 11 });
    expect(out[1]).toMatchObject({ y1: 11, y2: 12 });
    expect(out[2]).toMatchObject({ cy: 14 });
    expect(out[3]).toMatchObject({ points: [0, 11, 2, 13] });
    expect(out[4]).toMatchObject({ y: 17 });
  });
});

describe('unit', () => {
  it('scales on the shorter side so both ratios match', () => {
    expect(unit(1080, 1920)).toBe(1);
    expect(unit(1920, 1080)).toBe(1);
    expect(unit(540, 960)).toBe(0.5);
  });
});
```

`app/tests/waveform.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { waveformCmds } from '../src/renderer/waveform';
import type { DrawCmd } from '../src/renderer/commands';
import type { WaveformStyle } from '../src/model/types';

const box = { x: 100, y: 200, w: 800, h: 160 };
const columns = Float32Array.from({ length: 120 }, (_, i) => 0.2 + 0.8 * Math.abs(Math.sin(i / 7)));
const colors = { base: '#ffffff', played: '#8c8cff' };
const styles: WaveformStyle[] = ['bars', 'mirror', 'oscilloscope', 'dots', 'radial'];

function inside(c: DrawCmd, pad: number) {
  const x0 = box.x - pad, x1 = box.x + box.w + pad, y0 = box.y - pad, y1 = box.y + box.h + pad;
  switch (c.op) {
    case 'rect': return c.x >= x0 && c.x + c.w <= x1 && c.y >= y0 && c.y + c.h <= y1;
    case 'circle': return c.cx - c.r >= x0 && c.cx + c.r <= x1 && c.cy - c.r >= y0 && c.cy + c.r <= y1;
    case 'line': return [c.x1, c.x2].every((x) => x >= x0 && x <= x1) && [c.y1, c.y2].every((y) => y >= y0 && y <= y1);
    case 'path': return c.points.every((v, k) => (k % 2 === 0 ? v >= x0 && v <= x1 : v >= y0 && v <= y1));
    default: return true;
  }
}

describe('waveformCmds', () => {
  it('none draws nothing', () => {
    expect(waveformCmds('none', box, columns, 0.5, colors)).toEqual([]);
  });
  for (const style of styles) {
    it(`${style} draws within its box`, () => {
      const cmds = waveformCmds(style, box, columns, 0.5, colors);
      expect(cmds.length).toBeGreaterThan(0);
      for (const c of cmds) expect(inside(c, 8)).toBe(true);
    });
  }
  it('dots colors played columns with the accent', () => {
    const cmds = waveformCmds('dots', box, columns, 0.5, colors);
    const accent = cmds.filter((c) => c.op === 'circle' && c.fill === colors.played).length;
    const base = cmds.filter((c) => c.op === 'circle' && c.fill === colors.base && (c.alpha ?? 1) === 1).length;
    expect(accent).toBeGreaterThan(0);
    expect(base).toBeGreaterThan(0);
  });
  it('progress 0 plays nothing, progress 1 plays everything (bars)', () => {
    const none = waveformCmds('bars', box, columns, 0, colors).filter((c) => c.op === 'rect' && c.fill === colors.played);
    const all = waveformCmds('bars', box, columns, 1, colors).filter((c) => c.op === 'rect' && c.fill === colors.base);
    expect(none).toHaveLength(0);
    expect(all).toHaveLength(0);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/helpers.test.ts tests/waveform.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement typefaces and layout types**

`app/src/layouts/typefaces.ts`:
```ts
import type { TypefaceId } from '../model/types';

export interface Typeface { id: TypefaceId; label: string; family: string; regular: number; bold: number; charW: number }

// Stand-in fonts (bundled). Replace the family and fontsource import to swap in final fonts.
export const typefaces: Typeface[] = [
  { id: 'grotesk', label: 'Grotesk', family: 'Space Grotesk', regular: 400, bold: 700, charW: 0.56 },
  { id: 'condensed', label: 'Condensed', family: 'Oswald', regular: 400, bold: 700, charW: 0.44 },
  { id: 'serif', label: 'Serif', family: 'Playfair Display', regular: 400, bold: 700, charW: 0.52 },
  { id: 'mono', label: 'Mono', family: 'JetBrains Mono', regular: 400, bold: 700, charW: 0.6 },
  { id: 'clean', label: 'Clean', family: 'Inter', regular: 400, bold: 700, charW: 0.56 },
  { id: 'tiktok', label: 'TikTok', family: 'Montserrat', regular: 400, bold: 800, charW: 0.64 },
];

export const META_FAMILY = 'JetBrains Mono';

export function getTypeface(id: TypefaceId): Typeface {
  return typefaces.find((t) => t.id === id) ?? typefaces[0];
}

export function fontString(tf: Typeface, weight: 'regular' | 'bold', size: number): string {
  return `${weight === 'bold' ? tf.bold : tf.regular} ${size}px "${tf.family}", sans-serif`;
}

export async function loadTypeface(tf: Typeface): Promise<void> {
  await Promise.all([
    document.fonts.load(fontString(tf, 'regular', 32)),
    document.fonts.load(fontString(tf, 'bold', 32)),
    document.fonts.load(`400 20px "${META_FAMILY}"`),
  ]);
}
```

`app/src/layouts/types.ts`:
```ts
import type { LayoutId, Position, Ratio, TextFields, WaveformStyle } from '../model/types';
import type { DrawCmd } from '../renderer/commands';
import type { Typeface } from './typefaces';

export interface LayoutInput {
  width: number; height: number; ratio: Ratio;
  text: TextFields; typeface: Typeface; accent: string;
  textScale: number; position: Position;
  waveform: { style: WaveformStyle; columns: Float32Array; progress: number };
  timeCurrent: string; timeTotal: string;
}

export interface LayoutDef {
  id: LayoutId; label: string; defaultPosition: Position;
  render(i: LayoutInput): DrawCmd[];
}
```

Edit `app/src/model/types.ts`: in `defaultProject.dials`, change `position: 'center'` to `position: 'top'`, and update the `resolveDials` default-case expectation is unaffected (it reads `defaultProject`).

- [ ] **Step 4: Implement helpers**

`app/src/layouts/helpers.ts`:
```ts
import type { Position } from '../model/types';
import type { DrawCmd } from '../renderer/commands';
import { fontString, META_FAMILY } from './typefaces';
import type { LayoutInput } from './types';

export const WHITE = '#FFFFFF';
export const INK = '#0A0A0A';

export interface Box { x: number; y: number; w: number; h: number }

export const unit = (w: number, h: number) => Math.min(w, h) / 1080;
export const contentBox = (w: number, h: number): Box => ({ x: w * 0.08, y: h * 0.08, w: w * 0.84, h: h * 0.84 });

export function positionY(position: Position, box: Box, blockH: number): number {
  if (position === 'top') return box.y;
  if (position === 'bottom') return box.y + box.h - blockH;
  return box.y + (box.h - blockH) / 2;
}

export function wrapLines(text: string, size: number, maxW: number, charW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  if (words.length === 0) return [''];
  const lines: string[] = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && next.length * size * charW > maxW) { lines.push(cur); cur = w; } else cur = next;
  }
  lines.push(cur);
  return lines;
}

export function fitTitle(text: string, startSize: number, maxW: number, charW: number, maxLines: number): { size: number; lines: string[] } {
  let size = startSize;
  const min = startSize * 0.35;
  for (;;) {
    const lines = wrapLines(text, size, maxW, charW);
    const widest = Math.max(...lines.map((l) => l.length * size * charW));
    if ((lines.length <= maxLines && widest <= maxW) || size <= min) return { size, lines: lines.slice(0, maxLines) };
    size *= 0.92;
  }
}

export function metaText(i: LayoutInput): string {
  const t = i.text;
  return [t.artist, t.showTempo ? t.tempo : '', t.showTempo ? t.key : ''].filter(Boolean).join('  ·  ').toUpperCase();
}

interface TOpts { bold?: boolean; fill?: string; align?: 'left' | 'center' | 'right'; meta?: boolean; spacing?: number; alpha?: number }

export function T(i: LayoutInput, text: string, x: number, y: number, size: number, o: TOpts = {}): DrawCmd {
  const font = o.meta ? `400 ${size}px "${META_FAMILY}", monospace` : fontString(i.typeface, o.bold ? 'bold' : 'regular', size);
  return { op: 'text', text, x, y, font, fill: o.fill ?? WHITE, align: o.align ?? 'left', letterSpacing: o.spacing, alpha: o.alpha };
}

export function drawLines(i: LayoutInput, lines: string[], x: number, y: number, size: number, o: TOpts = {}): DrawCmd[] {
  return lines.map((l, k) => T(i, l, x, y + k * size * 1.05, size, o));
}

export function shiftCmds(cmds: DrawCmd[], dy: number): DrawCmd[] {
  return cmds.map((c): DrawCmd => {
    switch (c.op) {
      case 'rect': return { ...c, y: c.y + dy };
      case 'line': return { ...c, y1: c.y1 + dy, y2: c.y2 + dy };
      case 'circle': return { ...c, cy: c.cy + dy };
      case 'path': return { ...c, points: c.points.map((v, k) => (k % 2 === 1 ? v + dy : v)) };
      case 'text': return { ...c, y: c.y + dy };
    }
  });
}

export function brackets(b: Box, len: number, lineWidth: number, color: string): DrawCmd[] {
  const l = (x1: number, y1: number, x2: number, y2: number): DrawCmd => ({ op: 'line', x1, y1, x2, y2, stroke: color, lineWidth, alpha: 0.85 });
  const x2 = b.x + b.w, y2 = b.y + b.h;
  return [
    l(b.x, b.y, b.x + len, b.y), l(b.x, b.y, b.x, b.y + len),
    l(x2, b.y, x2 - len, b.y), l(x2, b.y, x2, b.y + len),
    l(b.x, y2, b.x + len, y2), l(b.x, y2, b.x, y2 - len),
    l(x2, y2, x2 - len, y2), l(x2, y2, x2, y2 - len),
  ];
}
```

- [ ] **Step 5: Implement waveform styles**

`app/src/renderer/waveform.ts`:
```ts
import type { WaveformStyle } from '../model/types';
import type { Box } from '../layouts/helpers';
import type { DrawCmd } from './commands';

export function resample(columns: Float32Array, n: number): Float32Array {
  const out = new Float32Array(n);
  const span = columns.length / n;
  for (let i = 0; i < n; i++) {
    const a = Math.floor(i * span);
    const b = Math.max(a + 1, Math.floor((i + 1) * span));
    let max = 0;
    for (let k = a; k < b && k < columns.length; k++) if (columns[k] > max) max = columns[k];
    out[i] = max;
  }
  return out;
}

export function waveformCmds(
  style: WaveformStyle, box: Box, columns: Float32Array, progress: number, colors: { base: string; played: string },
): DrawCmd[] {
  const cmds: DrawCmd[] = [];
  const isPlayed = (i: number, n: number) => (i + 0.5) / n <= progress;
  const colorFor = (i: number, n: number) => (isPlayed(i, n) ? colors.played : colors.base);

  if (style === 'none') return cmds;

  if (style === 'bars' || style === 'mirror') {
    const barW = Math.max(3, box.w / 90);
    const gap = barW * 0.8;
    const n = Math.max(8, Math.floor(box.w / (barW + gap)));
    const a = resample(columns, n);
    for (let i = 0; i < n; i++) {
      const h = Math.max(2, a[i] * box.h);
      const x = box.x + i * (barW + gap);
      const y = style === 'bars' ? box.y + box.h - h : box.y + (box.h - h) / 2;
      cmds.push({ op: 'rect', x, y, w: barW, h, fill: colorFor(i, n) });
    }
    return cmds;
  }

  if (style === 'oscilloscope') {
    const n = Math.max(16, Math.min(240, Math.floor(box.w / 4)));
    const a = resample(columns, n);
    const cy = box.y + box.h / 2;
    const pts: number[] = [];
    for (let i = 0; i < n; i++) pts.push(box.x + (i * box.w) / (n - 1), cy + (i % 2 === 0 ? -1 : 1) * (a[i] * box.h) / 2);
    const split = Math.max(0, Math.min(n - 1, Math.floor(progress * (n - 1))));
    const lw = Math.max(2, box.h / 40);
    if (split >= 1) cmds.push({ op: 'path', points: pts.slice(0, (split + 1) * 2), stroke: colors.played, lineWidth: lw });
    if (split < n - 1) cmds.push({ op: 'path', points: pts.slice(split * 2), stroke: colors.base, lineWidth: lw });
    return cmds;
  }

  if (style === 'dots') {
    const rows = 8;
    const sp = box.h / rows;
    const cols = Math.max(4, Math.floor(box.w / sp));
    const a = resample(columns, cols);
    const x0 = box.x + (box.w - cols * sp) / 2;
    for (let i = 0; i < cols; i++) {
      const lit = Math.max(1, Math.round(a[i] * rows));
      for (let r = 0; r < rows; r++) {
        const on = r < lit;
        cmds.push({
          op: 'circle', cx: x0 + sp * (i + 0.5), cy: box.y + box.h - sp * (r + 0.5), r: sp * 0.22,
          fill: on ? colorFor(i, cols) : colors.base, alpha: on ? 1 : 0.16,
        });
      }
    }
    return cmds;
  }

  // radial
  const cx = box.x + box.w / 2, cy = box.y + box.h / 2;
  const half = Math.min(box.w, box.h) / 2;
  const n = 90;
  const a = resample(columns, n);
  const r0 = half * 0.44;
  const maxLen = half - r0 - 2;
  const lw = Math.max(2, (2 * Math.PI * r0) / n * 0.5);
  for (let i = 0; i < n; i++) {
    const ang = (i / n) * Math.PI * 2 - Math.PI / 2;
    const len = Math.max(2, a[i] * maxLen);
    cmds.push({
      op: 'line', x1: cx + Math.cos(ang) * r0, y1: cy + Math.sin(ang) * r0,
      x2: cx + Math.cos(ang) * (r0 + len), y2: cy + Math.sin(ang) * (r0 + len),
      stroke: colorFor(i, n), lineWidth: lw, cap: 'round',
    });
  }
  return cmds;
}
```

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS.

```bash
git add app && git commit -m "feat: typefaces, layout helpers and six waveform styles"
```

---

### Task 8: Layouts, part 1 (Spec Sheet, Minimal, Plain caption, Headline, Poster)

**Files:**
- Create: `app/src/layouts/specSheet.ts`, `minimal.ts`, `plainCaption.ts`, `headline.ts`, `poster.ts`
- Create: `app/tests/fixtures.ts`
- Test: `app/tests/layouts.part1.test.ts`

**Interfaces:**
- Consumes: `LayoutInput`, `LayoutDef`, helpers, `waveformCmds` (Task 7)
- Produces: exported `specSheet`, `minimal`, `plainCaption`, `headline`, `poster`, each a `LayoutDef`. `makeInput(over?: Partial<LayoutInput>, ratio?: Ratio): LayoutInput` in `tests/fixtures.ts`.

All layouts follow one pattern: build content with a relative `y` cursor starting at 0, then `shiftCmds(content, positionY(i.position, box, y))` so the Position dial moves the whole block between top, center and bottom. Structure (frames, bars) is added unshifted. Text boxes use top baseline. Sizes scale with `U = unit(w, h)` and `s = i.textScale`.

- [ ] **Step 1: Write fixtures and the failing test**

`app/tests/fixtures.ts`:
```ts
import type { Ratio } from '../src/model/types';
import { canvasSize } from '../src/model/ratio';
import { getTypeface } from '../src/layouts/typefaces';
import type { LayoutInput } from '../src/layouts/types';

export function makeInput(over: Partial<LayoutInput> = {}, ratio: Ratio = '9:16'): LayoutInput {
  const { width, height } = canvasSize(ratio);
  return {
    width, height, ratio,
    text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true },
    typeface: getTypeface('grotesk'), accent: '#8C8CFF',
    textScale: 1, position: 'center',
    waveform: { style: 'dots', columns: Float32Array.from({ length: 120 }, (_, i) => 0.2 + 0.8 * Math.abs(Math.sin(i / 7))), progress: 0.3 },
    timeCurrent: '00:04', timeTotal: '00:15',
    ...over,
  };
}
```

`app/tests/layouts.part1.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import type { DrawCmd } from '../src/renderer/commands';
import type { LayoutDef } from '../src/layouts/types';
import { specSheet } from '../src/layouts/specSheet';
import { minimal } from '../src/layouts/minimal';
import { plainCaption } from '../src/layouts/plainCaption';
import { headline } from '../src/layouts/headline';
import { poster } from '../src/layouts/poster';
import { makeInput } from './fixtures';
import type { Position, Ratio } from '../src/model/types';

const LONG = 'A Very Long Track Title That Needs Wrapping Across Several Lines';

export function checkInvariants(def: LayoutDef) {
  for (const ratio of ['9:16', '16:9'] as Ratio[]) {
    for (const position of ['top', 'center', 'bottom'] as Position[]) {
      for (const title of ['Your Track', LONG]) {
        const i = makeInput({ position, text: { ...makeInput().text, title } }, ratio);
        const cmds = def.render(i);
        it(`${def.id} ${ratio} ${position} "${title.slice(0, 8)}" stays on canvas and is finite`, () => {
          expect(cmds.length).toBeGreaterThan(0);
          for (const c of cmds as DrawCmd[]) {
            const nums = Object.values(c).filter((v) => typeof v === 'number') as number[];
            for (const n of nums) expect(Number.isFinite(n)).toBe(true);
            if (c.op === 'text') {
              const size = Number(/(\d+(?:\.\d+)?)px/.exec(c.font)![1]);
              expect(c.y).toBeGreaterThanOrEqual(-1);
              expect(c.y + size).toBeLessThanOrEqual(i.height + 1);
              expect(c.x).toBeGreaterThanOrEqual(-1);
              expect(c.x).toBeLessThanOrEqual(i.width + 1);
            }
          }
        });
      }
    }
  }
}

describe('layouts part 1', () => {
  for (const def of [specSheet, minimal, plainCaption, headline, poster]) {
    describe(def.id, () => {
      checkInvariants(def);
      it('has a label and default position', () => {
        expect(def.label.length).toBeGreaterThan(0);
        expect(['top', 'center', 'bottom']).toContain(def.defaultPosition);
      });
    });
  }
  it('plain caption never draws a waveform', () => {
    expect(plainCaption.render(makeInput()).some((c) => c.op === 'circle' || c.op === 'path')).toBe(false);
  });
  it('spec sheet draws four corner brackets (8 lines)', () => {
    expect(specSheet.render(makeInput()).filter((c) => c.op === 'line')).toHaveLength(8 + 1); // brackets + hairline rule
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/layouts.part1.test.ts`
Expected: FAIL (layout modules missing).

- [ ] **Step 3: Implement Spec Sheet** (matches the user's screenshot: corner brackets, large title, hairline rule, dot-matrix waveform, mono timestamps)

`app/src/layouts/specSheet.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, brackets, drawLines, fitTitle, metaText, positionY, shiftCmds, unit } from './helpers';

export const specSheet: LayoutDef = {
  id: 'spec-sheet', label: 'Spec sheet', defaultPosition: 'top',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale;
    const F = i.ratio === '9:16' ? { x: 0.066 * w, y: 0.13 * h, w: 0.868 * w, h: 0.64 * h } : { x: 0.06 * w, y: 0.12 * h, w: 0.88 * w, h: 0.76 * h };
    const pad = 36 * U;
    const inner = { x: F.x + pad, y: F.y + pad, w: F.w - 2 * pad, h: F.h - 2 * pad };
    const c: DrawCmd[] = [];
    let y = 0;
    if (i.text.smallCaps) {
      const sz = 22 * U * s;
      c.push(T(i, i.text.smallCaps.toUpperCase(), inner.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.8 }));
      y += sz * 2;
    }
    const title = fitTitle(i.text.title, 100 * U * s, inner.w, i.typeface.charW, 2);
    c.push(...drawLines(i, title.lines, inner.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 36 * U;
    c.push({ op: 'line', x1: inner.x, y1: y, x2: inner.x + inner.w, y2: y, stroke: WHITE, lineWidth: Math.max(1, 2 * U), alpha: 0.6 });
    y += 56 * U;
    if (i.waveform.style !== 'none') {
      const wh = 150 * U;
      c.push(...waveformCmds(i.waveform.style, { x: inner.x, y, w: inner.w, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
      y += wh + 18 * U;
      const sz = 22 * U * s;
      c.push(T(i, i.timeCurrent, inner.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.75 }));
      c.push(T(i, i.timeTotal, inner.x + inner.w, y, sz, { meta: true, align: 'right', spacing: 2 * U, alpha: 0.75 }));
      y += sz * 1.8;
    }
    const meta = metaText(i);
    if (meta) {
      const sz = 22 * U * s;
      c.push(T(i, meta, inner.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.8 }));
      y += sz * 1.2;
    }
    return [...brackets(F, 32 * U, Math.max(2, 2 * U), WHITE), ...shiftCmds(c, positionY(i.position, inner, y))];
  },
};
```

- [ ] **Step 4: Implement Minimal, Plain caption, Headline, Poster**

`app/src/layouts/minimal.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, fitTitle, metaText, positionY, shiftCmds, unit } from './helpers';

export const minimal: LayoutDef = {
  id: 'minimal', label: 'Minimal', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title, 72 * U * s, B.w * 0.8, i.typeface.charW, 2);
    title.lines.forEach((l, k) => c.push(T(i, l, w / 2, y + k * title.size * 1.05, title.size, { bold: true, align: 'center' })));
    y += title.lines.length * title.size * 1.05 + 28 * U;
    c.push({ op: 'line', x1: w / 2 - B.w * 0.17, y1: y, x2: w / 2 + B.w * 0.17, y2: y, stroke: WHITE, lineWidth: Math.max(1, 2 * U), alpha: 0.7 });
    y += 36 * U;
    if (i.waveform.style !== 'none') {
      const wh = 70 * U, ww = B.w * 0.6;
      c.push(...waveformCmds(i.waveform.style, { x: w / 2 - ww / 2, y, w: ww, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
      y += wh + 24 * U;
    }
    const meta = metaText(i);
    if (meta) {
      const sz = 22 * U * s;
      c.push(T(i, meta, w / 2, y, sz, { meta: true, align: 'center', spacing: 2 * U, alpha: 0.75 }));
      y += sz * 1.2;
    }
    return shiftCmds(c, positionY(i.position, B, y));
  },
};
```

`app/src/layouts/plainCaption.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import type { LayoutDef } from './types';
import { T, contentBox, drawLines, fitTitle, positionY, shiftCmds, unit } from './helpers';

export const plainCaption: LayoutDef = {
  id: 'plain-caption', label: 'Plain caption', defaultPosition: 'bottom',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title, 84 * U * s, B.w, i.typeface.charW, 3);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 14 * U;
    if (i.text.artist) {
      const sz = 40 * U * s;
      c.push(T(i, i.text.artist, B.x, y, sz, { alpha: 0.9 }));
      y += sz * 1.2;
    }
    return shiftCmds(c, positionY(i.position, B, y));
  },
};
```

`app/src/layouts/headline.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, positionY, shiftCmds, unit } from './helpers';

export const headline: LayoutDef = {
  id: 'headline', label: 'Headline', defaultPosition: 'top',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const waveH = i.waveform.style === 'none' ? 0 : 240 * U;
    const textBox = { ...B, h: B.h - waveH - (waveH ? 40 * U : 0) };
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title, 140 * U * s, B.w, i.typeface.charW, 3);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 20 * U;
    if (i.text.artist) {
      const sz = 42 * U * s;
      c.push(T(i, i.text.artist, B.x, y, sz, { alpha: 0.9 }));
      y += sz * 1.2;
    }
    const out = shiftCmds(c, positionY(i.position, textBox, y));
    if (waveH) out.push(...waveformCmds(i.waveform.style, { x: B.x, y: B.y + B.h - waveH, w: B.w, h: waveH }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
    return out;
  },
};
```

`app/src/layouts/poster.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, metaText, positionY, shiftCmds, unit } from './helpers';

export const poster: LayoutDef = {
  id: 'poster', label: 'Poster', defaultPosition: 'bottom',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    let y = 0;
    const title = fitTitle(i.text.title.toUpperCase(), 230 * U * s, B.w, i.typeface.charW, 4);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 28 * U;
    const meta = metaText(i);
    if (meta) {
      const sz = 30 * U * s;
      c.push(T(i, meta, B.x, y, sz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
      y += sz * 1.6;
    }
    if (i.waveform.style !== 'none') {
      const wh = 80 * U;
      c.push(...waveformCmds(i.waveform.style, { x: B.x, y, w: B.w, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
      y += wh;
    }
    return shiftCmds(c, positionY(i.position, B, y));
  },
};
```

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS. If an invariant fails for a long title or the 16:9 ratio, fix the layout's sizes (not the test) so text stays on canvas.

```bash
git add app && git commit -m "feat: Spec Sheet, Minimal, Plain caption, Headline and Poster layouts"
```

---

### Task 9: Layouts, part 2, registry, scene builder, visual gallery

**Files:**
- Create: `app/src/layouts/editorial.ts`, `vinyl.ts`, `captionBox.ts`, `letterbox.ts`, `waveformCard.ts`, `registry.ts`, `app/src/renderer/scene.ts`, `app/src/dev/LayoutGallery.tsx`
- Modify: `app/src/App.tsx` (render gallery on `#layouts`), `app/tests/layouts.part1.test.ts` (rename to `layouts.test.ts`, iterate the registry)
- Test: `app/tests/layouts.test.ts`, `app/tests/layouts.snapshot.test.ts`

**Interfaces:**
- Produces:
  - `editorial`, `vinyl`, `captionBox`, `letterbox`, `waveformCard`: `LayoutDef`
  - `layouts: LayoutDef[]` (all 10, in the order Poster, Headline, Minimal, Vinyl, Editorial, Spec sheet, Caption box, Plain caption, Letterbox, Waveform card), `getLayout(id: LayoutId): LayoutDef`
  - `buildLayoutCommands(project: Project, ratio: Ratio, width: number, height: number, fs: FrameState, columns: Float32Array): DrawCmd[]`
  - `WAVE_COLUMNS = 120` (the column count callers pass to `clipPeaks`)

- [ ] **Step 1: Implement the five remaining layouts**

`app/src/layouts/editorial.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, drawLines, fitTitle, positionY, shiftCmds, unit } from './helpers';

export const editorial: LayoutDef = {
  id: 'editorial', label: 'Editorial', defaultPosition: 'top',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const c: DrawCmd[] = [];
    let y = 0;
    if (i.text.smallCaps) {
      const sz = 22 * U * s;
      c.push(T(i, i.text.smallCaps.toUpperCase(), B.x, y, sz, { meta: true, spacing: 3 * U, alpha: 0.85 }));
      y += sz * 2;
    }
    const title = fitTitle(i.text.title, 170 * U * s, B.w, i.typeface.charW, 3);
    c.push(...drawLines(i, title.lines, B.x, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 36 * U;
    c.push({ op: 'line', x1: B.x, y1: y, x2: B.x + B.w, y2: y, stroke: WHITE, lineWidth: Math.max(2, 3 * U) });
    y += 30 * U;
    const sz = 38 * U * s;
    if (i.text.artist) c.push(T(i, `by ${i.text.artist}`, B.x, y, sz));
    const right = i.text.showTempo ? [i.text.tempo, i.text.key].filter(Boolean).join('  ·  ').toUpperCase() : '';
    if (right) c.push(T(i, right, B.x + B.w, y + sz * 0.15, 24 * U * s, { meta: true, align: 'right', spacing: 2 * U, alpha: 0.85 }));
    y += sz * 1.4 + 40 * U;
    if (i.waveform.style !== 'none') {
      const wh = 70 * U;
      c.push(...waveformCmds(i.waveform.style, { x: B.x, y, w: B.w, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
      y += wh;
    }
    return shiftCmds(c, positionY(i.position, B, y));
  },
};
```

`app/src/layouts/vinyl.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { INK, T, WHITE, contentBox, fitTitle, metaText, positionY, unit } from './helpers';

export const vinyl: LayoutDef = {
  id: 'vinyl', label: 'Vinyl', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const portrait = i.ratio === '9:16';
    const R = portrait ? B.w * 0.46 : B.h * 0.44;
    const textW = portrait ? B.w : B.x + B.w - (B.x + 2 * R + 90 * U);

    const title = fitTitle(i.text.title, 76 * U * s, textW, i.typeface.charW, 2);
    const meta = metaText(i);
    const metaSz = 26 * U * s;
    const textH = title.lines.length * title.size * 1.05 + (meta ? 16 * U + metaSz * 1.2 : 0);

    let cx: number, cy: number, tx: number, ty: number;
    if (portrait) {
      const total = 2 * R + 56 * U + textH;
      const top = positionY(i.position, B, total);
      cx = w / 2; cy = top + R; tx = w / 2; ty = top + 2 * R + 56 * U;
    } else {
      cx = B.x + R; cy = positionY(i.position, B, 2 * R) + R;
      tx = cx + R + 90 * U; ty = positionY(i.position, B, textH);
    }

    const c: DrawCmd[] = [
      { op: 'circle', cx, cy, r: R, fill: INK, stroke: '#2A2A2A', lineWidth: 3 * U },
    ];
    for (let k = 0; k < 5; k++) c.push({ op: 'circle', cx, cy, r: R * (0.52 + 0.09 * k), stroke: WHITE, lineWidth: Math.max(1, U), alpha: 0.07 });
    c.push({ op: 'circle', cx, cy, r: R * 0.3, fill: i.accent });
    c.push({ op: 'circle', cx, cy, r: R * 0.035, fill: INK });
    if (i.waveform.style !== 'none') {
      const d = R * 0.96;
      c.push(...waveformCmds('radial', { x: cx - d, y: cy - d, w: 2 * d, h: 2 * d }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
    }
    const align = portrait ? 'center' : 'left';
    title.lines.forEach((l, k) => c.push(T(i, l, tx, ty + k * title.size * 1.05, title.size, { bold: true, align })));
    if (meta) c.push(T(i, meta, tx, ty + title.lines.length * title.size * 1.05 + 16 * U, metaSz, { meta: true, align, spacing: 2 * U, alpha: 0.85 }));
    return c;
  },
};
```

`app/src/layouts/captionBox.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { INK, T, WHITE, contentBox, drawLines, fitTitle, metaText, positionY, shiftCmds, unit } from './helpers';

export const captionBox: LayoutDef = {
  id: 'caption-box', label: 'Caption box', defaultPosition: 'bottom',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const boxW = i.ratio === '9:16' ? B.w : B.w * 0.62;
    const pad = 44 * U;
    const innerW = boxW - 2 * pad;
    const c: DrawCmd[] = [];
    let y = pad;
    if (i.text.smallCaps) {
      const sz = 22 * U * s;
      c.push(T(i, i.text.smallCaps.toUpperCase(), B.x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.8 }));
      y += sz * 1.8;
    }
    const title = fitTitle(i.text.title, 76 * U * s, innerW, i.typeface.charW, 2);
    c.push(...drawLines(i, title.lines, B.x + pad, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 10 * U;
    const meta = metaText(i);
    if (meta) {
      const sz = 24 * U * s;
      c.push(T(i, meta, B.x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
      y += sz * 1.6;
    }
    if (i.waveform.style !== 'none') {
      y += 10 * U;
      const wh = 90 * U;
      c.push(...waveformCmds(i.waveform.style, { x: B.x + pad, y, w: innerW, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
      y += wh;
    }
    y += pad;
    const frame: DrawCmd[] = [
      { op: 'rect', x: B.x, y: 0, w: boxW, h: y, fill: INK, alpha: 0.72 },
      { op: 'rect', x: B.x, y: 0, w: boxW, h: y, stroke: WHITE, lineWidth: Math.max(2, 2 * U) },
    ];
    return shiftCmds([...frame, ...c], positionY(i.position, B, y));
  },
};
```

`app/src/layouts/letterbox.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { T, WHITE, contentBox, fitTitle, metaText, unit } from './helpers';

export const letterbox: LayoutDef = {
  id: 'letterbox', label: 'Letterbox', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const bar = Math.round(h * 0.18);
    const c: DrawCmd[] = [
      { op: 'rect', x: 0, y: 0, w, h: bar, fill: '#000000' },
      { op: 'rect', x: 0, y: h - bar, w, h: bar, fill: '#000000' },
    ];
    const title = fitTitle(i.text.title, 64 * U * s, B.w, i.typeface.charW, 1);
    c.push(T(i, title.lines[0], B.x, (bar - title.size) / 2, title.size, { bold: true }));
    const meta = metaText(i);
    const msz = 22 * U * s;
    const bottomTop = h - bar;
    if (meta) c.push(T(i, meta, B.x, bottomTop + bar * 0.14, msz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
    if (i.waveform.style !== 'none') {
      const top = bottomTop + bar * 0.14 + (meta ? msz * 1.8 : 0);
      const wh = Math.max(12 * U, h - bar * 0.12 - top);
      c.push(...waveformCmds(i.waveform.style, { x: B.x, y: top, w: B.w, h: Math.min(wh, bar * 0.5) }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
    }
    return c;
  },
};
```

`app/src/layouts/waveformCard.ts`:
```ts
import type { DrawCmd } from '../renderer/commands';
import { waveformCmds } from '../renderer/waveform';
import type { LayoutDef } from './types';
import { INK, T, WHITE, contentBox, drawLines, fitTitle, metaText, positionY, shiftCmds, unit } from './helpers';

export const waveformCard: LayoutDef = {
  id: 'waveform-card', label: 'Waveform card', defaultPosition: 'center',
  render(i) {
    const { width: w, height: h } = i;
    const U = unit(w, h), s = i.textScale, B = contentBox(w, h);
    const cardW = i.ratio === '9:16' ? B.w : B.w * 0.6;
    const x = (w - cardW) / 2;
    const pad = 48 * U;
    const innerW = cardW - 2 * pad;
    const c: DrawCmd[] = [];
    let y = pad;
    const title = fitTitle(i.text.title, 70 * U * s, innerW, i.typeface.charW, 2);
    c.push(...drawLines(i, title.lines, x + pad, y, title.size, { bold: true }));
    y += title.lines.length * title.size * 1.05 + 10 * U;
    const meta = metaText(i);
    if (meta) {
      const sz = 24 * U * s;
      c.push(T(i, meta, x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.85 }));
      y += sz * 1.8;
    }
    if (i.waveform.style !== 'none') {
      y += 12 * U;
      const wh = (i.ratio === '9:16' ? 240 : 190) * U;
      c.push(...waveformCmds(i.waveform.style, { x: x + pad, y, w: innerW, h: wh }, i.waveform.columns, i.waveform.progress, { base: WHITE, played: i.accent }));
      y += wh + 16 * U;
      const sz = 22 * U * s;
      c.push(T(i, i.timeCurrent, x + pad, y, sz, { meta: true, spacing: 2 * U, alpha: 0.75 }));
      c.push(T(i, i.timeTotal, x + pad + innerW, y, sz, { meta: true, align: 'right', spacing: 2 * U, alpha: 0.75 }));
      y += sz * 1.4;
    }
    y += pad;
    const card: DrawCmd = { op: 'rect', x, y: 0, w: cardW, h: y, fill: INK, alpha: 0.8, radius: 28 * U };
    return shiftCmds([card, ...c], positionY(i.position, B, y));
  },
};
```

- [ ] **Step 2: Registry and scene builder**

`app/src/layouts/registry.ts`:
```ts
import type { LayoutId } from '../model/types';
import type { LayoutDef } from './types';
import { poster } from './poster';
import { headline } from './headline';
import { minimal } from './minimal';
import { vinyl } from './vinyl';
import { editorial } from './editorial';
import { specSheet } from './specSheet';
import { captionBox } from './captionBox';
import { plainCaption } from './plainCaption';
import { letterbox } from './letterbox';
import { waveformCard } from './waveformCard';

export const layouts: LayoutDef[] = [poster, headline, minimal, vinyl, editorial, specSheet, captionBox, plainCaption, letterbox, waveformCard];

export function getLayout(id: LayoutId): LayoutDef {
  return layouts.find((l) => l.id === id) ?? specSheet;
}
```

`app/src/renderer/scene.ts`:
```ts
import type { FrameState } from '../engine/frameState';
import { getLayout } from '../layouts/registry';
import { getTypeface } from '../layouts/typefaces';
import { formatTime } from '../model/format';
import type { Project, Ratio } from '../model/types';
import type { DrawCmd } from './commands';

export const WAVE_COLUMNS = 120;

export function buildLayoutCommands(project: Project, ratio: Ratio, width: number, height: number, fs: FrameState, columns: Float32Array): DrawCmd[] {
  return getLayout(project.layoutId).render({
    width, height, ratio,
    text: project.text, typeface: getTypeface(project.typefaceId), accent: project.accent,
    textScale: fs.textScale, position: fs.position,
    waveform: { style: project.waveformStyle, columns, progress: fs.progress },
    timeCurrent: formatTime(fs.clipT), timeTotal: formatTime(fs.clipDur),
  });
}
```

- [ ] **Step 3: Turn the part 1 test into a registry-wide test**

Rename `app/tests/layouts.part1.test.ts` to `app/tests/layouts.test.ts` (`git mv`). Replace its imports of the five layouts and its `describe('layouts part 1', ...)` loop with:
```ts
import { layouts } from '../src/layouts/registry';
import { specSheet } from '../src/layouts/specSheet';
import { plainCaption } from '../src/layouts/plainCaption';
```
and loop `for (const def of layouts)`. Keep `checkInvariants`, the plain-caption and spec-sheet tests, and add:
```ts
it('registers all ten layouts with unique ids', () => {
  expect(layouts).toHaveLength(10);
  expect(new Set(layouts.map((l) => l.id)).size).toBe(10);
});
```

- [ ] **Step 4: Add the snapshot test**

`app/tests/layouts.snapshot.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { layouts } from '../src/layouts/registry';
import { makeInput } from './fixtures';
import type { Ratio } from '../src/model/types';

describe('layout draw-command snapshots', () => {
  for (const def of layouts) {
    for (const ratio of ['9:16', '16:9'] as Ratio[]) {
      it(`${def.id} ${ratio}`, () => {
        expect(def.render(makeInput({ position: def.defaultPosition }, ratio))).toMatchSnapshot();
      });
    }
  }
});
```

- [ ] **Step 5: Add the visual gallery**

`app/src/dev/LayoutGallery.tsx`:
```tsx
import { useEffect, useRef } from 'react';
import { canvasSize } from '../model/ratio';
import { executeCommands } from '../renderer/commands';
import { layouts } from '../layouts/registry';
import { getTypeface, loadTypeface } from '../layouts/typefaces';
import { formatTime } from '../model/format';
import type { Ratio } from '../model/types';

const columns = Float32Array.from({ length: 120 }, (_, k) => 0.2 + 0.8 * Math.abs(Math.sin(k / 7)));

function Tile({ id, ratio }: { id: string; ratio: Ratio }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const def = layouts.find((l) => l.id === id)!;
    const tf = getTypeface('grotesk');
    loadTypeface(tf).then(() => {
      const { width, height } = canvasSize(ratio);
      const ctx = ref.current!.getContext('2d')!;
      ctx.fillStyle = '#10182c'; ctx.fillRect(0, 0, width, height);
      ctx.fillStyle = '#1c4fb8'; ctx.globalAlpha = 0.5; ctx.fillRect(width * 0.5, height * 0.4, width * 0.5, height * 0.6); ctx.globalAlpha = 1;
      executeCommands(ctx, def.render({
        width, height, ratio,
        text: { smallCaps: 'NEW RELEASE', title: 'Your Track', artist: 'Artist Name', tempo: '128 BPM', key: 'A MINOR', showTempo: true },
        typeface: tf, accent: '#8C8CFF', textScale: 1, position: def.defaultPosition,
        waveform: { style: 'dots', columns, progress: 0.3 }, timeCurrent: formatTime(4), timeTotal: formatTime(15),
      }));
    });
  }, [id, ratio]);
  const { width, height } = canvasSize(ratio);
  return <canvas ref={ref} width={width} height={height} style={{ width: ratio === '9:16' ? 180 : 320, height: ratio === '9:16' ? 320 : 180 }} />;
}

export function LayoutGallery() {
  return (
    <div style={{ padding: 24, display: 'grid', gap: 24 }}>
      {layouts.map((l) => (
        <div key={l.id}>
          <h3 style={{ fontFamily: 'var(--font-display)', textTransform: 'uppercase' }}>{l.label}</h3>
          <div style={{ display: 'flex', gap: 16, alignItems: 'flex-start' }}>
            <Tile id={l.id} ratio="9:16" /><Tile id={l.id} ratio="16:9" />
          </div>
        </div>
      ))}
    </div>
  );
}
```
Modify `app/src/App.tsx` to also return `<LayoutGallery />` when `location.hash === '#layouts'`.

- [ ] **Step 6: Run tests, look at the gallery, then write snapshots**

Run: `npx vitest run tests/layouts.test.ts && npx tsc --noEmit`
Expected: PASS. Open `http://localhost:<port>/#layouts` in the preview browser and compare each tile against the approved first-pass wireframes (`.superpowers/brainstorm/*/content/layouts-v1.html`) and the user's Spec Sheet screenshot. Fix anything that looks wrong or overlaps in either ratio. Only when the gallery looks right, run `npx vitest run tests/layouts.snapshot.test.ts` (first run writes the snapshots) and commit them.

- [ ] **Step 7: Commit**

```bash
git add app && git commit -m "feat: remaining five layouts, layout registry, scene builder, visual gallery and snapshots"
```

---

### Task 10: Media — loop crossfade math, import, drawable sources

**Files:**
- Create: `app/src/media/mediaTypes.ts`, `loop.ts`, `import.ts`, `sources.ts`
- Test: `app/tests/loop.test.ts`, `app/tests/mediaImport.test.ts`

**Interfaces:**
- Produces:
  - `interface MediaItem { id; name; kind: 'image' | 'video'; file: File; url: string; width; height; duration; tags: string[]; thumb: string; inPoint: number; outPoint: number }` (images: `duration`/`inPoint`/`outPoint` are 0)
  - `interface LoopLayer { time: number; alpha: number; slot: 0 | 1 }`, `loopLayers(t: number, length: number, fade: number): LoopLayer[]` — layers in draw order (bottom first); `time` is seconds into the looped range
  - `mediaKind(file: File): 'image' | 'video' | null`, `importFiles(files: File[]): Promise<{ items: MediaItem[]; rejected: { name: string; reason: string }[] }>`, `filesFromDataTransfer(dt: DataTransfer): Promise<File[]>`
  - `previewLayers(item: MediaItem | null, clipT: number, playing: boolean): BackgroundLayer[]`, `exportLayers(item: MediaItem | null, clipT: number): Promise<BackgroundLayer[]>`, `preloadImage(item: MediaItem): void`, `releaseMedia(id: string): void`

- [ ] **Step 1: Write failing tests**

`app/tests/loop.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { loopLayers } from '../src/media/loop';

describe('loopLayers', () => {
  it('plays straight through the first cycle', () => {
    expect(loopLayers(5, 10, 2)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
  });
  it('crossfades the tail of the previous cycle into the head of the next', () => {
    // period = 8; t = 9 is 1s into cycle 1, so cycle 0 is at 9s and fading out
    expect(loopLayers(9, 10, 2)).toEqual([
      { time: 9, alpha: 1, slot: 0 },
      { time: 1, alpha: 0.5, slot: 1 },
    ]);
  });
  it('is a single layer between crossfades and alternates slots', () => {
    expect(loopLayers(12, 10, 2)).toEqual([{ time: 4, alpha: 1, slot: 1 }]);
    expect(loopLayers(20, 10, 2)).toEqual([{ time: 4, alpha: 1, slot: 0 }]);
  });
  it('time never exceeds the loop length', () => {
    for (let t = 0; t < 100; t += 0.37) for (const l of loopLayers(t, 10, 2)) expect(l.time).toBeLessThanOrEqual(10 + 1e-9);
  });
  it('falls back to a hard loop for short clips or zero fade', () => {
    expect(loopLayers(25, 10, 0)).toEqual([{ time: 5, alpha: 1, slot: 0 }]);
    expect(loopLayers(7, 3, 2)).toEqual([{ time: 1, alpha: 1, slot: 0 }]);
  });
});
```

`app/tests/mediaImport.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { mediaKind } from '../src/media/import';

describe('mediaKind', () => {
  it('detects by mime type', () => {
    expect(mediaKind(new File([], 'a.bin', { type: 'image/png' }))).toBe('image');
    expect(mediaKind(new File([], 'a.bin', { type: 'video/mp4' }))).toBe('video');
  });
  it('falls back to the extension', () => {
    expect(mediaKind(new File([], 'clip.MOV'))).toBe('video');
    expect(mediaKind(new File([], 'pic.JPG'))).toBe('image');
  });
  it('rejects other files', () => {
    expect(mediaKind(new File([], 'notes.txt', { type: 'text/plain' }))).toBeNull();
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/loop.test.ts tests/mediaImport.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement types and loop math**

`app/src/media/mediaTypes.ts`:
```ts
export interface MediaItem {
  id: string; name: string; kind: 'image' | 'video';
  file: File; url: string; width: number; height: number; duration: number;
  tags: string[]; thumb: string; inPoint: number; outPoint: number;
}
```

`app/src/media/loop.ts`:
```ts
export interface LoopLayer { time: number; alpha: number; slot: 0 | 1 }

/** Cycle j starts at j*(length-fade) and the next cycle fades in over the last `fade` seconds of the previous one. */
export function loopLayers(t: number, length: number, fade: number): LoopLayer[] {
  if (length <= 0) return [{ time: 0, alpha: 1, slot: 0 }];
  if (fade <= 0 || length <= fade * 2) return [{ time: t % length, alpha: 1, slot: 0 }];
  const period = length - fade;
  const j = Math.floor(t / period);
  const local = t - j * period;
  const slot = (j % 2) as 0 | 1;
  if (j >= 1 && local < fade) {
    return [
      { time: local + period, alpha: 1, slot: ((j - 1) % 2) as 0 | 1 },
      { time: local, alpha: local / fade, slot },
    ];
  }
  return [{ time: local, alpha: 1, slot }];
}
```

- [ ] **Step 4: Implement import**

`app/src/media/import.ts`:
```ts
import { coverRect } from './crop';
import type { MediaItem } from './mediaTypes';

const IMAGE_EXT = /\.(png|jpe?g|webp|gif|bmp|avif)$/i;
const VIDEO_EXT = /\.(mp4|m4v|mov|webm|mkv)$/i;

export function mediaKind(file: File): 'image' | 'video' | null {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('video/')) return 'video';
  if (IMAGE_EXT.test(file.name)) return 'image';
  if (VIDEO_EXT.test(file.name)) return 'video';
  return null;
}

function thumbFrom(source: CanvasImageSource, w: number, h: number): string {
  const c = document.createElement('canvas');
  c.width = 160; c.height = 90;
  const r = coverRect(w, h, 160, 90, { x: 0.5, y: 0.5 });
  c.getContext('2d')!.drawImage(source, r.sx, r.sy, r.sw, r.sh, 0, 0, 160, 90);
  return c.toDataURL('image/jpeg', 0.7);
}

function loadVideo(url: string): Promise<HTMLVideoElement> {
  return new Promise((resolve, reject) => {
    const v = document.createElement('video');
    v.muted = true; v.preload = 'auto';
    v.onloadeddata = () => resolve(v);
    v.onerror = () => reject(new Error('decode'));
    v.src = url;
  });
}

function seekVideo(v: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    v.onseeked = () => resolve();
    v.currentTime = t;
  });
}

export async function importFiles(files: File[]): Promise<{ items: MediaItem[]; rejected: { name: string; reason: string }[] }> {
  const items: MediaItem[] = [];
  const rejected: { name: string; reason: string }[] = [];
  for (const file of files) {
    const kind = mediaKind(file);
    if (!kind) { rejected.push({ name: file.name, reason: 'Not an image or video file.' }); continue; }
    const url = URL.createObjectURL(file);
    try {
      if (kind === 'image') {
        const bmp = await createImageBitmap(file);
        items.push({ id: crypto.randomUUID(), name: file.name, kind, file, url, width: bmp.width, height: bmp.height, duration: 0, tags: [], thumb: thumbFrom(bmp, bmp.width, bmp.height), inPoint: 0, outPoint: 0 });
        bmp.close();
      } else {
        const v = await loadVideo(url);
        await seekVideo(v, Math.min(0.1, v.duration / 2));
        items.push({ id: crypto.randomUUID(), name: file.name, kind, file, url, width: v.videoWidth, height: v.videoHeight, duration: v.duration, tags: [], thumb: thumbFrom(v, v.videoWidth, v.videoHeight), inPoint: 0, outPoint: v.duration });
      }
    } catch {
      URL.revokeObjectURL(url);
      rejected.push({ name: file.name, reason: kind === 'video' ? "This browser can't decode this video (unsupported codec)." : "This browser can't read this image." });
    }
  }
  return { items, rejected };
}

async function readEntry(entry: FileSystemEntry, out: File[]): Promise<void> {
  if (entry.isFile) {
    out.push(await new Promise<File>((res, rej) => (entry as FileSystemFileEntry).file(res, rej)));
  } else if (entry.isDirectory) {
    const reader = (entry as FileSystemDirectoryEntry).createReader();
    for (;;) {
      const batch = await new Promise<FileSystemEntry[]>((res, rej) => reader.readEntries(res, rej));
      if (batch.length === 0) break;
      for (const e of batch) await readEntry(e, out);
    }
  }
}

/** Expands dropped folders into their files. Entries must be captured before the first await. */
export async function filesFromDataTransfer(dt: DataTransfer): Promise<File[]> {
  const entries = Array.from(dt.items).map((i) => i.webkitGetAsEntry()).filter((e): e is FileSystemEntry => !!e);
  if (entries.length === 0) return Array.from(dt.files);
  const out: File[] = [];
  for (const e of entries) await readEntry(e, out);
  return out;
}
```

- [ ] **Step 5: Implement drawable sources**

`app/src/media/sources.ts`:
```ts
import type { BackgroundLayer } from '../renderer/renderFrame';
import { loopLayers, type LoopLayer } from './loop';
import type { MediaItem } from './mediaTypes';

const LOOP_FADE = 0.5;

const previewBitmaps = new Map<string, ImageBitmap>();
const exportBitmaps = new Map<string, ImageBitmap>();
const pending = new Set<string>();
const videoSources = new Map<string, VideoSource>();

function seekTo(el: HTMLVideoElement, t: number): Promise<void> {
  return new Promise((resolve) => {
    if (Math.abs(el.currentTime - t) < 0.001 && el.readyState >= 2) return resolve();
    const done = () => { el.removeEventListener('seeked', done); resolve(); };
    el.addEventListener('seeked', done);
    el.currentTime = t;
  });
}

class VideoSource {
  readonly elements: [HTMLVideoElement, HTMLVideoElement];
  constructor(private item: MediaItem) {
    const make = () => {
      const v = document.createElement('video');
      v.src = item.url; v.muted = true; v.playsInline = true; v.preload = 'auto';
      return v;
    };
    this.elements = [make(), make()];
  }
  private mediaTime(l: LoopLayer) {
    return Math.min(this.item.outPoint - 0.001, this.item.inPoint + l.time);
  }
  syncPreview(layers: LoopLayer[], playing: boolean) {
    const used = new Set(layers.map((l) => l.slot));
    this.elements.forEach((el, slot) => { if (!used.has(slot as 0 | 1) && !el.paused) el.pause(); });
    for (const l of layers) {
      const el = this.elements[l.slot];
      const want = this.mediaTime(l);
      if (playing) {
        if (Math.abs(el.currentTime - want) > 0.3) el.currentTime = want;
        if (el.paused) void el.play().catch(() => undefined);
      } else {
        if (!el.paused) el.pause();
        if (Math.abs(el.currentTime - want) > 0.03) el.currentTime = want;
      }
    }
  }
  async frameAt(layers: LoopLayer[]): Promise<void> {
    for (const l of layers) await seekTo(this.elements[l.slot], this.mediaTime(l));
  }
  dispose() { this.elements.forEach((el) => { el.pause(); el.removeAttribute('src'); el.load(); }); }
}

function videoSource(item: MediaItem): VideoSource {
  let s = videoSources.get(item.id);
  if (!s) { s = new VideoSource(item); videoSources.set(item.id, s); }
  return s;
}

/** Images get a lighter preview bitmap (long edge 1920). Videos play from the original file; see the spec's open items. */
export function preloadImage(item: MediaItem): void {
  if (item.kind !== 'image' || previewBitmaps.has(item.id) || pending.has(item.id)) return;
  pending.add(item.id);
  const scale = Math.min(1, 1920 / Math.max(item.width, item.height));
  createImageBitmap(item.file, { resizeWidth: Math.round(item.width * scale), resizeHeight: Math.round(item.height * scale), resizeQuality: 'high' })
    .then((bm) => { previewBitmaps.set(item.id, bm); })
    .finally(() => pending.delete(item.id));
}

export function previewLayers(item: MediaItem | null, clipT: number, playing: boolean): BackgroundLayer[] {
  if (!item) return [];
  if (item.kind === 'image') {
    const bm = previewBitmaps.get(item.id);
    if (!bm) { preloadImage(item); return []; }
    return [{ source: bm, width: bm.width, height: bm.height, alpha: 1 }];
  }
  const src = videoSource(item);
  const layers = loopLayers(clipT, item.outPoint - item.inPoint, LOOP_FADE);
  src.syncPreview(layers, playing);
  return layers.map((l) => ({ source: src.elements[l.slot], width: item.width, height: item.height, alpha: l.alpha }));
}

export async function exportLayers(item: MediaItem | null, clipT: number): Promise<BackgroundLayer[]> {
  if (!item) return [];
  if (item.kind === 'image') {
    let bm = exportBitmaps.get(item.id);
    if (!bm) { bm = await createImageBitmap(item.file); exportBitmaps.set(item.id, bm); }
    return [{ source: bm, width: bm.width, height: bm.height, alpha: 1 }];
  }
  const src = videoSource(item);
  const layers = loopLayers(clipT, item.outPoint - item.inPoint, LOOP_FADE);
  await src.frameAt(layers);
  return layers.map((l) => ({ source: src.elements[l.slot], width: item.width, height: item.height, alpha: l.alpha }));
}

export function releaseMedia(id: string): void {
  previewBitmaps.get(id)?.close(); previewBitmaps.delete(id);
  exportBitmaps.get(id)?.close(); exportBitmaps.delete(id);
  videoSources.get(id)?.dispose(); videoSources.delete(id);
}
```

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`
Expected: PASS.

```bash
git add app && git commit -m "feat: media import, loop crossfade math and drawable sources"
```

---

### Task 11: Store, app shell, Audio and Direct panels

**Files:**
- Create: `app/src/state/store.ts`, `app/src/ui/shell.css`, `app/src/ui/Header.tsx`, `app/src/ui/NoticeBar.tsx`, `app/src/ui/Shell.tsx`, `app/src/ui/tabs.tsx`, `app/src/ui/panels/AudioPanel.tsx`, `app/src/ui/panels/DirectPanel.tsx`, `app/src/ui/panels/panels.css`
- Modify: `app/src/App.tsx`
- Test: `app/tests/store.test.ts`

**Interfaces:**
- Consumes: `Project`, `defaultProject`, `Peaks`, `MediaItem`, `decodeAudioFile`, `transport`, `availableLengths`, `snapClipStart`
- Produces:
```ts
export type TabId = 'audio' | 'layout' | 'text' | 'background' | 'style' | 'direct' | 'export';
export interface AudioState { fileName: string; duration: number; sampleRate: number; peaks: Peaks; buffer: AudioBuffer }
useStore: {
  project: Project; updateProject(fn: (p: Project) => Project): void;
  setOverride(ratio: Ratio, patch: RatioOverride): void;
  clearOverride(ratio: Ratio, keys: (keyof RatioOverride)[]): void;
  audio: AudioState | null; setAudio(a: AudioState | null): void;
  media: MediaItem[]; addMedia(items: MediaItem[]): void; removeMedia(id: string): void;
  updateMedia(id: string, patch: Partial<Pick<MediaItem, 'tags' | 'inPoint' | 'outPoint'>>): void;
  ratio: Ratio; setRatio(r: Ratio): void;
  tab: TabId; setTab(t: TabId): void;
  notice: string | null; setNotice(n: string | null): void;
}
```
- `TABS` in `ui/tabs.tsx`: `{ id: TabId; label: string; Panel: ComponentType }[]` (Task 14 extends it).

- [ ] **Step 1: Write the failing store test**

`app/tests/store.test.ts`:
```ts
import { describe, it, expect, beforeEach } from 'vitest';
import { useStore } from '../src/state/store';
import { defaultProject } from '../src/model/types';

beforeEach(() => useStore.setState({ project: defaultProject, media: [], ratio: '9:16', tab: 'audio', notice: null }));

describe('store', () => {
  it('updates the project immutably', () => {
    const before = useStore.getState().project;
    useStore.getState().updateProject((p) => ({ ...p, accent: '#fff' }));
    expect(useStore.getState().project.accent).toBe('#fff');
    expect(before.accent).not.toBe('#fff');
  });
  it('sets and clears per-ratio overrides', () => {
    useStore.getState().setOverride('16:9', { textScale: 1.4 });
    useStore.getState().setOverride('16:9', { darken: 0.8 });
    expect(useStore.getState().project.overrides['16:9']).toEqual({ textScale: 1.4, darken: 0.8 });
    useStore.getState().clearOverride('16:9', ['textScale']);
    expect(useStore.getState().project.overrides['16:9']).toEqual({ darken: 0.8 });
    expect(useStore.getState().project.overrides['9:16']).toBeUndefined();
  });
  it('removes media and clears the background reference to it', () => {
    const item = { id: 'a', name: 'a.png', kind: 'image', tags: [] } as never;
    useStore.getState().addMedia([item]);
    useStore.getState().updateProject((p) => ({ ...p, background: { ...p.background, mediaId: 'a' } }));
    useStore.getState().removeMedia('a');
    expect(useStore.getState().media).toHaveLength(0);
    expect(useStore.getState().project.background.mediaId).toBeNull();
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/store.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement the store**

`app/src/state/store.ts`:
```ts
import { create } from 'zustand';
import type { MediaItem } from '../media/mediaTypes';
import { releaseMedia } from '../media/sources';
import type { Peaks } from '../audio/peaks';
import { defaultProject, type Project, type Ratio, type RatioOverride } from '../model/types';

export type TabId = 'audio' | 'layout' | 'text' | 'background' | 'style' | 'direct' | 'export';
export interface AudioState { fileName: string; duration: number; sampleRate: number; peaks: Peaks; buffer: AudioBuffer }

interface AppState {
  project: Project;
  updateProject: (fn: (p: Project) => Project) => void;
  setOverride: (ratio: Ratio, patch: RatioOverride) => void;
  clearOverride: (ratio: Ratio, keys: (keyof RatioOverride)[]) => void;
  audio: AudioState | null; setAudio: (a: AudioState | null) => void;
  media: MediaItem[]; addMedia: (items: MediaItem[]) => void; removeMedia: (id: string) => void;
  updateMedia: (id: string, patch: Partial<Pick<MediaItem, 'tags' | 'inPoint' | 'outPoint'>>) => void;
  ratio: Ratio; setRatio: (r: Ratio) => void;
  tab: TabId; setTab: (t: TabId) => void;
  notice: string | null; setNotice: (n: string | null) => void;
}

export const useStore = create<AppState>((set) => ({
  project: defaultProject,
  updateProject: (fn) => set((s) => ({ project: fn(s.project) })),
  setOverride: (ratio, patch) => set((s) => ({
    project: { ...s.project, overrides: { ...s.project.overrides, [ratio]: { ...s.project.overrides[ratio], ...patch } } },
  })),
  clearOverride: (ratio, keys) => set((s) => {
    const next = { ...s.project.overrides[ratio] };
    for (const k of keys) delete next[k];
    const overrides = { ...s.project.overrides };
    if (Object.keys(next).length === 0) delete overrides[ratio]; else overrides[ratio] = next;
    return { project: { ...s.project, overrides } };
  }),
  audio: null, setAudio: (audio) => set({ audio }),
  media: [],
  addMedia: (items) => set((s) => ({ media: [...s.media, ...items] })),
  removeMedia: (id) => set((s) => {
    releaseMedia(id);
    const mediaId = s.project.background.mediaId === id ? null : s.project.background.mediaId;
    return { media: s.media.filter((m) => m.id !== id), project: { ...s.project, background: { ...s.project.background, mediaId } } };
  }),
  updateMedia: (id, patch) => set((s) => ({ media: s.media.map((m) => (m.id === id ? { ...m, ...patch } : m)) })),
  ratio: '9:16', setRatio: (ratio) => set({ ratio }),
  tab: 'audio', setTab: (tab) => set({ tab }),
  notice: null, setNotice: (notice) => set({ notice }),
}));
```
Note: `releaseMedia` touches DOM-free maps only when empty in tests, so the store test runs in node; `removeMedia` on a missing id is safe.

- [ ] **Step 4: Implement shell, header, notice bar, panels**

`app/src/ui/shell.css`:
```css
.shell { display: grid; height: 100%; grid-template-columns: 340px minmax(0, 1fr); grid-template-rows: auto auto minmax(0, 1fr) minmax(220px, 30vh); background: var(--surface-page); }
.header { grid-column: 1 / 3; display: flex; align-items: center; gap: var(--space-5); padding: 0 var(--space-4); height: 56px; background: var(--surface-dark); color: var(--color-white); border-bottom: 3px solid var(--color-gold); }
.header h1 { margin: 0; font: 700 var(--text-display-md) var(--font-display); text-transform: uppercase; letter-spacing: 0.02em; }
.header .meta { font: 400 var(--text-label) var(--font-mono); color: var(--color-gold); }
.header .status { margin-left: auto; display: flex; align-items: center; gap: var(--space-2); font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-200); text-transform: uppercase; }
.header .status i { width: 8px; height: 8px; display: block; background: var(--color-grey-400); }
.header .status.ok i { background: var(--color-success); }
.notice { grid-column: 1 / 3; display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-4); background: var(--color-white); border-left: 4px solid var(--color-red); border-bottom: var(--border-default); font-size: var(--text-label); }
.notice button { margin-left: auto; }
.side { grid-row: 3 / 4; background: var(--surface-card); border-right: var(--border-bold); display: flex; flex-direction: column; min-height: 0; }
.tabs { display: flex; flex-wrap: wrap; background: var(--surface-sunken); border-bottom: var(--border-default); flex: none; }
.tab { font: 600 var(--text-label) var(--font-body); padding: var(--space-2) var(--space-3); color: var(--color-grey-400); text-transform: uppercase; background: var(--color-grey-50) !important; border: 0; cursor: pointer; }
.tab[aria-selected='true'] { color: var(--color-black); box-shadow: inset 0 -3px 0 var(--color-blue); }
.panel { overflow-y: auto; flex: 1; min-height: 0; }
.center { grid-row: 3 / 4; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; min-width: 0; min-height: 0; }
.timeline { grid-column: 1 / 3; grid-row: 4 / 5; background: var(--surface-card); border-top: var(--border-bold); min-height: 0; }
.btn { font: 600 var(--text-label) var(--font-body); padding: var(--space-2) var(--space-4); border-radius: var(--radius-sm); cursor: pointer; border: 1.5px solid var(--color-black); background: var(--color-black) !important; color: var(--color-white); }
.btn.outlined { background: var(--color-white) !important; color: var(--color-blue); border-color: var(--color-blue); }
.btn.ghost { background: var(--color-white) !important; color: var(--color-black); border-color: var(--color-grey-200); }
.btn:disabled { opacity: 0.5; cursor: not-allowed; }
.chip { font: 600 var(--text-label) var(--font-body); padding: var(--space-1) var(--space-3); border: 1px solid var(--color-grey-200); border-radius: var(--radius-pill); background: var(--color-white) !important; color: var(--color-black); cursor: pointer; }
.chip[aria-pressed='true'] { background: var(--color-black) !important; color: var(--color-white); border-color: var(--color-black); }
.chips { display: flex; flex-wrap: wrap; gap: var(--space-2); }
.seg { display: inline-flex; background: var(--color-grey-100); border-radius: var(--radius-pill); padding: 2px; }
.seg button { font: 600 var(--text-label) var(--font-body); padding: var(--space-1) var(--space-4); border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--color-grey-400); cursor: pointer; }
.seg button[aria-pressed='true'] { background: var(--color-white); color: var(--color-black); }
.empty { border: 2px dashed var(--color-grey-200); border-radius: var(--radius-md); padding: var(--space-6); text-align: center; display: grid; gap: var(--space-3); justify-items: center; }
.empty h3 { margin: 0; font: 700 var(--text-heading) var(--font-display); text-transform: uppercase; }
.empty p { margin: 0; color: var(--color-grey-400); }
input[type='text'], input[type='number'] { font: 400 var(--text-body) var(--font-body); padding: var(--space-2) var(--space-3); border: 1px solid var(--color-grey-200); border-radius: var(--radius-sm); background: var(--color-white); width: 100%; }
input[type='text']:focus, input[type='number']:focus { outline: none; box-shadow: 0 0 0 3px var(--color-focus-ring); border-color: var(--color-blue); }
```
Note: the segmented control uses `background: transparent` on inactive segment buttons inside a solid grey track; this is the kit's "Tabs, segmented" pattern, not a button at rest. Keep it.

`app/src/ui/panels/panels.css`:
```css
.group { padding: var(--space-3) var(--space-4); border-bottom: var(--border-default); }
.group h4 { margin: 0 0 var(--space-2); font: 400 var(--text-label) var(--font-mono); text-transform: uppercase; color: var(--color-grey-400); letter-spacing: 0.06em; }
.field { display: grid; gap: var(--space-1); margin-bottom: var(--space-3); font: 600 var(--text-label) var(--font-body); }
.kv { font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-400); margin: var(--space-1) 0; word-break: break-all; }
.swatches { display: flex; gap: var(--space-2); align-items: center; flex-wrap: wrap; }
.swatch { width: 28px; height: 28px; border: 1px solid var(--color-grey-200); border-radius: var(--radius-sm); cursor: pointer; padding: 0; }
.swatch[aria-pressed='true'] { outline: 3px solid var(--color-blue); outline-offset: 1px; }
.bin { display: grid; grid-template-columns: repeat(3, 1fr); gap: var(--space-2); margin-top: var(--space-3); }
.bin button { padding: 0; border: 1px solid var(--color-grey-200); border-radius: var(--radius-sm); background: var(--color-white) !important; cursor: pointer; overflow: hidden; }
.bin button[aria-pressed='true'] { outline: 3px solid var(--color-blue); outline-offset: 1px; }
.bin img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; }
.ovr { display: inline-block; font: 400 var(--text-label) var(--font-mono); background: var(--color-gold); color: var(--color-black); padding: 0 var(--space-2); border-radius: var(--radius-sm); }
.dropzone.over { border-color: var(--color-blue); }
```

`app/src/ui/Header.tsx`:
```tsx
import { useStore } from '../state/store';
import { formatTime } from '../model/format';

export function Header() {
  const audio = useStore((s) => s.audio);
  return (
    <header className="header">
      <h1>Reel Maker</h1>
      {audio && <span className="meta">{audio.fileName} · {formatTime(audio.duration)}</span>}
      <span className={`status ${audio ? 'ok' : ''}`}><i />{audio ? 'Nominal' : 'Offline'}</span>
    </header>
  );
}
```

`app/src/ui/NoticeBar.tsx`:
```tsx
import { useStore } from '../state/store';

export function NoticeBar() {
  const notice = useStore((s) => s.notice);
  const setNotice = useStore((s) => s.setNotice);
  if (!notice) return null;
  return (
    <div className="notice" role="alert">
      <span>{notice}</span>
      <button className="btn ghost" onClick={() => setNotice(null)}>Dismiss</button>
    </div>
  );
}
```

`app/src/ui/panels/AudioPanel.tsx`:
```tsx
import { useRef, useState } from 'react';
import './panels.css';
import { decodeAudioFile } from '../../audio/decode';
import { transport } from '../../audio/transport';
import { availableLengths, snapClipStart, clipDuration } from '../../model/clip';
import { formatTime } from '../../model/format';
import { defaultProject } from '../../model/types';
import { useStore } from '../../state/store';

export function AudioPanel() {
  const audio = useStore((s) => s.audio);
  const setAudio = useStore((s) => s.setAudio);
  const setNotice = useStore((s) => s.setNotice);
  const updateProject = useStore((s) => s.updateProject);
  const input = useRef<HTMLInputElement>(null);
  const [over, setOver] = useState(false);
  const [busy, setBusy] = useState(false);

  async function load(file: File) {
    setBusy(true);
    try {
      transport.pause();
      const { buffer, peaks } = await decodeAudioFile(file, transport.ctx);
      transport.load(buffer);
      setAudio({ fileName: file.name, duration: buffer.duration, sampleRate: buffer.sampleRate, peaks, buffer });
      const title = file.name.replace(/\.[^.]+$/, '');
      updateProject((p) => {
        const lengths = availableLengths(buffer.duration);
        const length = lengths.includes(p.clip.length) ? p.clip.length : lengths[lengths.length - 2] ?? 'full';
        const start = snapClipStart(p.clip.start, clipDuration(length, buffer.duration), buffer.duration);
        return {
          ...p, clip: { start, length },
          text: p.text.title === defaultProject.text.title ? { ...p.text, title } : p.text,
        };
      });
      setNotice(null);
    } catch {
      setNotice(`Couldn't read "${file.name}". Try a WAV, MP3, M4A or FLAC file.`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div>
      <div className="group">
        <h4>Final mix</h4>
        <div
          className={`empty dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); const f = e.dataTransfer.files[0]; if (f) void load(f); }}
        >
          {audio ? (
            <>
              <h3>{audio.fileName}</h3>
              <p className="kv">{formatTime(audio.duration)} · {Math.round(audio.sampleRate / 1000)} kHz</p>
            </>
          ) : (
            <>
              <h3>No audio loaded</h3>
              <p>Drop your final mix here. It stays on this machine.</p>
            </>
          )}
          <button className="btn" disabled={busy} onClick={() => input.current?.click()}>{busy ? 'Reading…' : audio ? 'Replace audio' : 'Choose audio file'}</button>
          <input ref={input} type="file" accept="audio/*" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) void load(f); e.target.value = ''; }} />
        </div>
      </div>
    </div>
  );
}
```

`app/src/ui/panels/DirectPanel.tsx`:
```tsx
import './panels.css';

export function DirectPanel() {
  return (
    <div className="group">
      <div className="empty">
        <h3>Direct arrives later</h3>
        <p>Markers, mappings and section looks come in a later phase. Layouts already work without them.</p>
      </div>
    </div>
  );
}
```

`app/src/ui/tabs.tsx`:
```tsx
import type { ComponentType } from 'react';
import type { TabId } from '../state/store';
import { AudioPanel } from './panels/AudioPanel';
import { DirectPanel } from './panels/DirectPanel';

export const TABS: { id: TabId; label: string; Panel: ComponentType }[] = [
  { id: 'audio', label: 'Audio', Panel: AudioPanel },
  { id: 'direct', label: 'Direct', Panel: DirectPanel },
];
```

`app/src/ui/Shell.tsx` (center and timeline slots are filled in Tasks 12–13):
```tsx
import './shell.css';
import { useStore } from '../state/store';
import { Header } from './Header';
import { NoticeBar } from './NoticeBar';
import { TABS } from './tabs';

export function Shell({ center, timeline }: { center: React.ReactNode; timeline: React.ReactNode }) {
  const tab = useStore((s) => s.tab);
  const setTab = useStore((s) => s.setTab);
  const Active = (TABS.find((t) => t.id === tab) ?? TABS[0]).Panel;
  return (
    <div className="shell">
      <Header />
      <NoticeBar />
      <aside className="side">
        <div className="tabs" role="tablist">
          {TABS.map((t) => (
            <button key={t.id} role="tab" className="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}>{t.label}</button>
          ))}
        </div>
        <div className="panel"><Active /></div>
      </aside>
      <main className="center">{center}</main>
      <section className="timeline">{timeline}</section>
    </div>
  );
}
```

`app/src/App.tsx`:
```tsx
import { ControlsGallery } from './ui/controls/ControlsGallery';
import { LayoutGallery } from './dev/LayoutGallery';
import { Shell } from './ui/Shell';

export function App() {
  if (location.hash === '#controls') return <ControlsGallery />;
  if (location.hash === '#layouts') return <LayoutGallery />;
  return <Shell center={null} timeline={null} />;
}
```

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`, then load `http://localhost:<port>/` in the preview browser and drop a short audio file on the Audio tab.
Expected: tests pass; header shows OFFLINE then NOMINAL with the file name and length after load; a corrupt file shows the red notice bar.

```bash
git add app && git commit -m "feat: store, app shell, header, notice bar, audio panel"
```

---

### Task 12: Preview, transport bar, ratio and length controls

**Files:**
- Create: `app/src/ui/preview/Preview.tsx`, `PreviewBar.tsx`, `TransportBar.tsx`, `preview.css`, `app/src/ui/useTransportSync.ts`
- Modify: `app/src/model/ratio.ts` (add `previewSize`), `app/src/media/crop.ts` (add `panFocus`), `app/src/ui/Shell.tsx` usage in `App.tsx`
- Test: `app/tests/panFocus.test.ts`

**Interfaces:**
- Consumes: `frameState`, `renderFrame`, `buildLayoutCommands`, `WAVE_COLUMNS`, `clipPeaks`, `previewLayers`, `transport`, store
- Produces: `previewSize(ratio): { width; height }` (720×1280 / 1280×720), `panFocus(focus, dxFrac, dyFrac, srcW, srcH, dstW, dstH): Focus`, components `Preview`, `PreviewBar`, `TransportBar`, hook `useTransportSync()` (keeps `transport.setRange` in line with the clip)

- [ ] **Step 1: Write the failing test**

`app/tests/panFocus.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { panFocus } from '../src/media/crop';
import { previewSize } from '../src/model/ratio';

describe('panFocus', () => {
  it('drags the image with the pointer (focus moves opposite)', () => {
    const f = panFocus({ x: 0.5, y: 0.5 }, 0.5, 0, 1920, 1080, 1080, 1920);
    expect(f.x).toBeCloseTo(0.5 - 0.5 * 0.316, 2);
    expect(f.y).toBe(0.5);
  });
  it('clamps to 0..1', () => {
    expect(panFocus({ x: 0.1, y: 0.5 }, 5, 0, 1920, 1080, 1080, 1920).x).toBe(0);
    expect(panFocus({ x: 0.9, y: 0.5 }, -5, 0, 1920, 1080, 1080, 1920).x).toBe(1);
  });
});

describe('previewSize', () => {
  it('matches the ratio at a lower resolution', () => {
    expect(previewSize('9:16')).toEqual({ width: 720, height: 1280 });
    expect(previewSize('16:9')).toEqual({ width: 1280, height: 720 });
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/panFocus.test.ts`
Expected: FAIL.

- [ ] **Step 3: Add the helpers**

Append to `app/src/model/ratio.ts`:
```ts
export function previewSize(ratio: Ratio): { width: number; height: number } {
  return ratio === '9:16' ? { width: 720, height: 1280 } : { width: 1280, height: 720 };
}
```

Append to `app/src/media/crop.ts`:
```ts
export function panFocus(focus: Focus, dxFrac: number, dyFrac: number, srcW: number, srcH: number, dstW: number, dstH: number): Focus {
  const { sw, sh } = coverRect(srcW, srcH, dstW, dstH, { x: 0.5, y: 0.5 });
  const clamp = (v: number) => Math.min(1, Math.max(0, v));
  return { x: clamp(focus.x - dxFrac * (sw / srcW)), y: clamp(focus.y - dyFrac * (sh / srcH)) };
}
```

- [ ] **Step 4: Implement the preview**

`app/src/ui/useTransportSync.ts`:
```ts
import { useEffect } from 'react';
import { transport } from '../audio/transport';
import { clipDuration } from '../model/clip';
import { useStore } from '../state/store';

export function useTransportSync() {
  const clip = useStore((s) => s.project.clip);
  const audio = useStore((s) => s.audio);
  useEffect(() => {
    if (!audio) return;
    const dur = clipDuration(clip.length, audio.duration);
    const start = clip.length === 'full' ? 0 : clip.start;
    transport.setRange(start, start + dur);
  }, [clip, audio]);
}
```

`app/src/ui/preview/preview.css`:
```css
.preview-bar { display: flex; align-items: center; gap: var(--space-4); padding: var(--space-2) var(--space-4); background: var(--surface-sunken); border-bottom: var(--border-default); flex-wrap: wrap; }
.preview-bar .info { font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-400); }
.preview-bar .grow { margin-left: auto; }
.stage { display: flex; align-items: center; justify-content: center; min-height: 0; min-width: 0; padding: var(--space-3); }
.stage canvas { max-width: 100%; max-height: 100%; border-radius: var(--radius-sm); background: var(--color-black); touch-action: none; }
.transport-bar { display: flex; align-items: center; gap: var(--space-3); padding: var(--space-2) var(--space-4); background: var(--surface-sunken); border-top: var(--border-default); }
.transport-bar .time { font: 400 var(--text-label) var(--font-mono); margin-left: auto; }
.transport-bar .warn { font: 600 var(--text-label) var(--font-body); background: var(--color-gold); padding: 0 var(--space-2); border-radius: var(--radius-sm); }
```

`app/src/ui/preview/Preview.tsx`:
```tsx
import { useEffect, useRef } from 'react';
import './preview.css';
import { transport } from '../../audio/transport';
import { clipPeaks } from '../../audio/peaks';
import { frameState } from '../../engine/frameState';
import { getTypeface, loadTypeface } from '../../layouts/typefaces';
import { panFocus } from '../../media/crop';
import { previewLayers } from '../../media/sources';
import { previewSize } from '../../model/ratio';
import { resolveDials } from '../../model/resolve';
import { renderFrame } from '../../renderer/renderFrame';
import { buildLayoutCommands, WAVE_COLUMNS } from '../../renderer/scene';
import { useStore } from '../../state/store';

const PLACEHOLDER_DURATION = 30;

export function Preview() {
  const ref = useRef<HTMLCanvasElement>(null);
  const ratio = useStore((s) => s.ratio);
  const typefaceId = useStore((s) => s.project.typefaceId);
  const { width, height } = previewSize(ratio);

  useEffect(() => { void loadTypeface(getTypeface(typefaceId)); }, [typefaceId]);

  useEffect(() => {
    let raf = 0;
    let cache: { key: string; cols: Float32Array } | null = null;
    const loop = () => {
      const { project, audio, media, ratio: r } = useStore.getState();
      const canvas = ref.current;
      if (canvas) {
        const size = previewSize(r);
        const duration = audio?.duration ?? PLACEHOLDER_DURATION;
        const t = audio ? transport.tick() : 0;
        const fs = frameState(t, project, r, duration);
        let cols: Float32Array;
        if (audio) {
          const key = `${fs.clipStart}|${fs.clipDur}|${audio.fileName}`;
          if (!cache || cache.key !== key) cache = { key, cols: clipPeaks(audio.peaks, fs.clipStart, fs.clipDur, WAVE_COLUMNS) };
          cols = cache.cols;
        } else {
          cols = Float32Array.from({ length: WAVE_COLUMNS }, (_, k) => 0.2 + 0.6 * Math.abs(Math.sin(k / 7)));
        }
        const item = media.find((m) => m.id === project.background.mediaId) ?? null;
        const layers = previewLayers(item, fs.clipT, transport.isPlaying);
        const cmds = buildLayoutCommands(project, r, size.width, size.height, fs, cols);
        renderFrame(canvas.getContext('2d')!, size.width, size.height, fs, layers, cmds);
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, []);

  const drag = useRef<{ x: number; y: number; focus: { x: number; y: number } } | null>(null);
  const onDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const { project, media, ratio: r } = useStore.getState();
    if (!media.some((m) => m.id === project.background.mediaId)) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, focus: resolveDials(project, r).focus };
  };
  const onMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drag.current) return;
    const { project, media, ratio: r, setOverride } = useStore.getState();
    const item = media.find((m) => m.id === project.background.mediaId);
    if (!item) return;
    const rect = e.currentTarget.getBoundingClientRect();
    const size = previewSize(r);
    setOverride(r, { focus: panFocus(drag.current.focus, (e.clientX - drag.current.x) / rect.width, (e.clientY - drag.current.y) / rect.height, item.width, item.height, size.width, size.height) });
  };

  return (
    <div className="stage">
      <canvas ref={ref} width={width} height={height} onPointerDown={onDown} onPointerMove={onMove} onPointerUp={() => { drag.current = null; }} aria-label="Video preview" />
    </div>
  );
}
```

`app/src/ui/preview/PreviewBar.tsx`:
```tsx
import './preview.css';
import { availableLengths, clipDuration, snapClipStart } from '../../model/clip';
import { formatTime } from '../../model/format';
import type { ClipLength } from '../../model/types';
import { useStore } from '../../state/store';

export function PreviewBar() {
  const ratio = useStore((s) => s.ratio);
  const setRatio = useStore((s) => s.setRatio);
  const clip = useStore((s) => s.project.clip);
  const audio = useStore((s) => s.audio);
  const updateProject = useStore((s) => s.updateProject);
  const setTab = useStore((s) => s.setTab);
  const lengths = audio ? availableLengths(audio.duration) : [];
  const dur = audio ? clipDuration(clip.length, audio.duration) : 0;
  const start = audio && clip.length !== 'full' ? clip.start : 0;

  const setLength = (length: ClipLength) => {
    if (!audio) return;
    updateProject((p) => ({ ...p, clip: { length, start: snapClipStart(p.clip.start, clipDuration(length, audio.duration), audio.duration) } }));
  };

  return (
    <div className="preview-bar">
      <div className="seg" role="group" aria-label="Aspect ratio">
        {(['9:16', '16:9'] as const).map((r) => <button key={r} aria-pressed={ratio === r} onClick={() => setRatio(r)}>{r}</button>)}
      </div>
      <div className="seg" role="group" aria-label="Clip length">
        {lengths.map((l) => <button key={l} aria-pressed={clip.length === l} onClick={() => setLength(l)}>{l === 'full' ? 'Full' : `${l}s`}</button>)}
      </div>
      {audio && <span className="info">CLIP {formatTime(start)} → {formatTime(start + dur)}</span>}
      <button className="btn outlined grow" onClick={() => setTab('export')}>Export</button>
    </div>
  );
}
```

`app/src/ui/preview/TransportBar.tsx`:
```tsx
import { useEffect, useState } from 'react';
import './preview.css';
import { transport } from '../../audio/transport';
import { frameState } from '../../engine/frameState';
import { cropTightness } from '../../media/crop';
import { previewSize } from '../../model/ratio';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';

export function TransportBar() {
  const audio = useStore((s) => s.audio);
  const [playing, setPlaying] = useState(false);
  const [now, setNow] = useState({ cur: 0, total: 0 });
  const ratio = useStore((s) => s.ratio);
  const mediaId = useStore((s) => s.project.background.mediaId);
  const item = useStore((s) => s.media.find((m) => m.id === mediaId));

  useEffect(() => {
    const id = setInterval(() => {
      const { project, audio: a, ratio: r } = useStore.getState();
      setPlaying(transport.isPlaying);
      if (!a) return;
      const fs = frameState(transport.time(), project, r, a.duration);
      setNow({ cur: fs.clipT, total: fs.clipDur });
    }, 100);
    return () => clearInterval(id);
  }, []);

  const size = previewSize(ratio);
  const tight = item ? cropTightness(item.width, item.height, size.width, size.height) < 0.4 : false;

  return (
    <div className="transport-bar">
      <button className="btn" disabled={!audio} onClick={() => (transport.isPlaying ? transport.pause() : void transport.play())}>{playing ? 'Pause' : 'Play'}</button>
      {tight && <span className="warn">Tight crop: drag the preview to reposition</span>}
      <span className="time">{formatTime(now.cur)} / {formatTime(now.total)}</span>
    </div>
  );
}
```

Modify `app/src/App.tsx`:
```tsx
import { ControlsGallery } from './ui/controls/ControlsGallery';
import { LayoutGallery } from './dev/LayoutGallery';
import { Shell } from './ui/Shell';
import { Preview } from './ui/preview/Preview';
import { PreviewBar } from './ui/preview/PreviewBar';
import { TransportBar } from './ui/preview/TransportBar';
import { useTransportSync } from './ui/useTransportSync';

export function App() {
  useTransportSync();
  if (location.hash === '#controls') return <ControlsGallery />;
  if (location.hash === '#layouts') return <LayoutGallery />;
  return <Shell center={<><PreviewBar /><Preview /><TransportBar /></>} timeline={null} />;
}
```

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`, then in the browser load a track.
Expected: tests pass; the preview shows the Spec Sheet on a dark background with the dot waveform; the 9:16 / 16:9 toggle swaps the canvas; Play plays audio and the waveform progress and timestamps advance; length chips appear only for lengths that fit the track.

```bash
git add app && git commit -m "feat: live preview, transport, ratio and length controls"
```

---

### Task 13: Timeline — viewport math, waveform, clip window, scrub, zoom, minimap, shortcuts

**Files:**
- Create: `app/src/ui/timeline/viewport.ts`, `Timeline.tsx`, `timeline.css`
- Modify: `app/src/App.tsx` (render `Timeline` in the timeline slot)
- Test: `app/tests/viewport.test.ts`

**Interfaces:**
- Produces:
  - `interface Viewport { start: number; span: number }`
  - `fitViewport(total)`, `timeToX(t, vp, width)`, `xToTime(x, vp, width)`, `zoomViewport(vp, factor, anchorT, total)`, `panViewport(vp, dt, total)`, `centerOn(vp, t, total)`, `niceStep(span, widthPx, minPx?)` (seconds between ruler ticks)

- [ ] **Step 1: Write failing tests**

`app/tests/viewport.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { fitViewport, timeToX, xToTime, zoomViewport, panViewport, centerOn, niceStep } from '../src/ui/timeline/viewport';

describe('viewport', () => {
  const vp = { start: 10, span: 20 };
  it('maps between time and pixels both ways', () => {
    expect(timeToX(20, vp, 400)).toBe(200);
    expect(xToTime(200, vp, 400)).toBe(20);
  });
  it('fitViewport covers the whole track', () => {
    expect(fitViewport(180)).toEqual({ start: 0, span: 180 });
  });
  it('zoom keeps the anchor under the pointer', () => {
    const z = zoomViewport(vp, 0.5, 20, 200);
    expect(z.span).toBe(10);
    expect(timeToX(20, z, 400)).toBeCloseTo(timeToX(20, vp, 400), 5);
  });
  it('zoom clamps span to [min, total] and start into range', () => {
    expect(zoomViewport(vp, 100, 20, 60)).toEqual({ start: 0, span: 60 });
    expect(zoomViewport(vp, 0.0001, 20, 60).span).toBe(2);
  });
  it('pan clamps at both ends', () => {
    expect(panViewport(vp, -50, 100).start).toBe(0);
    expect(panViewport(vp, 500, 100).start).toBe(80);
  });
  it('centerOn centres and clamps', () => {
    expect(centerOn(vp, 50, 100).start).toBe(40);
    expect(centerOn(vp, 2, 100).start).toBe(0);
  });
  it('niceStep picks a readable tick spacing', () => {
    expect(niceStep(60, 1200)).toBe(5);   // 20 px/s -> 5 s = 100 px
    expect(niceStep(240, 1200)).toBe(30); // 5 px/s -> 30 s = 150 px (15 s = 75 px is too tight)
    expect(niceStep(10, 1000)).toBe(1);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/viewport.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement viewport math**

`app/src/ui/timeline/viewport.ts`:
```ts
export interface Viewport { start: number; span: number }

const MIN_SPAN = 2;
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600];

export const fitViewport = (total: number): Viewport => ({ start: 0, span: total });
export const timeToX = (t: number, vp: Viewport, width: number) => ((t - vp.start) / vp.span) * width;
export const xToTime = (x: number, vp: Viewport, width: number) => vp.start + (x / width) * vp.span;

const clampStart = (start: number, span: number, total: number) => Math.min(Math.max(0, total - span), Math.max(0, start));

export function zoomViewport(vp: Viewport, factor: number, anchorT: number, total: number): Viewport {
  const span = Math.min(total, Math.max(Math.min(MIN_SPAN, total), vp.span * factor));
  const frac = (anchorT - vp.start) / vp.span;
  return { start: clampStart(anchorT - frac * span, span, total), span };
}
export const panViewport = (vp: Viewport, dt: number, total: number): Viewport => ({ start: clampStart(vp.start + dt, vp.span, total), span: vp.span });
export const centerOn = (vp: Viewport, t: number, total: number): Viewport => ({ start: clampStart(t - vp.span / 2, vp.span, total), span: vp.span });

export function niceStep(span: number, widthPx: number, minPx = 80): number {
  const pxPerSec = widthPx / span;
  return STEPS.find((s) => s * pxPerSec >= minPx) ?? STEPS[STEPS.length - 1];
}
```

- [ ] **Step 4: Implement the timeline**

`app/src/ui/timeline/timeline.css`:
```css
.tl { height: 100%; display: grid; grid-template-rows: auto minmax(0, 1fr) auto; padding: var(--space-3) var(--space-4); gap: var(--space-2); min-height: 0; }
.tl-head { display: flex; align-items: center; gap: var(--space-2); font: 400 var(--text-label) var(--font-mono); color: var(--color-grey-400); }
.tl-head .grow { margin-left: auto; }
.tl-area { position: relative; min-height: 0; border: var(--border-default); background: var(--surface-sunken); cursor: text; touch-action: none; overflow: hidden; }
.tl-area canvas, .tl-mini canvas { position: absolute; inset: 0; width: 100%; height: 100%; display: block; }
.tl-clip { position: absolute; top: 0; bottom: 0; background: var(--viz-clip-fill); border-left: 2px solid var(--viz-clip-edge); border-right: 2px solid var(--viz-clip-edge); pointer-events: none; }
.tl-clip .grip { position: absolute; left: 0; right: 0; top: 0; height: 24px; background: var(--viz-clip-edge); color: var(--color-white); font: 600 var(--text-label) var(--font-body); text-align: center; line-height: 24px; cursor: grab; pointer-events: auto; user-select: none; }
.tl-head-line { position: absolute; top: 0; bottom: 0; width: 2px; margin-left: -1px; background: var(--viz-playhead); pointer-events: none; }
.tl-mini { position: relative; height: 28px; border: var(--border-default); background: var(--surface-sunken); cursor: pointer; }
.tl-mini .view { position: absolute; top: 0; bottom: 0; border: 2px solid var(--viz-clip-edge); background: var(--viz-clip-fill); pointer-events: none; }
.tl-empty { height: 100%; display: grid; place-items: center; padding: var(--space-4); }
```

`app/src/ui/timeline/Timeline.tsx`:
```tsx
import { useEffect, useRef, useState } from 'react';
import './timeline.css';
import { transport } from '../../audio/transport';
import { clipPeaks } from '../../audio/peaks';
import { clipDuration, snapClipStart } from '../../model/clip';
import { formatTime } from '../../model/format';
import { useStore } from '../../state/store';
import { centerOn, fitViewport, niceStep, panViewport, timeToX, xToTime, zoomViewport, type Viewport } from './viewport';

const cssVar = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();
const RULER_H = 22;

export function Timeline() {
  const audio = useStore((s) => s.audio);
  const setTab = useStore((s) => s.setTab);
  const clip = useStore((s) => s.project.clip);
  const updateProject = useStore((s) => s.updateProject);
  const area = useRef<HTMLDivElement>(null);
  const wave = useRef<HTMLCanvasElement>(null);
  const mini = useRef<HTMLDivElement>(null);
  const miniCanvas = useRef<HTMLCanvasElement>(null);
  const clipEl = useRef<HTMLDivElement>(null);
  const headEl = useRef<HTMLDivElement>(null);
  const viewEl = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(800);
  const [height, setHeight] = useState(120);
  const [vp, setVp] = useState<Viewport>({ start: 0, span: 30 });
  const total = audio?.duration ?? 0;
  const zoomed = total > 0 && vp.span < total - 0.01;

  useEffect(() => { if (audio) setVp(fitViewport(audio.duration)); }, [audio]);

  useEffect(() => {
    if (!area.current) return;
    const ro = new ResizeObserver(([e]) => { setWidth(Math.max(100, Math.floor(e.contentRect.width))); setHeight(Math.max(60, Math.floor(e.contentRect.height))); });
    ro.observe(area.current);
    return () => ro.disconnect();
  }, [audio]);

  // waveform + ruler
  useEffect(() => {
    const canvas = wave.current;
    if (!canvas || !audio) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = width * dpr; canvas.height = height * dpr;
    const ctx = canvas.getContext('2d')!;
    ctx.scale(dpr, dpr);
    ctx.clearRect(0, 0, width, height);
    const cols = clipPeaks(audio.peaks, vp.start, vp.span, width);
    const dur = clipDuration(clip.length, audio.duration);
    const cs = clip.length === 'full' ? 0 : clip.start;
    const on = cssVar('--viz-wave'), off = cssVar('--viz-wave-dim');
    const mid = RULER_H + (height - RULER_H) / 2, maxH = height - RULER_H - 4;
    for (let x = 0; x < width; x++) {
      const t = xToTime(x, vp, width);
      ctx.fillStyle = t >= cs && t <= cs + dur ? on : off;
      const h = Math.max(1, cols[x] * maxH);
      ctx.fillRect(x, mid - h / 2, 1, h);
    }
    const step = niceStep(vp.span, width);
    ctx.fillStyle = cssVar('--color-grey-400');
    ctx.strokeStyle = cssVar('--viz-grid-bar');
    ctx.font = `14px ${cssVar('--font-mono')}`;
    ctx.textBaseline = 'top';
    for (let t = Math.ceil(vp.start / step) * step; t <= vp.start + vp.span; t += step) {
      const x = Math.round(timeToX(t, vp, width)) + 0.5;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x, height); ctx.stroke();
      ctx.fillText(formatTime(t), x + 4, 2);
    }
  }, [audio, vp, width, height, clip]);

  // minimap waveform
  useEffect(() => {
    const canvas = miniCanvas.current;
    if (!canvas || !audio || !zoomed) return;
    const w = canvas.clientWidth, h = canvas.clientHeight;
    canvas.width = w; canvas.height = h;
    const cols = clipPeaks(audio.peaks, 0, audio.duration, w);
    const ctx = canvas.getContext('2d')!;
    ctx.fillStyle = cssVar('--viz-wave');
    for (let x = 0; x < w; x++) { const bh = Math.max(1, cols[x] * (h - 4)); ctx.fillRect(x, (h - bh) / 2, 1, bh); }
  }, [audio, zoomed, width]);

  // overlays follow the transport without re-rendering React
  useEffect(() => {
    if (!audio) return;
    let raf = 0;
    const loop = () => {
      const t = transport.time();
      const { project } = useStore.getState();
      const dur = clipDuration(project.clip.length, audio.duration);
      const cs = project.clip.length === 'full' ? 0 : project.clip.start;
      if (headEl.current) headEl.current.style.left = `${timeToX(t, vp, width)}px`;
      if (clipEl.current) {
        const x0 = timeToX(cs, vp, width), x1 = timeToX(cs + dur, vp, width);
        clipEl.current.style.left = `${x0}px`; clipEl.current.style.width = `${Math.max(0, x1 - x0)}px`;
      }
      if (viewEl.current && mini.current) {
        const mw = mini.current.clientWidth;
        viewEl.current.style.left = `${(vp.start / total) * mw}px`; viewEl.current.style.width = `${(vp.span / total) * mw}px`;
      }
      if (transport.isPlaying && zoomed && (t < vp.start || t > vp.start + vp.span)) setVp((v) => centerOn(v, t, total));
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [audio, vp, width, total, zoomed]);

  // wheel: ctrl/cmd zooms at the pointer, plain wheel pans
  useEffect(() => {
    const el = area.current;
    if (!el || !audio) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) setVp((v) => zoomViewport(v, e.deltaY > 0 ? 1.25 : 0.8, xToTime(e.clientX - r.left, v, width), total));
      else setVp((v) => panViewport(v, ((e.deltaX || e.deltaY) / width) * v.span, total));
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [audio, width, total]);

  // keyboard: Space play/pause, Left/Right nudge
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (el.closest('input, select, textarea, button, [role="slider"]')) return;
      if (e.code === 'Space') { e.preventDefault(); if (transport.isPlaying) transport.pause(); else void transport.play(); }
      if (e.code === 'ArrowLeft' || e.code === 'ArrowRight') {
        e.preventDefault();
        const step = (e.shiftKey ? 5 : 0.5) * (e.code === 'ArrowLeft' ? -1 : 1);
        transport.seek(Math.min(total, Math.max(0, transport.time() + step)));
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [total]);

  const scrub = (e: React.PointerEvent) => {
    const r = area.current!.getBoundingClientRect();
    transport.seek(Math.min(total, Math.max(0, xToTime(e.clientX - r.left, vp, width))));
  };

  const gripDrag = useRef<{ x: number; start: number } | null>(null);
  const dur = audio ? clipDuration(clip.length, audio.duration) : 0;

  if (!audio) {
    return (
      <div className="tl-empty">
        <div className="empty">
          <h3>No audio loaded</h3>
          <p>Load your final mix to see the waveform and choose a clip.</p>
          <button className="btn" onClick={() => setTab('audio')}>Load audio</button>
        </div>
      </div>
    );
  }

  return (
    <div className="tl">
      <div className="tl-head">
        <span>MIX</span>
        <span>Click or drag to scrub · Ctrl + wheel to zoom · Space to play</span>
        <button className="btn ghost grow" onClick={() => setVp((v) => zoomViewport(v, 0.5, v.start + v.span / 2, total))}>Zoom in</button>
        <button className="btn ghost" onClick={() => setVp((v) => zoomViewport(v, 2, v.start + v.span / 2, total))}>Zoom out</button>
        <button className="btn ghost" onClick={() => setVp(fitViewport(total))}>Fit</button>
      </div>
      <div
        ref={area} className="tl-area"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); scrub(e); }}
        onPointerMove={(e) => { if (e.currentTarget.hasPointerCapture(e.pointerId) && !gripDrag.current) scrub(e); }}
      >
        <canvas ref={wave} />
        <div ref={clipEl} className="tl-clip">
          {clip.length !== 'full' && (
            <div
              className="grip"
              onPointerDown={(e) => { e.stopPropagation(); e.currentTarget.setPointerCapture(e.pointerId); gripDrag.current = { x: e.clientX, start: clip.start }; }}
              onPointerMove={(e) => {
                const g = gripDrag.current; if (!g) return;
                const start = snapClipStart(g.start + ((e.clientX - g.x) / width) * vp.span, dur, total);
                updateProject((p) => ({ ...p, clip: { ...p.clip, start } }));
              }}
              onPointerUp={() => { gripDrag.current = null; }}
            >CLIP {formatTime(clip.start)}</div>
          )}
        </div>
        <div ref={headEl} className="tl-head-line" />
      </div>
      {zoomed ? (
        <div
          ref={mini} className="tl-mini"
          onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); const r = e.currentTarget.getBoundingClientRect(); setVp((v) => centerOn(v, ((e.clientX - r.left) / r.width) * total, total)); }}
          onPointerMove={(e) => { if (!e.currentTarget.hasPointerCapture(e.pointerId)) return; const r = e.currentTarget.getBoundingClientRect(); setVp((v) => centerOn(v, ((e.clientX - r.left) / r.width) * total, total)); }}
        >
          <canvas ref={miniCanvas} />
          <div ref={viewEl} className="view" />
        </div>
      ) : <div />}
    </div>
  );
}
```

Modify `app/src/App.tsx`: pass `timeline={<Timeline />}` and import `Timeline` from `./ui/timeline/Timeline`.

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`, then in the browser load a 3–4 minute track.
Expected: tests pass; the whole song's waveform fills the timeline; with a 30s clip the window highlights and its "CLIP mm:ss" grip drags and snaps to whole seconds (the preview waveform progress moves with it); clicking or dragging on the waveform moves the red playhead and the preview updates immediately, including while playing; Ctrl + wheel zooms and a minimap appears; Space, Left and Right work.

```bash
git add app && git commit -m "feat: timeline with scrubbing, clip window, zoom, minimap and shortcuts"
```

---

### Task 14: Layout, Text, Background and Style panels

**Files:**
- Create: `app/src/layouts/accents.ts`, `app/src/ui/panels/LayoutPanel.tsx`, `TextPanel.tsx`, `BackgroundPanel.tsx`, `StylePanel.tsx`
- Modify: `app/src/ui/tabs.tsx` (full tab list)
- Test: `app/tests/overrides.test.ts`, `app/tests/tags.test.ts` (small pure helpers below)
- Create: `app/src/ui/panels/helpers.ts`

**Interfaces:**
- Produces:
  - `accentPresets: string[]`
  - `helpers.ts`: `parseTags(input: string): string[]` (comma separated, trimmed, lowercased, deduped, empty removed), `filterByTag(items: MediaItem[], tag: string | null): MediaItem[]`, `isOverridden(project: Project, ratio: Ratio, key: keyof Dials | 'focus'): boolean`
  - Final `TABS` order: Audio, Layout, Text, Background, Style, Direct, Export (Export is added in Task 15; leave it out of the array until then)

- [ ] **Step 1: Write failing tests for the helpers**

`app/tests/tags.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { parseTags, filterByTag } from '../src/ui/panels/helpers';

describe('parseTags', () => {
  it('splits, trims, lowercases and dedupes', () => {
    expect(parseTags(' Neon, nature ,NEON,, texture ')).toEqual(['neon', 'nature', 'texture']);
    expect(parseTags('')).toEqual([]);
  });
});
describe('filterByTag', () => {
  const items = [{ id: 'a', tags: ['neon'] }, { id: 'b', tags: ['nature'] }] as never[];
  it('returns all when no tag is chosen', () => { expect(filterByTag(items, null)).toHaveLength(2); });
  it('filters by tag', () => { expect(filterByTag(items, 'neon').map((i: { id: string }) => i.id)).toEqual(['a']); });
});
```

`app/tests/overrides.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { isOverridden } from '../src/ui/panels/helpers';
import { defaultProject } from '../src/model/types';

describe('isOverridden', () => {
  const p = { ...defaultProject, overrides: { '16:9': { textScale: 1.3 } } };
  it('is true only for the overridden key and ratio', () => {
    expect(isOverridden(p, '16:9', 'textScale')).toBe(true);
    expect(isOverridden(p, '16:9', 'darken')).toBe(false);
    expect(isOverridden(p, '9:16', 'textScale')).toBe(false);
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/tags.test.ts tests/overrides.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement helpers and accents**

`app/src/ui/panels/helpers.ts`:
```ts
import type { MediaItem } from '../../media/mediaTypes';
import type { Dials, Project, Ratio } from '../../model/types';

export function parseTags(input: string): string[] {
  return Array.from(new Set(input.split(',').map((t) => t.trim().toLowerCase()).filter(Boolean)));
}
export function filterByTag(items: MediaItem[], tag: string | null): MediaItem[] {
  return tag ? items.filter((i) => i.tags.includes(tag)) : items;
}
export function isOverridden(project: Project, ratio: Ratio, key: keyof Dials | 'focus'): boolean {
  return project.overrides[ratio]?.[key] !== undefined;
}
```

`app/src/layouts/accents.ts`:
```ts
// Video accent presets (video layers have their own color rules; these are not app theme colors)
export const accentPresets = ['#8C8CFF', '#FFCF40', '#E40F00', '#33D6A6', '#FFFFFF'];
```

- [ ] **Step 4: Implement the panels**

`app/src/ui/panels/LayoutPanel.tsx`:
```tsx
import './panels.css';
import { layouts } from '../../layouts/registry';
import type { LayoutId, WaveformStyle } from '../../model/types';
import { useStore } from '../../state/store';

const WAVES: { id: WaveformStyle; label: string }[] = [
  { id: 'none', label: 'None' }, { id: 'bars', label: 'Bars' }, { id: 'mirror', label: 'Mirror' },
  { id: 'oscilloscope', label: 'Oscilloscope' }, { id: 'dots', label: 'Dots' }, { id: 'radial', label: 'Radial' },
];

export function LayoutPanel() {
  const project = useStore((s) => s.project);
  const update = useStore((s) => s.updateProject);
  const pick = (id: LayoutId) => {
    const def = layouts.find((l) => l.id === id)!;
    update((p) => ({ ...p, layoutId: id, dials: { ...p.dials, position: def.defaultPosition } }));
  };
  return (
    <div>
      <div className="group">
        <h4>Layout</h4>
        <div className="chips">
          {layouts.map((l) => <button key={l.id} className="chip" aria-pressed={project.layoutId === l.id} onClick={() => pick(l.id)}>{l.label}</button>)}
        </div>
      </div>
      <div className="group">
        <h4>Waveform</h4>
        <div className="chips">
          {WAVES.map((w) => <button key={w.id} className="chip" aria-pressed={project.waveformStyle === w.id} onClick={() => update((p) => ({ ...p, waveformStyle: w.id }))}>{w.label}</button>)}
        </div>
        {project.layoutId === 'vinyl' && <p className="kv">Vinyl always draws its waveform as a radial ring.</p>}
      </div>
    </div>
  );
}
```

`app/src/ui/panels/TextPanel.tsx`:
```tsx
import './panels.css';
import { typefaces } from '../../layouts/typefaces';
import type { TextFields } from '../../model/types';
import { useStore } from '../../state/store';

const FIELDS: { key: keyof Omit<TextFields, 'showTempo'>; label: string }[] = [
  { key: 'smallCaps', label: 'Small caps line' }, { key: 'title', label: 'Track title' }, { key: 'artist', label: 'Artist' },
  { key: 'tempo', label: 'Tempo' }, { key: 'key', label: 'Key' },
];

export function TextPanel() {
  const project = useStore((s) => s.project);
  const update = useStore((s) => s.updateProject);
  return (
    <div>
      <div className="group">
        <h4>Text</h4>
        {FIELDS.map((f) => (
          <label className="field" key={f.key}>{f.label}
            <input type="text" value={project.text[f.key]} onChange={(e) => update((p) => ({ ...p, text: { ...p.text, [f.key]: e.target.value } }))} />
          </label>
        ))}
        <div className="chips">
          <button className="chip" aria-pressed={project.text.showTempo} onClick={() => update((p) => ({ ...p, text: { ...p.text, showTempo: !p.text.showTempo } }))}>Show tempo and key</button>
        </div>
      </div>
      <div className="group">
        <h4>Typeface</h4>
        <div className="chips">
          {typefaces.map((t) => <button key={t.id} className="chip" aria-pressed={project.typefaceId === t.id} onClick={() => update((p) => ({ ...p, typefaceId: t.id }))}>{t.label}</button>)}
        </div>
      </div>
    </div>
  );
}
```

`app/src/ui/panels/BackgroundPanel.tsx`:
```tsx
import { useMemo, useState } from 'react';
import './panels.css';
import { cropTightness } from '../../media/crop';
import { filesFromDataTransfer, importFiles } from '../../media/import';
import { preloadImage } from '../../media/sources';
import { previewSize } from '../../model/ratio';
import { useStore } from '../../state/store';
import { filterByTag, isOverridden, parseTags } from './helpers';

export function BackgroundPanel() {
  const media = useStore((s) => s.media);
  const addMedia = useStore((s) => s.addMedia);
  const removeMedia = useStore((s) => s.removeMedia);
  const updateMedia = useStore((s) => s.updateMedia);
  const setNotice = useStore((s) => s.setNotice);
  const update = useStore((s) => s.updateProject);
  const ratio = useStore((s) => s.ratio);
  const project = useStore((s) => s.project);
  const clearOverride = useStore((s) => s.clearOverride);
  const selectedId = project.background.mediaId;
  const [tag, setTag] = useState<string | null>(null);
  const [over, setOver] = useState(false);
  const selected = media.find((m) => m.id === selectedId) ?? null;
  const allTags = useMemo(() => Array.from(new Set(media.flatMap((m) => m.tags))).sort(), [media]);

  async function ingest(files: File[]) {
    const { items, rejected } = await importFiles(files);
    addMedia(items);
    if (items.length && !selectedId) select(items[0].id, items);
    if (rejected.length) setNotice(rejected.map((r) => `${r.name}: ${r.reason}`).join(' '));
  }
  function select(id: string, from = media) {
    const item = from.find((m) => m.id === id);
    if (item) preloadImage(item);
    update((p) => ({ ...p, background: { ...p.background, mediaId: id } }));
  }

  const size = previewSize(ratio);
  const tight = selected ? cropTightness(selected.width, selected.height, size.width, size.height) < 0.4 : false;

  return (
    <div>
      <div className="group">
        <h4>Backgrounds</h4>
        <div
          className={`empty dropzone ${over ? 'over' : ''}`}
          onDragOver={(e) => { e.preventDefault(); setOver(true); }}
          onDragLeave={() => setOver(false)}
          onDrop={(e) => { e.preventDefault(); setOver(false); void filesFromDataTransfer(e.dataTransfer).then(ingest); }}
        >
          <h3>{media.length ? 'Add more' : 'Add images or video'}</h3>
          <p>Drop files or a whole folder. Nothing is uploaded.</p>
          <label className="btn" style={{ display: 'inline-block' }}>
            Choose files
            <input type="file" multiple accept="image/*,video/*" hidden onChange={(e) => { void ingest(Array.from(e.target.files ?? [])); e.target.value = ''; }} />
          </label>
        </div>
        {allTags.length > 0 && (
          <div className="chips" style={{ marginTop: 'var(--space-3)' }}>
            <button className="chip" aria-pressed={tag === null} onClick={() => setTag(null)}>All</button>
            {allTags.map((t) => <button key={t} className="chip" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>{t}</button>)}
          </div>
        )}
        <div className="bin">
          {filterByTag(media, tag).map((m) => (
            <button key={m.id} aria-pressed={m.id === selectedId} onClick={() => select(m.id)} title={m.name}><img src={m.thumb} alt={m.name} /></button>
          ))}
        </div>
      </div>
      {selected && (
        <div className="group">
          <h4>Selected</h4>
          <p className="kv">{selected.name} · {selected.width}×{selected.height}</p>
          {tight && <p className="kv"><span className="ovr">Tight crop</span> Drag the preview to move the focus point.</p>}
          {isOverridden(project, ratio, 'focus') && (
            <div className="chips" style={{ marginBottom: 'var(--space-3)' }}>
              <span className="ovr">OVERRIDE {ratio}</span>
              <button className="btn ghost" onClick={() => clearOverride(ratio, ['focus'])}>Reset focus {ratio}</button>
            </div>
          )}
          <label className="field">Tags (comma separated)
            <input type="text" defaultValue={selected.tags.join(', ')} key={selected.id} onBlur={(e) => updateMedia(selected.id, { tags: parseTags(e.target.value) })} />
          </label>
          {selected.kind === 'video' && (
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 'var(--space-3)' }}>
              <label className="field">In (s)
                <input type="number" min={0} max={selected.outPoint - 0.5} step={0.1} value={selected.inPoint} onChange={(e) => updateMedia(selected.id, { inPoint: Math.max(0, Math.min(Number(e.target.value), selected.outPoint - 0.5)) })} />
              </label>
              <label className="field">Out (s)
                <input type="number" min={selected.inPoint + 0.5} max={selected.duration} step={0.1} value={Number(selected.outPoint.toFixed(2))} onChange={(e) => updateMedia(selected.id, { outPoint: Math.min(selected.duration, Math.max(Number(e.target.value), selected.inPoint + 0.5)) })} />
              </label>
            </div>
          )}
          <button className="btn ghost" onClick={() => removeMedia(selected.id)}>Remove from bin</button>
        </div>
      )}
    </div>
  );
}
```

`app/src/ui/panels/StylePanel.tsx`:
```tsx
import './panels.css';
import { accentPresets } from '../../layouts/accents';
import { resolveDials } from '../../model/resolve';
import type { Dials, Position } from '../../model/types';
import { useStore } from '../../state/store';
import { RailSlider } from '../controls/RailSlider';
import { isOverridden } from './helpers';

export function StylePanel() {
  const project = useStore((s) => s.project);
  const ratio = useStore((s) => s.ratio);
  const update = useStore((s) => s.updateProject);
  const setOverride = useStore((s) => s.setOverride);
  const clearOverride = useStore((s) => s.clearOverride);
  const d = resolveDials(project, ratio);

  const setDial = <K extends keyof Dials>(key: K, value: Dials[K]) => {
    if (isOverridden(project, ratio, key)) setOverride(ratio, { [key]: value });
    else update((p) => ({ ...p, dials: { ...p.dials, [key]: value } }));
  };
  const overrideToggle = (key: keyof Dials) => {
    const on = isOverridden(project, ratio, key);
    return (
      <div className="chips" style={{ marginBottom: 'var(--space-3)' }}>
        {on && <span className="ovr">OVERRIDE {ratio}</span>}
        <button className="btn ghost" onClick={() => (on ? clearOverride(ratio, [key]) : setOverride(ratio, { [key]: d[key] } as Partial<Dials>))}>
          {on ? `Reset ${ratio}` : `Override for ${ratio}`}
        </button>
      </div>
    );
  };

  return (
    <div>
      <div className="group">
        <h4>Accent</h4>
        <div className="swatches">
          {accentPresets.map((c) => <button key={c} className="swatch" style={{ background: c }} aria-label={`Accent ${c}`} aria-pressed={project.accent === c} onClick={() => update((p) => ({ ...p, accent: c }))} />)}
          <input type="color" aria-label="Custom accent" value={project.accent} onChange={(e) => update((p) => ({ ...p, accent: e.target.value }))} />
        </div>
      </div>
      <div className="group">
        <h4>Adjust · {ratio}</h4>
        <RailSlider label="Darken" value={Math.round(d.darken * 100)} min={0} max={100} step={1} onChange={(v) => setDial('darken', v / 100)} />
        {overrideToggle('darken')}
        <RailSlider label="Text size" value={Math.round(d.textScale * 100)} min={50} max={200} step={5} onChange={(v) => setDial('textScale', v / 100)} format={(v) => `${v}%`} />
        {overrideToggle('textScale')}
        <div className="field">Position
          <div className="seg" role="group" aria-label="Position">
            {(['top', 'center', 'bottom'] as Position[]).map((p) => <button key={p} aria-pressed={d.position === p} onClick={() => setDial('position', p)}>{p}</button>)}
          </div>
        </div>
        {overrideToggle('position')}
      </div>
    </div>
  );
}
```

`app/src/ui/tabs.tsx` (replace):
```tsx
import type { ComponentType } from 'react';
import type { TabId } from '../state/store';
import { AudioPanel } from './panels/AudioPanel';
import { BackgroundPanel } from './panels/BackgroundPanel';
import { DirectPanel } from './panels/DirectPanel';
import { LayoutPanel } from './panels/LayoutPanel';
import { StylePanel } from './panels/StylePanel';
import { TextPanel } from './panels/TextPanel';

export const TABS: { id: TabId; label: string; Panel: ComponentType }[] = [
  { id: 'audio', label: 'Audio', Panel: AudioPanel },
  { id: 'layout', label: 'Layout', Panel: LayoutPanel },
  { id: 'text', label: 'Text', Panel: TextPanel },
  { id: 'background', label: 'Background', Panel: BackgroundPanel },
  { id: 'style', label: 'Style', Panel: StylePanel },
  { id: 'direct', label: 'Direct', Panel: DirectPanel },
];
```

- [ ] **Step 5: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`, then walk through the UI.
Expected: tests pass. Picking a layout changes the preview and its default position; editing text, typeface and accent updates the preview live; dropping an image, a video and a whole folder fills the bin with thumbnails; selecting a video plays it looped with a crossfade; a portrait image in 16:9 shows the "Tight crop" warning and dragging the preview moves it; Style → "Override for 16:9" changes only the 16:9 ratio and shows an OVERRIDE tag; unsupported files produce a notice naming the file.

```bash
git add app && git commit -m "feat: layout, text, background and style panels with per-ratio overrides"
```

---

### Task 15: Export — planning helpers, orchestration, panel

**Files:**
- Create: `app/src/export/plan.ts`, `app/src/export/exportProject.ts`, `app/src/ui/panels/ExportPanel.tsx`
- Modify: `app/src/ui/tabs.tsx` (add Export tab)
- Test: `app/tests/exportPlan.test.ts`

**Interfaces:**
- Consumes: `encodeClip` (Task 3), `frameState`, `renderFrame`, `buildLayoutCommands`, `WAVE_COLUMNS`, `exportLayers`, `clipPeaks`, `loadTypeface`, `canvasSize`, `buildFileName`
- Produces:
  - `defaultFileNames(project: Project, ratios: Ratio[]): Record<Ratio, string>`
  - `overallFraction(ratioIndex: number, ratioCount: number, fraction: number): number`
  - `estimateRemainingSec(elapsedMs: number, overall: number): number | null`
  - `exportProject(req: ExportRequest): Promise<string[]>` where
```ts
export interface ExportRequest {
  project: Project; audio: AudioState; media: MediaItem[];
  ratios: Ratio[]; fps: 30 | 60; fadeOutSec: number;
  dir: FileSystemDirectoryHandle; fileNames: Record<Ratio, string>;
  onProgress: (p: { ratioIndex: number; ratio: Ratio; fraction: number }) => void;
  signal: AbortSignal;
}
```
  Returns the file names written. On abort or failure the partial file is removed.

- [ ] **Step 1: Write failing tests**

`app/tests/exportPlan.test.ts`:
```ts
import { describe, it, expect } from 'vitest';
import { defaultFileNames, overallFraction, estimateRemainingSec } from '../src/export/plan';
import { defaultProject } from '../src/model/types';

describe('defaultFileNames', () => {
  it('names each ratio from title, ratio and length', () => {
    const p = { ...defaultProject, text: { ...defaultProject.text, title: 'Night Drive' }, clip: { start: 0, length: 30 as const } };
    expect(defaultFileNames(p, ['9:16', '16:9'])).toEqual({ '9:16': 'night-drive_9x16_30s.mp4', '16:9': 'night-drive_16x9_30s.mp4' });
  });
});

describe('progress helpers', () => {
  it('combines ratio index and per-ratio fraction', () => {
    expect(overallFraction(0, 2, 0.5)).toBe(0.25);
    expect(overallFraction(1, 2, 0.5)).toBe(0.75);
    expect(overallFraction(0, 1, 1)).toBe(1);
  });
  it('estimates remaining time once enough progress exists', () => {
    expect(estimateRemainingSec(10_000, 0.5)).toBeCloseTo(10, 5);
    expect(estimateRemainingSec(10_000, 0.01)).toBeNull();
  });
});
```

- [ ] **Step 2: Run, confirm failure**

Run: `npx vitest run tests/exportPlan.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implement planning helpers**

`app/src/export/plan.ts`:
```ts
import { buildFileName } from '../model/format';
import type { Project, Ratio } from '../model/types';

export function defaultFileNames(project: Project, ratios: Ratio[]): Record<Ratio, string> {
  const out = {} as Record<Ratio, string>;
  for (const r of ratios) out[r] = buildFileName(project.text.title, r, project.clip.length);
  return out;
}

export const overallFraction = (ratioIndex: number, ratioCount: number, fraction: number) => (ratioIndex + fraction) / ratioCount;

export function estimateRemainingSec(elapsedMs: number, overall: number): number | null {
  if (overall < 0.02) return null;
  return (elapsedMs / overall - elapsedMs) / 1000;
}
```

- [ ] **Step 4: Implement orchestration**

`app/src/export/exportProject.ts`:
```ts
import { clipPeaks } from '../audio/peaks';
import { frameState } from '../engine/frameState';
import { getTypeface, loadTypeface } from '../layouts/typefaces';
import type { MediaItem } from '../media/mediaTypes';
import { exportLayers } from '../media/sources';
import { clipDuration } from '../model/clip';
import { canvasSize } from '../model/ratio';
import type { Project, Ratio } from '../model/types';
import { renderFrame } from '../renderer/renderFrame';
import { buildLayoutCommands, WAVE_COLUMNS } from '../renderer/scene';
import type { AudioState } from '../state/store';
import { encodeClip } from './encode';

export interface ExportRequest {
  project: Project; audio: AudioState; media: MediaItem[];
  ratios: Ratio[]; fps: 30 | 60; fadeOutSec: number;
  dir: FileSystemDirectoryHandle; fileNames: Record<Ratio, string>;
  onProgress: (p: { ratioIndex: number; ratio: Ratio; fraction: number }) => void;
  signal: AbortSignal;
}

export async function exportProject(req: ExportRequest): Promise<string[]> {
  const { project, audio } = req;
  await loadTypeface(getTypeface(project.typefaceId));
  const dur = clipDuration(project.clip.length, audio.duration);
  const clipStart = project.clip.length === 'full' ? 0 : project.clip.start;
  const columns = clipPeaks(audio.peaks, clipStart, dur, WAVE_COLUMNS);
  const item = req.media.find((m) => m.id === project.background.mediaId) ?? null;
  const written: string[] = [];

  for (let ratioIndex = 0; ratioIndex < req.ratios.length; ratioIndex++) {
    const ratio = req.ratios[ratioIndex];
    const { width, height } = canvasSize(ratio);
    const name = req.fileNames[ratio];
    const handle = await req.dir.getFileHandle(name, { create: true });
    const stream = await handle.createWritable();
    try {
      await encodeClip({
        width, height, fps: req.fps, durationSec: dur,
        audio: { buffer: audio.buffer, startSec: clipStart, fadeOutSec: req.fadeOutSec },
        target: { kind: 'stream', stream },
        signal: req.signal,
        onProgress: (fraction) => req.onProgress({ ratioIndex, ratio, fraction }),
        drawFrame: async (ctx, tSec) => {
          const fs = frameState(clipStart + tSec, project, ratio, audio.duration);
          const layers = await exportLayers(item, fs.clipT);
          renderFrame(ctx, width, height, fs, layers, buildLayoutCommands(project, ratio, width, height, fs, columns));
        },
      });
      await stream.close();
      written.push(name);
    } catch (err) {
      await stream.abort().catch(() => undefined);
      await req.dir.removeEntry(name).catch(() => undefined);
      throw err;
    }
  }
  return written;
}
```

- [ ] **Step 5: Implement the Export panel**

`app/src/ui/panels/ExportPanel.tsx`:
```tsx
import { useRef, useState } from 'react';
import './panels.css';
import { defaultFileNames, estimateRemainingSec, overallFraction } from '../../export/plan';
import { exportProject } from '../../export/exportProject';
import { clipDuration } from '../../model/clip';
import { formatTime } from '../../model/format';
import type { Ratio } from '../../model/types';
import { useStore } from '../../state/store';
import { SegBar } from '../controls/SegBar';

export function ExportPanel() {
  const project = useStore((s) => s.project);
  const audio = useStore((s) => s.audio);
  const media = useStore((s) => s.media);
  const setNotice = useStore((s) => s.setNotice);
  const [ratios, setRatios] = useState<Ratio[]>(['9:16']);
  const [fps, setFps] = useState<30 | 60>(30);
  const [fade, setFade] = useState(true);
  const [names, setNames] = useState<Partial<Record<Ratio, string>>>({});
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ overall: number; label: string; remaining: number | null } | null>(null);
  const abort = useRef<AbortController | null>(null);

  if (!audio) {
    return <div className="group"><div className="empty"><h3>Nothing to export</h3><p>Load your final mix first.</p></div></div>;
  }

  const defaults = defaultFileNames(project, ['9:16', '16:9']);
  const nameFor = (r: Ratio) => names[r] ?? defaults[r];
  const dur = clipDuration(project.clip.length, audio.duration);
  const toggle = (r: Ratio) => setRatios((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r].sort((a) => (a === '9:16' ? -1 : 1))));

  async function start() {
    let dir: FileSystemDirectoryHandle;
    try { dir = await window.showDirectoryPicker({ mode: 'readwrite' }); } catch { return; } // user cancelled the picker
    const controller = new AbortController();
    abort.current = controller;
    setBusy(true); setNotice(null);
    const t0 = performance.now();
    try {
      const written = await exportProject({
        project, audio: audio!, media, ratios, fps, fadeOutSec: fade ? 0.5 : 0, dir,
        fileNames: { '9:16': nameFor('9:16'), '16:9': nameFor('16:9') }, signal: controller.signal,
        onProgress: ({ ratioIndex, ratio, fraction }) => {
          const overall = overallFraction(ratioIndex, ratios.length, fraction);
          setProgress({ overall, label: `${ratio} · ${Math.round(fraction * 100)}%`, remaining: estimateRemainingSec(performance.now() - t0, overall) });
        },
      });
      setNotice(`Exported ${written.join(', ')} to the folder you chose.`);
    } catch (err) {
      if ((err as DOMException).name !== 'AbortError') setNotice(`Export failed: ${(err as Error).message}`);
      else setNotice('Export cancelled. No file was kept.');
    } finally {
      setBusy(false); setProgress(null); abort.current = null;
    }
  }

  return (
    <div>
      <div className="group">
        <h4>Clip</h4>
        <p className="kv">{project.clip.length === 'full' ? 'Full song' : `${project.clip.length}s`} · {formatTime(dur)}. Change the length above the preview.</p>
      </div>
      <div className="group">
        <h4>Shapes</h4>
        <div className="chips">
          {(['9:16', '16:9'] as Ratio[]).map((r) => <button key={r} className="chip" aria-pressed={ratios.includes(r)} onClick={() => toggle(r)}>{r}</button>)}
        </div>
        {ratios.map((r) => (
          <label className="field" key={r} style={{ marginTop: 'var(--space-3)' }}>File name {r}
            <input type="text" value={nameFor(r)} onChange={(e) => setNames((n) => ({ ...n, [r]: e.target.value }))} />
          </label>
        ))}
      </div>
      <div className="group">
        <h4>Quality</h4>
        <div className="chips">
          <button className="chip" aria-pressed={fps === 30} onClick={() => setFps(30)}>30 fps</button>
          <button className="chip" aria-pressed={fps === 60} onClick={() => setFps(60)}>60 fps</button>
          <button className="chip" aria-pressed={fade} onClick={() => setFade(!fade)}>Fade out</button>
        </div>
      </div>
      <div className="group">
        {progress && (
          <div style={{ marginBottom: 'var(--space-3)' }}>
            <SegBar value={progress.overall} label="Export progress" />
            <p className="kv">{progress.label}{progress.remaining !== null ? ` · about ${formatTime(progress.remaining)} left` : ''}</p>
          </div>
        )}
        {busy
          ? <button className="btn ghost" onClick={() => abort.current?.abort()}>Cancel</button>
          : <button className="btn" disabled={ratios.length === 0} onClick={() => void start()}>Export</button>}
      </div>
    </div>
  );
}
```

Modify `app/src/ui/tabs.tsx`: import `ExportPanel` and append `{ id: 'export', label: 'Export', Panel: ExportPanel }` after Direct.

- [ ] **Step 6: Verify and commit**

Run: `npx vitest run && npx tsc --noEmit`, then export a real 15s clip in 9:16 from the UI, then 30s in both ratios.
Expected: tests pass; the folder picker opens on Export; progress bar and estimate update; Cancel stops cleanly and no partial file remains; output files open in a player with matching picture, audio and length; file names follow `track-name_9x16_30s.mp4`.

```bash
git add app && git commit -m "feat: MP4 export with folder write, progress, estimate and cancel"
```

---

### Task 16: Acceptance pass, manual checklist, docs

**Files:**
- Create: `Docs/manual-test-checklist.md`, `app/README.md`
- Modify: `Docs/superpowers/specs/2026-10-04-phase-1-foundation-design.md` (record deviations)

- [ ] **Step 1: Full automated check**

Run from `app/`: `npx tsc --noEmit && npx vitest run && npx vite build`
Expected: no type errors, all tests pass, build succeeds with relative asset paths and bundled fonts, no external URLs in `dist/` (verify with `grep -r "http" dist --include=*.css --include=*.js -l` and make sure matches are only comments or library strings, not requests).

- [ ] **Step 2: Write the manual checklist**

`Docs/manual-test-checklist.md`:
```markdown
# Phase 1 manual checklist

Run on the target machine (Windows, Chrome or Edge). Tick each item.

- [ ] Load a 3–4 minute mix: waveform fills the timeline, header shows NOMINAL.
- [ ] Scrub by clicking and dragging on the waveform, while paused and while playing. Preview updates immediately.
- [ ] Drag the clip grip: window snaps to whole seconds and preview timestamps follow.
- [ ] Switch 15s / 30s / 60s / Full: only lengths that fit appear; start stays inside the track.
- [ ] Ctrl + wheel zooms, minimap appears, wheel pans, Space and Left/Right work.
- [ ] Walk through all 10 layouts in 9:16 and 16:9: no overlapping or off-canvas text.
- [ ] Change typeface, accent, waveform style, text fields, Darken, Text size, Position.
- [ ] Override a dial for 16:9 only: OVERRIDE tag shows, 9:16 unchanged, Reset works.
- [ ] Drop an image, a video, and a whole folder into the media bin; tag and filter.
- [ ] Video background loops with a crossfade; in/out points trim it.
- [ ] Portrait image in 16:9 shows the tight-crop warning; dragging the preview moves the focus.
- [ ] Unsupported file shows a notice naming the file.
- [ ] Export 15s 9:16: opens in a player, picture and audio in sync, correct length.
- [ ] Export 30s both ratios in one run; cancel mid-export leaves no partial file.
- [ ] Export a full-length song at 1080p: memory stays flat, file plays to the end.
- [ ] 60 fps export works.
- [ ] Open in Firefox or Safari: clear unsupported-browser message.
- [ ] Offline test: disconnect the network, reload the built app (`npm run preview`): everything works, fonts included.
```

`app/README.md`:
```markdown
# Reel Maker (Phase 1)

Local, browser-only beat-reactive music video tool. Nothing is uploaded.

    npm install
    npm run dev       # development
    npm run build     # static site in dist/
    npm run preview   # serve the built site
    npm test          # unit tests

Dev pages: `/#controls` (slider/dial gallery), `/#layouts` (all layouts, both ratios), `/spike.html` (render-time spike).
Use Chrome or Edge on Windows.
```

- [ ] **Step 3: Walk the checklist with the user and record deviations**

Work through `Docs/manual-test-checklist.md` with the user in the browser. Append a "Deviations and follow-ups" section to the spec recording what actually differs from the design, including at least:
- Layout tests use deterministic draw-command snapshots plus a visual gallery (`/#layouts`), not pixel-image reference tests.
- Preview proxies exist for images only; videos play from the original file. Revisit if the user's footage plays poorly.
- Vinyl always draws its waveform radially.
- The measured render-time result from Task 3 and whether the target held.

- [ ] **Step 4: Commit**

```bash
git add Docs app && git commit -m "docs: Phase 1 manual checklist, README and recorded deviations"
```
