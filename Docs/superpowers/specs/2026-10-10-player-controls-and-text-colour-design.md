# Player controls and text colour - design

Status: draft for user review. Date: 2026-10-10. Source: the user's ideas list (`Docs/Josh-Update-Ideas.md`): "Player controls: play, back to start of section, prev/next marker" and "Would be nice if I can choose an accent and main color. Text being white isn't always ideal." Decisions made with the user in chat: the text colour reaches text and the waveform's unplayed part only (option A); shapes the layouts draw (boxes, lines, the Letterbox bars) keep their own colours.

## 1. Player controls

Today `app/src/ui/preview/TransportBar.tsx` shows Play/Pause and the time. Add three buttons next to Play:

- **Section start** jumps to the start of the current section. If the playhead is within 1 s after that start, it jumps to the previous section's start instead. The list of starts is, in this order of preference: the project's section markers; if there are none, the analysed sections (`analysis.sections`); in every case the clip start counts as a start, and only starts inside the clip window are used. With no sections at all it jumps to the clip start.
- **Previous marker** and **Next marker** jump to the previous or next marker of any kind (a range counts at its start, a point at its time, a section at its start), inside the clip window, using the same neighbour rule as the `[` and `]` keys (`neighbourMarker` in `model/markers.ts`). Disabled when the project has no markers inside the clip window. Unlike the keys they do not change the selected marker.
- All three work while playing (the transport seeks and keeps playing) and while paused, update the time readout at once, and are disabled with no audio and during an export. The same helper serves the buttons and the keys, so behaviour cannot drift.
- The pure target-finding functions (`sectionStartTarget`, `markerTarget`) live in `model/` and are unit tested; the buttons call `transport.seek(...)`.

Labels use the existing button classes, with accessible names ("Back to section start", "Previous marker", "Next marker") and tooltips naming the target time. No new shortcuts in this phase.

## 2. Text colour

- New `Project.textColor: string` (a `#RRGGBB` string), default `#FFFFFF`. Saved with the project; old files without it load as white. The loader accepts only valid six-digit hex values and falls back to white otherwise (the same validation the accent uses).
- `LayoutInput` gets the colour (`text`), and every layout uses it where it now uses the fixed `WHITE` constant for text and for the waveform's unplayed ("base") colour. Shapes that are not text or waveform keep their present colours. Where a layout has a dark box behind the text (the caption box, the waveform card, the letterbox bars, and the vinyl record under the radial waveform), the panel behind text switches to a light fill (`#F2EBDD`) when that gives better contrast: `panelFill` compares the WCAG contrast of the text colour against the layout's dark fill and against the light fill and takes the better one, so white, cream and gold keep today's dark panels and ink, navy and black get the light one. The panel's alpha and geometry stay the same; decoration keeps its colours, except the caption box outline, which is drawn in the text colour on the light panel (white would vanish on cream). A waveform drawn on such a panel (caption box, waveform card, letterbox bar, vinyl record) keeps the accent for its played part while the accent has at least 3:1 contrast against the panel; otherwise the played part takes the text colour (chosen for contrast with that panel) and the unplayed part is the text colour at alpha 0.55, so progress stays visible. Every accent preset passes on the dark panels, so white text is unchanged. Limit: a saturated mid-tone such as the red preset `#E40F00` reaches at best 4.12:1 as text colour (on the dark panel; 4.05:1 on cream) and cannot reach 4.5:1 on either fill. The preset swatches include dark colours for light backgrounds.
- UI: a "Text colour" row in the Style tab next to Accent, with the same swatches and custom picker pattern as the accent (`accentPresets` plus a colour input), applying through `updateProject` with a label ("Changed text colour") so it is one undo step.
- Preview and export use the same value, so they stay identical. Layout snapshots with the default stay unchanged.

## Non-goals

Per-layout colour defaults, separate colours for title and small caps, a background colour, keyboard shortcuts for the new buttons.

## Testing

Unit: the section and marker target functions (inside/outside the clip, ties, the 1 s rule, no sections, markers only, analysed sections only, a range at its start), the loader (valid, invalid, missing), a layout test that the text commands use the colour and the default reproduces the old output exactly, a test that the waveform base follows the colour. Browser: place sections and markers, press the buttons while paused and playing; change the text colour on three layouts and check the preview and an export frame. Add both to the manual checklist.
