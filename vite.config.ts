import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: ["waink-logo.svg"],
      manifest: {
        name: "WAiNK Car Scanner",
        short_name: "WAiNK",
        description:
          "GTA 6 WAiNK-styled mobile car scanner for Indonesian used & new car prices, specs, and features.",
        theme_color: "#14161b",
        background_color: "#14161b",
        display: "standalone",
        orientation: "portrait",
        start_url: "/",
        icons: [
          {
            src: "/waink-logo.svg",
            sizes: "any",
            type: "image/svg+xml",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ],
  server: {
    port: 5173,
    strictPort: true,
  },
});
