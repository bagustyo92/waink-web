import type { ImageProcessor } from "../types";

export const MAX_IMAGE_EDGE_PX = 1024;
export const DEFAULT_JPEG_QUALITY = 0.75;
export const MAX_COMPRESSED_BYTES = 400 * 1024; // 400 KB

const QUALITY_LADDER = [DEFAULT_JPEG_QUALITY, 0.65, 0.55, 0.45, 0.35] as const;

export interface ScaledDimensions {
  width: number;
  height: number;
}

export interface CanvasSurface {
  width: number;
  height: number;
  drawSource(
    source: CanvasImageSource,
    targetWidth: number,
    targetHeight: number,
  ): void;
  toJpegBlob(quality: number): Promise<Blob>;
}

export interface LoadedImageSource {
  source: CanvasImageSource;
  width: number;
  height: number;
  release(): void;
}

export interface BrowserImageProcessorOptions {
  createCanvas?: (width: number, height: number) => CanvasSurface;
  loadImageFromBlob?: (blob: Blob) => Promise<LoadedImageSource>;
}

export function computeScaledDimensions(
  width: number,
  height: number,
  maxEdge: number = MAX_IMAGE_EDGE_PX,
): ScaledDimensions {
  if (width <= 0 || height <= 0) {
    throw new Error("Dimensi gambar tidak valid.");
  }

  const longestEdge = Math.max(width, height);
  if (longestEdge <= maxEdge) {
    return { width: Math.round(width), height: Math.round(height) };
  }

  const scale = maxEdge / longestEdge;
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function createDomCanvasSurface(width: number, height: number): CanvasSurface {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;

  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D context tidak tersedia di browser ini.");
  }

  return {
    width,
    height,
    drawSource(source, targetWidth, targetHeight) {
      ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
    },
    toJpegBlob(quality) {
      return new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(
          (blob) => {
            if (!blob) {
              reject(new Error("Gagal mengompresi gambar ke JPEG."));
              return;
            }
            resolve(blob);
          },
          "image/jpeg",
          quality,
        );
      });
    },
  };
}

async function loadDomImageFromBlob(blob: Blob): Promise<LoadedImageSource> {
  if (typeof createImageBitmap === "function") {
    const bitmap = await createImageBitmap(blob);
    return {
      source: bitmap,
      width: bitmap.width,
      height: bitmap.height,
      release: () => bitmap.close(),
    };
  }

  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const element = new Image();
      element.onload = () => resolve(element);
      element.onerror = () =>
        reject(new Error("File gambar tidak dapat dibaca."));
      element.src = objectUrl;
    });

    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      release: () => URL.revokeObjectURL(objectUrl),
    };
  } catch (err) {
    URL.revokeObjectURL(objectUrl);
    throw err;
  }
}

export function createBrowserImageProcessor(
  options?: BrowserImageProcessorOptions,
): ImageProcessor {
  const createCanvas = options?.createCanvas ?? createDomCanvasSurface;
  const loadImageFromBlob = options?.loadImageFromBlob ?? loadDomImageFromBlob;

  async function renderAndCompress(
    source: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
  ): Promise<Blob> {
    const target = computeScaledDimensions(
      sourceWidth,
      sourceHeight,
      MAX_IMAGE_EDGE_PX,
    );
    const surface = createCanvas(target.width, target.height);
    // Re-encoding through a fresh canvas strips all EXIF metadata (including GPS)
    surface.drawSource(source, target.width, target.height);

    let lastBlob: Blob | null = null;
    for (const quality of QUALITY_LADDER) {
      const blob = await surface.toJpegBlob(quality);
      lastBlob = blob;
      if (blob.size <= MAX_COMPRESSED_BYTES) {
        return blob;
      }
    }

    if (lastBlob && lastBlob.size <= MAX_COMPRESSED_BYTES) {
      return lastBlob;
    }

    throw new Error(
      "Ukuran gambar masih melebihi 400 KB setelah kompresi. Coba ambil ulang lebih dekat.",
    );
  }

  return {
    async captureFromVideo(videoElement: HTMLVideoElement): Promise<Blob> {
      const width = videoElement.videoWidth;
      const height = videoElement.videoHeight;
      if (width <= 0 || height <= 0) {
        throw new Error(
          "Kamera belum siap menampilkan frame. Tunggu sebentar atau pilih foto uji.",
        );
      }
      return renderAndCompress(videoElement, width, height);
    },

    async processFile(file: Blob): Promise<Blob> {
      const loaded = await loadImageFromBlob(file);
      try {
        return await renderAndCompress(
          loaded.source,
          loaded.width,
          loaded.height,
        );
      } finally {
        loaded.release();
      }
    },
  };
}
