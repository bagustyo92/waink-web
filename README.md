# WAiNK Web (`waink-web`)

> Mobile-first Live AR Car Scanner PWA for **Indonesia**, styled after **GTA 6 WAiNK** — on-device WebGL multi-car detection, 0.9s hover auto-lock, frosted floating AR summary card, full vehicle specification & pricing view, local text-only scan history, and 1-tap Indonesian marketplace deep-links.

![React](https://img.shields.io/badge/React-18.3-61DAFB?logo=react&logoColor=black)
![Vite](https://img.shields.io/badge/Vite-6.x-646CFF?logo=vite&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5.7-3178C6?logo=typescript&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind%20CSS-4.x-06B6D4?logo=tailwindcss&logoColor=white)
![PWA](https://img.shields.io/badge/PWA-Installable-5A0FC8?logo=pwa&logoColor=white)
![Vercel](https://img.shields.io/badge/Deploy-Vercel%20Hobby-000000?logo=vercel&logoColor=white)

Companion backend repository: **[`waink-api`](https://github.com/bagustyo92/waink-api)**

---

## Table of Contents

- [Overview & Visual Direction](#overview--visual-direction)
- [Key Features](#key-features)
- [Tech Stack](#tech-stack)
- [Prerequisites](#prerequisites)
- [Installation & Local Setup](#installation--local-setup)
- [Environment Variables](#environment-variables)
- [Running Locally (Full Stack)](#running-locally-full-stack)
- [How It Works (User Flow)](#how-it-works-user-flow)
- [PWA & Offline Support](#pwa--offline-support)
- [Testing & Production Build](#testing--production-build)
- [Deploying to Vercel](#deploying-to-vercel)
- [Privacy & Battery Hygiene](#privacy--battery-hygiene)
- [Project Structure](#project-structure)
- [Architecture & Diagrams](#architecture--diagrams)
- [Documentation](#documentation)

---

## Overview & Visual Direction

`waink-web` is an installable mobile Progressive Web App designed for quick, one-handed car spotting on Indonesian roads:

- **GTA 6 WAiNK Aesthetic (`DESIGN.md`):** Matte charcoal `#24262E` header with subtle brand watermark, frosted key–value summary rows, sharp `3px` corners, condensed uppercase display typography (`Barlow Condensed`), white corner targeting reticle, and the 6-petal `WAiNK` icon.
- **Zero-Friction Auth Gate:** Sign in once with Google at app launch (with automatic silent token refresh) so there is zero login interruption when spotting cars in the wild.
- **On-Device WebGL Multi-Car Detection:** Powered by `@mediapipe/tasks-vision` — tracks up to 4 cars locally at zero API cost, focuses 1 active target (`concurrency = 1`), and scans only on an explicit `750 ms` Hold-to-Lock with perceptual dHash deduplication.

![WAiNK Mobile AR HUD Wireframe](./docs/diagrams/05-waink-card-wireframe.svg)

---

## Key Features

- **Google Auth Gate + Silent Refresh:** Authenticates via Google Identity Services (GIS) and attaches `Authorization: Bearer <id_token>` to all `waink-api` calls (immune to iOS Safari third-party cookie restrictions).
- **Live AR Multi-Car Hover Engine:** Detects up to 4 vehicles on-device, highlights the active center-reticle target (or tap any bounding box to override), and scans when you hold the Lock button for `750 ms`. The sharpest frame of the hold is kept in RAM, so you can let go and lower the phone while prices load. If loading prices fails, retrying does not need a new photo.
- **Manual Shutter & Gallery Fallback:** Works seamlessly even if live AR auto-lock is paused or when uploading a photo directly.
- **Client-Side EXIF Stripping & Compression:** Crops and compresses car frames to `<= 1024px` JPEG via `<canvas>` before upload — strips GPS/EXIF metadata on-device.
- **2-Page Floating AR Summary (`● ○`):**
  - **Page 1:** Estimated Indonesian used price range, launch price, and new-sale status.
  - **Page 2:** Quick specs snapshot & top highlights.
- **Full Detail View (Camera Auto-Pause):** Tapping the AR summary pauses the camera & WebGL loop to save battery and opens the full card:
  - Used price breakdown by trim/variant
  - 3-category **General Features** (`Safety & ADAS`, `Comfort & Convenience`, `Infotainment & Lighting`)
  - Pros & Cons summary
  - **Refresh Harga** button (slug-only JSON refresh with 1-hour cooldown)
  - **1-Tap Marketplace Deep-Links** for **Facebook Marketplace**, **OLX**, **Mobil123**, and **Oto.com**
- **Local Text-Only Scan History:** Stored in `localStorage` (no photos stored) for quick offline browsing.
- **Resilient Error & Offline UX:** Dedicated recovery banners and CTAs for offline state, expired Google token (`401`), daily quota exhausted (`429` with `00:00 WIB` reset info), upstream failure (`502`), and denied camera permissions.

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | React 18 + TypeScript 5.7 |
| Build Tool | Vite 6 + `vite-plugin-pwa` (Workbox) |
| Styling | Tailwind CSS v4 + custom design tokens (`src/styles/tokens.css`) |
| On-Device ML | `@mediapipe/tasks-vision` (WebGL object detection) |
| Auth | Google Identity Services (GIS) ID Token |
| Testing | Vitest + React Testing Library + `jsdom` |

---

## Prerequisites

- **Node.js** `>= 20.0.0` and `npm`
- A running instance of **[`waink-api`](https://github.com/bagustyo92/waink-api)** (local `http://localhost:3001` or deployed Vercel URL)
- A **Google Cloud OAuth 2.0 Web Client ID** with `http://localhost:5173` (and your production Vercel URL) added under **Authorized JavaScript origins**

---

## Installation & Local Setup

```bash
# 1. Clone the repository
git clone https://github.com/bagustyo92/waink-web.git
cd waink-web

# 2. Install dependencies
npm install

# 3. Copy the environment template
cp .env.example .env
```

Edit `.env` and fill in your API base URL and Google Client ID (`.env` is gitignored and never committed).

---

## Environment Variables

| Variable | Required | Example | Description |
|---|---|---|---|
| `VITE_API_BASE_URL` | **Yes** | `http://localhost:3001` | Base URL of `waink-api` with **no trailing slash**. |
| `VITE_GOOGLE_CLIENT_ID` | **Yes** | `123456-abc.apps.googleusercontent.com` | Google OAuth 2.0 Web Client ID (must match `GOOGLE_CLIENT_ID` in `waink-api`). |

---

## Running Locally (Full Stack)

1. Start `waink-api` first in one terminal (default `http://localhost:3001`):
   ```bash
   cd ../waink-api
   npm run dev
   ```
   Ensure `CORS_ORIGINS` in `waink-api/.env` includes `http://localhost:5173`.

2. Start `waink-web` in a second terminal:
   ```bash
   cd ../waink-web
   npm run dev
   ```
   The app will be available at **`http://localhost:5173`** (`strictPort: true`).

3. To preview a production PWA build locally:
   ```bash
   npm run build
   npm run preview
   # Serves on http://localhost:4173
   ```

---

## How It Works (User Flow)

1. **Launch & Auth Gate:** Sign in once with your Google account. `waink-web` checks `GET /api/session` to display your remaining daily quota (`15/day` default).
2. **Point Camera at a Car:** The on-device WebGL detector tracks cars in real time. Aim at a car (or tap another detected car box) and hold the Lock button for `750 ms`. Once it turns green you can let go and lower the phone.
3. **Inspect Floating AR Summary:** Swipe/tap the `● ○` indicator to toggle between pricing and quick specs while keeping the live viewfinder active.
4. **Open Full Detail View:** Tap the floating summary card to pause the camera/WebGL loop and view trim pricing, 3-category general features, pros/cons, and 1-tap marketplace links (`FB Marketplace`, `OLX`, `Mobil123`, `Oto.com`).
5. **Review Scan History:** Open the History drawer anytime to revisit previously scanned cars from `localStorage`.

---

## PWA & Offline Support

Configured via `vite-plugin-pwa` in `vite.config.ts`:
- **Installable Standalone App:** `display: "standalone"`, `orientation: "portrait"`, iOS `apple-mobile-web-app-capable`, and full icon set (`192x192`, `512x512`, `maskable`, `apple-touch-icon`, and `waink-logo.svg`).
- **Service Worker Caching:**
  - Precaches the static app shell (`dist/sw.js`).
  - `CacheFirst` (30-day TTL) for MediaPipe `.tflite` models and WASM runtime bundles so on-device detection loads rapidly on repeat visits.
- **Installing on Mobile:**
  - **iOS Safari:** Tap **Share** → **Add to Home Screen**.
  - **Android Chrome:** Tap the browser menu → **Install app** / **Add to Home screen**.

---

## Testing & Production Build

```bash
# Type-check with TypeScript
npm run typecheck

# Run full unit & UI integration test suite (56 tests across 10 files)
npm test

# Watch mode during development
npm run test:watch

# Production type-check + Vite PWA build
npm run build
```

Test suites cover:
- `tests/app.test.tsx` — Auth Gate, GIS login, silent token refresh, and session quota.
- `tests/arTrackerEngine.test.ts` & `tests/arLiveFlow.test.tsx` — Multi-car focus lock, stability timer, dHash dedup, manual tap override, and `AbortController` cancellation.
- `tests/decoupledLock.test.tsx` — Hold-to-Lock timing, best-frame capture, lowering the phone mid-scan, Stage-2-only retry, request deadline, and local history reuse.
- `tests/imageProcessor.test.ts` & `tests/scanFlow.test.tsx` — Client-side cropping, EXIF stripping, `POST /api/scan`, and WAiNK Summary Card.
- `tests/detailAndHistoryFlow.test.tsx`, `tests/arDetailIntegration.test.tsx`, `tests/scanHistoryStore.test.ts`, `tests/marketplaceLinks.test.ts` — Full Detail View, camera pause/resume, Refresh Harga, LocalStorage history, and marketplace deep-links.
- `tests/resilience.test.tsx` — Offline banner, `401`, `429`, `502`, and denied camera recovery UX.

---

## Deploying to Vercel

1. Import `waink-web` into a **personal Vercel Hobby** project.
   - Framework Preset: **Vite**
   - Build Command: `npm run build`
   - Output Directory: `dist`
2. Add Environment Variables in **Project Settings → Environment Variables**:
   - `VITE_API_BASE_URL=https://<your-waink-api>.vercel.app`
   - `VITE_GOOGLE_CLIENT_ID=<your-google-client-id>.apps.googleusercontent.com`
3. Deploy the project and note your production URL (e.g. `https://waink-web.vercel.app`).
4. **Update Google Cloud OAuth:** Add `https://<your-waink-web>.vercel.app` to **Authorized JavaScript origins**.
5. **Update `waink-api` CORS:** Ensure `CORS_ORIGINS` in `waink-api` includes `https://<your-waink-web>.vercel.app` (exact match, no trailing slash) and redeploy `waink-api` if updated.

---

## Privacy & Battery Hygiene

- **EXIF & GPS Stripped On-Device:** Canvas re-encoding removes all camera EXIF metadata before any bytes leave your phone.
- **Text-Only Local History:** `localStorage` saves only structured car specs and prices — never photos.
- **Battery-Conscious Camera Lifecycle:** Entering Full Detail View or backgrounding the tab automatically suspends the camera stream and WebGL inference loop.

---

## Project Structure

```text
waink-web/
├── docs/
│   ├── TRD.md                   # Technical Requirements Document (v2.1)
│   ├── diagrams/                # Architecture, sequence, privacy & wireframe SVGs
│   └── references/              # Visual reference screenshots
├── public/
│   ├── waink-logo.svg           # 6-petal WAiNK vector icon
│   ├── apple-touch-icon.png     # iOS Home Screen icon
│   ├── pwa-192x192.png          # PWA icon (192px)
│   ├── pwa-512x512.png          # PWA icon (512px)
│   └── pwa-maskable-512x512.png # Adaptive maskable PWA icon
├── src/
│   ├── adapters/
│   │   ├── cameraClient.ts      # Rear camera stream & lifecycle wrapper
│   │   ├── googleAuthClient.ts  # Google Identity Services (GIS) client
│   │   └── wainkApiClient.ts    # Typed fetch client for waink-api
│   ├── ar/
│   │   ├── arTrackerEngine.ts   # Multi-car focus lock & 0.9s stability state machine
│   │   ├── carDetector.ts       # MediaPipe WebGL car detector
│   │   ├── perceptualHash.ts    # dHash blank-frame & duplicate scan guard
│   │   └── videoProjection.ts   # Viewport coordinate projection helpers
│   ├── auth/
│   │   └── jwtExp.ts            # Client-side JWT expiry inspector
│   ├── capture/
│   │   └── imageProcessor.ts    # Canvas crop, resize (<=1024px) & EXIF strip
│   ├── components/
│   │   ├── AuthGate.tsx         # Launch Google Sign-In screen
│   │   ├── CameraShell.tsx      # Live AR viewfinder, HUD & resilience banners
│   │   ├── ArOverlay.tsx        # Bounding boxes & center reticle overlay
│   │   ├── WainkSummaryCard.tsx # Floating 2-page AR summary card
│   │   ├── WainkDetailView.tsx  # Full detail view (camera paused)
│   │   ├── ScanHistoryView.tsx  # LocalStorage scan history drawer
│   │   └── carCardHelpers.tsx   # Shared formatting & feature group helpers
│   ├── history/
│   │   └── scanHistoryStore.ts  # Text-only LocalStorage persistence
│   ├── links/
│   │   └── marketplaceLinks.ts  # FB Marketplace, OLX, Mobil123 & Oto.com URLs
│   ├── styles/
│   │   └── tokens.css           # GTA 6 WAiNK design tokens
│   ├── App.tsx                  # Root application state & view router
│   ├── main.tsx                 # React entry point & SW registration
│   └── types.ts                 # Shared frontend/API TypeScript types
├── tests/                       # Vitest & React Testing Library suites
├── .env.example                 # Environment variable template
├── index.html                   # PWA meta tags, fonts & GIS script
├── vite.config.ts               # Vite + Tailwind + VitePWA configuration
├── CONTEXT.md                   # Shared domain language & project context
└── DESIGN.md                    # Visual design system specification
```

---

## Architecture & Diagrams

Visual overview of the full-stack architecture, scan pipeline, privacy boundaries, and security guardrails (see [Overview & Visual Direction](#overview--visual-direction) above for `05-waink-card-wireframe.svg`):

### High-Level Architecture
![WAiNK High-Level Architecture](./docs/diagrams/01-high-level-architecture.svg)

### End-to-End Scan Sequence
![WAiNK Scan Sequence](./docs/diagrams/02-scan-sequence.svg)

### Data Flow, Hybrid Enrichment & UU PDP Privacy
![WAiNK Data Flow & Privacy](./docs/diagrams/03-data-flow-privacy.svg)

### Cross-Repo Auth, CORS & 3-Layer Rate Limiting
![WAiNK Auth, CORS & Rate Limit](./docs/diagrams/04-auth-cors-ratelimit.svg)

---

## Documentation

- [Technical Requirements Document (TRD v2.1)](./docs/TRD.md)
- [Visual Design System (`DESIGN.md`)](./DESIGN.md)
- [Shared Domain Context](./CONTEXT.md)
- [Architecture & Wireframe Diagrams](./docs/diagrams/)
