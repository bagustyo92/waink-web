import { Analytics } from "@vercel/analytics/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserCameraClient } from "./adapters/cameraClient";
import { createGoogleAuthClient } from "./adapters/googleAuthClient";
import { createWainkApiClient } from "./adapters/wainkApiClient";
import { App } from "./App";
import { createMediaPipeCarDetector } from "./ar/carDetector";
import { createBrowserImageProcessor } from "./capture/imageProcessor";
import "./styles/tokens.css";

// Default to same-origin "/api/*" proxy so HttpOnly 30-day session cookies work seamlessly on iOS PWA
const apiBaseUrl = import.meta.env.VITE_API_BASE_URL ?? "";
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

const authClient = createGoogleAuthClient(googleClientId);
const apiClient = createWainkApiClient({ baseUrl: apiBaseUrl });
const cameraClient = createBrowserCameraClient();
const imageProcessor = createBrowserImageProcessor();
const carDetector = createMediaPipeCarDetector();

const rootElement = document.getElementById("root");
if (!rootElement) {
  throw new Error("Missing #root mount element");
}

createRoot(rootElement).render(
  <StrictMode>
    <App
      authClient={authClient}
      apiClient={apiClient}
      cameraClient={cameraClient}
      imageProcessor={imageProcessor}
      carDetector={carDetector}
    />
    <Analytics />
  </StrictMode>,
);
