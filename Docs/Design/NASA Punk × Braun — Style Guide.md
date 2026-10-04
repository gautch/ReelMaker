# NASA Punk × Braun — Style Guide

Oct 4, 2026 · @Josh Goodwin

## Philosophy

NASA Punk × Braun is a Material 3-based UI system that pairs NASA mission-control aesthetics with Dieter Rams hardware design: functional minimalism with mission-critical precision. Every element should look engineered, not decorated, like it belongs on a control panel or instrument panel.

- **Restraint is the aesthetic.** Rams: "Good design is as little design as possible."
- **Tone:** functional, precise, no decorative flourishes.
- **Reference:** Braun calculator meets NASA flight operations manual.
- **Source of truth:** the original component library lives in `nasa-punk-braun-ui-kit.html`.

## Color

Use only these tokens. Do not invent new colors. The page background is off-white (`#F0F0EE`), never pure white.

| Token | Hex | Role |
| --- | --- | --- |
| Red | `#E40F00` | Danger, errors, critical alerts, destructive and primary actions |
| Blue | `#004FE2` | Interactive, active states, information, links |
| Gold | `#FFCF40` | Classified/priority states, dark-surface accents, secondary CTAs |
| Black | `#0A0A0A` | Dark surfaces, strong text, bold dividers |
| White | `#FFFFFF` | Default surfaces |
| Page background | `#F0F0EE` | App/page canvas |

Gold was originally `#E4C900`, which looked muddy next to the red and blue. `#FFCF40` replaced it.

**Grey scale**

| Token | Hex |
| --- | --- |
| Grey 800 | `#1C1C1C` |
| Grey 700 | `#2A2A2A` |
| Grey 600 | `#3D3D3D` |
| Grey 400 | `#666666` |
| Grey 200 | `#C4C4C4` |
| Grey 100 | `#E8E8E8` |
| Grey 50 | `#F5F5F5` |

Grey 50 is the sunken surface for toolbars, footers, metadata rows and sidebar backgrounds. Black or dark surfaces are for mission-critical headers, drawers and dark nav.

## Typography

Three Google Fonts families, each with one job. Load Barlow, Barlow Condensed and Share Tech Mono from Google Fonts.

| Role | Family | Treatment |
| --- | --- | --- |
| Display headings | Barlow Condensed | Uppercase, bold (700), tight letter-spacing |
| Body and UI text | Barlow | Regular weights |
| Monospace, labels, metadata | Share Tech Mono | Regular |

| Style | Size |
| --- | --- |
| Display XL | 48px |
| Display LG | 36px |
| Display MD | 24px |
| Heading | 18px |
| Body | 16px |
| Label | 14px |
| Caption | 11px |

**Hard rules**

- Maximum font weight is 700, no exceptions.
- Body copy is 16px minimum. Any visible label or interactive text is 14px minimum.
- Caption (11px) is for non-essential metadata only.
- No italics in UI.

## Shape, borders and spacing

Corners are sharp. Only pills and chips are round.

| Element | Radius |
| --- | --- |
| Default components | 2px |
| Containers and cards | 2–4px |
| Pills and chips only | 40px |

| Border | Spec |
| --- | --- |
| Default | 1px `#E8E8E8` |
| Strong | 1.5–2px `#C4C4C4` |
| Bold divider (major breaks) | 2px `#0A0A0A` |
| Accent bar on dark cards | 3px solid top border in Red, Blue or Gold |

Spacing runs on a 4px base unit: 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48px.

## Components

Text labels only: no icons in navigation items or buttons.

| Component | Rule |
| --- | --- |
| Buttons | Four variants: Filled, Outlined (white bg + colored border), Tonal (solid tinted bg), Ghost (white bg + grey border). Always set explicit background colors with `!important`. Never transparent fills at rest. |
| Navigation, light | White bg. Active state is blue: left border + tinted bg. |
| Navigation, dark | Black bg. Active state is gold. |
| Tabs, primary dark | Inactive labels Grey 200 `#C4C4C4`, active Gold `#FFCF40`. |
| Tabs, segmented | Inactive labels Grey 400 `#666666`, active Black on a White pill. |
| Cards | Four types: Elevated (shadow), Outlined (border), Filled (Grey 50 bg), Mission (dark bg, colored accent bar on top, gold metadata). |
| Form inputs | White bg, 1px grey border, blue focus ring (3px, rgba blue). |
| Empty states | Dashed border, centered content: title, body, one CTA button. |
| Skeleton loaders | Shimmer animation, shaped like the content they stand in for. |

**Status vocabulary.** Use only these five. Never invent new status colors.

| Status | Color |
| --- | --- |
| Nominal | Green |
| Warning | Gold |
| Critical | Red |
| Classified | Black + gold |
| Offline | Grey |

## Layout and the do-not list

- Use the Grey 50 sunken surface for toolbars, footers, metadata rows and sidebars.
- Major section breaks are a 2px solid black divider. Subtle separation is 1px `#E8E8E8`.
- Drawer pattern, top to bottom: light sender info, bold subject area (2px black bottom border), light metadata strip, scrollable body, light reply footer.
- The reference test layout is "Transmit", an enterprise email app: light side nav, search bar, filter tabs, email list, reading drawer.

**Do not**

- Use font weights above 700.
- Use font sizes below 14px for any interactive or readable element.
- Use transparent button backgrounds. Outlined and ghost buttons use a white bg.
- Invent colors outside the token set.
- Add decorative gradients, text drop shadows or glow effects.
- Put icons in navigation or button labels.
- Use border-radius above 4px on rectangular components. Pills and chips are the exception.
