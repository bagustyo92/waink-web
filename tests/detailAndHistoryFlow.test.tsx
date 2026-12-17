import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createWainkApiClient } from "../src/adapters/wainkApiClient";
import { App } from "../src/App";
import {
  createLocalStorageHistoryStore,
  SCAN_HISTORY_STORAGE_KEY,
} from "../src/history/scanHistoryStore";
import { holdLockToScan } from "./helpers";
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
  const payload = btoa(
    JSON.stringify({ sub: "google-sub-detail", exp: expSeconds }),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${payload}.fake-signature`;
}

const XPANDER_FOUND: ScanFoundResponse = {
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
    variants: [
      { label: "MT (2019-2021)", min: 195_000_000, max: 218_000_000 },
      { label: "AT Premium", min: 215_000_000, max: 245_000_000 },
    ],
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
    safety: [
      { name: "Dual Airbags + ASC/HSA", status: "standard" },
      { name: "ADAS / Diamond Sense", status: "unavailable" },
    ],
    comfort: [
      { name: "Keyless + Push Start", status: "standard" },
      { name: "Jok Kulit", status: "trim_only" },
      { name: "Power Backdoor", status: "unavailable" },
    ],
    infotainment: [
      { name: "7\" CarPlay / Android Auto", status: "standard" },
      { name: "Full LED Headlamp", status: "standard" },
    ],
  },
  pros: [
    "Suspensi empuk untuk jalan Indonesia",
    "Ground clearance tinggi 225mm",
    "Kabin lega (should be trimmed to max 2)",
  ],
  cons: [
    "Tarikan atas santai",
    "Rem belakang masih tromol",
    "Belum ada ADAS (should be trimmed to max 2)",
  ],
  quickLinks: {
    fbMarketplace: "https://stale.example.com/fb",
    olx: "https://stale.example.com/olx",
    mobil123: "https://stale.example.com/m123",
    oto: "https://stale.example.com/oto",
  },
  updatedAt: "2026-12-15T05:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-16T00:00:00+07:00",
};

const JAZZ_DISCONTINUED: ScanFoundResponse = {
  ...XPANDER_FOUND,
  source: "cache",
  slug: "honda-jazz-gen3-2014-2021",
  identity: {
    make: "Honda",
    model: "Jazz",
    generation: "Gen 3",
    yearRange: "2014-2021",
    bodyType: "Hatchback",
    confidence: 0.89,
  },
  pricingIdr: {
    usedMin: 165_000_000,
    usedMax: 235_000_000,
    variants: [
      { label: "S MT/CVT", min: 165_000_000, max: 195_000_000 },
      { label: "RS CVT", min: 195_000_000, max: 235_000_000 },
    ],
    launchNewRange: "250jt - 298jt",
    stillSoldNew: false,
    currentNewOtr: null,
  },
  specs: {
    engine: "1.5L i-VTEC",
    transmission: "MT/CVT",
    seats: 5,
    fuelEconomy: "13-16 km/L",
  },
  updatedAt: "2026-12-14T10:00:00.000Z",
  quotaRemaining: 13,
};

function createHarness(overrides?: {
  apiClient?: WainkApiClient;
}) {
  let onCredential: ((idToken: string) => void) | null = null;
  const stopCamera = vi.fn();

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
        resetAt: "2026-12-16T00:00:00+07:00",
      },
    })),
    scanCar: vi.fn(async () => ({
      ok: true as const,
      data: XPANDER_FOUND,
    })),
    refreshCar: vi.fn(async () => ({
      ok: true as const,
      data: {
        ...XPANDER_FOUND,
        pricingIdr: {
          ...XPANDER_FOUND.pricingIdr,
          usedMin: 200_000_000,
          usedMax: 250_000_000,
        },
        updatedAt: "2026-12-16T02:00:00.000Z",
        quotaRemaining: 13,
      },
    })),
  };

  const cameraClient: CameraClient = {
    start: vi.fn(async () => ({ stop: stopCamera })),
  };

  const imageProcessor: ImageProcessor = {
    captureFromVideo: vi.fn(
      async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
    ),
    processFile: vi.fn(
      async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
    ),
  };

  const nowMs = Date.parse("2026-12-15T05:00:00Z");

  return {
    authClient,
    apiClient,
    cameraClient,
    imageProcessor,
    stopCamera,
    clock: () => nowMs,
    signIn: async () => {
      const token = makeJwtWithExp(Math.floor(nowMs / 1000) + 3600);
      await act(async () => {
        onCredential?.(token);
      });
      await waitFor(() => {
        expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
      });
      return token;
    },
  };
}

describe("waink-web Full Detail View, Refresh Harga, Marketplace Links & History seam", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("replaces and pauses the camera when tapping WAiNK Summary Card, resumes camera on ← CAMERA with stuck card cleared, and supports body tap", async () => {
    const user = userEvent.setup();
    const harness = createHarness();

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        historyStore={createLocalStorageHistoryStore(window.localStorage)}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    expect(harness.cameraClient.start).toHaveBeenCalledTimes(1);
    expect(harness.stopCamera).not.toHaveBeenCalled();

    // Hold Lock to scan car and show compact WAiNK AR Summary Card
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });

    // Horizontal swipe on card body toggles page WITHOUT opening detail view
    const cardBody = screen.getByTestId("waink-card-body");
    fireEvent.pointerDown(cardBody, { clientX: 200, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(cardBody, { clientX: 100, clientY: 100, pointerId: 1 });
    expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    expect(screen.queryByTestId("waink-detail-view")).not.toBeInTheDocument();

    // Tap DETAIL ↗ button -> replaces camera with Full Detail View and stops camera stream
    await user.click(screen.getByRole("button", { name: /^detail ↗$/i }));

    expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();
    expect(screen.queryByTestId("camera-viewfinder")).not.toBeInTheDocument();
    expect(harness.stopCamera).toHaveBeenCalledTimes(1);

    // Tap ← CAMERA -> resumes live camera viewfinder AND clears previous card (Bug #3 fix)
    await user.click(screen.getByRole("button", { name: /camera/i }));

    await waitFor(() => {
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    });
    expect(screen.queryByTestId("waink-detail-view")).not.toBeInTheDocument();
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
    expect(harness.cameraClient.start).toHaveBeenCalledTimes(2);

    // Re-lock and tap card body directly -> opens Full Detail View and pauses camera
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });
    await user.click(screen.getByTestId("waink-card-body"));
    expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();
    expect(harness.stopCamera).toHaveBeenCalledTimes(2);
  });

  it("renders complete GTA 6 WAiNK Full Detail sections (pricing, variants, status badges, specs, 3 feature groups, 2+2 pros/cons, date) with solid opaque surfaces and 4 marketplace links", async () => {
    const user = userEvent.setup();
    const harness = createHarness();

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        historyStore={createLocalStorageHistoryStore(window.localStorage)}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });

    await user.click(
      screen.getByRole("button", { name: /tap for full detail/i }),
    );

    const detail = screen.getByTestId("waink-detail-view");
    expect(detail).toBeInTheDocument();

    // Anti-slop R-10: ZERO backdrop-blur in Full Detail View (solid opaque charcoal only)
    expect(detail.innerHTML).not.toContain("backdrop-blur");

    // Header block with brand watermark
    expect(detail).toHaveTextContent("MITSUBISHI");
    expect(detail).toHaveTextContent("XPANDER CROSS");
    expect(detail).toHaveTextContent("GEN 1");
    expect(detail).toHaveTextContent("LOW SUV");
    expect(within(detail).getByTestId("waink-brand-watermark")).toBeInTheDocument();

    // Pricing + per-variant breakdown + launch price + SOLD NEW badge
    expect(detail).toHaveTextContent("RP 195 – 245 JT");
    expect(detail).toHaveTextContent("MT (2019-2021)");
    expect(detail).toHaveTextContent("RP 195 – 218 JT");
    expect(detail).toHaveTextContent("AT Premium");
    expect(detail).toHaveTextContent("RP 215 – 245 JT");
    expect(detail).toHaveTextContent("LAUNCH NEW");
    expect(detail).toHaveTextContent("RP 267JT - 286JT");
    expect(detail).toHaveTextContent("SOLD NEW");
    expect(detail).toHaveTextContent("~325jt");
    expect(within(detail).getByTestId("status-icon-sold-new")).toBeInTheDocument();

    // Core specs
    expect(detail).toHaveTextContent("1.5L Bensin");
    expect(detail).toHaveTextContent("MT/AT");
    expect(detail).toHaveTextContent("7");
    expect(detail).toHaveTextContent("12-15 km/L");

    // All 3 General Feature groups + status badges (✓ / ◐ / ✕)
    expect(detail).toHaveTextContent("SAFETY & ADAS");
    expect(detail).toHaveTextContent("COMFORT & CONVENIENCE");
    expect(detail).toHaveTextContent("INFOTAINMENT & LIGHTING");
    expect(detail).toHaveTextContent("Dual Airbags + ASC/HSA");
    expect(detail).toHaveTextContent("Jok Kulit");
    expect(detail).toHaveTextContent("Power Backdoor");
    expect(detail).toHaveTextContent('7" CarPlay / Android Auto');
    expect(within(detail).getAllByTestId("feature-status-standard").length).toBeGreaterThanOrEqual(1);
    expect(within(detail).getAllByTestId("feature-status-trim-only").length).toBeGreaterThanOrEqual(1);
    expect(within(detail).getAllByTestId("feature-status-unavailable").length).toBeGreaterThanOrEqual(1);

    // Pros & Cons capped at 2+2 max
    expect(detail).toHaveTextContent("Suspensi empuk untuk jalan Indonesia");
    expect(detail).toHaveTextContent("Ground clearance tinggi 225mm");
    expect(detail).not.toHaveTextContent("should be trimmed to max 2");
    expect(detail).toHaveTextContent("Tarikan atas santai");
    expect(detail).toHaveTextContent("Rem belakang masih tromol");

    // Formatted updatedAt date + camera paused note
    expect(detail).toHaveTextContent("15 Des 2026");
    expect(detail).toHaveTextContent(/paused/i);

    // 4 Marketplace deep-link anchors (accurate client-generated URLs, external rel, >=44px targets)
    const fbLink = within(detail).getByRole("link", { name: /fb marketplace/i });
    const olxLink = within(detail).getByRole("link", { name: /olx/i });
    const m123Link = within(detail).getByRole("link", { name: /mobil123/i });
    const otoLink = within(detail).getByRole("link", { name: /oto\.com/i });

    expect(fbLink).toHaveAttribute(
      "href",
      "https://www.facebook.com/marketplace/jakarta/search/?query=Mitsubishi%20Xpander%20Cross%202021",
    );
    expect(olxLink).toHaveAttribute(
      "href",
      "https://www.olx.co.id/items/q-mitsubishi-xpander-cross-2021",
    );
    expect(m123Link).toHaveAttribute(
      "href",
      "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Mitsubishi%20Xpander%20Cross%202021",
    );
    expect(otoLink).toHaveAttribute(
      "href",
      "https://www.oto.com/mobil-baru/mitsubishi/xpander-cross",
    );

    for (const link of [fbLink, olxLink, m123Link, otoLink]) {
      expect(link).toHaveAttribute("target", "_blank");
      expect(link).toHaveAttribute("rel", "noopener noreferrer");
      expect(link.className).toContain("min-h-[44px]");
    }

    // 360px narrow mobile layout sanity: root prevents horizontal overflow and all buttons >= 44px
    expect(detail.className).toContain("overflow-x-hidden");
    const buttons = within(detail).getAllByRole("button");
    expect(buttons.length).toBeGreaterThanOrEqual(2);
    for (const btn of buttons) {
      expect(btn.className).toContain("min-h-[44px]");
    }
  });

  it("renders DISCONTINUED red badge when stillSoldNew is false", async () => {
    const user = userEvent.setup();
    const harness = createHarness();
    harness.apiClient.scanCar = vi.fn(async () => ({
      ok: true as const,
      data: JAZZ_DISCONTINUED,
    }));

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        historyStore={createLocalStorageHistoryStore(window.localStorage)}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^detail ↗$/i }));
    const detail = screen.getByTestId("waink-detail-view");
    expect(detail).toHaveTextContent("DISCONTINUED");
    expect(within(detail).getByTestId("status-icon-discontinued")).toBeInTheDocument();
  });

  it("refreshes pricing via POST /api/scan with forceRefresh:true, updates timestamp, and handles 1-hour cooldown & 429 inline feedback", async () => {
    const user = userEvent.setup();
    let refreshAttempt = 0;

    const fetchSpy = vi.fn<typeof fetch>(async (input, init) => {
      const url = String(input);
      if (
        url === "https://waink-api.vercel.app/api/session" ||
        url === "https://waink-api.vercel.app/api/auth/login"
      ) {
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

      if (
        url === "https://waink-api.vercel.app/api/scan/identify" ||
        (url === "https://waink-api.vercel.app/api/scan" &&
          init?.body instanceof FormData)
      ) {
        expect(init?.mode).toBe("cors");
        expect(init?.credentials).toBe("include");
        return new Response(JSON.stringify(XPANDER_FOUND), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        });
      }

      if (url === "https://waink-api.vercel.app/api/scan") {
        expect(init?.mode).toBe("cors");
        expect(init?.credentials).toBe("include");

        // JSON refreshCar calls
        expect((init?.headers as Record<string, string>)["Content-Type"]).toBe(
          "application/json",
        );
        const parsedBody = JSON.parse(String(init?.body)) as {
          slug: string;
          forceRefresh: boolean;
          identity: { make: string; model: string };
        };
        expect(parsedBody.slug).toBe(XPANDER_FOUND.slug);
        expect(parsedBody.forceRefresh).toBe(true);
        expect(parsedBody.identity.make).toBe("Mitsubishi");

        refreshAttempt += 1;
        if (refreshAttempt === 1) {
          return new Response(
            JSON.stringify({
              ...XPANDER_FOUND,
              pricingIdr: {
                ...XPANDER_FOUND.pricingIdr,
                usedMin: 202_000_000,
                usedMax: 252_000_000,
              },
              updatedAt: "2026-12-16T03:00:00.000Z",
              quotaRemaining: 13,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        if (refreshAttempt === 2) {
          return new Response(
            JSON.stringify({
              ...XPANDER_FOUND,
              source: "cache",
              refreshCooldownSeconds: 2700, // 45 min
              pricingIdr: {
                ...XPANDER_FOUND.pricingIdr,
                usedMin: 202_000_000,
                usedMax: 252_000_000,
              },
              updatedAt: "2026-12-16T03:00:00.000Z",
              quotaRemaining: 12,
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          );
        }

        return new Response(
          JSON.stringify({
            error: "RATE_LIMIT_EXCEEDED",
            scope: "user",
            resetAt: "2026-12-16T00:00:00+07:00",
            message: "Daily quota exceeded",
          }),
          { status: 429, headers: { "Content-Type": "application/json" } },
        );
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const realApiClient = createWainkApiClient({
      baseUrl: "https://waink-api.vercel.app",
      fetchFn: fetchSpy,
    });
    const harness = createHarness({ apiClient: realApiClient });

    render(
      <App
        authClient={harness.authClient}
        apiClient={realApiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        historyStore={createLocalStorageHistoryStore(window.localStorage)}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /^detail ↗$/i }));

    const detail = screen.getByTestId("waink-detail-view");
    expect(detail).toHaveTextContent("RP 195 – 245 JT");
    expect(detail).toHaveTextContent("15 Des 2026");

    // 1) Successful price refresh
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => {
      expect(detail).toHaveTextContent("RP 202 – 252 JT");
      expect(detail).toHaveTextContent("16 Des 2026");
    });

    // 2) Cooldown response (refreshCooldownSeconds: 2700 -> 45 menit)
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => {
      expect(detail).toHaveTextContent(/45 menit/i);
    });

    // 3) 429 rate-limit error -> inline alert with reset time while keeping detail visible
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(
        /2026-12-16T00:00:00\+07:00/,
      );
    });
    expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();
  });

  it("persists text-only scans in localStorage, opens Scan History (pausing camera), re-opens past cars into Detail View, and clears history", async () => {
    const user = userEvent.setup();
    const harness = createHarness();
    const scanMock = vi
      .fn()
      .mockResolvedValueOnce({ ok: true as const, data: XPANDER_FOUND })
      .mockResolvedValueOnce({ ok: true as const, data: JAZZ_DISCONTINUED });
    harness.apiClient.scanCar = scanMock;

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        historyStore={createLocalStorageHistoryStore(window.localStorage)}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();

    // Scan two different cars
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
        "XPANDER CROSS",
      );
    });

    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toHaveTextContent("JAZZ");
    });

    // Verify localStorage has text-only entries (zero photo/blob fields)
    const storedJson = window.localStorage.getItem(SCAN_HISTORY_STORAGE_KEY);
    expect(storedJson).toBeTruthy();
    expect(storedJson).toContain("mitsubishi-xpander-cross-gen1-2019-2022");
    expect(storedJson).toContain("honda-jazz-gen3-2014-2021");
    expect(storedJson).not.toContain("data:image");

    // Open HISTORY from camera -> pauses camera
    await user.click(screen.getByRole("button", { name: /history/i }));
    const historyView = screen.getByTestId("scan-history-view");
    expect(historyView).toBeInTheDocument();
    expect(screen.queryByTestId("camera-viewfinder")).not.toBeInTheDocument();
    expect(harness.stopCamera).toHaveBeenCalledTimes(1);
    expect(historyView.innerHTML).not.toContain("backdrop-blur");

    // Both cars listed (newest first) and all interactive buttons >= 44px
    expect(historyView).toHaveTextContent("JAZZ");
    expect(historyView).toHaveTextContent("XPANDER CROSS");
    for (const btn of within(historyView).getAllByRole("button")) {
      expect(btn.className).toContain("min-h-[44px]");
    }

    // Select past car (Xpander Cross) -> opens Full Detail View while keeping camera stopped
    await user.click(
      within(historyView).getByRole("button", { name: /xpander cross/i }),
    );
    expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();
    expect(screen.getByTestId("waink-detail-view")).toHaveTextContent(
      "XPANDER CROSS",
    );
    expect(harness.cameraClient.start).toHaveBeenCalledTimes(1);

    // Go back to camera -> resumes camera, then re-open history and clear it
    await user.click(screen.getByRole("button", { name: /camera/i }));
    await waitFor(() => {
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    });
    expect(harness.cameraClient.start).toHaveBeenCalledTimes(2);

    await user.click(screen.getByRole("button", { name: /history/i }));
    await user.click(screen.getByRole("button", { name: /clear history/i }));

    expect(window.localStorage.getItem(SCAN_HISTORY_STORAGE_KEY)).toBeNull();
    expect(screen.getByTestId("scan-history-view")).toHaveTextContent(
      /belum ada riwayat/i,
    );
  });

  it("keeps Detail View visible on network error during refresh and resets to Auth Gate on 401", async () => {
    const user = userEvent.setup();
    const harness = createHarness();
    harness.apiClient.refreshCar = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false as const,
        error: {
          code: "NETWORK_ERROR" as const,
          status: 0,
          message: "Offline",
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
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        historyStore={createLocalStorageHistoryStore(window.localStorage)}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();
    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: /^detail ↗$/i }));

    // Transient network error keeps detail visible and shows inline error alert
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/koneksi internet/i);
    });
    expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();

    // 401 resets cleanly to Auth Gate with recovery prompt
    await user.click(screen.getByRole("button", { name: /refresh/i }));
    await waitFor(() => {
      expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
      expect(screen.getByRole("alert")).toHaveTextContent(/masuk ulang/i);
    });
  });
});
