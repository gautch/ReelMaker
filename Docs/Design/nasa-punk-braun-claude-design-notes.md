# NASA Punk × Braun — Claude Design System Notes
## "Any other notes?" Field Content
### Oct 4, 2026 · Josh Goodwin

---

## PASTE THIS INTO "ANY OTHER NOTES?"

This project uses a custom design system called **NASA Punk × Braun** — a Material 3-based UI kit inspired by NASA mission-control aesthetics and Dieter Rams / Braun hardware design. Two files in this repo are the source of truth:

- `nasa-punk-braun-ui-kit.html` — full component library with live rendered examples
- `NASA Punk × Braun — Style Guide.md` — rules, tokens, and the do-not list

**Always reference both files before generating any UI.**

---

**Philosophy:** Functional minimalism with mission-critical precision. Every element should look engineered, not decorated — like it belongs on a control panel. Restraint is the aesthetic. Rams: "Good design is as little design as possible."

---

**Color tokens — use only these. Do not invent new colors.**

| Token | Hex | Role |
|---|---|---|
| Red | `#E40F00` | Danger, errors, critical alerts, destructive and primary actions |
| Blue | `#004FE2` | Interactive, active states, information, links |
| Gold | `#FFCF40` | Classified/priority states, dark-surface accents, secondary CTAs |
| Black | `#0A0A0A` | Dark surfaces, strong text, bold dividers |
| White | `#FFFFFF` | Default surfaces |
| Page bg | `#F0F0EE` | App/page canvas — off-white, never pure white |
| Grey 800 | `#1C1C1C` | · Grey 700 `#2A2A2A` · Grey 600 `#3D3D3D` · Grey 400 `#666666` |
| Grey 200 | `#C4C4C4` | · Grey 100 `#E8E8E8` · Grey 50 `#F5F5F5` (sunken surfaces) |

---

**Typography**

- Display headings: Barlow Condensed, uppercase, bold (700), tight letter-spacing
- Body and UI text: Barlow
- Monospace / labels / metadata: Share Tech Mono
- Scale: Display XL 48px · Display LG 36px · Display MD 24px · Heading 18px · Body 16px · Label 14px · Caption 11px (metadata only)
- Max font weight: **700, no exceptions.** Min size: 14px interactive/labels, 16px body. No italics in UI.

---

**Shape, borders, spacing**

- Component radius: 2px. Container/card radius: 2–4px. Pills and chips only: 40px.
- Borders: 1px `#E8E8E8` default · 1.5–2px `#C4C4C4` strong · 2px `#0A0A0A` major section dividers
- Accent bars on dark cards: 3px solid top in Red, Blue, or Gold
- Spacing base unit: 4px — 4 · 8 · 12 · 16 · 20 · 24 · 32 · 40 · 48px

---

**Component rules**

- **Buttons:** Four variants — Filled, Outlined (white bg + colored border), Tonal (solid tinted bg), Ghost (white bg + grey border). Always explicit background colors with `!important`. Never transparent fills at rest.
- **Navigation, light surface:** White bg. Active state is blue (left border + tinted bg).
- **Navigation, dark surface:** Black bg. Active state is gold.
- **Tabs, primary dark:** Inactive labels Grey 200 `#C4C4C4`. Active Gold `#FFCF40`.
- **Tabs, segmented:** Inactive labels Grey 400 `#666666`. Active Black on White pill.
- **Cards:** Elevated (shadow) · Outlined (border) · Filled (Grey 50 bg) · Mission (dark bg, colored 3px accent bar on top, gold metadata).
- **Status vocabulary — use only these five, never invent new status colors:**
  - Nominal → green · Warning → gold · Critical → red · Classified → black + gold · Offline → grey
- **Form inputs:** White bg, 1px grey border, blue focus ring (3px rgba blue).
- **Empty states:** Dashed border, centered: title + body + one CTA button.
- **Skeleton loaders:** Shimmer animation, shaped like the content they replace.
- **Layout:** Grey 50 `#F5F5F5` for toolbars, footers, metadata rows, sidebar backgrounds.
- **Drawer pattern (top to bottom):** light sender info → subject area with 2px black bottom border → light metadata strip → scrollable body → light reply footer. See "Transmit" email app in the kit for the reference implementation.
- **Text labels only** — no icons in navigation items or buttons.

---

**Do not**

- Use font weights above 700
- Use font sizes below 14px for any interactive or readable element
- Use transparent button backgrounds (outlined and ghost buttons use white bg)
- Invent colors outside the token set
- Add decorative gradients, text drop shadows, or glow effects
- Put icons in navigation items or button labels
- Use border-radius above 4px on rectangular components (pills/chips are the only exception)
