import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { createBrowserCameraClient } from "./adapters/cameraClient";
import { createGoogleAuthClient } from "./adapters/googleAuthClient";
import { createWainkApiClient } from "./adapters/wainkApiClient";
import { App } from "./App";
import { createBrowserImageProcessor } from "./capture/imageProcessor";
import "./styles/tokens.css";

const apiBaseUrl =
  import.meta.env.VITE_API_BASE_URL ?? "http://localhost:3001";
const googleClientId = import.meta.env.VITE_GOOGLE_CLIENT_ID ?? "";

const authClient = createGoogleAuthClient(googleClientId);
const apiClient = createWainkApiClient({ baseUrl: apiBaseUrl });
const cameraClient = createBrowserCameraClient();
const imageProcessor = createBrowserImageProcessor();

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
    />
  </StrictMode>,
);
