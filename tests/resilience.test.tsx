import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import type {
  CameraClient,
  GoogleAuthClient,
  ImageProcessor,
  ScanFoundResponse,
  WainkApiClient,
} from "../src/types";

function makeJwtWithExp(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "RS256", typ: "JWT" }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const payload = btoa(JSON.stringify({ sub: "google-sub-1", exp: expSeconds }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${payload}.sig`;
}

const SAMPLE_CAR: ScanFoundResponse = {
  status: "FOUND",
  source: "fresh",
  slug: "toyota-avanza-gen3-2021-2025",
  identity: {
    make: "Toyota",
    model: "Avanza",
    generation: "Gen 3",
    yearRange: "2021-2025",
    bodyType: "Low MPV",
    confidence: 0.91,
  },
  pricingIdr: {
    usedMin: 185_000_000,
    usedMax: 235_000_000,
    variants: [{ label: "1.5 G CVT", min: 205_000_000, max: 235_000_000 }],
    launchNewRange: "233jt - 295jt",
    stillSoldNew: true,
    currentNewOtr: "~275jt",
  },
  specs: {
    engine: "1.5L Dual VVT-i",
    transmission: "MT/CVT",
    seats: 7,
    fuelEconomy: "13-17 km/L",
  },
  features: {
    safety: [{ name: "Toyota Safety Sense", status: "trim_only" }],
    comfort: [{ name: "Keyless + Push Start", status: "standard" }],
    infotainment: [{ name: "9-inch Head Unit", status: "standard" }],
  },
  pros: ["Suku cadang melimpah"],
  cons: ["Peredaman kabin standar"],
  quickLinks: {
    fbMarketplace:
      "https://www.facebook.com/marketplace/jakarta/search/?query=Toyota%20Avanza%202023",
    olx: "https://www.olx.co.id/items/q-toyota-avanza-2023",
    mobil123:
      "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Toyota%20Avanza%202023",
    oto: "https://www.oto.com/mobil-bekas?q=Toyota%20Avanza%202023",
  },
  updatedAt: "2026-12-16T02:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-17T00:00:00+07:00",
};

function createResilienceHarness(overrides?: {
  cameraClient?: CameraClient;
  apiClient?: WainkApiClient;
}) {
  let onCredential: ((token: string) => void) | null = null;
  const nowMs = Date.parse("2026-12-16T02:00:00Z");

  const authClient: GoogleAuthClient = {
    initialize: vi.fn((handlers) => {
      onCredential = handlers.onCredential;
    }),
    promptSignIn: vi.fn(),
    renderFallbackButton: vi.fn(() => true),
    requestSilentRefresh: vi.fn(),
    signOut: vi.fn(),
    dispose: vi.fn(),
  };

  const apiClient: WainkApiClient = overrides?.apiClient ?? {
    verifySession: vi.fn(async () => ({
      ok: true as const,
      data: {
        authenticated: true as const,
        quotaRemaining: 15,
        dailyLimit: 15,
        resetAt: "2026-12-17T00:00:00+07:00",
      },
    })),
    scanCar: vi.fn(async () => ({
      ok: true as const,
      data: SAMPLE_CAR,
    })),
  };

  const cameraClient: CameraClient = overrides?.cameraClient ?? {
    start: vi.fn(async () => ({ stop: vi.fn() })),
  };

  const imageProcessor: ImageProcessor = {
    captureFromVideo: vi.fn(
      async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
    ),
    processFile: vi.fn(
      async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
    ),
  };

  return {
    authClient,
    apiClient,
    cameraClient,
    imageProcessor,
    clock: () => nowMs,
    signIn: async () => {
      const token = makeJwtWithExp(Math.floor(nowMs / 1000) + 3600);
      await act(async () => {
        onCredential?.(token);
      });
      await waitFor(() => {
        expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
      });
    },
  };
}

describe("Production error resilience UX (502, offline, 429, camera permission)", () => {
  it("shows actionable COBA LAGI retry CTA on 502 error and recovers cleanly when retried", async () => {
    const user = userEvent.setup();
    const harness = createResilienceHarness();

    harness.apiClient.scanCar = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        error: {
          code: "SERVER_ERROR" as const,
          status: 502,
          message: "Layanan identifikasi AI sedang tidak tersedia.",
        },
      })
      .mockResolvedValueOnce({
        ok: true as const,
        data: SAMPLE_CAR,
      });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
      />,
    );

    await harness.signIn();
    await user.click(screen.getByRole("button", { name: /scan mobil/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /layanan identifikasi ai/i,
      );
    });

    const retryButton = screen.getByRole("button", { name: /coba lagi/i });
    expect(retryButton).toBeInTheDocument();

    await user.click(retryButton);

    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent("AVANZA");
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("displays offline banner on network drop and offers COBA LAGI on network failures", async () => {
    const user = userEvent.setup();
    const harness = createResilienceHarness();
    harness.apiClient.scanCar = vi.fn(async () => ({
      ok: false as const,
      error: {
        code: "NETWORK_ERROR" as const,
        status: 0,
        message: "Failed to fetch",
      },
    }));

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    await act(async () => {
      window.dispatchEvent(new Event("offline"));
    });
    expect(screen.getByTestId("offline-banner")).toHaveTextContent(
      /koneksi internet terputus/i,
    );

    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    expect(screen.queryByTestId("offline-banner")).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /scan mobil/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/periksa koneksi/i);
      expect(
        screen.getByRole("button", { name: /coba lagi/i }),
      ).toBeInTheDocument();
    });
  });

  it("shows explicit 00:00 WIB reset notice on 429 without a retry CTA", async () => {
    const user = userEvent.setup();
    const harness = createResilienceHarness();
    harness.apiClient.scanCar = vi.fn(async () => ({
      ok: false as const,
      error: {
        code: "RATE_LIMIT_EXCEEDED" as const,
        status: 429,
        scope: "user" as const,
        resetAt: "2026-12-17T00:00:00+07:00",
        message: "Daily quota exceeded",
      },
    }));

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
      />,
    );

    await harness.signIn();
    await user.click(screen.getByRole("button", { name: /scan mobil/i }));

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/00:00 WIB/i);
      expect(screen.getByText("0 / 15 LEFT")).toBeInTheDocument();
    });
    expect(
      screen.queryByRole("button", { name: /coba lagi/i }),
    ).not.toBeInTheDocument();
  });

  it("shows actionable camera permission recovery CTAs when camera access is denied and recovers on retry", async () => {
    const user = userEvent.setup();
    const startCamera = vi
      .fn()
      .mockRejectedValueOnce(new Error("NotAllowedError"))
      .mockResolvedValueOnce({ stop: vi.fn() });

    const harness = createResilienceHarness({
      cameraClient: { start: startCamera },
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    await waitFor(() => {
      expect(screen.getByTestId("camera-error-banner")).toBeInTheDocument();
    });

    expect(
      screen.getByRole("button", { name: /pilih foto uji/i }),
    ).toBeInTheDocument();

    await user.click(
      screen.getByRole("button", { name: /coba izin kamera/i }),
    );

    await waitFor(() => {
      expect(
        screen.queryByTestId("camera-error-banner"),
      ).not.toBeInTheDocument();
    });
    expect(startCamera).toHaveBeenCalledTimes(2);
  });
});
