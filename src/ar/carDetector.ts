import type { CarDetector, RawCarDetection } from "../types";

export const DEFAULT_MEDIAPIPE_WASM_URL =
  "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@1.4.0/wasm";

export const DEFAULT_MEDIAPIPE_MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

export const AR_DETECTION_INTERVAL_MS = 90; // ~11 fps (within 10-15 fps mobile thermal budget)

const VEHICLE_CATEGORY_ALLOWLIST = ["car", "truck", "bus", "motorcycle"];

export interface MediaPipeCarDetectorOptions {
  wasmBaseUrl?: string;
  modelAssetUrl?: string;
  scoreThreshold?: number;
  maxResults?: number;
  checkWebGL?: () => boolean;
}

export function isWebGLAvailable(): boolean {
  if (typeof document === "undefined") {
    return false;
  }
  if (
    typeof WebGL2RenderingContext === "undefined" &&
    typeof WebGLRenderingContext === "undefined"
  ) {
    return false;
  }
  try {
    const canvas = document.createElement("canvas");
    const gl =
      canvas.getContext("webgl2") ??
      canvas.getContext("webgl") ??
      canvas.getContext("experimental-webgl");
    return gl !== null;
  } catch {
    return false;
  }
}

interface MediaPipeDetectorLike {
  detectForVideo(
    videoFrame: HTMLVideoElement,
    timestamp: number,
  ): {
    detections: Array<{
      categories: Array<{ categoryName?: string; score?: number }>;
      boundingBox?: {
        originX: number;
        originY: number;
        width: number;
        height: number;
      };
    }>;
  };
  close(): void;
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

export function createMediaPipeCarDetector(
  options?: MediaPipeCarDetectorOptions,
): CarDetector {
  const wasmBaseUrl =
    options?.wasmBaseUrl ??
    import.meta.env.VITE_MEDIAPIPE_WASM_URL ??
    DEFAULT_MEDIAPIPE_WASM_URL;
  const modelAssetUrl =
    options?.modelAssetUrl ??
    import.meta.env.VITE_MEDIAPIPE_MODEL_URL ??
    DEFAULT_MEDIAPIPE_MODEL_URL;
  const scoreThreshold = options?.scoreThreshold ?? 0.35;
  const maxResults = options?.maxResults ?? 8;
  const checkWebGL = options?.checkWebGL ?? isWebGLAvailable;

  let detector: MediaPipeDetectorLike | null = null;
  let lastTimestampMs = -1;
  let lifecycleEpoch = 0;

  return {
    async init(): Promise<void> {
      if (detector) {
        return;
      }

      if (!checkWebGL()) {
        throw new Error(
          "WebGL tidak tersedia di perangkat ini; beralih ke mode shutter manual.",
        );
      }

      const initEpoch = ++lifecycleEpoch;

      // Lazy dynamic import keeps initial Auth Gate bundle fast
      const vision = await import("@mediapipe/tasks-vision");
      if (initEpoch !== lifecycleEpoch) {
        return;
      }

      const fileset = await vision.FilesetResolver.forVisionTasks(wasmBaseUrl);
      if (initEpoch !== lifecycleEpoch) {
        return;
      }

      const created = await vision.ObjectDetector.createFromOptions(fileset, {
        baseOptions: {
          modelAssetPath: modelAssetUrl,
          delegate: "GPU",
        },
        runningMode: "VIDEO",
        scoreThreshold,
        maxResults,
        categoryAllowlist: VEHICLE_CATEGORY_ALLOWLIST,
      });

      if (initEpoch !== lifecycleEpoch) {
        created.close();
        return;
      }

      detector = created;
      lastTimestampMs = -1;
    },

    detect(
      videoElement: HTMLVideoElement,
      timestampMs: number,
    ): RawCarDetection[] {
      if (!detector) {
        return [];
      }

      const videoWidth = videoElement.videoWidth;
      const videoHeight = videoElement.videoHeight;
      if (videoWidth <= 0 || videoHeight <= 0 || videoElement.readyState < 2) {
        return [];
      }

      // MediaPipe detectForVideo requires strictly monotonically increasing timestamps
      const safeTimestamp =
        timestampMs > lastTimestampMs ? timestampMs : lastTimestampMs + 1;
      lastTimestampMs = safeTimestamp;

      const result = detector.detectForVideo(videoElement, safeTimestamp);
      const output: RawCarDetection[] = [];

      for (const item of result.detections) {
        const bbox = item.boundingBox;
        const primaryCategory = item.categories[0];
        if (!bbox || !primaryCategory) {
          continue;
        }

        const x1 = clamp01(bbox.originX / videoWidth);
        const y1 = clamp01(bbox.originY / videoHeight);
        const x2 = clamp01((bbox.originX + bbox.width) / videoWidth);
        const y2 = clamp01((bbox.originY + bbox.height) / videoHeight);
        const width = x2 - x1;
        const height = y2 - y1;
        if (width <= 0.005 || height <= 0.005) {
          continue;
        }

        output.push({
          box: { x: x1, y: y1, width, height },
          score: primaryCategory.score ?? 0,
          label: (primaryCategory.categoryName ?? "car").toLowerCase(),
        });
      }

      return output;
    },

    dispose(): void {
      lifecycleEpoch += 1;
      if (detector) {
        try {
          detector.close();
        } catch {
          // Safe cleanup
        }
        detector = null;
      }
    },
  };
}
