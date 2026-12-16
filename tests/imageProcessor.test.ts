import { describe, expect, it, vi } from "vitest";
import {
  computeScaledDimensions,
  createBrowserImageProcessor,
  DEFAULT_JPEG_QUALITY,
  MAX_COMPRESSED_BYTES,
  MAX_IMAGE_EDGE_PX,
  type CanvasSurface,
} from "../src/capture/imageProcessor";

function createFakeCanvasFactory(
  blobSizeForQuality: (quality: number, width: number, height: number) => number,
) {
  const drawCalls: Array<{ width: number; height: number }> = [];
  const encodeCalls: Array<{ mimeType: string; quality: number }> = [];

  const createCanvas = (width: number, height: number): CanvasSurface => ({
    width,
    height,
    drawSource(_source, targetWidth, targetHeight) {
      drawCalls.push({ width: targetWidth, height: targetHeight });
    },
    toJpegBlob(quality: number) {
      encodeCalls.push({ mimeType: "image/jpeg", quality });
      const size = blobSizeForQuality(quality, width, height);
      return Promise.resolve(
        new Blob([new Uint8Array(size)], { type: "image/jpeg" }),
      );
    },
  });

  return { createCanvas, drawCalls, encodeCalls };
}

describe("waink-web ImageProcessor seam", () => {
  it("scales dimensions down proportionally to max 1024px without upscaling small frames", () => {
    expect(computeScaledDimensions(4032, 3024)).toEqual({
      width: 1024,
      height: 768,
    });
    expect(computeScaledDimensions(1500, 3000)).toEqual({
      width: 512,
      height: 1024,
    });
    expect(computeScaledDimensions(800, 600)).toEqual({
      width: 800,
      height: 600,
    });
    expect(MAX_IMAGE_EDGE_PX).toBe(1024);
  });

  it("re-encodes uploaded photos onto a resized JPEG canvas at q=0.75 to strip EXIF metadata", async () => {
    const fakeCanvas = createFakeCanvasFactory(() => 180_000);
    const loadImageFromBlob = vi.fn(async () => ({
      source: {} as CanvasImageSource,
      width: 4032,
      height: 3024,
      release: vi.fn(),
    }));

    const processor = createBrowserImageProcessor({
      createCanvas: fakeCanvas.createCanvas,
      loadImageFromBlob,
    });

    // Simulate a raw photo with EXIF bytes inside
    const rawWithExif = new Blob(["Exif\0GPS_LAT_SENSITIVE_DATA"], {
      type: "image/jpeg",
    });

    const compressed = await processor.processFile(rawWithExif);

    expect(compressed.type).toBe("image/jpeg");
    expect(compressed.size).toBe(180_000);
    expect(compressed.size).toBeLessThan(MAX_COMPRESSED_BYTES);
    expect(fakeCanvas.drawCalls).toEqual([{ width: 1024, height: 768 }]);
    expect(fakeCanvas.encodeCalls).toEqual([
      { mimeType: "image/jpeg", quality: DEFAULT_JPEG_QUALITY },
    ]);
    // Re-encoded output is a fresh canvas blob containing zero original EXIF string
    expect(compressed).not.toBe(rawWithExif);
    const decodedText = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result ?? ""));
      reader.onerror = () => reject(reader.error);
      reader.readAsText(compressed);
    });
    expect(decodedText).not.toContain("GPS_LAT_SENSITIVE_DATA");
  });

  it("steps down JPEG quality progressively when q=0.75 exceeds 400 KB", async () => {
    const fakeCanvas = createFakeCanvasFactory((quality) =>
      quality > 0.6 ? 480_000 : 290_000,
    );
    const processor = createBrowserImageProcessor({
      createCanvas: fakeCanvas.createCanvas,
      loadImageFromBlob: async () => ({
        source: {} as CanvasImageSource,
        width: 2048,
        height: 1536,
        release: vi.fn(),
      }),
    });

    const result = await processor.processFile(
      new Blob([new Uint8Array(10)], { type: "image/png" }),
    );

    expect(result.size).toBe(290_000);
    expect(result.size).toBeLessThan(MAX_COMPRESSED_BYTES);
    expect(fakeCanvas.encodeCalls.map((call) => call.quality)).toEqual([
      0.75, 0.65, 0.55,
    ]);
  });

  it("captures and resizes an active camera video frame cleanly", async () => {
    const fakeCanvas = createFakeCanvasFactory(() => 210_000);
    const processor = createBrowserImageProcessor({
      createCanvas: fakeCanvas.createCanvas,
    });

    const fakeVideo = {
      videoWidth: 1920,
      videoHeight: 1080,
    } as HTMLVideoElement;

    const blob = await processor.captureFromVideo(fakeVideo);

    expect(blob.type).toBe("image/jpeg");
    expect(blob.size).toBe(210_000);
    expect(fakeCanvas.drawCalls).toEqual([{ width: 1024, height: 576 }]);
  });
});
