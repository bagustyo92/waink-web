import { describe, expect, it } from "vitest";
import {
  ArTrackerEngine,
  MAX_TRACKED_CARS,
  STABILITY_LOCK_MS,
} from "../src/ar/arTrackerEngine";
import {
  computeDHashFromRgba,
  hammingDistanceHex,
  SessionScanCache,
} from "../src/ar/perceptualHash";
import { projectNormalizedBoxToContainer } from "../src/ar/videoProjection";
import {
  computePaddedCropRect,
  createBrowserImageProcessor,
  type CanvasSurface,
} from "../src/capture/imageProcessor";
import type { RawCarDetection, ScanFoundResponse } from "../src/types";

function makeFoundScan(slug: string, model: string): ScanFoundResponse {
  return {
    status: "FOUND",
    source: "fresh",
    slug,
    identity: {
      make: "Mitsubishi",
      model,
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
}

function makeHorizontalGradientRgba(
  width: number,
  height: number,
  invert = false,
): Uint8ClampedArray {
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const idx = (y * width + x) * 4;
      const value = invert
        ? Math.round(((width - 1 - x) / Math.max(1, width - 1)) * 255)
        : Math.round((x / Math.max(1, width - 1)) * 255);
      data[idx] = value;
      data[idx + 1] = value;
      data[idx + 2] = value;
      data[idx + 3] = 255;
    }
  }
  return data;
}

describe("Perceptual hash & SessionScanCache seam", () => {
  it("computes deterministic 64-bit dHash with 0 Hamming distance for identical patterns and large distance for inverted patterns", () => {
    const leftToRight = makeHorizontalGradientRgba(9, 8, false);
    const rightToLeft = makeHorizontalGradientRgba(9, 8, true);

    const hashA = computeDHashFromRgba(leftToRight, 9, 8);
    const hashB = computeDHashFromRgba(leftToRight, 9, 8);
    const hashInverted = computeDHashFromRgba(rightToLeft, 9, 8);

    expect(hashA).toHaveLength(16);
    expect(hashA).toBe(hashB);
    expect(hammingDistanceHex(hashA, hashB)).toBe(0);
    expect(hammingDistanceHex(hashA, hashInverted)).toBe(64);
  });

  it("matches near-identical hashes within Hamming threshold and misses distant hashes in SessionScanCache", () => {
    const cache = new SessionScanCache(8);
    const xpander = makeFoundScan(
      "mitsubishi-xpander-cross-gen1-2019-2022",
      "Xpander Cross",
    );

    cache.set("ffffffffffffffff", xpander);

    // 4 bits different (0xf -> 0x0 on one nibble) => within threshold 8
    expect(cache.findMatch("fffffffffffffff0")).toEqual(xpander);
    // 16 bits different => exceeds threshold 8
    expect(cache.findMatch("ffffffffffff0000")).toBeNull();
  });
});

describe("ArTrackerEngine seam", () => {
  it("filters non-vehicle detections, caps tracked cars at 4, and picks the car closest to center (0.5, 0.5) as active", () => {
    const engine = new ArTrackerEngine();
    const detections: RawCarDetection[] = [
      { label: "person", score: 0.99, box: { x: 0.45, y: 0.45, width: 0.1, height: 0.1 } },
      { label: "car", score: 0.85, box: { x: 0.02, y: 0.1, width: 0.16, height: 0.16 } },
      { label: "car", score: 0.82, box: { x: 0.42, y: 0.42, width: 0.18, height: 0.18 } }, // center (0.51, 0.51)
      { label: "truck", score: 0.78, box: { x: 0.76, y: 0.15, width: 0.18, height: 0.18 } },
      { label: "car", score: 0.75, box: { x: 0.1, y: 0.72, width: 0.18, height: 0.18 } },
      { label: "car", score: 0.70, box: { x: 0.8, y: 0.8, width: 0.16, height: 0.16 } }, // 5th vehicle -> dropped
    ];

    const update = engine.processFrame(detections, 1000);

    expect(MAX_TRACKED_CARS).toBe(4);
    expect(update.snapshot.phase).toBe("TRACKING");
    expect(update.snapshot.cars).toHaveLength(4);
    expect(update.scanRequest).toBeNull();
    expect(update.shouldAbortScan).toBe(false);

    const activeCars = update.snapshot.cars.filter((c) => c.isActive);
    expect(activeCars).toHaveLength(1);
    expect(activeCars[0]?.box.x).toBeCloseTo(0.42, 2);
  });

  it("triggers a scan only after 0.9s continuous stability and resets timer on jitter/movement", () => {
    const engine = new ArTrackerEngine();
    const steadyBox = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 };

    expect(STABILITY_LOCK_MS).toBe(900);

    // t=1000: acquire
    let update = engine.processFrame(
      [{ label: "car", score: 0.9, box: steadyBox }],
      1000,
    );
    expect(update.snapshot.phase).toBe("TRACKING");
    expect(update.scanRequest).toBeNull();

    // t=1700 (700ms steady): still tracking, not yet locked
    update = engine.processFrame(
      [{ label: "car", score: 0.9, box: { x: 0.36, y: 0.35, width: 0.3, height: 0.3 } }],
      1700,
    );
    expect(update.snapshot.phase).toBe("TRACKING");
    expect(update.scanRequest).toBeNull();

    // t=1800: sudden jitter/shift resets stability timer
    const shiftedBox = { x: 0.55, y: 0.35, width: 0.3, height: 0.3 };
    update = engine.processFrame(
      [{ label: "car", score: 0.9, box: shiftedBox }],
      1800,
    );
    expect(update.snapshot.phase).toBe("TRACKING");
    expect(update.scanRequest).toBeNull();

    // t=2600 (800ms since reset): still not locked
    update = engine.processFrame(
      [{ label: "car", score: 0.9, box: shiftedBox }],
      2600,
    );
    expect(update.snapshot.phase).toBe("TRACKING");
    expect(update.scanRequest).toBeNull();

    // t=2700 (900ms since reset): locks and emits 1 scan request
    update = engine.processFrame(
      [{ label: "car", score: 0.9, box: shiftedBox }],
      2700,
      () => "1122334455667788",
    );
    expect(update.snapshot.phase).toBe("SCANNING");
    expect(update.scanRequest).not.toBeNull();
    expect(update.scanRequest?.hash).toBe("1122334455667788");
  });

  it("reuses session perceptual-hash cache with 0 duplicate scan requests when staying aimed or panning away and back", () => {
    const engine = new ArTrackerEngine();
    const carBox = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 };
    const found = makeFoundScan("honda-brio-gen2-2018-2024", "Brio");

    // Lock and scan first time
    engine.processFrame([{ label: "car", score: 0.9, box: carBox }], 1000);
    const firstLock = engine.processFrame(
      [{ label: "car", score: 0.9, box: carBox }],
      1950,
      () => "aabbccddeeff0011",
    );
    expect(firstLock.scanRequest).not.toBeNull();

    // Complete scan -> RESULT_LOCKED
    const completed = engine.onScanResult(
      firstLock.scanRequest!.targetId,
      found,
      firstLock.scanRequest!.hash,
    );
    expect(completed.snapshot.phase).toBe("RESULT_LOCKED");
    expect(completed.snapshot.activeResult?.slug).toBe(found.slug);

    // Staying aimed at same car -> 0 new scan requests
    const stayAimed = engine.processFrame(
      [{ label: "car", score: 0.9, box: carBox }],
      3200,
      () => "aabbccddeeff0011",
    );
    expect(stayAimed.snapshot.phase).toBe("RESULT_LOCKED");
    expect(stayAimed.scanRequest).toBeNull();

    // Pan completely away -> IDLE
    const panAway = engine.processFrame([], 3500);
    expect(panAway.snapshot.phase).toBe("IDLE");
    expect(panAway.snapshot.activeResult).toBeNull();

    // Pan back to same car with near-identical perceptual hash (1 bit diff: 1 -> 0)
    engine.processFrame([{ label: "car", score: 0.9, box: carBox }], 4000);
    const panBackLock = engine.processFrame(
      [{ label: "car", score: 0.9, box: carBox }],
      4950,
      () => "aabbccddeeff0010",
    );
    expect(panBackLock.scanRequest).toBeNull();
    expect(panBackLock.cacheHit).toEqual(found);
    expect(panBackLock.snapshot.phase).toBe("RESULT_LOCKED");
    expect(panBackLock.snapshot.activeResult).toEqual(found);
  });

  it("switches active target on secondary car tap and signals abort for concurrency = 1", () => {
    const engine = new ArTrackerEngine();
    const detections: RawCarDetection[] = [
      { label: "car", score: 0.9, box: { x: 0.4, y: 0.4, width: 0.2, height: 0.2 } }, // center
      { label: "car", score: 0.88, box: { x: 0.05, y: 0.4, width: 0.2, height: 0.2 } }, // left
    ];

    const initial = engine.processFrame(detections, 1000);
    const secondary = initial.snapshot.cars.find((c) => !c.isActive);
    expect(secondary).toBeDefined();

    // Lock center car and begin scanning
    const locked = engine.processFrame(detections, 1950, () => "0000000000000001");
    expect(locked.snapshot.phase).toBe("SCANNING");
    const firstTargetId = locked.snapshot.activeCarId;

    // Tap secondary car while first scan is in flight
    const tapped = engine.selectCar(
      secondary!.id,
      2100,
      () => "ffffffffffffffff",
    );
    expect(tapped.shouldAbortScan).toBe(true);
    expect(tapped.snapshot.activeCarId).toBe(secondary!.id);
    expect(tapped.snapshot.activeCarId).not.toBe(firstTargetId);
    expect(tapped.snapshot.phase).toBe("SCANNING");
    expect(tapped.scanRequest?.targetId).toBe(secondary!.id);

    // Subsequent frame keeps pinned secondary car active even though center car is still present
    const nextFrame = engine.processFrame(detections, 2200);
    expect(nextFrame.snapshot.activeCarId).toBe(secondary!.id);
  });

  it("freezes detection cleanly when paused and aborts any in-flight scan", () => {
    const engine = new ArTrackerEngine();
    const carBox = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 };

    engine.processFrame([{ label: "car", score: 0.9, box: carBox }], 1000);
    const scanning = engine.processFrame(
      [{ label: "car", score: 0.9, box: carBox }],
      1950,
      () => "1234567890abcdef",
    );
    expect(scanning.snapshot.phase).toBe("SCANNING");

    const paused = engine.setPaused(true);
    expect(paused.snapshot.paused).toBe(true);
    expect(paused.shouldAbortScan).toBe(true);

    // Frames arriving while paused do not mutate state or trigger scans
    const ignored = engine.processFrame(
      [{ label: "car", score: 0.9, box: { x: 0.1, y: 0.1, width: 0.2, height: 0.2 } }],
      3000,
    );
    expect(ignored.snapshot.paused).toBe(true);
    expect(ignored.scanRequest).toBeNull();
    expect(ignored.snapshot.cars).toHaveLength(1);
    expect(ignored.snapshot.cars[0]?.box.x).toBeCloseTo(0.35, 2);
  });

  it("resets reticle to standby on UNKNOWN without re-spamming the same unchanged car", () => {
    const engine = new ArTrackerEngine();
    const carBox = { x: 0.35, y: 0.35, width: 0.3, height: 0.3 };

    engine.processFrame([{ label: "car", score: 0.9, box: carBox }], 1000);
    const scanning = engine.processFrame(
      [{ label: "car", score: 0.9, box: carBox }],
      1950,
      () => "0011223344556677",
    );
    expect(scanning.scanRequest).not.toBeNull();

    const afterUnknown = engine.onScanResult(
      scanning.scanRequest!.targetId,
      {
        status: "UNKNOWN",
        reason: "low_confidence",
        confidence: 0.3,
        quotaRemaining: 14,
        dailyLimit: 15,
        resetAt: "2026-12-17T00:00:00+07:00",
      },
      scanning.scanRequest!.hash,
    );
    expect(afterUnknown.snapshot.phase).toBe("TRACKING");
    expect(afterUnknown.snapshot.activeResult).toBeNull();

    // Holding steady on the exact same UNKNOWN object for another 2 seconds does not re-fire API calls
    const later = engine.processFrame(
      [{ label: "car", score: 0.9, box: carBox }],
      4000,
      () => "0011223344556677",
    );
    expect(later.scanRequest).toBeNull();
    expect(later.snapshot.phase).toBe("TRACKING");
  });
});

describe("Crop capture & object-cover video projection seam", () => {
  it("clamps padded crop rectangle to source video bounds and compresses cropped car region", async () => {
    const cropCalls: Array<{
      sx: number;
      sy: number;
      sw: number;
      sh: number;
      tw: number;
      th: number;
    }> = [];

    const createCanvas = (width: number, height: number): CanvasSurface => ({
      width,
      height,
      drawSource() {},
      drawCropSource(_src, sx, sy, sw, sh, tw, th) {
        cropCalls.push({ sx, sy, sw, sh, tw, th });
      },
      toJpegBlob() {
        return Promise.resolve(
          new Blob([new Uint8Array(120_000)], { type: "image/jpeg" }),
        );
      },
    });

    const processor = createBrowserImageProcessor({ createCanvas });
    const fakeVideo = {
      videoWidth: 1920,
      videoHeight: 1080,
    } as HTMLVideoElement;

    const clampedRect = computePaddedCropRect(
      { x: 0.0, y: 0.0, width: 0.5, height: 0.5 },
      1920,
      1080,
      0.08,
    );
    expect(clampedRect.sx).toBe(0);
    expect(clampedRect.sy).toBe(0);
    expect(clampedRect.sx + clampedRect.sw).toBeLessThanOrEqual(1920);
    expect(clampedRect.sy + clampedRect.sh).toBeLessThanOrEqual(1080);

    const blob = await processor.captureCropFromVideo!(fakeVideo, {
      x: 0.25,
      y: 0.25,
      width: 0.5,
      height: 0.5,
    });

    expect(blob.type).toBe("image/jpeg");
    expect(cropCalls).toHaveLength(1);
    expect(cropCalls[0]!.tw).toBeLessThanOrEqual(1024);
    expect(cropCalls[0]!.th).toBeLessThanOrEqual(1024);
  });

  it("projects normalized video boxes accurately under portrait object-cover horizontal crop", () => {
    // Landscape 1600x900 video inside portrait 360x720 container:
    // scale = max(360/1600, 720/900) = 0.8 -> rendered = 1280x720, offsetX = (360-1280)/2 = -460
    const centerProjected = projectNormalizedBoxToContainer(
      { x: 0.4, y: 0.25, width: 0.2, height: 0.5 },
      1600,
      900,
      360,
      720,
    );
    expect(centerProjected).not.toBeNull();
    // rawLeft = -460 + 0.4 * 1280 = 52px -> 52/360 = 14.44%
    expect(centerProjected!.leftPct).toBeCloseTo((52 / 360) * 100, 1);
    expect(centerProjected!.topPct).toBeCloseTo(25, 1);
    expect(centerProjected!.heightPct).toBeCloseTo(50, 1);

    // Box completely cropped off-screen to the far left returns null
    const offscreen = projectNormalizedBoxToContainer(
      { x: 0.0, y: 0.2, width: 0.1, height: 0.2 },
      1600,
      900,
      360,
      720,
    );
    expect(offscreen).toBeNull();
  });
});
