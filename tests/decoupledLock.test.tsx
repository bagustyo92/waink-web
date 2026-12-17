import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { withRequestTimeout } from "../src/adapters/requestTimeout";
import { AR_DETECTION_INTERVAL_MS } from "../src/ar/carDetector";
import { computeFrameSharpness } from "../src/capture/imageProcessor";
import { LockFrameBuffer } from "../src/capture/lockFrameBuffer";
import { HOLD_LOCK_DURATION_MS } from "../src/components/CameraShell";
import { createLocalStorageHistoryStore } from "../src/history/scanHistoryStore";
import type {
  ApiResult,
  CarProfile,
  ImageProcessor,
  RawCarDetection,
  ScanIdentifiedResponse,
  ScanResponse,
  WainkApiClient,
} from "../src/types";

const START_MS = Date.parse("2026-12-17T03:00:00Z");
const QUOTA = {
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-18T00:00:00+07:00",
};

const CX60: CarProfile = {
  slug: "mazda-cx-60-gen-1-2023-2024",
  identity: {
    make: "Mazda",
    model: "CX-60",
    generation: "Gen 1",
    yearRange: "2023-2024",
    bodyType: "SUV",
    vehicleType: "car",
    confidence: 0.94,
  },
  pricingIdr: {
    usedMin: 750_000_000,
    usedMax: 880_000_000,
    variants: [],
    launchNewRange: "1.18M",
    stillSoldNew: true,
    currentNewOtr: "~1.18M",
  },
  specs: {
    engine: "3.3L Turbo Hybrid",
    transmission: "AT 8-Speed",
    seats: 5,
    fuelEconomy: "~12 km/L",
  },
  features: { safety: [], comfort: [], infotainment: [] },
  pros: [],
  cons: [],
  quickLinks: {
    fbMarketplace: "https://example.com/fb",
    olx: "https://example.com/olx",
    oto: "https://www.oto.com/mobil-baru/mazda/cx-60",
  },
  updatedAt: new Date(START_MS - 60_000).toISOString(),
};

const IDENTIFIED: ScanIdentifiedResponse = {
  status: "IDENTIFIED",
  slug: CX60.slug,
  identity: CX60.identity,
  ...QUOTA,
};

const FOUND: ScanResponse = {
  ...CX60,
  status: "FOUND",
  source: "fresh",
  ...QUOTA,
};

const CAR_IN_FRAME: RawCarDetection[] = [
  { label: "car", score: 0.93, box: { x: 0.35, y: 0.35, width: 0.3, height: 0.3 } },
];

interface PendingEnrich {
  resolve: (value: ApiResult<ScanResponse>) => void;
  signal: AbortSignal | undefined;
}

async function setup(options?: {
  detections?: RawCarDetection[];
  imageProcessor?: Partial<ImageProcessor>;
  seedHistory?: CarProfile;
}) {
  vi.useFakeTimers();
  let nowMs = START_MS;
  let detections = options?.detections ?? CAR_IN_FRAME;
  const enrichCalls: PendingEnrich[] = [];

  const identifyCar = vi.fn<NonNullable<WainkApiClient["identifyCar"]>>(
    async () => ({ ok: true, data: IDENTIFIED }),
  );
  const enrichCar = vi.fn<NonNullable<WainkApiClient["enrichCar"]>>(
    (_token, { signal }) =>
      new Promise((resolve) => {
        enrichCalls.push({ resolve, signal });
      }),
  );
  const historyStore = createLocalStorageHistoryStore();
  if (options?.seedHistory) {
    historyStore.save(options.seedHistory);
  }

  render(
    <App
      authClient={{
        initialize: vi.fn(),
        promptSignIn: vi.fn(),
        renderFallbackButton: vi.fn(() => true),
        requestSilentRefresh: vi.fn(),
        signOut: vi.fn(),
        dispose: vi.fn(),
      }}
      apiClient={{
        verifySession: vi.fn(),
        restoreSession: vi.fn(async () => ({
          ok: true as const,
          data: { authenticated: true as const, ...QUOTA },
        })),
        scanCar: vi.fn(),
        identifyCar,
        enrichCar,
      }}
      cameraClient={{ start: vi.fn(async () => ({ stop: vi.fn() })) }}
      imageProcessor={{
        captureFromVideo: vi.fn(async () => new Blob(["full"])),
        captureCropFromVideo: vi.fn(async () => new Blob(["crop"])),
        processFile: vi.fn(async () => new Blob(["file"])),
        ...options?.imageProcessor,
      }}
      carDetector={{
        init: vi.fn(async () => undefined),
        detect: vi.fn(() => detections),
        dispose: vi.fn(),
      }}
      historyStore={historyStore}
      clock={() => nowMs}
    />,
  );

  const advance = async (ms: number) => {
    for (let left = ms; left > 0; left -= AR_DETECTION_INTERVAL_MS) {
      const step = Math.min(left, AR_DETECTION_INTERVAL_MS);
      nowMs += step;
      await act(async () => {
        await vi.advanceTimersByTimeAsync(step);
      });
    }
  };

  await advance(300);

  return {
    identifyCar,
    enrichCar,
    enrichCalls,
    advance,
    lowerPhone: async () => {
      detections = [];
      await advance(500);
    },
    pressLock: async () => {
      await act(async () => {
        fireEvent.pointerDown(screen.getByTestId("hold-lock-button"));
      });
    },
    releaseLock: async () => {
      await act(async () => {
        fireEvent.pointerUp(screen.getByTestId("hold-lock-button"));
      });
    },
    settleEnrich: async (value: ApiResult<ScanResponse>) => {
      await act(async () => {
        enrichCalls[enrichCalls.length - 1]!.resolve(value);
        await vi.advanceTimersByTimeAsync(0);
      });
    },
  };
}

beforeEach(() => {
  localStorage.clear();
});

afterEach(() => {
  vi.useRealTimers();
});

describe("Decoupled Hold-to-Lock", () => {
  it("locks at 750 ms, confirms it is safe to let go, and survives releasing the button", async () => {
    expect(HOLD_LOCK_DURATION_MS).toBe(750);
    const t = await setup();

    await t.pressLock();
    await t.advance(700);
    expect(t.identifyCar).not.toHaveBeenCalled();
    await t.advance(60);
    expect(t.identifyCar).toHaveBeenCalledTimes(1);

    const core = screen.getByTestId("lock-button-core");
    expect(core).toHaveAttribute("data-lock-state", "locked");
    await t.releaseLock();
    await t.advance(500);
    expect(core).toHaveAttribute("data-lock-state", "scanning");
    expect(t.enrichCalls[0]!.signal?.aborted).toBe(false);
  });

  it("shows the release hint while Stage 1 is still running", async () => {
    const t = await setup();
    t.identifyCar.mockImplementation(() => new Promise(() => undefined));
    await t.pressLock();
    await t.advance(760);
    const status = screen.getByTestId("ar-status-line");
    expect(status).toHaveTextContent("TERKUNCI · BOLEH LEPAS & TURUNKAN HP");
    await t.advance(1500);
    expect(status).toHaveTextContent("MENGANALISIS KENDARAAN...");
  });

  it("keeps Stage 2 and the finished card alive after the phone is lowered, with a clean reticle", async () => {
    const t = await setup();
    await t.pressLock();
    await t.advance(760);
    await t.lowerPhone();

    expect(t.enrichCalls[0]!.signal?.aborted).toBe(false);
    expect(screen.getByTestId("waink-summary-card")).toHaveAttribute(
      "data-progressive-stage",
      "enriching",
    );
    expect(screen.getByTestId("ar-standby-reticle")).toBeInTheDocument();
    expect(screen.queryByTestId("ar-envelop-overlay")).not.toBeInTheDocument();
    expect(screen.queryByTestId("scanning-indicator")).not.toBeInTheDocument();

    await t.settleEnrich({ ok: true, data: FOUND });
    await t.advance(1000);
    expect(screen.getByTestId("waink-summary-card")).toHaveAttribute(
      "data-progressive-stage",
      "found",
    );
    expect(screen.queryByTestId("ar-envelop-overlay")).not.toBeInTheDocument();
  });

  it("aborts Stage 2 and clears the preview when the card is dismissed", async () => {
    const t = await setup();
    await t.pressLock();
    await t.advance(760);
    await act(async () => {
      fireEvent.click(screen.getByTestId("waink-card-close"));
    });
    expect(t.enrichCalls[0]!.signal?.aborted).toBe(true);
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();

    await t.settleEnrich({ ok: true, data: FOUND });
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
  });

  it("keeps the identified vehicle on Stage 2 failure and retries only Stage 2", async () => {
    const t = await setup();
    await t.pressLock();
    await t.advance(760);
    await t.lowerPhone();
    await t.settleEnrich({
      ok: false,
      error: { code: "SERVER_ERROR", status: 502, message: "AI sibuk." },
    });

    const card = screen.getByTestId("waink-summary-card");
    expect(card).toHaveAttribute("data-progressive-stage", "enrich-error");
    expect(card).toHaveTextContent("CX-60");
    expect(card).toHaveTextContent("AI sibuk.");

    await act(async () => {
      fireEvent.click(screen.getByTestId("waink-retry-enrich"));
    });
    expect(card).toHaveAttribute("data-progressive-stage", "enriching");
    await t.settleEnrich({ ok: true, data: FOUND });

    expect(screen.getByTestId("waink-summary-card")).toHaveAttribute(
      "data-progressive-stage",
      "found",
    );
    expect(t.identifyCar).toHaveBeenCalledTimes(1);
    expect(t.enrichCar).toHaveBeenCalledTimes(2);
  });

  it("offers no retry when the daily quota is what stopped Stage 2", async () => {
    const t = await setup();
    await t.pressLock();
    await t.advance(760);
    await t.settleEnrich({
      ok: false,
      error: { code: "RATE_LIMIT_EXCEEDED", status: 429, message: "habis" },
    });
    expect(screen.getByTestId("waink-enrich-error")).toBeInTheDocument();
    expect(screen.queryByTestId("waink-retry-enrich")).not.toBeInTheDocument();
  });

  it("turns a hanging Stage 2 into a retryable error after 18 seconds", async () => {
    const t = await setup();
    await t.pressLock();
    await t.advance(760);
    await t.advance(18_100);
    expect(t.enrichCalls[0]!.signal?.aborted).toBe(true);
    expect(screen.getByTestId("waink-retry-enrich")).toBeInTheDocument();
  });

  it("skips Stage 2 for a vehicle with fresh local data", async () => {
    const fresh = await setup({ seedHistory: CX60 });
    await fresh.pressLock();
    await fresh.advance(760);
    expect(fresh.enrichCar).not.toHaveBeenCalled();
    expect(screen.getByTestId("waink-summary-card")).toHaveAttribute(
      "data-progressive-stage",
      "found",
    );
  });

  it("refetches prices when the local data is older than 24 hours, even if viewed recently", async () => {
    const stale = await setup({
      seedHistory: {
        ...CX60,
        updatedAt: new Date(START_MS - 25 * 60 * 60 * 1000).toISOString(),
      },
    });
    await stale.pressLock();
    await stale.advance(760);
    expect(stale.enrichCar).toHaveBeenCalledTimes(1);
  });

  it("uploads the sharpest frame sampled during the hold and frees the others", async () => {
    const sharpness = [5, 40, 12];
    const canvases: HTMLCanvasElement[] = [];
    const captured: HTMLCanvasElement[] = [];
    const t = await setup({
      imageProcessor: {
        grabFrame: vi.fn(() => {
          const canvas = document.createElement("canvas");
          canvas.width = 100;
          canvas.height = 100;
          canvases.push(canvas);
          return { canvas, sharpness: sharpness[canvases.length - 1] ?? 0 };
        }),
        captureFromCanvas: vi.fn(async (canvas: HTMLCanvasElement) => {
          captured.push(canvas);
          return new Blob(["best"]);
        }),
      },
    });
    await t.pressLock();
    await t.advance(760);

    expect(canvases).toHaveLength(3);
    expect(new Set(captured)).toEqual(new Set([canvases[1]]));
    expect(canvases.every((canvas) => canvas.width === 0)).toBe(true);
    expect(t.identifyCar).toHaveBeenCalledTimes(1);
  });

  it("drops sampled frames when the hold is released early", async () => {
    const canvas = document.createElement("canvas");
    const t = await setup({
      imageProcessor: {
        grabFrame: vi.fn(() => {
          canvas.width = 100;
          return { canvas, sharpness: 1 };
        }),
      },
    });
    await t.pressLock();
    await t.advance(400);
    expect(canvas.width).toBe(100);
    await t.releaseLock();
    expect(canvas.width).toBe(0);
    expect(t.identifyCar).not.toHaveBeenCalled();
  });
});

describe("Lock capture helpers", () => {
  it("never returns a frame that belongs to another vehicle", () => {
    const buffer = new LockFrameBuffer();
    const makeFrame = (targetId: string, sharpness: number) => {
      const canvas = document.createElement("canvas");
      canvas.width = 10;
      return { canvas, sharpness, targetId, box: null };
    };
    const first = makeFrame("car-1", 99);
    const second = makeFrame("car-2", 1);
    buffer.offer(first);
    buffer.offer(second);
    expect(first.canvas.width).toBe(0);
    expect(buffer.take("car-1")).toBeNull();
    expect(second.canvas.width).toBe(0);
  });

  it("keeps the vehicle frame when the detector loses the vehicle during the hold", () => {
    const buffer = new LockFrameBuffer();
    const withCar = {
      canvas: document.createElement("canvas"),
      sharpness: 10,
      targetId: "car-1",
      box: { x: 0.1, y: 0.1, width: 0.5, height: 0.5 },
    };
    buffer.offer(withCar);
    buffer.offer({
      canvas: document.createElement("canvas"),
      sharpness: 50,
      targetId: null,
      box: null,
    });
    expect(buffer.take(null)).toBe(withCar);
  });

  it("scores a crisp edge pattern above a smooth gradient", () => {
    const paint = (value: (x: number) => number) => {
      const data = new Uint8ClampedArray(16 * 16 * 4);
      for (let i = 0; i < 16 * 16; i += 1) {
        data.fill(value(i % 16), i * 4, i * 4 + 3);
      }
      return data;
    };
    const crisp = computeFrameSharpness(paint((x) => (x % 2) * 255), 16, 16);
    const smooth = computeFrameSharpness(paint((x) => x * 16), 16, 16);
    expect(crisp).toBeGreaterThan(smooth);
  });

  it("forwards a parent abort to the request", async () => {
    const parent = new AbortController();
    let seen: AbortSignal | undefined;
    const pending = withRequestTimeout(parent.signal, 5_000, (signal) => {
      seen = signal;
      return new Promise<ApiResult<null>>((resolve) => {
        signal.addEventListener("abort", () => resolve({ ok: true, data: null }));
      });
    });
    parent.abort();
    await pending;
    expect(seen?.aborted).toBe(true);
  });
});
