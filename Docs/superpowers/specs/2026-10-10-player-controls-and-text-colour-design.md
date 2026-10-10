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

## Deviations and decisions

What was built differs from or adds to the text above in these ways.

- The layout field is `LayoutInput.textColor`, optional, default `WHITE` (not `text`): `LayoutInput.text` already holds the text fields (title, meta and so on). Colour comparisons ignore case.
- Section start uses analysed sections only when the project has no section markers at all. Those sections are placed with `sectionsFromDetected` (the bar grid), so the targets match the SECTIONS lane. The clip start is always a target, and with no sections the button goes to the clip start.
- The `[` and `]` keys now share one helper (`runJump`) with the Previous and Next marker buttons. As a result the keys only jump to markers inside the clip window; before, they went to any marker in the track. The keys still select the marker they land on. The buttons do not change the selected marker.
- Previous and Next with no marker in that direction do nothing. The buttons stay enabled while any marker is inside the clip. Tooltip times are clip-relative, like the readout.
- Section start twice within 1 s goes to the previous section, as specified.
- The dots waveform style's unlit dots take the text colour, because they are the waveform base.
- `panelFill` (the panel behind text on Caption box, Waveform card, Letterbox bars and the Vinyl record) switches to cream `#F2EBDD` when that gives better WCAG contrast than the layout's own dark fill. White (the default) keeps the dark fill, so the layout snapshots are unchanged. Mid greys follow the better ratio (`#666666` goes light, `#777777` and `#888888` stay dark). The red preset `#E40F00` reaches at best 4.12:1 and cannot reach 4.5:1 on either fill.
- On any panel, dark or light, the played part of a waveform keeps the accent only while the accent has at least 3:1 contrast against that panel. Otherwise it falls back to the text colour, and the unplayed part is the text colour at alpha 0.55, so progress stays visible. This also applies with the default white text: a very dark custom accent on the dark panel falls back to the text colour.
- The Caption box outline follows the text colour on a light panel (white would vanish on cream). Vinyl grooves vanish on cream (cosmetic, accepted).
- A swatch click followed by a picker change within 500 ms merge into one undo step (the same merge the accent row uses). The browser's own Ctrl+Z inside a text field is not relevant here.

### Known and pre-existing

At a 560 px window width the app already overflows. The wrapped transport bar then spills over the timeline. At 900 px and wider the bar wraps cleanly. This is the fixed height of the preview grid row, not part of this change.

### What was verified

In the browser (dev server, a synthetic 60 s track): the buttons paused and playing, clip inside and outside markers, disabled states (no audio, export, no markers in the clip), the keys, the swatches and picker on the layouts, undo and redo, and the draft round trip. A real export of a file was not run: the export check renders one frame through the export code path (`buildLayoutCommands` with `renderFrame` on an `OffscreenCanvas`) and compares its colours with the preview. The real-export check is on the manual checklist.

### Follow-ups

Per-layout colour defaults, separate title and small caps colours, keyboard shortcuts for the new buttons, and tooltip reasons on the disabled buttons.
