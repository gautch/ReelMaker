# Lyric text placement

## Intent

Lyrics need not sit dead centre: they can work as captions (top, middle or bottom) or as the main event placed off centre. This is the first of three steps; the 2D text style and then the grunge Stamp look follow, and both use this placement.

## Goals and non-goals

- Place the text in one of nine spots, then nudge it. Works with every look.
- With the defaults, frames look exactly as they do now.
- Not in this step: dragging on the preview, a position per lyric line, a separate position per aspect ratio, moving the title and artist out of the way, the 2D style.

## Approaches

1. **Move the text in the 3D scene.** Simple, but letters away from the centre are seen at a different angle, so a corner would look unlike the camera setting.
2. **Slide the finished picture.** Letters look the same everywhere, but anything entering or leaving gets cut off at a hard edge inside the frame.
3. **Chosen (designer): shift the camera's view of the scene.** Looks like approach 2 with nothing cut off.

The user chose "nine spots plus a nudge" over nine spots alone and over free dragging.

## Design

- A "Position" group on the Text style tab: a 3 x 3 picker (top, middle, bottom by left, centre, right), then X and Y nudges of -50% to +50% of the frame, and a reset.
- A "Size" slider there too, 25% to 100% of today's size. Without it, long lines fill the width and left, centre and right look alike. (Designer's addition.)
- At a side or top or bottom spot, the face of the text sits 8% in from that edge, the margin the title already uses. Extrusion, glow and sway may reach into the margin.
- Wrapped rows align to the chosen side: left, centred or right. (Designer's call.)
- The light streak follows the text. Sparkles stay spread over the frame. (Designer's call.)
- One setting for the whole project, used for both ratios. It stays when the look changes or is reset.
- Missing or bad values in a saved file load as the defaults: middle centre, 0, 0, 100%.
- Preview and export match. Each slider drag is one undo step. Help and the manual checklist are updated.

## Left to the builder

Control layout details, stored field names, and how the view shift is applied.
