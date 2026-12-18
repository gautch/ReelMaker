# Backlog

Ideas the user has asked to keep. Each one belongs to a later phase; when that phase starts it is brainstormed into its own spec.

## Background video playback direction driven by a Reaction source

DONE: shipped as the Direction group in the Background tab (flip direction on the beat grid or on kick / snare; see `Docs/superpowers/specs/2026-10-05-playback-direction-design.md`). Still open as follow-ups: speed changes (slow motion, scrubbing), a continuous source driving direction, bounce at the ends, per-section direction (3c).

Add a control for the playback direction of the background video (forward or reverse), driven by a Reaction source the same way the Direct tab dials are: for example reverse on each kick, or flip direction every bar or when Low energy crosses a threshold.

- Natural home: Phase 3b (Cuts and background behaviour), next to the clip-pool cut dial.
- It reuses the existing signals and mapping model (`app/src/reaction/`); the new part is that playback direction is a stateful property of the video (the current time moves backwards), so unlike the current dials it cannot be a pure function of the frame time alone. It needs a deterministic rule, for example "direction flips at each event, and video time is the integral of the signed speed from the clip start", so preview and export stay frame-identical.
- Open questions for the 3b brainstorm: which sources (events vs continuous), whether speed (slow-motion, scrubbing) belongs in the same control, and how it interacts with the crossfade loop.

## Deferred after Phase 3c-1 (2026-10-09)

The user decided these are not needed for now; revisit only if real use shows the need.

- **Tempo fine-tune or tap tempo.** Tempo is one constant per track (a track measured 146.8 against a real 148). Drift has been minimal so far; if bars, cuts or marker snapping start to slide on a track, add a fine-tune control or tap tempo.
- **Phase 3c-2 Section looks.** Per-section dial overrides, mapping on/off and playback direction, blended between sections. Mostly a faster way to apply what range markers already do by hand; revisit if the same ranges get repeated on every song.
- **Phase 3d Editing detected hits.** Accept, move or delete kick, snare and hat hits. Detection is tuned on two tracks; revisit when a real track shows a clearly wrong lane.
- **History dropdown.** A list of the 100 undo steps with names, to jump to any point (the header currently shows Undo/Redo counts and the next step's name).
- **Stems re-analysis debounce and mono cache.**
- **Letterbox layout ignores the Position dial** (it nudges only its top-bar title).
- **Open/relink polish.** Stale image preload after reopen, busy state on the input fallback, object URL handling.
- **WebCodecs decode for video backgrounds.** A full-song export with four video clips, cuts on kick and direction flips takes about 25 minutes (measured by the user, 2026-10-09) because each frame seeks a video element. The seek skip only helps when source frames are provably regular. Decoding with WebCodecs instead of seeking is the real fix.

## From the user's ideas list (2026-10-09), not scheduled

Decided on 2026-10-09: bugs 1-4 of the list were done as "polish batch 1"; the export speed (WebCodecs decode, above) comes next; these wait.

- **Sections only use videos with certain tags.** A form of section looks (3c-2); tags already exist on media.
- **Video clip transitions with displacement.** The user will pick about 5 black-and-white videos to use as displacement maps. A new render pass.
- **Player controls:** play, back to start of section, previous/next marker (the keys `[` and `]` already jump between markers).
- **Accent and main colour.** Text is always white; allow a text/main colour besides the accent.
- **Custom clip length** (15/30/60 s and full already exist; a 90 s option was judged not needed).
- **Security checks.**
- **Outside the app:** GitHub readme, a home page explaining the product, help docs, FAQ.
- **Player time vs marker time.** The transport readout counts from the clip start, marker times count from the song start; consider one time base or showing both.
- **New layout designs.** Replace the layout presets with new custom designs.
- **UI redesign** in the NASA Punk x Braun look (`Docs/Design`).

## Known issue: Opera ignores the first click on some button text (2026-10-09)

In Opera (Chromium 152) the Layout tab, the Restore prompt's Discard and Restore buttons do not react to a first click on their text; clicking the padding works. It works in Chrome, including a private window. The app shows no cause: real clicks in the same Chromium, with an event logger, reach the button, and no handler or overlay interferes. Treat it as an Opera feature or extension interfering. The fix list stays closed unless it shows up in other browsers; a diagnostic logger snippet is in the polish-1 investigation notes (not committed).

## Reaction dial as a source for lyric intensity (2026-11-27)

In the Lyrics PRD, not built. The intensity lane and drop markers drive intensity today.

## After the lyric styling work (2026-11-29)

New 3D looks, camera, placement, 2D and Stamp are on `master`.

- **Wipe-away transition (user's idea, 2026-11-28).** A new lyric transition, "like a wipe away". Pinned until the user raises it; not designed.
- **Grunge font.** The user wanted a stencil and a grunge font; the stencils shipped, Special Elite was tried and dropped. Ask before adding another.
- **Export and playback not yet checked** for the camera lean, placement, 2D and Stamp (`Docs/manual-test-checklist.md`). The new Stamp flicker was measured frame to frame but not watched in motion.
- **No remote copy of the repository.** The work exists only on one computer.

### Stamp and 2D: left as they are after review

How the layers combine, to change only if it looks wrong in use:

- Overspray also covers the letters, so in Stamp it partly fills the worn holes.
- With an outline on, worn spots in the face show the outline colour.
- Glow also wraps around the overspray.
- Spray grain is fixed to the screen, so it may appear to slide during sway or transitions.

Smaller points:

- Overspray is an extra full-frame pass (24 samples) for every visible line, and may hitch the first time it appears.
- The outline speed-up (`MIN_STEP` in `app/src/lyrics/flatGeometry.ts`) shifts plain 2D outlines by up to about 2 px; it was added for Special Elite, which is gone.
- `renderer.clearStencil()` in `app/src/lyrics/flatText.ts` is redundant.
