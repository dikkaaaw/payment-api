# DESIGN.md: Payment API Client

## Design Read

Reading this as: a real payment-gateway API testing workbench and integration PRD console for backend engineers, in a **Carbon Studio Workbench** style, dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

## Identity & Character

- **Visual personality:** Carbon Studio Workbench. Built like an everyday native API client rather than a marketing SaaS dashboard. Surfaces separate through subtle tonal layering and restrained hairlines instead of heavy wireframe boxes around every control.
- **Identity motif:** A unified full-width **Request Command Bar** (HTTP method, endpoint selector, path preview, currency, and the single Cobalt `Send Request` trigger) anchoring a balanced **50 / 50 full-viewport split** between the Request Composer and the Response / Activity Workbench.
- **Wordmark (R-23):** Plain typographic wordmark `Payment API Client` with a quiet monospace version tag (`v1.0`). No assumed icon logo, no decorative colored square, no numbered `01 / 02 / 03` AI section prefixes.

## Liveliness Dials

- **ENERGY 1 (Calm):** Dense payment payloads, credentials, and JSON logs stay effortless to scan for hours without neon glow or competing borders.
- **RHYTHM 2 (Consistent with purposeful breaks):** Slim navigation header (`48px`), compact environment strip, unified Request Command Bar, then a balanced 50/50 full-height split where the left pane pairs a compact collapsible Merchant bar with a 2-column Parameter grid, and the right pane stacks a spacious Response inspector over a full-height tabbed History / Callback / Project Info workbench.
- **MOTION 1 (Hover and focus states only):** Direct `120ms` transitions on hover, focus, and tab switches. Zero endless pulses, zero floating/bounce animations, full `prefers-reduced-motion` compliance.

## Color Palette (R-25, R-29, R-34)

Cool neutral carbon/paper surfaces + **1 deliberate accent** (Cobalt Blue) reserved strictly for the ONE primary action per screen (`Send Request` / `Send` / `Generate PRD`), active nav/tab indicator, and keyboard focus ring. Semantic status tones (Sage Green, Warm Amber, Muted Crimson) appear **only** on real HTTP methods, response statuses, validation errors, and server state — never on chrome or decorative badges.

All 41 pairings verified via `contrast-check.py` (text >= 4.5:1 WCAG AA, input boundaries >= 3.0:1 WCAG 1.4.11).

### Dark Mode (Carbon Slate, default)
- App chrome canvas: `#111214`
- Primary pane surface: `#16181c`
- Recessed input / control fill: `#1d2026`
- Hover / elevated fill: `#252932`
- Code / JSON well: `#0e1013`
- Structural hairline: `#262930` | Input boundary: `#636c7d` (3.36:1) / `#6b7487` (3.48:1)
- Text primary / secondary / muted: `#eceef2` (15.30:1) / `#b4bac6` (9.12:1) / `#8b93a3` (5.76:1)
- Primary Accent (Cobalt): `#2c62d6` with `#ffffff` text (5.49:1) | Accent text: `#7da8ff` (7.55:1) | Soft tint: `#19253d` (7.68:1)
- Semantic Success / Caution / Danger: `#4cc38a` (8.02:1) / `#e8a849` (8.57:1) / `#f27878` (6.55:1)

### Light Mode (Studio Paper)
- App chrome canvas: `#f5f6f8`
- Primary pane surface: `#ffffff`
- Recessed input / control fill: `#f0f2f6`
- Hover / elevated fill: `#e6e9f0`
- Code / JSON well: `#f7f8fa`
- Structural hairline: `#e2e5ec` | Input boundary: `#828b9c` (3.43:1) / `#737c8f` (3.74:1)
- Text primary / secondary / muted: `#14171f` (17.92:1) / `#474f5e` (8.24:1) / `#5b6475` (5.96:1)
- Primary Accent (Deep Cobalt): `#2454be` with `#ffffff` text (6.80:1) | Accent text: `#1e4db7` (7.50:1) | Soft tint: `#e8effd` (7.50:1)
- Semantic Success / Caution / Danger: `#147043` (6.13:1) / `#915306` (6.10:1) / `#be1e35` (6.13:1)

## Typography (R-06)

- **UI Sans:** `Plus Jakarta Sans` / `IBM Plex Sans` — keeping `IBM Plex Sans` for neutral Swiss-technical legibility across dense tables and forms without looking like generic Inter.
- **Code & Numerals:** `IBM Plex Mono` with `font-variant-numeric: tabular-nums` for HTTP paths, timestamps, merchant codes, and JSON payloads.
- **Headings:** Sentence-case functional titles (`Merchant`, `Parameters`, `Response`, `History`) — no uppercase wide-tracked headers, no `01/02/03` decorative numbering.

## Layout & Anti-Wireframe Rules (R-03, R-12, R-14)

- **Border restraint:** Utility and secondary buttons (`Generate Trx`, `Export cURL`, `Switch`, `Clear`, `+ New`, `Edit`, `Light`, `Sign out`) are borderless ghost controls that reveal a tonal fill on hover — eliminating wireframe box clutter while keeping >= 9:1 text contrast.
- **Single focal CTA:** `Save Credentials` uses a quiet tonal secondary fill so `Send Request` is the sole high-contrast Cobalt action on screen.
- **Compact Merchant bar:** Displays inline merchant dropdown (`#merchantSelect`) in a single `44px` strip and defaults to collapsed so Parameters stay immediately above the fold; clicking `Edit` or `+ New` expands the credential inputs inline.
- **Balanced 50 / 50 viewport split:** Left Request Composer and Right Response + Activity Workbench share the screen evenly and fill viewport height cleanly on desktop (`>= 1080px`), stack cleanly with 2-column internal grids on tablet (`680px - 1079px`), and collapse into a thumb-friendly single column with `>= 44px` tap targets on mobile (`< 680px`).

## Written Rationale for Key Decisions (R-31)

- **Color:** Cool carbon slate + single Cobalt primary action removes the neon-mint AI terminal trope and gives `Send Request` clear visual dominance (R-01, R-29).
- **Layout:** Full-width Request Command Bar + collapsed 1-line Merchant selector + 50/50 split mirrors real API workbenches and eliminates left-rail cramping and right-pane dead void (R-05, C-3).
- **Borders:** Tonal surfaces and borderless ghost utilities replace loud wireframe borders around every chip and button while preserving >= 3:1 input boundaries (R-12, R-14, R-25).
- **Typography:** Sentence-case IBM Plex Sans + IBM Plex Mono prioritize scannability of payment fields and JSON over stylistic ornament (R-06).
- **Radii:** `6px` on inputs/buttons, `8px` on composite command bar and modals — cohesive, modern, zero pill monotony (R-11).
- **Motion:** Hover/focus/tab transitions only (`MOTION 1`), zero decorative pulses or loops (R-19, R-39).
