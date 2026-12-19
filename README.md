# Reel Maker

Turn a finished track into a beat-reactive promo video for social media, in 9:16 and 16:9, right in your browser.
_Never uploading, always local._

Reel Maker reads your mix (tempo, drum hits, song sections), lets you choose a layout, text and your own images and video clips, and makes the picture react to the music. It runs as a web page with nothing to install, and the work happens on your own computer: **nothing is uploaded**.

|  9:16  |  16:9  |
|---|---|
|  ![Snap Of exported video](Docs/images/get-weird_9x16_30s.gif) |  ![Snap Of exported video](Docs/images/reel-maker-demo.gif) |


![Reel Maker with a synthetic demo track loaded: the Direct tab, the preview and the timeline with markers](Docs/images/reel-maker-2.png)

## What it does

- Finds the tempo, the kick, snare and hat hits and the song sections, in the browser.
- Reactions: drive overlay darkness, flash, zoom punch, text scale, waveform response and text nudge from the kick, snare, hats, energy bands, beat and bar phase, markers or stem levels. Presets: Subtle, Punchy, Heavy.
- Cuts between your clips and images on the beat, on drum hits or on markers, and optional reverse-playback flips for video.
- Markers on the timeline: flash, cut, punch, next line and blank points; breakdown, drop, blackout, freeze and spotlight ranges; fades and holds to black or white; named sections.
- Optional stems (drums, bass, vocals, other) for the tempo, the drum lanes and extra reaction sources.
- 10 layouts, 5 waveform styles (or none), 6 typefaces, an accent colour and a text colour.
- Exports 15 s, 30 s, 60 s or the full song as MP4 in 9:16 (1080 x 1920) and 16:9 (1920 x 1080) at 30 or 60 fps, with fast decoding of H.264 MP4 video backgrounds.
- Save and reopen projects, an automatic session draft, and undo and redo for project edits.
- Lyrics mode: 3D lyric videos. Import an LRC file or type the lines, retime them on the timeline, pick one of seven 3D looks or flat 2D captions, place and size the text, set how lines enter and leave, raise the intensity on chosen passages and add a glint to chosen lines.
- Local only: your audio, video, projects and exports never leave your machine.

## Quick start

1. Open the app (see "Running the app" below) in Chrome or Edge on a desktop or laptop.
2. Audio tab: click "Choose audio file" and pick your final mix. The analysis takes a few seconds.
    1. If you have stems load the drums.
    2. Vocal stems help when doing lyric videos.
3. Above the preview, pick 9:16 or 16:9 and a clip length. Drag the CLIP bar on the timeline to choose the part of the song.
4. Layout and Text tabs: pick a layout and a waveform, type the title and the artist.
5. Background tab: add images or video clips. Turn on "Cut with clips" to cut between them on the beat.
6. Direct tab: choose a reaction preset.
7. Export tab: choose the shapes and the frame rate, click Export and pick a folder. The MP4 files are written to that folder.

For a lyric video, click Lyrics next to the project name, then use the Lyrics, Text style and Motion tabs.
Tip: Use a tool like https://www.lacuna.fm/lrc-generator to generare a .lrc file for your lyrics. Import that into Reel Maker for easy lyric entry.

![3d Text Style](Docs/images/Text-Styles.png)

Credits for the fonts and libraries are in `app/public/licenses.txt`, linked at the bottom of Help; run `npm run notices` after changing dependencies.

In the app, press `?` or click Help in the header for the full guide, the keyboard shortcuts and the FAQ. The Help and FAQ text lives in `app/src/help/content.ts`.

![The Help drawer open at "Timeline and markers", over the 16:9 preview](Docs/images/help-drawer-2.png)

### Running the app

You need Node.js 22 or newer and npm.

```
cd app
npm install
npm run dev        # development server on http://localhost:5173
```

Or build the static site:

```
npm run build      # writes app/dist
npm run preview    # serves app/dist on http://localhost:4173
```

`app/dist` can be put on any static web server. Serve it from `localhost` or over HTTPS: opening `index.html` straight from the disk does not work (the browser blocks the app's scripts there).

## Requirements and known limits

- Chrome or Edge on a desktop or laptop; developed and tested on Windows. Opera cannot export. The app needs the File System Access API (file and folder pickers), WebCodecs (video and audio encoders), OffscreenCanvas and Web Audio. Other browsers get an "Unsupported browser" page.
- Nothing is uploaded and there is no account or server. Session drafts and remembered file locations are kept in the browser's own storage.
- Files: there is no fixed size limit for audio, images or video. Audio is decoded into memory as 32-bit samples: a 4-minute stereo mix needs about 85 to 95 MB for the samples alone (by calculation, not measured), and each stem about as much again. Video clips are read from the disk as they play. Project files are small JSON files; the app refuses anything over 5 MB.
- A project file stores file names and sizes, not the media. Keep the files, or point the app to them again in the Relink files window when they move.
- One steady tempo per track, in 4/4. Songs that change tempo drift from the grid. The detector can land on half or double time; fix it with Half, Double, Set BPM and the grid offset.
- Fast video decode covers H.264 video in MP4, M4V or MOV. Other clips (WebM, HEVC, rotated phone videos, unusual edit lists, fragmented MP4) fall back to a slower seek path automatically, and the export says which clips did and why.
- Long renders run in the open tab: keep it visible and the computer awake.

## For developers

### Scripts

Run these in `app/`.

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server |
| `npm run build` | Type check (`tsc --noEmit`) and production build to `dist/` |
| `npm run preview` | Serve the build |
| `npm test` | Unit tests (vitest, node environment) |
| `npm run typecheck` | `tsc --noEmit` |
| `npm run analyze:samples` | Runs the analysis on local tracks in `Docs/Sample Tracks` (kept out of the repository; needs `ffmpeg` on the PATH) and prints BPM, hits, sections and the drum-hit accuracy against a drums stem; it also writes one JSON file per track to `.superpowers/analysis-out` |

### Dev pages

- `/#controls`: the slider and dial gallery.
- `/#layouts`: every layout in both shapes.
- `/spike.html`: the render-time spike.
- `/soak.html`: the long-render and memory soak test.
- `/decodecheck.html`: compares the fast video decode path with the seek path, on generated clips or on your own file ("Check my file").
- `/?decode=seek`: the app itself, but every export uses the seek path; the export line then reads "Fast video decode: off (seek path selected)".

The `#controls` and `#layouts` pages are chosen when the page loads: after changing the hash in an open tab, reload it. The three `.html` pages are served by `npm run dev` only: they are not part of the build.

### Code map (`app/src`)

| Folder | What is in it |
| --- | --- |
| `analysis/` | Tempo, drum hits, sections and energy, run in a Web Worker |
| `audio/` | Decoding, waveform peaks and the playback transport |
| `cuts/` | Planning and scheduling cuts between clips |
| `direction/` | The reverse-playback clock for direction flips |
| `engine/` | `frameState`: everything that is on screen at time t |
| `export/` | The export pipeline (WebCodecs and mp4-muxer), progress and wake lock |
| `help/` | The Help and FAQ text as typed data |
| `layouts/` | The ten layouts as pure draw-command builders |
| `media/` | Importing images and video, background sources and the fast video decode path |
| `model/` | Project types, markers, the clip window and presets |
| `project/` | Save, open, session drafts and relinking |
| `reaction/` | Signals, mappings and marker effects |
| `renderer/` | The scene and canvas drawing shared by preview and export |
| `state/` | The zustand store and the undo history |
| `ui/` | The React UI: shell, panels, preview, timeline and Help drawer |
| `dev/`, `spike/`, `soak/` | Dev pages |
| `support/`, `tokens/` | The browser check, design tokens and fonts |

### The core idea

Everything the picture shows is a pure function of the project, the analysis and the time. `engine/frameState.ts` and `renderer/scene.ts` are used by both the live preview and the export, so the export draws the same frames the preview shows. That path reads no clock and uses no randomness (a shuffle uses a seed saved in the project). The one difference is video: the preview plays clips through the browser's video element, which can lag or look steppy (most visibly in reverse), while the export seeks or decodes each frame exactly.

### Tests

Pure modules are unit tested with vitest in a node environment (`app/tests/**/*.test.ts`), including snapshot tests of every layout in both shapes. Browser-only behaviour (WebCodecs, file pickers, playback) is covered by the manual checklist.

### Docs

- `Docs/PRD`: the product requirements.
- `Docs/Design`: the NASA Punk x Braun style guide, UI kit and data-viz tokens.
- `Docs/superpowers/specs`: one design spec per phase or feature; `Docs/superpowers/plans`: the implementation plans.
- `Docs/backlog.md`: ideas kept for later.
- `Docs/manual-test-checklist.md`: the browser checks, phase by phase.
- `Docs/images`: the screenshots in this README.

## License

MIT, see [LICENSE](LICENSE). The bundled fonts and libraries keep their own licences, listed in `app/public/licenses.txt`.
