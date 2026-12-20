# DESIGN.md: Payment API Client

## Design Read

Reading this as: a precision payment-gateway API testing workbench and PRD integration console for backend engineers, in an **Obsidian & Signal Vermilion** industrial workbench style (inspired by tactile hardware instruments), dial `ENERGY 1 / RHYTHM 2 / MOTION 1`.

## Identity & Character

- **Visual personality:** Warm Obsidian (dark) and Warm Alabaster (light) paired with a single authoritative **Signal Vermilion** accent (`#c4451f` dark / `#bd3e19` light). Tactile micro-depth (`1px` top specular highlights on primary/secondary buttons and active segmented thumbs, subtle recessed wells on inputs) gives controls physical precision without floating SaaS shadows or glow.
- **Identity motif:** A streamlined **2-layer top chrome** (Unified Breadcrumb Header merging Project switcher, Git branch pill, Workspace nav, and Environment controls directly above a full-width Request Command Bar) anchoring a balanced **50 / 50 independent-scroll split workbench**.
- **Wordmark (R-23):** Typographic wordmark `Payment API Client` in tight-tracked `Plus Jakarta Sans` followed by a `/` breadcrumb separator into the active Project selector. No assumed logo icon.

## Liveliness Dials

- **ENERGY 1 (Calm):** Warm matte obsidian and alabaster surfaces let JSON payloads, status badges, and validation states read cleanly across long sessions.
- **RHYTHM 2 (Consistent with purposeful breaks):** Compact `52px` unified header, full-width composite Request Command Bar, then an even 50/50 split with independent vertical scroll on desktop (`>= 1080px`).
- **MOTION 1 (Hover and focus states only):** Direct `120ms` transitions on hover, focus, active press (`0.5px`), and tab switching. Zero loops, full `prefers-reduced-motion` compliance.

## Color Palette (R-25, R-29, R-34)

36/36 pairings verified via `contrast-check.py` (text >= 4.5:1 WCAG AA, control borders >= 3.0:1 WCAG 1.4.11).

### Dark Mode (Warm Obsidian, default)
- Canvas: `#101113` | Surface: `#16171a` | Inset/Input: `#1c1e22` | Elevated: `#222429` | Code well: `#0c0d0f`
- Text primary / secondary / muted: `#f2f1ed` (15.86:1) / `#b7b5ae` (8.74:1) / `#8e8c85` (5.33:1)
- Structural hairline: `#26282d` | Control border: `#66655f` (3.07:1) / `#6e6d67` (3.22:1)
- Primary Accent (Signal Vermilion): `#c4451f` with `#ffffff` text (4.98:1) | Accent text: `#ff8a65` (7.75:1) | Soft tint: `#2b1914` (8.34:1)
- Semantic HTTP/Status tones: Sage Green `#4cc38a` (`GET`/2xx), Steel Blue `#7da8ff` (`POST`), Warm Amber `#e8a849` (`PUT`/`PATCH`/4xx), Muted Crimson `#f27878` (`DELETE`/5xx).

### Light Mode (Warm Alabaster)
- Canvas: `#f3f2ee` | Surface: `#fcfbf9` | Inset/Input: `#efede7` | Elevated: `#e7e4dc` | Code well: `#f6f5f0`
- Text primary / secondary / muted: `#161614` (17.52:1) / `#4a4943` (8.73:1) / `#615f58` (6.18:1)
- Structural hairline: `#e0ddd4` | Control border: `#85837a` (3.68:1) / `#78766d` (3.89:1)
- Primary Accent (Deep Vermilion): `#bd3e19` with `#ffffff` text (5.43:1) | Accent text: `#b53814` (5.74:1) | Soft tint: `#faeae4` (6.39:1)
- Semantic HTTP/Status tones: `#147043` (`GET`/2xx), `#1e4db7` (`POST`), `#915306` (`PUT`/`PATCH`/4xx), `#be1e35` (`DELETE`/5xx).

## Typography (R-06)

- **UI Sans:** `Plus Jakarta Sans` (`400, 500, 600, 700`) chosen for crisp contemporary geometry and warmth at tight display tracking (`-0.02em`), avoiding generic Inter/Geist defaults.
- **Code & Numerals:** `IBM Plex Mono` with `font-variant-numeric: tabular-nums` for unambiguous financial glyph separation (`0/O`, `1/l/I`).

## Icons (R-04, R-39)

- Bespoke crisp `14px` functional inline SVGs (`1.75px` stroke, `aria-hidden="true"`, paired with visible text or `aria-label`) reserved strictly for real actions: Send, Git Branch, External Docs, Sun/Moon Theme, Eye/Eye-Off Secret Mask, Terminal cURL, Refresh Trx, Plus New, and Sign Out.

## Written Rationale for Key Decisions (R-31)

- **Color:** Warm Obsidian + Signal Vermilion gives the console unmistakable industrial-tool character far removed from generic blue/purple or neon-mint AI dev tools (R-01, R-29).
- **Layout:** Merging Project + Branch + Environment controls into the unified header eliminates stacked chrome bloat and opens more canvas for Parameters and Response (R-05, C-3).
- **Depth:** 1px specular keycap highlights and recessed input wells add tactile clarity without page-wide drop shadows or glassmorphism (R-10, R-12).
- **Typography:** Plus Jakarta Sans + IBM Plex Mono create a sharper contemporary voice while keeping payment codes scannable (R-06).
