# waink-web

PWA Frontend for **WAiNK Car Scanner (Indonesia)** — camera capture, client-side image compression (max 1024px JPEG, EXIF stripped), Google Sign-In (`Authorization: Bearer`), WAiNK result card, local scan history (LocalStorage), and 1-tap marketplace deep-links (FB Marketplace, OLX, Mobil123, Oto.com).

## Docs
- Full TRD: [docs/TRD.md](./docs/TRD.md) (HTML interactive: https://mekari-canvas.vercel.app/s/3YnJBZFI)
- Architecture & Wireframe SVGs: [docs/diagrams/](./docs/diagrams/)
- Domain Context: [CONTEXT.md](./CONTEXT.md)

## Target Stack
- Vite + React + TypeScript + Tailwind CSS + `vite-plugin-pwa`
- Deployed on **personal Vercel Hobby** (`waink-web.vercel.app`)
- Calls `waink-api` (`VITE_API_BASE_URL`) with Google ID Token Bearer header
