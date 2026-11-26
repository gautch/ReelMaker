# Lyrics: a glint on chosen lines

Status: draft for user review. Date: 2026-11-26. Replaces step M5b of `2026-11-25-lyrics-m5a-motion-design.md`.

## Why

The user dropped letter and word motion: it complicates what viewers just want to read. What they kept is a light sweep, which serves the same aim as Intensity: make chosen moments stand out without hurting reading.

## Goal

A narrow diagonal band of light crosses a chosen line once, left to right, while the words stay still and readable.

## Approaches

Where the choice lives:

- **A switch on each line (picked).** Matches an effect that runs once per line, and is the smaller build.
- A Glint lane like Intensity. Quicker for a whole chorus, but another timeline row with drawing, resizing and deleting.

How the light is drawn:

- **In the letter material (picked).** The band is painted on the 3D surface, as the Fire flame is, so it follows the letters through sway and transitions on all four looks.
- A moving light in the scene. Brightness would vary a lot between looks and angles.
- A stripe over the finished picture. Looks stuck on and ignores the letters' shape.

## Behaviour

- Each line in the Lyrics tab has a **Glint** button, off by default. A line with it on shows a small star on its block in the Lyrics lane.
- One click is one undo step. The setting is saved with the project.
- The glint runs once, starting when the line has finished arriving, and takes 0.9 s. If the line has less time left than that, it runs faster so it ends by the line's end.
- A switched-on line always shows it. It is half strength at zero intensity and full strength at full intensity, bright enough to bloom.
- Preview and export match: the glint is worked out from the time alone.
- Edits: changing the text or retiming keeps the setting. Split keeps it on the first half only. Merge turns it on if either line had it. Importing an LRC file replaces the lines, so the settings go with the old lines.
- Help and the manual checklist get a few lines each.

## Not included

Letter or word motion, speed, angle or colour controls, repeating the glint, and switching many lines at once.

## Left to the builder

The band's width, softness and slant, how the star is drawn, and where the button sits in the row.

## Results

Built on branch `lyrics-glint`. The band is 0.9 em wide, leans 0.35, and adds a warm white emissive light to all four layers. A leaving or entering line never glints unless its own sweep is running. Not checked: anything in a browser, so the look of the band on each preset is for the user.

