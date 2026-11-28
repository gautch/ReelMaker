# Camera angle and Base extrusion sliders

Status: draft for user review. Date: 2026-11-27. Builds on `2026-11-27-lyrics-3d-looks-design.md`, on branch `lyrics-3d-looks`.

## Intent

The user likes the new looks and wants to choose the angle the 3D text is seen from, and to set its depth with a slider of its own beside Base intensity.

## Goals

- **Camera** pad on the Text style tab (asked by the user, after Figma's "3D transform" panel): a small cube in a box. Drag it to set Up / down and Left / right, -30 to +30 degrees, default 0. Below it, an X (up / down) and a Y (left / right) number field to type exact degrees. A reset button in the box's corner centres both. The cube shows the current angle; with the pad focused, arrow keys move 1 degree. The cube is plain CSS 3D, not a second renderer. No Z (roll) and no depth field in the pad: depth is Base extrusion.
- **Base extrusion** slider directly under Base intensity: 50% to 250%, default 100%. It replaces Advanced > Depth (user agreed).
- Intensity lane sections still deepen the text on top of Base extrusion (user chose this).
- Preview and export match.

## Non-goals

Camera movement over time, zoom, a camera per line, the grunge style and 2D text.

## Anti-goals

- A project with camera 0 and extrusion 100% draws exactly as now.
- No second drawing path for export.

## Approaches

Camera:
- **Chosen (designer):** turn the text by the slider angles, on top of the wobble and line motion. One small change; sparkles, streak and title stay put.
- Orbit the real camera and lights: looks nearly the same, but also moves the sparkles and streak and changes the framing code.

Extrusion:
- **Chosen (user):** promote the existing Depth value.
- A new second value: two controls doing one job.

## Design (decided by the designer unless noted)

- Camera is a project setting: it survives a change of look and Reset look. Missing or bad values in a saved file load as 0.
- The cube follows the pointer (changed after user testing): dragging up shows more of the underside, so more of the stepped layers. Arrow keys match.
- Base extrusion keeps today's saved Depth value, and like Depth it returns to 100% on a change of look or Reset look.
- It scales each layer's depth **and** its position behind the face, so coloured steps widen with it. A saved project with Depth away from 100% will look slightly different.
- Layer depth and position limits are raised as far as needed for 250% to have a visible effect at Extreme.
- Each slider or pad drag is one undo step. Help and the manual checklist are updated.

## Tests

Loader and slider actions clamp and round-trip; Reset look and a look change keep the camera; extrusion scales depth and position and leaves 100% untouched; wedge tests pass at both ends. By the user: move each slider in the app, play, export and compare.

## Left to the builder

Where the camera values are stored, limits, labels' exact wording.

## Change after testing: the lean follows X

The built-in downward lean made 0 look tilted and -30 look much further than +30.

- **Chosen (user):** the lean follows the X control on every look. Full lean at -30, none at 0, mirrored at +30. Looks without a lean of their own get 0.35.
- The default is X -15, Y 0 and is not stored; 0, 0 is stored. The round arrow still goes to 0, 0.
- Not chosen: shifting the zero point by 25 degrees (it would lose the depth at -30).
