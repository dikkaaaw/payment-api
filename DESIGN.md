# DESIGN.md: Payment API Client

## Design Read

Reading this as: local payment gateway testing workbench and PRD integration console for backend engineers, in a Swiss Financial Ledger style, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

## Identity & Character

- **Visual personality:** Swiss Financial Ledger. Calm, exact, ink-and-paper discipline translated into warm charcoal (dark) and warm paper-stone (light). Designed around the primary task of inspecting payment payloads, credentials, and responses with zero visual noise.
- **Identity motif:** Crisp `1px` architectural hairline rules dividing flat structural panes, paired with tabular monospace ledger indices (`01`, `02`, `03`) and sharp `4px` technical radii. No floating SaaS cards, no gradients, no glow, no decorative icons.
- **Wordmark (R-23):** Typographic wordmark `Payment API Client` with a clean monospace release marker `v1.0`, no assumed icon logo.

## Liveliness Dials

- **ENERGY 1 (Calm):** Payment engineers inspect encrypted keys, transaction codes, and JSON payloads for hours; visual restraint keeps errors and status codes immediately legible.
- **RHYTHM 2 (Consistent with purposeful breaks):** The left request rail stacks compact ledger sections separated by horizontal hairlines, while the right pane opens into a spacious primary Response sheet above a hairline-tabbed workbench (`History`, `Callback Inbox`, `Project Info`).
- **MOTION 1 (Hover and focus states only):** Direct transitions (`120ms`) on hover, focus, and tab switching. Zero endless pulses, zero entrance bounce/float loops. Non-essential transitions disable cleanly under `prefers-reduced-motion: reduce`.

## Color Palette (R-25, R-29, R-34)

Disciplined neutral base + **1 deliberate accent** (Financial Emerald-Teal) + **2 semantic utility tones** (Crimson for destructive/error/required, Ochre Amber for remote/production caution). Every text pairing verified at >= 4.5:1 (WCAG AA) and interactive borders verified at >= 3.0:1 (WCAG 1.4.11) via `contrast-check.py`.

### Dark Mode (Warm Charcoal, default for developer console)
- Canvas: `#121210`
- Surface: `#191916`
- Elevated: `#21211d`
- Inset (code/inputs): `#10100e`
- Text primary / secondary / muted: `#f2f1ec` (15.58:1) / `#c4c2b8` (9.86:1) / `#9b998f` (5.65-6.66:1)
- Structural hairline: `#2c2c27` | Control border: `#6b6961` (3.20-3.46:1)
- Accent: `#26b88e` with `#091310` text (7.49:1) | Soft tint: `#162621` (6.25:1)
- Danger: `#f87171` (6.37:1) | Soft tint: `#2b1919` (6.05:1)
- Caution: `#f59e0b` (8.20:1) | Soft tint: `#292112` (7.40:1)

### Light Mode (Warm Paper-Stone)
- Canvas: `#f5f4ef`
- Surface: `#fcfbf8`
- Elevated: `#e8e6de`
- Inset (code/inputs): `#efede6`
- Text primary / secondary / muted: `#171714` (17.36:1) / `#47463f` (9.16:1) / `#5c5b52` (5.47-6.60:1)
- Structural hairline: `#dcd9cf` | Control border: `#78766c` (3.89-4.41:1)
- Accent: `#0f766e` with `#ffffff` text (5.47:1) | Soft tint: `#e1f0ec` (4.66:1)
- Danger: `#be123c` (6.07:1) | Soft tint: `#fbe7ec` (5.31:1)
- Caution: `#92400e` (6.85:1) | Soft tint: `#f7edd9` (6.10:1)

## Typography (R-06)

- **UI Sans:** `IBM Plex Sans` chosen for its crisp neo-grotesque clarity on financial and technical tables without looking like the AI default `Inter`.
- **Code & Numerals:** `IBM Plex Mono` chosen for unambiguous glyph separation (`0`/`O`, `1`/`l`/`I`) in merchant codes, API keys, timestamps, and JSON payloads, with `font-variant-numeric: tabular-nums`.
- **Headings:** Natural sentence case (`Merchant`, `Endpoint`, `Parameters`, `Response`) with weight and ledger numbering rather than wide-tracked all-caps labels.

## Layout & Responsive States (R-03, R-12, R-14)

- **Zero nested boxes:** Flat architectural split-pane grid separated by `1px` hairlines (`border-right`, `border-bottom`). Shadows appear only on floating modals and toast overlays as an elevation marker (R-12). Zero `backdrop-filter: blur` glassmorphism (R-10).
- **Three deliberate viewport states:**
  1. **Desktop (`>= 1120px`):** Full-width ledger header, compact environment bar, 2-column split workbench (`minmax(400px, 460px) 1fr`).
  2. **Tablet (`680px - 1119px`):** Single workbench stack with purposeful 2-column internal grids (Merchant 2-col, Parameters 2-col, History filters 2x2) so controls stay proportioned instead of stretching full-width.
  3. **Mobile (`< 680px`):** Dedicated compact two-row header (wordmark + theme toggle on row 1, full-width segmented nav on row 2, zero collision), stacked toolbar, minimum `44px` tap targets on all interactive controls, zero horizontal overflow.

## Written Rationale for Key Decisions (R-31)

- **Color:** Warm stone/charcoal with deep financial teal creates an unmistakable ledger character and avoids the default blue-purple dark SaaS clone (R-01, R-30).
- **Layout:** Flat hairline-divided panes remove 4-layer nested box clutter so the Response payload and active form fields dominate the viewport (R-12, R-14).
- **Typography:** IBM Plex Sans + IBM Plex Mono pair naturally across UI labels and tabular payment data with crisp character legibility (R-06).
- **Radii:** Sharp `4px` on inputs/buttons/badges and `6px` on dialogs distinguish controls cleanly without pill-shaped monotony (R-11).
- **Icons:** Wordmark uses text only (R-23); tabs and actions rely on clear labels rather than uniform decorative stroke icons (R-04).
- **Motion:** Hover, focus, and tab states only (`MOTION 1`), with zero endless pulse animations and full `prefers-reduced-motion` support (R-19, R-39).
