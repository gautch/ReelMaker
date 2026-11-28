# 2D lyric text

## Intent

Flat lyrics that work as traditional captions (top, middle or bottom) and can also be the focus of the video, like the 3D looks. This is step two of three: placement is done, and the grunge Stamp look follows.

## Goals and non-goals

- Face colour, outline and an optional box behind each row. No bevel or depth.
- Glow, light, gloss and glint are available.
- Moves like the 3D looks: sway, transitions, Position, Size, the Intensity lane, preview and export.
- Not in this step: Stamp, word-by-word highlighting, a style per line, a drop shadow, adding your own fonts, sparkles or a light streak.

## Approaches

1. **Chosen (user): flat letters in the 3D engine.** Reuses motion, glint, placement and export. Risk: small text may be less crisp than browser text.
2. **Browser 2D text drawing.** Sharp, but sway, transitions, glint and glow would be built a second time and could behave differently.
3. A flat picture inside the 3D scene. Dropped by the designer: it still needs its own outline, glow and font handling.

## Design

**Look.** A new "2D" choice next to the seven 3D looks.

**Colours.** Text, Outline, Box and Glow. Defaults: white text, black outline, black box.

**Controls** (designer's ranges and defaults):
- Outline width, 0 to 100%, default thin.
- Box: off by default; opacity when on, default 60%. Rounded corners, one box per wrapped row, hugging its length, rows aligned as Position says.
- Glow, Light and Gloss, 0 to 100%, default 0. Glow is a halo; Light is soft shading from top to bottom; Gloss is a reflection line across the letters, as on Dash. As today, glow only shows over a dark or transparent background.
- Glint stays the per-line button it is now.

**Intensity.** At Simple the letters are upright at the font's own weight. Towards Extreme they thicken and slant gradually. Thickening stops before letters close up or merge. Colours, box and effect sliders do not change with intensity.

**Fonts.** Inter (default), Oswald, Merriweather, plus the app's Montserrat Black, Anton and Lobster. All ship with the app and appear in the licence file.

**Panel.** While 2D is selected, Camera, Base extrusion and the 3D Advanced sliders are hidden. Their values are kept for the 3D looks. Position, Base intensity, Font and Reset look stay. As today, picking another look drops colour and effect changes.

**Saving.** Stored with the project; missing or bad values load as the defaults. Existing projects are unchanged. Help and the manual checklist are updated.

## Order of work

First check that small caption text at 9:16 is crisp enough. If it is not, stop and talk to the user before building the rest.

## Left to the builder

How the outline, boxes, glow and thickening are drawn, stored field names, and control layout.
