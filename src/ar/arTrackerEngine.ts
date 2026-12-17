import type {
  ArTrackerPhase,
  ArTrackerSnapshot,
  NormalizedBox,
  RawCarDetection,
  ScanFoundResponse,
  ScanResponse,
  TrackedCar,
  VehicleType,
} from "../types";
import {
  DEFAULT_HASH_HAMMING_THRESHOLD,
  SessionScanCache,
} from "./perceptualHash";

export const MAX_TRACKED_CARS = 4;
export const STABILITY_LOCK_MS = 900;

const VEHICLE_LABELS = new Set(["car", "truck", "bus", "motorcycle"]);
const TRACK_MATCH_IOU_MIN = 0.2;
const TRACK_MATCH_CENTER_DIST_MAX = 0.2;
const STABILITY_IOU_MIN = 0.55;
const STABILITY_CENTER_DRIFT_MAX = 0.08;
const CENTER_SWITCH_HYSTERESIS = 0.08;

export interface ArScanRequest {
  targetId: string;
  box: NormalizedBox;
  hash: string | null;
}

export interface ArEngineUpdateResult {
  snapshot: ArTrackerSnapshot;
  shouldAbortScan: boolean;
  scanRequest: ArScanRequest | null;
  cacheHit: ScanFoundResponse | null;
}

export type ComputeBoxHashFn = (box: NormalizedBox) => string | null;

interface InternalTrackedCar {
  id: string;
  box: NormalizedBox;
  score: number;
  vehicleType: VehicleType;
}

function resolveVehicleType(label: string): VehicleType {
  return label.toLowerCase() === "motorcycle" ? "motorcycle" : "car";
}

function clamp01(value: number): number {
  if (!Number.isFinite(value)) {
    return 0;
  }
  return Math.min(1, Math.max(0, value));
}

function normalizeBox(box: NormalizedBox): NormalizedBox | null {
  const x1 = clamp01(box.x);
  const y1 = clamp01(box.y);
  const x2 = clamp01(box.x + box.width);
  const y2 = clamp01(box.y + box.height);
  const width = x2 - x1;
  const height = y2 - y1;
  if (width <= 0.005 || height <= 0.005) {
    return null;
  }
  return { x: x1, y: y1, width, height };
}

export function boxCenter(box: NormalizedBox): { cx: number; cy: number } {
  return {
    cx: box.x + box.width / 2,
    cy: box.y + box.height / 2,
  };
}

export function distanceToCrosshair(box: NormalizedBox): number {
  const { cx, cy } = boxCenter(box);
  return Math.hypot(cx - 0.5, cy - 0.5);
}

export function centerDistance(a: NormalizedBox, b: NormalizedBox): number {
  const ca = boxCenter(a);
  const cb = boxCenter(b);
  return Math.hypot(ca.cx - cb.cx, ca.cy - cb.cy);
}

export function computeIoU(a: NormalizedBox, b: NormalizedBox): number {
  const x1 = Math.max(a.x, b.x);
  const y1 = Math.max(a.y, b.y);
  const x2 = Math.min(a.x + a.width, b.x + b.width);
  const y2 = Math.min(a.y + a.height, b.y + b.height);
  const interW = Math.max(0, x2 - x1);
  const interH = Math.max(0, y2 - y1);
  const interArea = interW * interH;
  if (interArea <= 0) {
    return 0;
  }
  const unionArea = a.width * a.height + b.width * b.height - interArea;
  return unionArea > 0 ? interArea / unionArea : 0;
}

function isBoxStable(anchor: NormalizedBox, current: NormalizedBox): boolean {
  return (
    computeIoU(anchor, current) >= STABILITY_IOU_MIN &&
    centerDistance(anchor, current) <= STABILITY_CENTER_DRIFT_MAX
  );
}

export interface ArTrackerEngineOptions {
  stabilityLockMs?: number;
  maxTrackedCars?: number;
  hashHammingThreshold?: number;
  autoScan?: boolean;
}

export class ArTrackerEngine {
  private readonly stabilityLockMs: number;
  private readonly maxTrackedCars: number;
  private readonly sessionCache: SessionScanCache;
  private readonly autoScan: boolean;

  private phase: ArTrackerPhase = "IDLE";
  private paused = false;
  private nextTrackSeq = 1;
  private tracked: InternalTrackedCar[] = [];
  private activeCarId: string | null = null;
  private pinnedCarId: string | null = null;
  private stableSinceMs: number | null = null;
  private anchorBox: NormalizedBox | null = null;
  private stabilityProgress = 0;
  private activeResult: ScanFoundResponse | null = null;
  private suppressedTargetId: string | null = null;
  private suppressedAnchorBox: NormalizedBox | null = null;

  constructor(options?: ArTrackerEngineOptions) {
    this.stabilityLockMs = options?.stabilityLockMs ?? STABILITY_LOCK_MS;
    this.maxTrackedCars = options?.maxTrackedCars ?? MAX_TRACKED_CARS;
    this.autoScan = options?.autoScan ?? true;
    this.sessionCache = new SessionScanCache(
      options?.hashHammingThreshold ?? DEFAULT_HASH_HAMMING_THRESHOLD,
    );
  }

  getSnapshot(): ArTrackerSnapshot {
    const cars: TrackedCar[] = this.tracked.map((car) => ({
      id: car.id,
      box: car.box,
      score: car.score,
      vehicleType: car.vehicleType,
      isActive: car.id === this.activeCarId,
      stabilityProgress: car.id === this.activeCarId ? this.stabilityProgress : 0,
    }));

    return {
      phase: this.phase,
      paused: this.paused,
      cars,
      activeCarId: this.activeCarId,
      activeResult: this.activeResult,
    };
  }

  processFrame(
    rawDetections: RawCarDetection[],
    nowMs: number,
    computeHash?: ComputeBoxHashFn,
  ): ArEngineUpdateResult {
    if (this.paused) {
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    // 1. Filter to vehicle labels, sanitize boxes, sort closest to crosshair, cap at 4
    const candidates = rawDetections
      .filter((d) => VEHICLE_LABELS.has(d.label.toLowerCase()))
      .map((d) => {
        const cleanBox = normalizeBox(d.box);
        return cleanBox
          ? {
              box: cleanBox,
              score: d.score,
              vehicleType: resolveVehicleType(d.label),
            }
          : null;
      })
      .filter(
        (
          d,
        ): d is {
          box: NormalizedBox;
          score: number;
          vehicleType: VehicleType;
        } => d !== null,
      )
      .sort((a, b) => {
        const distDiff = distanceToCrosshair(a.box) - distanceToCrosshair(b.box);
        if (Math.abs(distDiff) > 0.02) {
          return distDiff;
        }
        return b.score - a.score;
      })
      .slice(0, this.maxTrackedCars);

    // 2. If zero cars in frame -> IDLE (only auto-abort in autoScan mode; explicit Hold-to-Lock keeps running)
    if (candidates.length === 0) {
      const wasScanning = this.phase === "SCANNING";
      this.tracked = [];
      this.activeCarId = null;
      this.pinnedCarId = null;
      this.stableSinceMs = null;
      this.anchorBox = null;
      this.stabilityProgress = 0;
      this.activeResult = null;
      this.suppressedTargetId = null;
      this.suppressedAnchorBox = null;
      this.phase = "IDLE";

      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: this.autoScan ? wasScanning : false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    // 3. Match incoming detections to existing tracked car IDs via greedy IoU / center proximity
    const matched = this.matchDetectionsToTracks(candidates);
    this.tracked = matched;

    // 4. Determine active target (pinned tap target > hysteresis-retained active > closest to center)
    const previousActiveId = this.activeCarId;
    const wasScanning = this.phase === "SCANNING";

    const nextActive = this.resolveActiveCar(matched);
    const activeChanged = nextActive.id !== previousActiveId;
    this.activeCarId = nextActive.id;

    if (this.pinnedCarId && !matched.some((c) => c.id === this.pinnedCarId)) {
      this.pinnedCarId = null;
    }

    if (activeChanged) {
      this.phase = "TRACKING";
      this.stableSinceMs = nowMs;
      this.anchorBox = nextActive.box;
      this.stabilityProgress = 0;
      this.activeResult = null;
      this.suppressedTargetId = null;
      this.suppressedAnchorBox = null;

      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: this.autoScan ? wasScanning : false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    // Same active target continues
    if (this.phase === "SCANNING" || this.phase === "RESULT_LOCKED") {
      this.stabilityProgress = 1;
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    // Manual Hold-to-Lock mode: track locally with 0 automatic API calls
    if (!this.autoScan) {
      this.phase = "TRACKING";
      this.stabilityProgress = 0;
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    // If this target previously returned UNKNOWN / failed, wait until it moves substantially before auto-retrying
    if (this.suppressedTargetId === nextActive.id && this.suppressedAnchorBox) {
      if (isBoxStable(this.suppressedAnchorBox, nextActive.box)) {
        this.phase = "TRACKING";
        this.stabilityProgress = 0;
        return {
          snapshot: this.getSnapshot(),
          shouldAbortScan: false,
          scanRequest: null,
          cacheHit: null,
        };
      }
      // Target moved noticeably — allow a fresh stability window
      this.suppressedTargetId = null;
      this.suppressedAnchorBox = null;
      this.stableSinceMs = nowMs;
      this.anchorBox = nextActive.box;
      this.stabilityProgress = 0;
    }

    // 5. Evaluate stability window (0.9s)
    if (this.anchorBox === null || this.stableSinceMs === null) {
      this.anchorBox = nextActive.box;
      this.stableSinceMs = nowMs;
      this.stabilityProgress = 0;
      this.phase = "TRACKING";
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    if (!isBoxStable(this.anchorBox, nextActive.box)) {
      // Reset stability timer on jitter or camera pan
      this.anchorBox = nextActive.box;
      this.stableSinceMs = nowMs;
      this.stabilityProgress = 0;
      this.phase = "TRACKING";
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    const elapsedMs = Math.max(0, nowMs - this.stableSinceMs);
    this.stabilityProgress = Math.min(1, elapsedMs / this.stabilityLockMs);

    if (elapsedMs < this.stabilityLockMs) {
      this.phase = "TRACKING";
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    // Target reached 0.9s continuous stability -> LOCKED -> Cache check -> SCANNING or RESULT_LOCKED
    return this.lockAndResolveActive(nextActive, computeHash, false);
  }

  /**
   * Explicitly switches active focus to a tapped secondary car (concurrency = 1).
   * Aborts any in-flight scan and immediately resolves cache or emits a scan request.
   */
  selectCar(
    carId: string,
    nowMs: number,
    computeHash?: ComputeBoxHashFn,
  ): ArEngineUpdateResult {
    const target = this.tracked.find((c) => c.id === carId);
    if (!target) {
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    const wasScanning = this.phase === "SCANNING";
    const switchingCar = this.activeCarId !== target.id;
    const shouldAbortScan = wasScanning && switchingCar;

    this.activeCarId = target.id;
    this.pinnedCarId = target.id;
    this.anchorBox = target.box;
    this.stableSinceMs = nowMs;
    this.stabilityProgress = 1;
    this.suppressedTargetId = null;
    this.suppressedAnchorBox = null;

    if (switchingCar) {
      this.activeResult = null;
    }

    if (this.paused || !this.autoScan) {
      this.phase = "TRACKING";
      this.stabilityProgress = 0;
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan,
        scanRequest: null,
        cacheHit: null,
      };
    }

    return this.lockAndResolveActive(target, computeHash, shouldAbortScan);
  }

  /**
   * Explicitly locks the currently focused target after user completes Hold-to-Lock.
   * Returns an instant perceptual-hash cache hit or emits a scanRequest.
   */
  lockActiveTarget(
    nowMs: number,
    computeHash?: ComputeBoxHashFn,
  ): ArEngineUpdateResult {
    const target = this.activeCarId
      ? this.tracked.find((c) => c.id === this.activeCarId) ?? null
      : null;

    if (!target) {
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    const wasScanning = this.phase === "SCANNING";
    this.pinnedCarId = target.id;
    this.anchorBox = target.box;
    this.stableSinceMs = nowMs;
    this.suppressedTargetId = null;
    this.suppressedAnchorBox = null;

    return this.lockAndResolveActive(target, computeHash, wasScanning);
  }

  /**
   * Dismisses the active result card cleanly and returns the tracker to live tracking/idle.
   */
  dismissResult(): ArEngineUpdateResult {
    const wasScanning = this.phase === "SCANNING";
    this.activeResult = null;
    this.pinnedCarId = null;
    this.stabilityProgress = 0;
    this.stableSinceMs = null;
    this.phase = this.tracked.length > 0 ? "TRACKING" : "IDLE";
    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan: wasScanning,
      scanRequest: null,
      cacheHit: null,
    };
  }

  onScanResult(
    targetId: string,
    result: ScanResponse,
    hash: string | null,
  ): ArEngineUpdateResult {
    // Always populate session dHash cache on FOUND even if user lowered the phone during enrichment
    if (result.status === "FOUND" && hash) {
      this.sessionCache.set(hash, result);
    }

    if (this.phase !== "SCANNING" || this.activeCarId !== targetId) {
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    if (result.status === "FOUND") {
      this.activeResult = result;
      this.phase = "RESULT_LOCKED";
      this.stabilityProgress = 1;
    } else {
      // UNKNOWN: gracefully reset reticle to standby, release pin, and suppress re-spam on unchanged box
      this.resetActiveTargetToStandby(targetId);
    }

    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan: false,
      scanRequest: null,
      cacheHit: null,
    };
  }

  onScanError(targetId: string): ArEngineUpdateResult {
    if (this.phase !== "SCANNING" || this.activeCarId !== targetId) {
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    this.resetActiveTargetToStandby(targetId);

    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan: false,
      scanRequest: null,
      cacheHit: null,
    };
  }

  private resetActiveTargetToStandby(targetId: string): void {
    const activeCar = this.tracked.find((c) => c.id === targetId) ?? null;
    this.activeResult = null;
    this.pinnedCarId = null;
    this.phase = activeCar ? "TRACKING" : "IDLE";
    this.stabilityProgress = 0;
    this.stableSinceMs = null;
    this.suppressedTargetId = activeCar ? targetId : null;
    this.suppressedAnchorBox = activeCar ? activeCar.box : null;
  }

  setPaused(paused: boolean): ArEngineUpdateResult {
    if (this.paused === paused) {
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan: false,
        scanRequest: null,
        cacheHit: null,
      };
    }

    this.paused = paused;
    let shouldAbortScan = false;

    if (paused && this.phase === "SCANNING") {
      shouldAbortScan = true;
      this.phase = this.tracked.length > 0 ? "TRACKING" : "IDLE";
      this.stabilityProgress = 0;
      this.stableSinceMs = null;
    } else if (!paused && this.phase === "TRACKING") {
      // Fresh stability timer when resuming
      this.stableSinceMs = null;
      this.stabilityProgress = 0;
    }

    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan,
      scanRequest: null,
      cacheHit: null,
    };
  }

  onManualOverride(): ArEngineUpdateResult {
    const wasScanning = this.phase === "SCANNING";
    if (wasScanning) {
      this.phase = this.tracked.length > 0 ? "TRACKING" : "IDLE";
    }
    // Always reset stability progress so auto-lock does not fire over a manual capture
    this.stabilityProgress = 0;
    this.stableSinceMs = null;
    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan: wasScanning,
      scanRequest: null,
      cacheHit: null,
    };
  }

  /**
   * Clears active live tracks when leaving the camera view (Detail/History) while
   * preserving the in-memory perceptual-hash session cache for instant zero-API resume.
   */
  suspendView(): ArEngineUpdateResult {
    const wasScanning = this.phase === "SCANNING";
    this.phase = "IDLE";
    this.tracked = [];
    this.activeCarId = null;
    this.pinnedCarId = null;
    this.stableSinceMs = null;
    this.anchorBox = null;
    this.stabilityProgress = 0;
    this.activeResult = null;
    this.suppressedTargetId = null;
    this.suppressedAnchorBox = null;
    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan: wasScanning,
      scanRequest: null,
      cacheHit: null,
    };
  }

  updateCachedResult(updated: ScanFoundResponse): void {
    this.sessionCache.updateBySlug(updated);
    if (this.activeResult?.slug === updated.slug) {
      this.activeResult = updated;
    }
  }

  resetSession(): void {
    this.sessionCache.clear();
    this.phase = "IDLE";
    this.paused = false;
    this.tracked = [];
    this.activeCarId = null;
    this.pinnedCarId = null;
    this.stableSinceMs = null;
    this.anchorBox = null;
    this.stabilityProgress = 0;
    this.activeResult = null;
    this.suppressedTargetId = null;
    this.suppressedAnchorBox = null;
  }

  private lockAndResolveActive(
    target: InternalTrackedCar,
    computeHash: ComputeBoxHashFn | undefined,
    shouldAbortScan: boolean,
  ): ArEngineUpdateResult {
    this.phase = "LOCKED";
    const hash = computeHash ? computeHash(target.box) : null;
    const cached = this.sessionCache.findMatch(hash);

    if (cached) {
      this.activeResult = cached;
      this.phase = "RESULT_LOCKED";
      this.stabilityProgress = 1;
      return {
        snapshot: this.getSnapshot(),
        shouldAbortScan,
        scanRequest: null,
        cacheHit: cached,
      };
    }

    this.phase = "SCANNING";
    this.stabilityProgress = 1;
    return {
      snapshot: this.getSnapshot(),
      shouldAbortScan,
      scanRequest: {
        targetId: target.id,
        box: target.box,
        hash,
      },
      cacheHit: null,
    };
  }

  private matchDetectionsToTracks(
    candidates: Array<{
      box: NormalizedBox;
      score: number;
      vehicleType: VehicleType;
    }>,
  ): InternalTrackedCar[] {
    const usedTrackIds = new Set<string>();
    const results: InternalTrackedCar[] = [];

    for (const candidate of candidates) {
      let bestPrev: InternalTrackedCar | null = null;
      let bestScore = -1;

      for (const prev of this.tracked) {
        if (usedTrackIds.has(prev.id)) {
          continue;
        }
        const iou = computeIoU(prev.box, candidate.box);
        const dist = centerDistance(prev.box, candidate.box);
        if (iou >= TRACK_MATCH_IOU_MIN || dist <= TRACK_MATCH_CENTER_DIST_MAX) {
          const combined = iou + Math.max(0, 1 - dist / TRACK_MATCH_CENTER_DIST_MAX) * 0.5;
          if (combined > bestScore) {
            bestScore = combined;
            bestPrev = prev;
          }
        }
      }

      if (bestPrev) {
        usedTrackIds.add(bestPrev.id);
        results.push({
          id: bestPrev.id,
          box: candidate.box,
          score: candidate.score,
          vehicleType: candidate.vehicleType,
        });
      } else {
        const id = `car-${this.nextTrackSeq}`;
        this.nextTrackSeq += 1;
        results.push({
          id,
          box: candidate.box,
          score: candidate.score,
          vehicleType: candidate.vehicleType,
        });
      }
    }

    return results;
  }

  private resolveActiveCar(matched: InternalTrackedCar[]): InternalTrackedCar {
    // 1. Pinned user-tapped car stays active while visible
    if (this.pinnedCarId) {
      const pinned = matched.find((c) => c.id === this.pinnedCarId);
      if (pinned) {
        return pinned;
      }
    }

    // Candidates are already sorted closest to crosshair (index 0 is nearest)
    const closestToCenter = matched[0]!;

    // 2. Keep current active car with hysteresis to prevent rapid flicker between equidistant cars
    if (this.activeCarId) {
      const current = matched.find((c) => c.id === this.activeCarId);
      if (current) {
        const currentDist = distanceToCrosshair(current.box);
        const closestDist = distanceToCrosshair(closestToCenter.box);
        if (closestDist + CENTER_SWITCH_HYSTERESIS >= currentDist) {
          return current;
        }
      }
    }

    return closestToCenter;
  }
}
