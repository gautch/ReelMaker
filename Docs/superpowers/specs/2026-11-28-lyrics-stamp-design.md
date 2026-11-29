# Stamp: worn ink for 2D lyrics

## Intent

Lyrics that look sprayed or stamped in worn ink over the user's own video or stills, after the user's grunge "STAMP" reference. Last of three steps (placement and the 2D style are done).

## Goals and non-goals

- Stencil letters, worn patchy ink, soft overspray, any ink colour.
- No paper background: the user picks the video or still behind.
- Not in this step: a wipe-away transition (pinned by the user for later).

## Approaches

1. **Chosen (user): wear as part of the 2D style, with Stamp as a ready-made starting point.** Wear works on every 2D font and with Position, outline, box and glint.
2. A separate Stamp look with its own controls. Fewer settings, but wear could not be used on other fonts and much would be duplicated.

## Design

- **New 2D sliders:** Wear (speckles, scratches, patchy ink) and Overspray (soft sprayed halo around the letters), 0 to 100%, default 0, so 2D looks as it does now.
- **Flicker (user):** the worn pattern jumps like stop-motion while a line is on screen. A switch turns it off (designer's addition), leaving a still pattern that differs from line to line. Only the fine specks, scratches and spray grain flicker; the big patches and blots hold still for each line. (Changed after review: swapping the whole pattern made large areas flash.) About 8 changes a second.
- **Stamp** appears under Look next to 2D. It sets: the stencil font, black ink, no outline, no box, Wear and Overspray turned up, flicker on. Everything stays adjustable afterwards.
- **Ink colour** is the 2D Text colour. Overspray uses the same colour.
- **Intensity** adds wear and overspray towards Extreme, on top of the thickening and slant. At 0 on both sliders it adds none.
- **Preview and export** show the same pattern at the same moment.
- **Fonts:** Stardos Stencil and Saira Stencil One, chosen by the user from samples. (Special Elite, a grunge face, was tried and dropped by the user.) The wear is added by the app, so the stencil font itself can be clean.
- Saved with the project; old projects unchanged. Help, licence file and manual checklist updated.

## Order of work

First check that wear and overspray look convincing on a real stencil font over a photo-like background, and that the grunge font draws quickly enough. Show the user before building the controls.

## Left to the builder

How wear and overspray are drawn, exact amounts, stored field names and control layout.
