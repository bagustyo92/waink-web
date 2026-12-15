# DESIGN.md — WAiNK Car Scanner (Indonesia)

Visual direction for `waink-web`, aligned with [`miqdadbadjuber/anti-slop`](https://github.com/miqdadbadjuber/anti-slop) (`antislop-ui` + `antislop-layoutmobile`).

## Aesthetic Direction
**Automotive Rangefinder HUD** — inspired by Leica viewfinder reticles and motorsport telemetry clusters. Crisp, high-contrast, legible over both bright Indonesian midday asphalt and dark parking lots.

### Explicit Anti-Slop Bans
- **No blue-purple / cyan-pink gradients** or glowing radial orbs.
- **No excessive glassmorphism:** at most **1–2 translucent HUD overlays** (the floating AR summary card & top status pills). Detail views and sheets stay solid opaque carbon.
- **No uniform pill shapes:** deliberate radii scale (`2px` / `4px` technical ticks, `8px` buttons/cards, `16px` containers).
- **No blanket soft drop shadows:** use `1px` crisp hairlines (`#272C33`) for hierarchy; reserve shadow/elevation only for floating AR overlays over video.

## Color Tokens (`:root`)
```css
:root {
  /* Surfaces */
  --bg-asphalt: #0b0d0f;
  --bg-carbon: #14171b;
  --bg-elevated: #1b2028;
  --border-hairline: #272c33;
  --border-strong: #3f4650;

  /* Ink */
  --ink-primary: #f4f5f7;
  --ink-secondary: #cbd5e1;
  --ink-muted: #94a3b8;

  /* Brand Signal Accent (1 accent only) */
  --accent-volt: #d9f950;
  --accent-volt-ink: #0b0d0f;

  /* Semantics */
  --status-sold-new: #86efac;
  --status-sold-new-bg: #14532d;
  --status-trim-only: #fbbf24;
  --status-discontinued: #fca5a5;
  --status-discontinued-bg: #7f1d1d;

  /* Radii Scale */
  --r-tag: 4px;
  --r-control: 8px;
  --r-card: 10px;

  /* Typography */
  --font-sans: system-ui, -apple-system, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif;
  --font-mono: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
}
```

## Screen Architecture & Interaction Rules
1. **Auth Gate (Launch):** Solid `#0B0D0F` screen, centered WAiNK reticle mark, single solid high-contrast `#F4F5F7` Google button (`min-height: 48px`), honest 2-line privacy note. Zero marketing fluff.
2. **Live AR Viewfinder:** Full-bleed camera (`100dvh`). Only displays:
   - Subtle dashed bounding boxes for secondary cars (`TAP TO SCAN`).
   - Signal Lime `#D9F950` corner-tick reticle on the **1 active target car**.
   - **Compact Floating AR Summary Card** anchored near the reticle (`Model · Year · IDR Used Range · Sold New badge · "Tap untuk Detail →"`). No bottom sheet blocking the camera.
   - Minimal bottom thumb row (`History`, manual shutter `52px`, `Pause`).
3. **Full Detail View (Replaces Camera on Tap):** Tapping the AR summary card **pauses the camera stream & WebGL detector** (battery savings) and swaps the full viewport to the Detail Card:
   - Sticky top bar: `← Kembali ke AR` (`min-height: 44px`) + `↻ Refresh`.
   - Tabular IDR pricing (`font-variant-numeric: tabular-nums`) + variant breakdown + launch price + sale status.
   - **General Features grouped cleanly:** `Safety & ADAS`, `Comfort & Convenience`, `Infotainment & Lighting` with explicit `✓ Standard` / `◐ Trim tertentu` / `✕ Tidak ada` icons.
   - Pros & Cons (2+2 max).
   - 1-tap marketplace deep-link buttons (`min-height: 44px`, full-width or 2-col thumb-friendly).

## Mobile Layout Checklist (`antislop-layoutmobile`)
- Zero horizontal scroll at `360px` width.
- Every interactive control >= `44 × 44 px` with >= `8px` spacing between adjacent targets.
- All prices & metrics use `font-variant-numeric: tabular-nums`.
