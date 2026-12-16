import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createWainkApiClient } from "../src/adapters/wainkApiClient";
import { App } from "../src/App";
import type {
  CameraClient,
  GoogleAuthClient,
  ImageProcessor,
  ScanFoundResponse,
  WainkApiClient,
} from "../src/types";

const MOCK_FOUND_SCAN: ScanFoundResponse = {
  status: "FOUND",
  source: "fresh",
  slug: "mitsubishi-xpander-cross-gen1-2019-2022",
  identity: {
    make: "Mitsubishi",
    model: "Xpander Cross",
    generation: "Gen 1",
    yearRange: "2019-2022",
    bodyType: "Low SUV",
    confidence: 0.92,
  },
  pricingIdr: {
    usedMin: 195_000_000,
    usedMax: 245_000_000,
    variants: [{ label: "AT Premium", min: 215_000_000, max: 245_000_000 }],
    launchNewRange: "267jt - 286jt",
    stillSoldNew: true,
    currentNewOtr: "~325jt",
  },
  specs: {
    engine: "1.5L Bensin",
    transmission: "MT/AT",
    seats: 7,
    fuelEconomy: "12-15 km/L",
  },
  features: {
    safety: [{ name: "Dual Airbags", status: "standard" }],
    comfort: [{ name: "Keyless + Push Start", status: "standard" }],
    infotainment: [{ name: "CarPlay / Android Auto", status: "standard" }],
  },
  pros: ["Suspensi empuk"],
  cons: ["Tarikan atas santai"],
  quickLinks: {
    fbMarketplace: "https://www.facebook.com/marketplace/jakarta/search/?query=Mitsubishi%20Xpander%20Cross%202021",
    olx: "https://www.olx.co.id/items/q-mitsubishi-xpander-cross-2021",
    mobil123: "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Mitsubishi%20Xpander%20Cross%202021",
    oto: "https://www.oto.com/mobil-bekas?q=Mitsubishi%20Xpander%20Cross%202021",
  },
  updatedAt: "2026-12-15T05:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-16T00:00:00+07:00",
};

function makeJwtWithExp(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "RS256", typ: "JWT" }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const payload = btoa(
    JSON.stringify({
      sub: "google-sub-1",
      exp: expSeconds,
    }),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${payload}.fake-signature`;
}

function createMockDependencies() {
  let onCredential: ((idToken: string) => void) | null = null;
  let onPromptUnavailable:
    | ((reason: "suppressed" | "unconfigured") => void)
    | null = null;
  const stopCamera = vi.fn();

  const authClient: GoogleAuthClient = {
    initialize: vi.fn((handlers) => {
      onCredential = handlers.onCredential;
      onPromptUnavailable = handlers.onPromptUnavailable;
    }),
    promptSignIn: vi.fn(),
    renderFallbackButton: vi.fn(() => true),
    requestSilentRefresh: vi.fn(),
    signOut: vi.fn(),
    dispose: vi.fn(),
  };

  const apiClient: WainkApiClient = {
    verifySession: vi.fn(async () => ({
      ok: true as const,
      data: {
        authenticated: true as const,
        quotaRemaining: 15,
        dailyLimit: 15,
        resetAt: "2026-12-16T00:00:00+07:00",
      },
    })),
    scanCar: vi.fn(async () => ({
      ok: true as const,
      data: MOCK_FOUND_SCAN,
    })),
  };

  const cameraClient: CameraClient = {
    start: vi.fn(async () => ({
      stop: stopCamera,
    })),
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
    stopCamera,
    triggerCredential: (token: string) => onCredential?.(token),
    triggerPromptUnavailable: (
      reason: "suppressed" | "unconfigured" = "suppressed",
    ) => onPromptUnavailable?.(reason),
  };
}

describe("waink-web Auth Gate & Session seam", () => {
  it("shows the GTA 6 WAiNK Auth Gate on launch and blocks camera and API access until signed in", () => {
    const deps = createMockDependencies();

    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
      />,
    );

    // 6-petal WAiNK icon + dark WAiNK pill
    const logo = screen.getByRole("img", { name: /waink/i });
    expect(logo).toHaveAttribute("src", "/waink-logo.svg");
    expect(screen.getByText("WAiNK")).toBeInTheDocument();

    // High-contrast Google sign-in button (>= 48px touch target)
    const signInButton = screen.getByRole("button", {
      name: /lanjut dengan google/i,
    });
    expect(signInButton).toBeInTheDocument();
    expect(signInButton.className).toContain("min-h-[48px]");

    // Honest 2-line UU PDP privacy notice
    expect(screen.getByText(/uu pdp/i)).toBeInTheDocument();
    expect(screen.getByText(/tanpa ocr pelat/i)).toBeInTheDocument();

    // Camera and API must NOT be accessed before sign-in
    expect(deps.cameraClient.start).not.toHaveBeenCalled();
    expect(deps.apiClient.verifySession).not.toHaveBeenCalled();
    expect(screen.queryByTestId("camera-viewfinder")).not.toBeInTheDocument();
  });

  it("verifies Google ID token against waink-api and unlocks the live camera shell", async () => {
    const user = userEvent.setup();
    const deps = createMockDependencies();
    const nowMs = Date.parse("2026-12-15T05:00:00Z");
    const idToken = makeJwtWithExp(Math.floor(nowMs / 1000) + 3600);

    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
        clock={() => nowMs}
      />,
    );

    await user.click(
      screen.getByRole("button", { name: /lanjut dengan google/i }),
    );
    expect(deps.authClient.promptSignIn).toHaveBeenCalledTimes(1);

    await act(async () => {
      deps.triggerCredential(idToken);
    });

    await waitFor(() => {
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    });

    expect(deps.apiClient.verifySession).toHaveBeenCalledWith(idToken);
    expect(deps.cameraClient.start).toHaveBeenCalledTimes(1);
    expect(screen.getByText("15 / 15 LEFT")).toBeInTheDocument();
    expect(screen.queryByTestId("auth-gate")).not.toBeInTheDocument();

    // Signing out from History stops the camera and returns to Auth Gate
    await user.click(screen.getByRole("button", { name: /^history/i }));
    await user.click(screen.getByRole("button", { name: /keluar akun/i }));

    expect(deps.stopCamera).toHaveBeenCalledTimes(1);
    expect(deps.authClient.signOut).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
  });

  it("reveals the official Google fallback button when One Tap prompt is unavailable", async () => {
    const deps = createMockDependencies();

    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
      />,
    );

    await act(async () => {
      deps.triggerPromptUnavailable("suppressed");
    });

    const fallbackContainer = screen.getByTestId("gis-fallback-button");
    expect(fallbackContainer).toBeInTheDocument();
    expect(deps.authClient.renderFallbackButton).toHaveBeenCalledWith(
      fallbackContainer,
    );
  });

  it("shows an error alert without rendering an empty fallback box when GIS is unconfigured", async () => {
    const deps = createMockDependencies();

    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
      />,
    );

    await act(async () => {
      deps.triggerPromptUnavailable("unconfigured");
    });

    expect(screen.getByRole("alert")).toHaveTextContent(/belum siap|client id/i);
    expect(screen.queryByTestId("gis-fallback-button")).not.toBeInTheDocument();
  });

  it("schedules silent token refresh before 1-hour expiry and keeps camera unlocked on refresh", async () => {
    vi.useFakeTimers();
    try {
      let currentNowMs = Date.parse("2026-12-15T05:00:00Z");
      const deps = createMockDependencies();
      const firstToken = makeJwtWithExp(Math.floor(currentNowMs / 1000) + 3600);
      const refreshedToken = makeJwtWithExp(
        Math.floor(currentNowMs / 1000) + 7200,
      );

      render(
        <App
          authClient={deps.authClient}
          apiClient={deps.apiClient}
          cameraClient={deps.cameraClient}
          clock={() => currentNowMs}
        />,
      );

      await act(async () => {
        deps.triggerCredential(firstToken);
        await Promise.resolve();
      });

      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
      expect(deps.authClient.requestSilentRefresh).not.toHaveBeenCalled();

      // Advance 54 minutes — still before the 5-minute refresh buffer
      currentNowMs += 54 * 60 * 1000;
      await act(async () => {
        vi.advanceTimersByTime(54 * 60 * 1000);
      });
      expect(deps.authClient.requestSilentRefresh).not.toHaveBeenCalled();

      // Advance 1 more minute (55 min elapsed, 5 min left before 1h expiry)
      currentNowMs += 60 * 1000;
      await act(async () => {
        vi.advanceTimersByTime(60 * 1000);
      });
      expect(deps.authClient.requestSilentRefresh).toHaveBeenCalledTimes(1);

      // Deliver refreshed credential — camera remains mounted without flashing back to Auth Gate
      await act(async () => {
        deps.triggerCredential(refreshedToken);
        await Promise.resolve();
      });

      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
      expect(deps.cameraClient.start).toHaveBeenCalledTimes(1);
      expect(deps.apiClient.verifySession).toHaveBeenLastCalledWith(
        refreshedToken,
      );
    } finally {
      vi.useRealTimers();
    }
  });

  it("keeps camera active on transient network error during silent refresh and evicts if token expires unrefreshed", async () => {
    vi.useFakeTimers();
    try {
      let currentNowMs = Date.parse("2026-12-15T05:00:00Z");
      const deps = createMockDependencies();
      const firstToken = makeJwtWithExp(Math.floor(currentNowMs / 1000) + 3600);
      const retryToken = makeJwtWithExp(Math.floor(currentNowMs / 1000) + 7200);

      deps.apiClient.verifySession = vi
        .fn()
        .mockResolvedValueOnce({
          ok: true as const,
          data: {
            authenticated: true as const,
            quotaRemaining: 15,
            dailyLimit: 15,
            resetAt: "2026-12-16T00:00:00+07:00",
          },
        })
        .mockResolvedValueOnce({
          ok: false as const,
          error: {
            code: "NETWORK_ERROR" as const,
            status: 0,
            message: "Network offline",
          },
        });

      render(
        <App
          authClient={deps.authClient}
          apiClient={deps.apiClient}
          cameraClient={deps.cameraClient}
          clock={() => currentNowMs}
        />,
      );

      await act(async () => {
        deps.triggerCredential(firstToken);
        await Promise.resolve();
      });

      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();

      // Silent refresh fires at 55 min, but verification hits a transient network error
      currentNowMs += 55 * 60 * 1000;
      await act(async () => {
        vi.advanceTimersByTime(55 * 60 * 1000);
      });
      await act(async () => {
        deps.triggerCredential(retryToken);
        await Promise.resolve();
      });

      // Active camera stays mounted while current token is still valid
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
      expect(deps.stopCamera).not.toHaveBeenCalled();

      // At 60 min (hard expiry), if still not refreshed, evict cleanly to Auth Gate
      currentNowMs += 5 * 60 * 1000;
      await act(async () => {
        vi.advanceTimersByTime(5 * 60 * 1000);
      });

      expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
      expect(deps.stopCamera).toHaveBeenCalledTimes(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it("blocks camera access and shows error alert when waink-api rejects a non-whitelisted email (403)", async () => {
    const deps = createMockDependencies();
    deps.apiClient.verifySession = vi.fn(async () => ({
      ok: false as const,
      error: {
        code: "FORBIDDEN_EMAIL" as const,
        status: 403,
        message: "This Google account is not authorized to access WAiNK.",
      },
    }));

    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
      />,
    );

    await act(async () => {
      deps.triggerCredential(makeJwtWithExp(Math.floor(Date.now() / 1000) + 3600));
    });

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /belum masuk daftar akses waink/i,
      );
    });

    expect(deps.cameraClient.start).not.toHaveBeenCalled();
    expect(screen.queryByTestId("camera-viewfinder")).not.toBeInTheDocument();
  });

  it("updates quota to 0 and displays reset timestamp on 429, and returns to Auth Gate on 401", async () => {
    const user = userEvent.setup();
    const deps = createMockDependencies();
    const nowMs = Date.parse("2026-12-15T05:00:00Z");
    const token = makeJwtWithExp(Math.floor(nowMs / 1000) + 3600);

    deps.apiClient.scanCar = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        error: {
          code: "RATE_LIMIT_EXCEEDED" as const,
          status: 429,
          scope: "user" as const,
          resetAt: "2026-12-16T00:00:00+07:00",
          message: "Daily quota exceeded",
        },
      })
      .mockResolvedValueOnce({
        ok: false as const,
        error: {
          code: "UNAUTHORIZED" as const,
          status: 401,
          message: "Token expired",
        },
      });

    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
        imageProcessor={deps.imageProcessor}
        clock={() => nowMs}
      />,
    );

    await act(async () => {
      deps.triggerCredential(token);
    });

    await waitFor(() => {
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    });

    // Trigger 429
    await user.click(screen.getByRole("button", { name: /scan mobil/i }));

    await waitFor(() => {
      expect(screen.getByText("0 / 15 LEFT")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(
        /2026-12-16T00:00:00\+07:00/,
      );
    });

    // Trigger 401 -> stops camera and returns to Auth Gate with recovery prompt
    await user.click(screen.getByRole("button", { name: /scan mobil/i }));

    await waitFor(() => {
      expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(/masuk ulang/i);
    });
    expect(deps.stopCamera).toHaveBeenCalledTimes(1);
  });

  it("exchanges Google ID token for HttpOnly cookie session with X-WAiNK-Client header via real WainkApiClient", async () => {
    const user = userEvent.setup();
    const deps = createMockDependencies();
    const nowMs = Date.parse("2026-12-15T05:00:00Z");
    const idToken = makeJwtWithExp(Math.floor(nowMs / 1000) + 3600);

    const fetchSpy = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (url === "https://waink-api.vercel.app/api/session") {
        // Initial mount restore check -> not yet logged in
        expect(init?.method).toBe("GET");
        expect(init?.credentials).toBe("include");
        expect((init?.headers as Record<string, string>)["X-WAiNK-Client"]).toBe("1");
        return new Response(JSON.stringify({ error: "UNAUTHORIZED" }), {
          status: 401,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "https://waink-api.vercel.app/api/auth/login") {
        expect(init?.method).toBe("POST");
        expect(init?.mode).toBe("cors");
        expect(init?.credentials).toBe("include");
        expect((init?.headers as Record<string, string>).Authorization).toBe(
          `Bearer ${idToken}`,
        );
        expect((init?.headers as Record<string, string>)["X-WAiNK-Client"]).toBe("1");
        return new Response(
          JSON.stringify({
            authenticated: true,
            quotaRemaining: 15,
            dailyLimit: 15,
            resetAt: "2026-12-16T00:00:00+07:00",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }

      if (url === "https://waink-api.vercel.app/api/scan") {
        expect(init?.method).toBe("POST");
        expect(init?.mode).toBe("cors");
        expect(init?.credentials).toBe("include");
        expect((init?.headers as Record<string, string>)["X-WAiNK-Client"]).toBe("1");
        return new Response(JSON.stringify(MOCK_FOUND_SCAN), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const realApiClient = createWainkApiClient({
      baseUrl: "https://waink-api.vercel.app/",
      fetchFn: fetchSpy,
    });

    render(
      <App
        authClient={deps.authClient}
        apiClient={realApiClient}
        cameraClient={deps.cameraClient}
        imageProcessor={deps.imageProcessor}
        clock={() => nowMs}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
    });

    await act(async () => {
      deps.triggerCredential(idToken);
    });

    await waitFor(() => {
      expect(screen.getByText("15 / 15 LEFT")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /scan mobil/i }));

    await waitFor(() => {
      expect(screen.getByText("14 / 15 LEFT")).toBeInTheDocument();
    });

    expect(fetchSpy).toHaveBeenCalledTimes(3);
  });
});
