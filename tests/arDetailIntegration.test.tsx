import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ArTrackerEngine } from "../src/ar/arTrackerEngine";
import { AR_DETECTION_INTERVAL_MS } from "../src/ar/carDetector";
import { computeSafeDHashFromRgba } from "../src/ar/perceptualHash";
import { holdLockToScan } from "./helpers";
import type {
  CameraClient,
  CarDetector,
  GoogleAuthClient,
  ImageProcessor,
  RawCarDetection,
  ScanFoundResponse,
  ScanHistoryEntry,
  ScanHistoryStore,
  WainkApiClient,
} from "../src/types";

function makeJwtWithExp(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "RS256", typ: "JWT" }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const payload = btoa(
    JSON.stringify({ sub: "google-sub-1", exp: expSeconds }),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${payload}.fake-signature`;
}

function makeGradientRgba(width: number, height: number): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const v = Math.round((x / Math.max(1, width - 1)) * 255);
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  return data;
}

const INITIAL_SCAN: ScanFoundResponse = {
  status: "FOUND",
  source: "fresh",
  slug: "mitsubishi-xpander-cross-gen1-2019-2022",
  identity: {
    make: "Mitsubishi",
    model: "Xpander Cross",
    generation: "Gen 1",
    yearRange: "2019-2022",
    bodyType: "Low SUV",
    confidence: 0.93,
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
  updatedAt: "2026-12-16T01:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-17T00:00:00+07:00",
};

const REFRESHED_SCAN: ScanFoundResponse = {
  ...INITIAL_SCAN,
  pricingIdr: {
    ...INITIAL_SCAN.pricingIdr,
    usedMin: 205_000_000,
    usedMax: 255_000_000,
  },
  updatedAt: "2026-12-16T02:00:00.000Z",
  quotaRemaining: 13,
};

describe("Ticket 03 + Ticket 04 combined AR hover, Detail pause & Refresh integration", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("pauses camera & WebGL detector when opening Detail from AR card, propagates Refresh into AR cache & History, and resumes cleanly", async () => {
    vi.useFakeTimers();

    let onCredential: ((idToken: string) => void) | null = null;
    let currentNowMs = Date.parse("2026-12-16T01:00:00Z");
    const singleCarDetections: RawCarDetection[] = [
      {
        label: "car",
        score: 0.94,
        box: { x: 0.25, y: 0.3, width: 0.5, height: 0.35 },
      },
    ];

    const stopCamera = vi.fn();
    const cameraStart = vi.fn(async () => ({ stop: stopCamera }));
    const detectSpy = vi.fn(() => singleCarDetections);
    const detectorInit = vi.fn(async () => {});
    const detectorDispose = vi.fn();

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

    const scanCar = vi.fn<WainkApiClient["scanCar"]>(async () => ({
      ok: true as const,
      data: INITIAL_SCAN,
    }));
    const refreshCar = vi.fn<NonNullable<WainkApiClient["refreshCar"]>>(
      async () => ({
        ok: true as const,
        data: REFRESHED_SCAN,
      }),
    );

    const apiClient: WainkApiClient = {
      verifySession: vi.fn(async () => ({
        ok: true as const,
        data: {
          authenticated: true as const,
          quotaRemaining: 15,
          dailyLimit: 15,
          resetAt: "2026-12-17T00:00:00+07:00",
        },
      })),
      scanCar,
      refreshCar,
    };

    const cameraClient: CameraClient = { start: cameraStart };

    const imageProcessor: ImageProcessor = {
      captureFromVideo: vi.fn(
        async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
      ),
      captureCropFromVideo: vi.fn(
        async () => new Blob([new Uint8Array(48)], { type: "image/jpeg" }),
      ),
      processFile: vi.fn(
        async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
      ),
      sampleCropPixels: vi.fn((_video, _box, width, height) =>
        makeGradientRgba(width, height),
      ),
    };

    const carDetector: CarDetector = {
      init: detectorInit,
      detect: detectSpy,
      dispose: detectorDispose,
    };

    let historyEntries: ScanHistoryEntry[] = [];
    const historyStore: ScanHistoryStore = {
      list: () => historyEntries,
      save: (profile, savedAt) => {
        const entry: ScanHistoryEntry = {
          profile,
          savedAt: savedAt ?? new Date(currentNowMs).toISOString(),
        };
        historyEntries = [
          entry,
          ...historyEntries.filter((e) => e.profile.slug !== profile.slug),
        ];
        return historyEntries;
      },
      clear: () => {
        historyEntries = [];
      },
    };

    render(
      <App
        authClient={authClient}
        apiClient={apiClient}
        cameraClient={cameraClient}
        imageProcessor={imageProcessor}
        carDetector={carDetector}
        historyStore={historyStore}
        clock={() => currentNowMs}
        holdLockDurationMs={1200}
      />,
    );

    // 1. Authenticate
    await act(async () => {
      onCredential?.(makeJwtWithExp(Math.floor(currentNowMs / 1000) + 3600));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    expect(detectorInit).toHaveBeenCalledTimes(1);

    // 2. Detect vehicle locally (0 auto API calls), then Hold-to-Lock triggers 1 scan
    for (let i = 0; i < 3; i += 1) {
      currentNowMs += AR_DETECTION_INTERVAL_MS;
      await act(async () => {
        vi.advanceTimersByTime(AR_DETECTION_INTERVAL_MS);
        await Promise.resolve();
      });
    }
    expect(scanCar).not.toHaveBeenCalled();

    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    expect(scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "RP 195 – 245 JT",
    );
    expect(historyEntries).toHaveLength(1);
    expect(historyEntries[0]?.profile.slug).toBe(INITIAL_SCAN.slug);

    // 3. Tap DETAIL ↗ on floating AR card -> pauses camera AND stops WebGL detector loop
    const detectCountBeforeDetail = detectSpy.mock.calls.length;
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /^detail ↗$/i }));
      await Promise.resolve();
    });

    expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();
    expect(screen.queryByTestId("camera-viewfinder")).not.toBeInTheDocument();
    expect(stopCamera).toHaveBeenCalledTimes(1);

    // Advance while in Detail View -> zero WebGL detect() ticks should fire!
    for (let i = 0; i < 10; i += 1) {
      currentNowMs += AR_DETECTION_INTERVAL_MS;
      await act(async () => {
        vi.advanceTimersByTime(AR_DETECTION_INTERVAL_MS);
        await Promise.resolve();
      });
    }
    expect(detectSpy).toHaveBeenCalledTimes(detectCountBeforeDetail);

    // 4. Tap ↻ REFRESH -> updates Detail View, History, and AR session cache
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /refresh/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(refreshCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-detail-view")).toHaveTextContent(
      "RP 205 – 255 JT",
    );
    expect(historyEntries[0]?.profile.pricingIdr.usedMin).toBe(205_000_000);

    // 5. Tap ← CAMERA -> camera & WebGL loop resume, previous card is cleared (no stuck card!)
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /camera/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
    expect(cameraStart).toHaveBeenCalledTimes(2);
    expect(detectorInit).toHaveBeenCalledTimes(1); // Reused warm detector!

    // Advance ticks -> detector resumes, re-locking same car serves refreshed cache (0 extra scanCar calls!)
    for (let i = 0; i < 3; i += 1) {
      currentNowMs += AR_DETECTION_INTERVAL_MS;
      await act(async () => {
        vi.advanceTimersByTime(AR_DETECTION_INTERVAL_MS);
        await Promise.resolve();
      });
    }

    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    expect(detectSpy.mock.calls.length).toBeGreaterThan(
      detectCountBeforeDetail,
    );
    expect(scanCar).toHaveBeenCalledTimes(1); // Still 1 — reused refreshed session cache!
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "RP 205 – 255 JT",
    );
  });

  it("keeps an in-flight Hold-to-Lock scan uninterrupted while live AR frames keep ticking", async () => {
    vi.useFakeTimers();

    let onCredential: ((idToken: string) => void) | null = null;
    let currentNowMs = Date.parse("2026-12-16T01:00:00Z");
    let capturedManualSignal: AbortSignal | undefined;
    let resolveManualScan:
      | ((res: { ok: true; data: ScanFoundResponse }) => void)
      | null = null;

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

    const scanCar = vi.fn<WainkApiClient["scanCar"]>((_token, opts) => {
      capturedManualSignal = opts.signal;
      return new Promise((resolve) => {
        resolveManualScan = resolve;
      });
    });

    const apiClient: WainkApiClient = {
      verifySession: vi.fn(async () => ({
        ok: true as const,
        data: {
          authenticated: true as const,
          quotaRemaining: 15,
          dailyLimit: 15,
          resetAt: "2026-12-17T00:00:00+07:00",
        },
      })),
      scanCar,
    };

    const cameraClient: CameraClient = {
      start: vi.fn(async () => ({ stop: vi.fn() })),
    };

    const imageProcessor: ImageProcessor = {
      captureFromVideo: vi.fn(
        async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
      ),
      captureCropFromVideo: vi.fn(
        async () => new Blob([new Uint8Array(48)], { type: "image/jpeg" }),
      ),
      processFile: vi.fn(
        async () => new Blob([new Uint8Array(64)], { type: "image/jpeg" }),
      ),
      sampleCropPixels: vi.fn((_v, _b, w, h) => makeGradientRgba(w, h)),
    };

    const carDetector: CarDetector = {
      init: vi.fn(async () => {}),
      detect: vi.fn(() => [
        {
          label: "car",
          score: 0.94,
          box: { x: 0.25, y: 0.3, width: 0.5, height: 0.35 },
        },
      ]),
      dispose: vi.fn(),
    };

    render(
      <App
        authClient={authClient}
        apiClient={apiClient}
        cameraClient={cameraClient}
        imageProcessor={imageProcessor}
        carDetector={carDetector}
        clock={() => currentNowMs}
        holdLockDurationMs={1200}
      />,
    );

    await act(async () => {
      onCredential?.(makeJwtWithExp(Math.floor(currentNowMs / 1000) + 3600));
      await Promise.resolve();
      await Promise.resolve();
    });

    // Advance 6 ticks (~540ms) so AR is actively TRACKING with 0 auto scans
    for (let i = 0; i < 6; i += 1) {
      currentNowMs += AR_DETECTION_INTERVAL_MS;
      await act(async () => {
        vi.advanceTimersByTime(AR_DETECTION_INTERVAL_MS);
        await Promise.resolve();
      });
    }
    expect(scanCar).not.toHaveBeenCalled();

    // User completes Hold-to-Lock
    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });
    expect(scanCar).toHaveBeenCalledTimes(1);
    expect(capturedManualSignal?.aborted).toBe(false);

    // Advance 12 more AR ticks (> 1s) while manual scan is still in flight
    for (let i = 0; i < 12; i += 1) {
      currentNowMs += AR_DETECTION_INTERVAL_MS;
      await act(async () => {
        vi.advanceTimersByTime(AR_DETECTION_INTERVAL_MS);
        await Promise.resolve();
      });
    }

    // Manual scan must NOT be aborted or overridden by AR auto-lock!
    expect(capturedManualSignal?.aborted).toBe(false);
    expect(scanCar).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveManualScan?.({ ok: true, data: INITIAL_SCAN });
      await Promise.resolve();
    });
    expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
  });

  it("rejects uniform blank crops in computeSafeDHashFromRgba and releases pinned focus on UNKNOWN", () => {
    const uniformBlack = new Uint8ClampedArray(9 * 8 * 4);
    expect(computeSafeDHashFromRgba(uniformBlack, 9, 8)).toBeNull();
    expect(computeSafeDHashFromRgba(makeGradientRgba(9, 8), 9, 8)).toHaveLength(
      16,
    );

    const engine = new ArTrackerEngine();
    const centerCar: RawCarDetection = {
      label: "car",
      score: 0.9,
      box: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 },
    };
    const sideCar: RawCarDetection = {
      label: "car",
      score: 0.85,
      box: { x: 0.02, y: 0.35, width: 0.25, height: 0.3 },
    };

    const first = engine.processFrame([centerCar, sideCar], 1000);
    const secondary = first.snapshot.cars.find((c) => !c.isActive)!;

    // Tap secondary car -> pins it and starts scan
    const tapped = engine.selectCar(secondary.id, 1100);
    expect(tapped.scanRequest?.targetId).toBe(secondary.id);

    // UNKNOWN returns -> clears pin so next frame returns focus to center car
    engine.onScanResult(
      secondary.id,
      {
        status: "UNKNOWN",
        reason: "low_confidence",
        confidence: 0.3,
        quotaRemaining: 14,
        dailyLimit: 15,
        resetAt: "2026-12-17T00:00:00+07:00",
      },
      null,
    );

    const next = engine.processFrame([centerCar, sideCar], 1200);
    expect(next.snapshot.activeCarId).not.toBe(secondary.id);
  });
});
