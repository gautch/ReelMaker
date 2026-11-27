# Three new 3D looks with a reflection line

Status: draft for user review. Date: 2026-11-27. Builds on `2026-11-24-lyrics-m3-style-design.md`.

## Intent

The user wants new Text style looks that match three references: a clean bright style ("Dash"), a bright purple style ("Devil") and a stacked script style ("Active"). What they share is a gradient face with a reflection line. "Active" also shows several extruded layers stacked behind the face.

## Goals

- Three new looks, listed after the current four:

| Label | Face | Behind it | Font | Reference |
|---|---|---|---|---|
| Dash | white to soft grey, sharp slanted line | orange, red, deep dark-red body | Montserrat 900 italic | orange "Dash" |
| Violet | lilac top, pale pink band, blue-violet bottom, level hard edges | thin bright white outline, purple to magenta body; streak and sparkles for flares | Montserrat 900 | purple "DEVIL" |
| Active | yellow to gold, bright sharp middle line | blue outline, white outline, thick orange body | Lobster | script "Active" |

- A reflection line drawn on the face, set per look: height, slant, softness, colour, strength. It repeats on every row of a wrapped lyric.
- Three new faces: Lobster (script), Montserrat 900 italic (heavy slanted sans), Montserrat 900 (wide bold sans). Only `@fontsource/lobster` is a new dependency.

## Non-goals

- The grunge "Stamp" style and simple, positionable 2D text: the next round.
- Flares pinned to letter corners. Backdrops from the references (the project's background is used).
- UI controls for editing the reflection line.

## Anti-goals

- The four current looks must draw exactly as before.
- Saved projects must load unchanged.
- Preview and export must keep one drawing path.

## Approaches (reflection line)

- **A, chosen by the user:** draw it onto the face in the material shader. Matches the slanted and the level references; a small addition to `lyrics/text3d.ts`.
- B: more colour stops in the existing gradient. Least work, no slant.
- C: real reflections from the lighting. Natural, but hard to control, and a flat face may show no line.

## Design (decided by the designer unless noted)

- The line is an optional preset field, so old presets have none. `lyrics/presetCheck.ts` must validate and keep it, or an edited look loses its line on reload.
- Looks with a line apply their face gradient per row as well. Looks without one keep the whole-block gradient.
- The Face colour swatch recolours the line along with the face, keeping its lightness relationship.
- Simple is close to the reference with shallower depth and no effects. Extreme has deeper layers, more glow and, for Violet, the streak and sparkles.
- The new faces are offered on all looks, except pairs the wedge test fails (`BLOCKED_FONTS`).
- Lyric text only: the title and artist fonts do not change.

## Risk

Lobster is a connected script: neighbouring letters overlap, and each is extruded separately. Test it first. If it shows seams or flicker that cannot be fixed in the geometry, ask the user before swapping the face.

## Tests

Existing tests updated for seven looks and seven faces; wedge tests run for the new pairs; preset check keeps a valid line and rejects a bad one; a project round trip keeps it; Face recolour moves it. By the user: compare each look with its reference in `#lyrics-looks` at both intensities, check a two-row lyric on 9:16, export and play.

## Left to the builder

Exact colours and layer sizes, shader details, how row positions reach the shader.

## Change after the first look (asked by the user)

The extrusions needed to be deeper, so the layers behind show. The camera looks straight on, so depth alone is hidden. The three new looks therefore have an optional `drop` that steps the extrusion down (and slightly sideways) as it goes back, deeper bodies, and slightly self-lit sides. Looks without `drop` are unchanged.
