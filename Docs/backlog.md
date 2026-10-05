# Backlog

Ideas the user has asked to keep. Each one belongs to a later phase; when that phase starts it is brainstormed into its own spec.

## Background video playback direction driven by a Reaction source

DONE: shipped as the Direction group in the Background tab (flip direction on the beat grid or on kick / snare; see `Docs/superpowers/specs/2026-10-05-playback-direction-design.md`). Still open as follow-ups: speed changes (slow motion, scrubbing), a continuous source driving direction, bounce at the ends, per-section direction (3c).

Add a control for the playback direction of the background video (forward or reverse), driven by a Reaction source the same way the Direct tab dials are: for example reverse on each kick, or flip direction every bar or when Low energy crosses a threshold.

- Natural home: Phase 3b (Cuts and background behaviour), next to the clip-pool cut dial.
- It reuses the existing signals and mapping model (`app/src/reaction/`); the new part is that playback direction is a stateful property of the video (the current time moves backwards), so unlike the current dials it cannot be a pure function of the frame time alone. It needs a deterministic rule, for example "direction flips at each event, and video time is the integral of the signed speed from the clip start", so preview and export stay frame-identical.
- Open questions for the 3b brainstorm: which sources (events vs continuous), whether speed (slow-motion, scrubbing) belongs in the same control, and how it interacts with the crossfade loop.
