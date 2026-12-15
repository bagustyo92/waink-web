# DESIGN.md — WAiNK Car Scanner (GTA 6 WAiNK Visual Direction)

Visual & interaction system for `waink-web`, modeled directly after the in-game **GTA 6 WAiNK** scanner UI ([docs/references/](./docs/references/)) and filtered through [`miqdadbadjuber/anti-slop`](https://github.com/miqdadbadjuber/anti-slop) (`antislop-ui` + `antislop-layoutmobile` + optional `antislop-pixel` token extraction).

## Reference Sources (`docs/references/`)
- `ref-01-waink-overview.jpg` — In-world WAiNK AR card over vehicle + locked red icon + viewfinder reticle
- `ref-02-card-access.jpg` — Solid dark header (`#24262E`) + faint brand watermark + frosted key-value rows + green status icon + `● ○ ○ (R3)` top-right pager
- `ref-03-card-specs-sedan.jpg` & `ref-05-card-specs-coupe.jpg` — Condensed uppercase key-value specs rows (`TYPE`, `ERA`, `SEATS`, ...) with `1px` white/16% dividers
- `ref-04-phone-app-icon.jpg` — Circular 6-petal white starburst app icon on sky-blue → lavender → Leonida pink gradient + `WAiNK` pill label
- `ref-06-reticle-brackets.png` — Minimal translucent white L-corner viewfinder brackets

## Brand Identity & Color Tokens (`:root`)
```css
:root {
  /* Core WAiNK HUD Surfaces (Measured from GTA 6 WAiNK references) */
  --waink-header-bg: #24262e;             /* Solid matte charcoal card header */
  --waink-body-glass: rgba(28, 30, 36, 0.78); /* Frosted HUD body (ONLY glass surface — R-10) */
  --waink-screen-bg: #14161b;             /* Solid full-screen detail & auth backdrop */
  --waink-panel-bg: #1d2027;              /* Solid opaque panel in Full Detail view */
  --waink-row-divider: rgba(255, 255, 255, 0.16);
  --waink-border-subtle: rgba(255, 255, 255, 0.14);

  /* Typography Ink */
  --waink-ink-primary: #ffffff;           /* Values & model titles */
  --waink-ink-brand: #a1a5b0;             /* Uppercase brand subtitle (e.g. MITSUBISHI) */
  --waink-ink-label: #e2e4e9;             /* Left-side row keys (e.g. USED RANGE) */
  --waink-ink-muted: #8b909d;
  --waink-text-legibility: 0 1px 2px rgba(0, 0, 0, 0.75);

  /* Viewfinder Reticle */
  --waink-reticle: rgba(255, 255, 255, 0.82);
  --waink-reticle-secondary: rgba(255, 255, 255, 0.35);

  /* Status Icon Badges (GTA 6 WAiNK circular badge style) */
  --waink-icon-bg: #2b2e36;
  --waink-green: #4ade80;                 /* SOLD NEW / Standard feature / High confidence */
  --waink-amber: #fbbf24;                 /* Trim-only feature / Medium confidence */
  --waink-red: #ef4444;                   /* DISCONTINUED / Locked / Unknown */

  /* Brand App Icon Gradient — STRICTLY SCOPED TO WAiNK LOGO ONLY (antislop R-01) */
  --waink-logo-gradient: linear-gradient(135deg, #60a5fa 0%, #a78bfa 50%, #f472b6 100%);

  /* Sharp Automotive HUD Radii (antislop R-11 — NO bubbly pills everywhere) */
  --r-hud: 3px;                           /* WAiNK floating HUD card & detail tables */
  --r-btn: 6px;                           /* Action buttons */
  --r-pill: 999px;                        /* Reserved ONLY for pagination dots & status circles */

  /* Typography */
  --font-hud: 'Barlow Condensed', 'DIN Condensed', 'Arial Narrow', system-ui, sans-serif;
  --font-body: 'Inter', system-ui, -apple-system, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
```

## Anti-Slop Rules Applied to GTA 6 WAiNK
1. **Logo Gradient Scope (R-01):** `#60A5FA → #A78BFA → #F472B6` is used **exclusively** on the circular 6-petal `WAiNK` app icon (`public/waink-logo.svg`). Never apply it as a page hero, card background, or button fill.
2. **Glassmorphism Dose Cap (R-10):** `backdrop-filter: blur(14px)` is used **only** on the floating AR HUD card body over the live camera. Auth Gate and Full Detail View stay solid opaque matte charcoal (`#14161B` / `#1D2027`).
3. **Sharp Geometry (R-11):** Keep the iconic GTA 6 WAiNK sharp `3px` card corners and `1px` crisp horizontal dividers. No uniform rounded-2xl bubbles.
4. **Zero Blanket Shadows (R-12):** Separation comes from surface contrast (`#24262E` header vs frosted/panel body) and `1px` hairline dividers. Text over live camera uses subtle `text-shadow` strictly for daylight readability.
5. **Mobile Ergonomics (`antislop-layoutmobile`):** Every interactive target (Google Login, pagination switcher, Tap-for-Detail bar, Back-to-Camera, Marketplace buttons) is ≥ `44 × 44 px` with zero horizontal scroll at `360px`.

## Screen Specs
1. **Auth Gate (App Launch):** Solid `#14161B` screen, 84px circular `WAiNK` 6-petal icon (`public/waink-logo.svg`) + dark `WAiNK` label pill, 1-line description, solid white `#FFFFFF` Google sign-in button (`48px`), honest 2-line UU PDP note.
2. **Live AR Viewfinder (Default after Login):**
   - Full-bleed camera (`100dvh`) with translucent white L-corner brackets (`ref-06`) tracking the **1 active target car** (secondary cars get subtle dashed brackets `TAP TO SCAN`, 0 API calls).
   - **Floating WAiNK AR Summary Card** (only card over camera):
     - Top-right pager above card: `● ○` dots (tap/swipe for Page 1: Pricing & Status, Page 2: Quick Specs — just like GTA 6's `● ○ ○ (R3)`) + compact `DETAIL` badge.
     - Header (`#24262E`): Brand uppercase (`#A1A5B0`) + Model uppercase bold (`#FFFFFF`) + faint monochrome manufacturer watermark (`opacity: 0.16`).
     - Frosted key-value rows (`USED RANGE`, `NEW STATUS` + green/red status circle, `YEAR / ERA`, `TYPE / SEATS`).
     - Tap anywhere on card / `TAP FOR FULL DETAIL →` → **pauses camera & WebGL** and replaces viewport with Full Detail View.
3. **Full Detail View (Camera Paused):**
   - Sticky top bar: `← CAMERA` (`44px`) + `↻ REFRESH` (`44px`).
   - Exact same GTA 6 WAiNK `#24262E` header + `1px` hairline key-value sections:
     - **PRICING (IDR):** Used range, variant breakdown, launch price, current new OTR status.
     - **SPECS:** Engine, fuel, transmission, seats, fuel economy.
     - **GENERAL FEATURES (3 Groups):** `SAFETY & ADAS`, `COMFORT & CONVENIENCE`, `INFOTAINMENT & LIGHTING` with circular status icons (`✓` green = Standard, `◐` amber = Trim tertentu, `✕` muted = Tidak ada).
     - **PROS & CONS:** Compact 2+2 rows.
     - **MARKETPLACE LINKS (44px+ buttons):** `FB MARKETPLACE ↗`, `OLX ↗`, `MOBIL123 ↗`, `OTO.COM ↗`.
