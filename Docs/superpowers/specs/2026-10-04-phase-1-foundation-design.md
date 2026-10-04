# Phase 1 (Foundation) — Design

Date: 2026-10-04
Source documents: `Docs/PRD/Beat-Reactive Music Video Maker — PRD.md`, `Docs/Design/NASA Punk × Braun — Style Guide.md`, `Docs/Design/nasa-punk-braun-ui-kit.html`

## Scope

This spec covers Phase 1 only. Phases 2–4 (analysis, direction, stems and scale) each get their own spec and plan once the previous phase has been tried on real tracks.

**Phase 1 acceptance (from the PRD):** with a mix loaded, the user can pick a layout, a background from their own images or video, a waveform, typeface and accent; preview in 9:16 and 16:9; and export a 15s or 30s MP4 in either or both ratios. The interface is built on app theme tokens.

**In Phase 1**
- Load a mix; compute and cache peak data for waveform display.
- Full-width timeline with the mix waveform, a draggable clip window (15s / 30s / 60s / full song) and a scrubbable playhead.
- Media bin for the user's own images and video, with tags, folder drop, lighter preview proxies and in/out points on long clips.
- The 10 video layouts, 6 typefaces, 6 waveform styles and accent color, each working in 9:16 and 16:9.
- Base dials only: Darken, text size, position (with per-ratio overrides).
- Live preview, 9:16 / 16:9 toggle, transport controls.
- MP4 export (H.264 + AAC) of the clip, one or both ratios, with progress, estimate and cancel.

**Not in Phase 1:** BPM and beat detection, drum hits, sections, markers, mappings, section looks, rhythm-driven cuts, stems, project save and reopen, WebGL effects. The code leaves seams for all of these (see Engine and Renderer).

## Decisions made

| Topic | Decision |
| --- | --- |
| Stack | Vite, TypeScript, React, plain CSS variables for tokens. No CSS framework. |
| Repo | `git init` in the project root. App lives in `app/`; `Docs/` is unchanged. |
| Rendering | Canvas 2D for layouts and compositing now. A WebGL "grade" pass (bloom, color shift, flash, zoom punch) is added in Phase 3 behind a defined seam. |
| Fonts | All fonts bundled locally. No requests to Google Fonts or any outside service. UI: Barlow, Barlow Condensed, Share Tech Mono. Video typefaces start as open-licensed stand-ins; the user will supply final fonts later. |
| Tokens | Kit tokens as-is, plus a small documented set of data-visualization tokens for timeline lanes, markers and section bands. Nominal status green is the kit's `--color-success` (#1A8A3A). |
| Small text | 14px minimum for readable or interactive text, including timeline labels. Density is managed by zoom, not smaller type. |
| Window | Desktop only, designed for about 1600px wide and growing. |
| Browser | Chromium on Windows. Other browsers show a clear unsupported message before any work starts. |

## App UI

**Shell.** Black header with a gold rule and a status indicator. Left control panel (fixed width, scrolls independently, tabs pinned at top). Center preview with the aspect toggle and transport. Full-width timeline at the bottom with a fixed minimum height; the preview takes the remaining height and the extra width, so 16:9 has room.

**Left panel tabs.** Audio, Layout, Text, Background, Style, Direct, Export. In Phase 1 the Direct tab shows only a short "arrives in a later phase" empty state, using the kit's empty-state pattern.

**Controls.** All follow the style guide: sharp corners, text labels only, no icons, explicit button backgrounds, no gradients or glow.
- **Rail slider (A):** default control. 4px rail, black fill, flat black thumb with a white center line, mono readout box. Used for Darken, text size and similar.
- **Segmented bar (B):** 20 cells filled in blue, for meters and readouts such as export progress.
- **Rotary dial (C):** round face, tick ring, red needle, mono readout. Used from Phase 3 in the Direct panel, and in Phase 1 only where panel space is tight.
- These three controls are new; the user will add them to the UI kit and style guide once settled.

**Timeline (Phase 1).**
- Full-song MIX waveform, edge to edge, with a minimap strip when zoomed.
- Clip window: highlighted range with two draggable handles. Handles and the window snap to the beat grid once Phase 2 exists; in Phase 1 they snap to whole seconds.
- **Scrubbing:** click or drag anywhere on the waveform or its ruler to move the playhead; the preview updates immediately, including while dragging. Playback continues from the new position if it was playing. Keyboard: Space plays and pauses, Left and Right nudge by a small step, Shift multiplies the step. Scrubbing and clip-handle dragging are separate gestures (handles have their own hit areas).
- Later lanes (kick, snare, hats, sections, stems, markers) stack under MIX in later phases.

## Video layouts

Ten layouts, each in its own file under `app/src/layouts/`: Poster, Headline, Minimal, Vinyl, Editorial, **Spec Sheet** (from the user's screenshot: corner brackets, large title, hairline rule, dot-matrix waveform, mono timestamps), Caption box, Plain caption, Letterbox, Waveform card. The first-pass wireframes were reviewed and approved by the user.

- Layouts are isolated from the app theme: their own type and color rules, driven by the chosen typeface and accent.
- Each layout must work in 9:16 and 16:9 by re-flowing, with per-ratio overrides for position, text size and crop focus. Overrides are visibly marked and resettable.
- A layout is a pure function: `(frameState, size) → draw commands`, so it can be tested without a browser.

**Waveform styles:** None, Bars, Mirror, Oscilloscope, Dots, Radial. Fed from precomputed peaks.

**Typefaces:** Grotesk, Condensed, Serif, Mono, Clean, TikTok. Stand-ins until final fonts are supplied; swapping a font is a file replacement with no code change.

**Backgrounds.** User's own images and video only; nothing fetched from outside. Files are read in place and never uploaded. Video loops with a crossfade at the seam. Portrait-only or landscape-only sources crop to the active ratio with a draggable focus point and a warning if the crop is too tight. Lighter preview proxies for heavy files; full-quality source is used for export. Unsupported codecs show a message naming the file. No watermark.

## Architecture

```
app/
  src/
    tokens/     CSS variables: kit tokens + data-viz tokens
    engine/     frame(t, project) → dial values; pure, no UI, no canvas
    renderer/   composites a frame: background → grade → layout → waveform
    layouts/    one file per layout
    export/     frame-by-frame render, WebCodecs, MP4 mux, progress, cancel
    media/      media bin, decoding, proxies, peak computation
    ui/         panels, preview, transport, timeline, slider/dial controls
```

**Engine.** `frame(t, project)` is a pure function of time and stored project data. In Phase 1 it returns the base dials (Darken, text size, position, with ratio overrides). Preview and export both call it, so they show identical frames, and a render can start at any timestamp. Sources, mappings and section looks plug in here in later phases without changing the interface.

**Renderer.** Draws in a fixed order with a clear seam between "background" and "layout" where a WebGL grade pass will be inserted in Phase 3. Preview may drop frames under load; export never does.

**Export.** Frame by frame from the engine into WebCodecs (H.264) and an MP4 muxer. Audio is the final mix trimmed to the clip, encoded as AAC, with an optional short fade-out. 30 fps default, 60 fps optional. 1080×1920 and 1920×1080. File names default to `track-name_9x16_30s.mp4` and are editable. Choosing both ratios renders them one after the other. Writes to disk as output is produced where the File System Access API is available. Progress bar, time estimate and cancel; a cancelled or failed render leaves the project untouched.

**Local first, public later.** Relative asset paths, no absolute file paths, no server-side state, no outside services, so the same build can later be put on any static host.

## Error handling

- Unsupported browser: clear message before any work.
- Unsupported or unreadable media: message naming the file; the rest of the project keeps working.
- Missing or moved media: relink prompt (project reopen arrives in Phase 4).
- Export failure or cancel: no partial file left presented as complete; project unchanged.
- Audio longer than expected or too short for the chosen clip length: clip options adapt and say why.

## Testing

- **Unit tests:** engine (same input gives same output), clip snapping, ratio re-flow math, file name defaults.
- **Frame-comparison tests:** each of the 10 layouts rendered at fixed times in both ratios, compared against saved reference images.
- **Manual checklist:** audio and video sync in the exported MP4, export of both ratios in one run, a long background clip, a portrait image in 16:9, scrubbing while playing.
- **Render-time spike:** the first piece of work. Render a 60s clip with a placeholder layout on the user's machine (AMD Radeon RX 6600, 8 GB, Windows, Chromium) and report the time against the PRD target of about twice the clip length. The result confirms or revises the target before polish begins.

## Open items

- Final video typefaces from the user (stand-ins until then).
- Final data-visualization token values, to be proposed in the implementation plan and added to the user's style guide.
- Confirmation of the render-time target after the spike.

## Spike result (2026-10-04)

Measured with `app/spike.html`: a placeholder layout (64 animated bars plus a text line) and synthetic stereo audio, 60 s clip, H.264 + AAC, written to memory. Machine: AMD Radeon RX 6600 (8 GB), Windows, Chromium-based browser. Output played with picture and audio in sync (confirmed by the user).

| Ratio | FPS | Time | Multiple of clip length | File size |
| --- | --- | --- | --- | --- |
| 16:9 | 30 | 12.9 s | 0.21x | 20.4 MB |
| 9:16 | 30 | 12.5 s | 0.21x | 17.1 MB |
| 16:9 | 60 | 27.3 s | 0.46x | 38.6 MB |
| 9:16 | 60 | 25.3 s | 0.42x | 32.0 MB |

H.264 and AAC encoding are both supported. The PRD target (about 2x clip length or less) holds with a large margin. Caveat: the placeholder draws far less than the real layouts, and video backgrounds add one seek per frame, so the real numbers will be higher. Re-measure once Task 15 (export) is in.

## Deviations and follow-ups

- Layout tests use deterministic draw-command snapshots plus a visual gallery (`/#layouts`), not pixel-image reference tests. The snapshot file is large (about 87,000 lines) because each case includes the dot-waveform commands; a small column count in the snapshot fixture would shrink it.
- Preview proxies exist for images only (long edge 1920). Videos play from the original file. Revisit if the user's footage plays poorly in preview.
- Vinyl always draws its waveform as a radial ring regardless of the chosen waveform style (unless None).
- Letterbox ignores the Position dial by design (title in the top bar, meta and waveform in the bottom bar). The Position control is still visible for that layout; hide or disable it for Letterbox.
- Export asks for one output folder (File System Access API directory picker) and writes the files into it, instead of a save dialog per file.
- Toolchain is pinned to Vite 5, Vitest 2, TypeScript 5 and @vitejs/plugin-react 4 because the target machine runs Node 20.10 (newer majors need Node 20.19+ or 22.12+). `npm audit` reports advisories in this older dev toolchain; they affect development only, not the built static site.
- Review found and fixed defects in the plan's own code (all with commits on branch `phase-1-foundation`): Transport.play re-entrancy; focus-ring color moved into a token (`--color-focus-ring`); Poster layout height clamp in 16:9; media decode-failure retry storm, release race and seek hang; Preview peaks cache keyed on peaks identity; timeline auto-follow no longer fights manual pan; Background tag filter reset; export vs preview video element conflict (store `exporting` flag), never deleting a pre-existing file, and disabling media removal during export; spike page error display and encoder cleanup.
- Known gaps carried to a later pass (minor review notes): pointer-cancel handling in the rotary dial, preview drag and clip grip; keyboard handler ignores modifier keys and key repeat and goes dead after clicking a timeline button; export file names are not validated (empty, duplicate, missing .mp4); tight-crop threshold 0.4 duplicated in two places; the gallery page ships in the production bundle.
