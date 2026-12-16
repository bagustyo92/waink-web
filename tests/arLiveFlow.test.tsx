import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { AR_DETECTION_INTERVAL_MS } from "../src/ar/carDetector";
import type {
  CameraClient,
  CarDetector,
  GoogleAuthClient,
  ImageProcessor,
  NormalizedBox,
  RawCarDetection,
  ScanFoundResponse,
  ScanResponse,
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

const XPANDER_SCAN: ScanFoundResponse = {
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
    fbMarketplace: "https://example.com/fb",
    olx: "https://example.com/olx",
    mobil123: "https://example.com/m123",
    oto: "https://example.com/oto",
  },
  updatedAt: "2026-12-16T01:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-17T00:00:00+07:00",
};

const BRIO_SCAN: ScanFoundResponse = {
  ...XPANDER_SCAN,
  slug: "honda-brio-rs-gen2-2018-2024",
  identity: {
    make: "Honda",
    model: "Brio RS",
    generation: "Gen 2",
    yearRange: "2018-2024",
    bodyType: "Hatchback",
    confidence: 0.91,
  },
  quotaRemaining: 13,
};

function makePatternRgba(
  width: number,
  height: number,
  invert: boolean,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const v = invert
        ? Math.round(((width - 1 - x) / Math.max(1, width - 1)) * 255)
        : Math.round((x / Math.max(1, width - 1)) * 255);
      data[idx] = v;
      data[idx + 1] = v;
      data[idx + 2] = v;
      data[idx + 3] = 255;
    }
  }
  return data;
}

function createArHarness(options?: {
  initialDetections?: RawCarDetection[];
  failDetectorInit?: boolean;
  scanHandler?: WainkApiClient["scanCar"];
}) {
  let onCredential: ((idToken: string) => void) | null = null;
  let currentNowMs = Date.parse("2026-12-16T01:00:00Z");
  let currentDetections: RawCarDetection[] = options?.initialDetections ?? [];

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

  const scanCar =
    options?.scanHandler ??
    vi.fn<WainkApiClient["scanCar"]>(async () => ({
      ok: true as const,
      data: XPANDER_SCAN,
    }));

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

  const cropBlob = new Blob([new Uint8Array(64_000)], { type: "image/jpeg" });
  const fullBlob = new Blob([new Uint8Array(96_000)], { type: "image/jpeg" });

  const imageProcessor: ImageProcessor = {
    captureFromVideo: vi.fn(async () => fullBlob),
    processFile: vi.fn(async () => fullBlob),
    captureCropFromVideo: vi.fn(async () => cropBlob),
    sampleCropPixels: vi.fn(
      (_video, box: NormalizedBox, w: number, h: number) => {
        // Left-side car gets inverted gradient hash vs center car
        return makePatternRgba(w, h, box.x < 0.25);
      },
    ),
  };

  const carDetector: CarDetector = {
    init: vi.fn(async () => {
      if (options?.failDetectorInit) {
        throw new Error("WebGL unsupported");
      }
    }),
    detect: vi.fn(() => currentDetections),
    dispose: vi.fn(),
  };

  const flushMicrotasks = async () => {
    await act(async () => {
      await Promise.resolve();
      await Promise.resolve();
      await Promise.resolve();
    });
  };

  const advanceMs = async (ms: number) => {
    const step = AR_DETECTION_INTERVAL_MS;
    let remaining = ms;
    while (remaining > 0) {
      const delta = Math.min(step, remaining);
      currentNowMs += delta;
      remaining -= delta;
      await act(async () => {
        vi.advanceTimersByTime(delta);
        await Promise.resolve();
        await Promise.resolve();
      });
    }
  };

  const signIn = async () => {
    const token = makeJwtWithExp(Math.floor(currentNowMs / 1000) + 3600);
    await act(async () => {
      onCredential?.(token);
      await Promise.resolve();
      await Promise.resolve();
    });
    await flushMicrotasks();
    return token;
  };

  return {
    authClient,
    apiClient,
    cameraClient,
    imageProcessor,
    carDetector,
    clock: () => currentNowMs,
    setDetections: (next: RawCarDetection[]) => {
      currentDetections = next;
    },
    advanceMs,
    flushMicrotasks,
    signIn,
  };
}

afterEach(() => {
  vi.useRealTimers();
});

describe("Live AR Multi-Car Hover Engine E2E seam", () => {
  it("renders up to 4 cars locally (1 active white L-corner reticle + 3 secondary TAP TO SCAN boxes) with 0 API calls before 0.9s lock", async () => {
    vi.useFakeTimers();

    const fiveCars: RawCarDetection[] = [
      { label: "car", score: 0.92, box: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } }, // center active
      { label: "car", score: 0.88, box: { x: 0.04, y: 0.4, width: 0.2, height: 0.2 } },
      { label: "truck", score: 0.85, box: { x: 0.74, y: 0.4, width: 0.2, height: 0.2 } },
      { label: "car", score: 0.81, box: { x: 0.4, y: 0.08, width: 0.2, height: 0.2 } },
      { label: "car", score: 0.75, box: { x: 0.02, y: 0.02, width: 0.14, height: 0.14 } }, // capped out
    ];

    const harness = createArHarness({ initialDetections: fiveCars });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();
    await harness.advanceMs(450); // < 900ms

    expect(screen.getAllByTestId("ar-active-reticle")).toHaveLength(1);
    expect(screen.getAllByTestId("ar-secondary-car")).toHaveLength(3);
    expect(screen.getAllByText("TAP TO SCAN")).toHaveLength(3);
    expect(screen.getByTestId("ar-status-line")).toHaveTextContent(
      "4 CARS DETECTED · 1 ACTIVE FOCUS",
    );
    expect(harness.apiClient.scanCar).not.toHaveBeenCalled();
  });

  it("auto-crops active car after 0.9s steady lock, fires 1 POST /api/scan, shows reticle scanning state, then locks WAiNK Summary Card", async () => {
    vi.useFakeTimers();

    let resolveScan:
      | ((value: { ok: true; data: ScanResponse }) => void)
      | null = null;

    const harness = createArHarness({
      initialDetections: [
        { label: "car", score: 0.93, box: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 } },
      ],
      scanHandler: vi.fn<WainkApiClient["scanCar"]>(
        () =>
          new Promise((resolve) => {
            resolveScan = resolve;
          }),
      ),
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    // Advance 990ms -> first detection at 90ms, lock reached at 990ms (900ms steady)
    await harness.advanceMs(990);

    expect(harness.imageProcessor.captureCropFromVideo).toHaveBeenCalledTimes(1);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("scanning-indicator")).toHaveTextContent(
      "SCANNING...",
    );

    // Resolve API scan -> summary card locks over viewfinder
    await act(async () => {
      resolveScan?.({ ok: true, data: XPANDER_SCAN });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByTestId("scanning-indicator")).not.toBeInTheDocument();
    const card = screen.getByTestId("waink-summary-card");
    expect(card).toHaveTextContent("MITSUBISHI");
    expect(card).toHaveTextContent("XPANDER CROSS");
    expect(screen.getByText("14 / 15 LEFT")).toBeInTheDocument();
  });

  it("reuses session perceptual hash cache with 0 duplicate API calls when staying aimed or panning away and back", async () => {
    vi.useFakeTimers();

    const carDetections: RawCarDetection[] = [
      { label: "car", score: 0.94, box: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 } },
    ];
    const harness = createArHarness({ initialDetections: carDetections });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    // First 0.9s lock fires 1 scan
    await harness.advanceMs(1080);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );

    // Stay aimed at same car for another 1.5s -> still 1 API call total
    await harness.advanceMs(1530);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);

    // Pan away (0 cars) -> summary card clears
    harness.setDetections([]);
    await harness.advanceMs(180);
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();

    // Pan back to same car and hold for 0.9s -> instant cache hit with ZERO extra API calls
    harness.setDetections(carDetections);
    await harness.advanceMs(1080);

    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );
  });

  it("shifts solid white L-corner reticle on secondary car tap and immediately aborts previous in-flight scan (concurrency = 1)", async () => {
    vi.useFakeTimers();

    const capturedSignals: Array<AbortSignal | undefined> = [];
    const resolvers: Array<(res: { ok: true; data: ScanResponse }) => void> = [];

    const twoCars: RawCarDetection[] = [
      { label: "car", score: 0.92, box: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } }, // center
      { label: "car", score: 0.89, box: { x: 0.04, y: 0.4, width: 0.2, height: 0.2 } }, // left secondary
    ];

    const harness = createArHarness({
      initialDetections: twoCars,
      scanHandler: vi.fn<WainkApiClient["scanCar"]>((_token, opts) => {
        capturedSignals.push(opts.signal);
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      }),
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    // Lock center car and start scan #1 (in flight)
    await harness.advanceMs(1080);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(capturedSignals[0]?.aborted).toBe(false);

    const firstActiveId = screen
      .getByTestId("ar-active-reticle")
      .getAttribute("data-car-id");
    const secondaryBtn = screen.getByTestId("ar-secondary-car");
    const secondaryId = secondaryBtn.getAttribute("data-car-id");
    expect(secondaryId).not.toBe(firstActiveId);

    // Tap secondary car while scan #1 is still in flight
    await act(async () => {
      fireEvent.click(secondaryBtn);
      await Promise.resolve();
      await Promise.resolve();
    });

    // Scan #1 MUST be aborted immediately and reticle shifts to secondary car
    expect(capturedSignals[0]?.aborted).toBe(true);
    expect(
      screen.getByTestId("ar-active-reticle").getAttribute("data-car-id"),
    ).toBe(secondaryId);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(2);
    expect(capturedSignals[1]?.aborted).toBe(false);

    // Stale resolution from aborted scan #1 is ignored; scan #2 renders Brio RS
    await act(async () => {
      resolvers[0]?.({ ok: true, data: XPANDER_SCAN });
      resolvers[1]?.({ ok: true, data: BRIO_SCAN });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "BRIO RS",
    );
  });

  it("freezes detection on PAUSE without firing API calls, while manual shutter overrides auto-lock at any time", async () => {
    vi.useFakeTimers();

    const harness = createArHarness({
      initialDetections: [
        { label: "car", score: 0.92, box: { x: 0.38, y: 0.38, width: 0.24, height: 0.24 } },
      ],
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    // Detect car locally before 0.9s lock
    await harness.advanceMs(270);
    expect(screen.getByTestId("ar-active-reticle")).toBeInTheDocument();
    expect(harness.apiClient.scanCar).not.toHaveBeenCalled();

    // Tap PAUSE
    const pauseBtn = screen.getByRole("button", { name: /^pause$/i });
    expect(pauseBtn.className).toContain("min-h-[44px]");
    await act(async () => {
      fireEvent.click(pauseBtn);
    });

    expect(screen.getByRole("button", { name: /^resume$/i })).toBeInTheDocument();
    expect(screen.getByTestId("ar-status-line")).toHaveTextContent(
      "DETECTION PAUSED",
    );

    // Even after waiting > 2 seconds while paused, 0 auto API calls fire
    await harness.advanceMs(2250);
    expect(harness.apiClient.scanCar).not.toHaveBeenCalled();

    // Manual shutter button overrides pause/auto-lock immediately
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /scan mobil/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(harness.imageProcessor.captureFromVideo).toHaveBeenCalledTimes(1);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );
  });

  it("degrades gracefully to manual Point & Shoot mode when WebGL detector fails to initialize", async () => {
    vi.useFakeTimers();

    const harness = createArHarness({ failDetectorInit: true });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    expect(screen.getByTestId("ar-status-line")).toHaveTextContent(
      "MANUAL SHUTTER MODE",
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Manual shutter still works cleanly
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /scan mobil/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );
  });

  it("resets reticle cleanly to standby with no modal or banner when auto-AR scan returns UNKNOWN", async () => {
    vi.useFakeTimers();

    const harness = createArHarness({
      initialDetections: [
        { label: "car", score: 0.82, box: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 } },
      ],
      scanHandler: vi.fn(async () => ({
        ok: true as const,
        data: {
          status: "UNKNOWN" as const,
          reason: "low_confidence" as const,
          confidence: 0.28,
          quotaRemaining: 14,
          dailyLimit: 15,
          resetAt: "2026-12-17T00:00:00+07:00",
        },
      })),
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();
    await harness.advanceMs(1080);

    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("waink-unknown-banner")).not.toBeInTheDocument();
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
    expect(screen.queryByTestId("scanning-indicator")).not.toBeInTheDocument();
    expect(screen.getByTestId("ar-active-reticle")).toHaveAttribute(
      "data-phase",
      "TRACKING",
    );
    expect(screen.getByText("14 / 15 LEFT")).toBeInTheDocument();

    // Holding on same unknown target does not spam duplicate API calls
    await harness.advanceMs(1800);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
  });

  it("aborts an in-flight auto-AR scan immediately when manual shutter is pressed", async () => {
    vi.useFakeTimers();

    const capturedSignals: Array<AbortSignal | undefined> = [];
    const resolvers: Array<(res: { ok: true; data: ScanResponse }) => void> = [];

    const harness = createArHarness({
      initialDetections: [
        { label: "car", score: 0.93, box: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 } },
      ],
      scanHandler: vi.fn<WainkApiClient["scanCar"]>((_token, opts) => {
        capturedSignals.push(opts.signal);
        return new Promise((resolve) => {
          resolvers.push(resolve);
        });
      }),
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    // Auto-AR scan #1 starts after 0.9s lock
    await harness.advanceMs(1080);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(capturedSignals[0]?.aborted).toBe(false);

    // User taps manual shutter while auto-AR scan is still in flight
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: /scan mobil/i }));
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(capturedSignals[0]?.aborted).toBe(true);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(2);
    expect(capturedSignals[1]?.aborted).toBe(false);

    // Resolving manual scan displays result cleanly
    await act(async () => {
      resolvers[1]?.({ ok: true, data: BRIO_SCAN });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "BRIO RS",
    );
  });
});
