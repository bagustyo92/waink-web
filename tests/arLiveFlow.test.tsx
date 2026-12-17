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
import { holdLockToScan } from "./helpers";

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
    vehicleType: "car",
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
    oto: "https://www.oto.com/mobil-baru/mitsubishi/xpander-cross",
  },
  updatedAt: "2026-12-16T01:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-17T00:00:00+07:00",
};

const NMAX_SCAN: ScanFoundResponse = {
  ...XPANDER_SCAN,
  slug: "yamaha-nmax-gen2-2020-2026",
  identity: {
    make: "Yamaha",
    model: "NMAX",
    generation: "Gen 2",
    yearRange: "2020-2026",
    bodyType: "Maxi Matic",
    vehicleType: "motorcycle",
    confidence: 0.94,
  },
  pricingIdr: {
    usedMin: 24_000_000,
    usedMax: 29_000_000,
    variants: [{ label: "ABS", min: 26_000_000, max: 29_000_000 }],
    launchNewRange: "31jt - 36jt",
    stillSoldNew: true,
    currentNewOtr: "~33jt",
  },
  specs: {
    engine: "155cc VVA",
    transmission: "CVT",
    seats: 2,
    fuelEconomy: "~42 km/L",
  },
  quickLinks: {
    fbMarketplace: "https://example.com/fb",
    olx: "https://example.com/olx",
    oto: "https://www.oto.com/motor-baru/yamaha/nmax",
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

describe("Live AR Multi-Vehicle Hold-to-Lock & GTA VI Opacity Overlay seam", () => {
  it("tracks up to 4 cars & motorcycles locally with ZERO automatic API calls even after hovering > 2 seconds", async () => {
    vi.useFakeTimers();

    const fiveVehicles: RawCarDetection[] = [
      { label: "car", score: 0.92, box: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } },
      { label: "motorcycle", score: 0.89, box: { x: 0.04, y: 0.4, width: 0.2, height: 0.2 } },
      { label: "truck", score: 0.85, box: { x: 0.74, y: 0.4, width: 0.2, height: 0.2 } },
      { label: "car", score: 0.81, box: { x: 0.4, y: 0.08, width: 0.2, height: 0.2 } },
      { label: "car", score: 0.75, box: { x: 0.02, y: 0.02, width: 0.14, height: 0.14 } },
    ];

    const harness = createArHarness({ initialDetections: fiveVehicles });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
        holdLockDurationMs={1200}
      />,
    );

    await harness.signIn();
    await harness.advanceMs(2250);

    expect(screen.getAllByTestId("ar-active-reticle")).toHaveLength(1);
    expect(screen.getAllByTestId("ar-secondary-car")).toHaveLength(3);
    expect(screen.getByText("+ MOTOR")).toBeInTheDocument();
    expect(screen.getByTestId("ar-status-line")).toHaveTextContent(
      /4 TARGETS · MOBIL FOCUS · HOLD LOCK TO SCAN/i,
    );
    // Strict no auto-scan: 0 API calls without holding Lock!
    expect(harness.apiClient.scanCar).not.toHaveBeenCalled();
  });

  it("envelops target with GTA VI translucent overlay while holding Lock, cancels if released early, and scans on full hold", async () => {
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
        holdLockDurationMs={1200}
      />,
    );

    await harness.signIn();
    await harness.advanceMs(180);

    const lockBtn = screen.getByTestId("hold-lock-button");

    // 1. Short hold (400ms < 1200ms) -> shows locking opacity overlay, then cancels cleanly on release
    await act(async () => {
      fireEvent.pointerDown(lockBtn, { pointerId: 1 });
      vi.advanceTimersByTime(400);
    });
    expect(screen.getByTestId("ar-envelop-overlay")).toHaveAttribute(
      "data-envelop-state",
      "locking",
    );
    await act(async () => {
      fireEvent.pointerUp(lockBtn, { pointerId: 1 });
    });
    expect(harness.apiClient.scanCar).not.toHaveBeenCalled();

    // 2. Full hold (1200ms) -> crops active target, fires 1 scan, transitions overlay to scanning
    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    expect(harness.imageProcessor.captureCropFromVideo).toHaveBeenCalledTimes(1);
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("ar-envelop-overlay")).toHaveAttribute(
      "data-envelop-state",
      "scanning",
    );
    expect(screen.getByTestId("scanning-indicator")).toHaveTextContent(
      /LOCKED · SCANNING/i,
    );

    // 3. Resolve scan -> compact bottom dock card appears + found tint remains on target
    await act(async () => {
      resolveScan?.({ ok: true, data: XPANDER_SCAN });
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(screen.queryByTestId("scanning-indicator")).not.toBeInTheDocument();
    expect(screen.getByTestId("ar-envelop-overlay")).toHaveAttribute(
      "data-envelop-state",
      "found",
    );
    const card = screen.getByTestId("waink-summary-card");
    expect(card).toHaveTextContent("XPANDER CROSS");
    expect(card).toHaveTextContent("~13.5 KM/L");
  });

  it("lets user tap secondary motorcycle to switch focus locally (0 API calls), then Hold-to-Lock scans the motorcycle", async () => {
    vi.useFakeTimers();

    const harness = createArHarness({
      initialDetections: [
        { label: "car", score: 0.92, box: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } },
        { label: "motorcycle", score: 0.9, box: { x: 0.04, y: 0.4, width: 0.2, height: 0.2 } },
      ],
      scanHandler: vi.fn(async () => ({ ok: true as const, data: NMAX_SCAN })),
    });

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        carDetector={harness.carDetector}
        clock={harness.clock}
        holdLockDurationMs={1200}
      />,
    );

    await harness.signIn();
    await harness.advanceMs(180);

    const secondaryMotor = screen.getByTestId("ar-secondary-car");
    const motorId = secondaryMotor.getAttribute("data-car-id");

    // Tap secondary motor switches active reticle locally with 0 API calls
    await act(async () => {
      fireEvent.click(secondaryMotor);
    });
    expect(
      screen.getByTestId("ar-active-reticle").getAttribute("data-car-id"),
    ).toBe(motorId);
    expect(harness.apiClient.scanCar).not.toHaveBeenCalled();

    // Hold Lock scans the focused motorcycle
    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    const card = screen.getByTestId("waink-summary-card");
    expect(card).toHaveTextContent("YAMAHA");
    expect(card).toHaveTextContent("NMAX");
    expect(card).toHaveTextContent("MOTOR");
    expect(card).toHaveTextContent("~42 KM/L");
  });

  it("reuses session perceptual hash cache on re-locking the same vehicle with 0 duplicate API calls", async () => {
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
        holdLockDurationMs={1200}
      />,
    );

    await harness.signIn();
    await harness.advanceMs(180);

    // First Hold-to-Lock fires 1 scan
    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );

    // Close card with ×
    await act(async () => {
      fireEvent.click(screen.getByTestId("waink-card-close"));
    });
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();

    // Hold-to-Lock same car again -> instant dHash session cache hit (0 extra API calls!)
    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });
    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );
  });

  it("degrades gracefully to center reticle Hold-to-Lock when WebGL detector fails to initialize", async () => {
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
        holdLockDurationMs={1200}
      />,
    );

    await harness.signIn();

    expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    expect(screen.getByTestId("ar-status-line")).toHaveTextContent(
      /HOLD LOCK BUTTON TO SCAN VEHICLE/i,
    );
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();

    // Hold-to-Lock still works on center reticle fallback
    await holdLockToScan({
      durationMs: 1200,
      useFakeTimers: true,
      advanceTimers: (ms) => vi.advanceTimersByTime(ms),
    });

    expect(harness.apiClient.scanCar).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("waink-summary-card")).toHaveTextContent(
      "XPANDER CROSS",
    );
  });
});
