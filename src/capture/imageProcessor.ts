import type { ImageProcessor, NormalizedBox } from "../types";

export const MAX_IMAGE_EDGE_PX = 1024;
export const DEFAULT_JPEG_QUALITY = 0.75;
export const MAX_COMPRESSED_BYTES = 400 * 1024; // 400 KB
export const DEFAULT_CROP_PADDING_RATIO = 0.08;

const QUALITY_LADDER = [DEFAULT_JPEG_QUALITY, 0.65, 0.55, 0.45, 0.35] as const;

export interface ScaledDimensions {
  width: number;
  height: number;
}

export interface PixelCropRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

export interface CanvasSurface {
  width: number;
  height: number;
  drawSource(
    source: CanvasImageSource,
    targetWidth: number,
    targetHeight: number,
  ): void;
  drawCropSource?(
    source: CanvasImageSource,
    sx: number,
    sy: number,
    sw: number,
    sh: number,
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

export function computePaddedCropRect(
  box: NormalizedBox,
  sourceWidth: number,
  sourceHeight: number,
  paddingRatio: number = DEFAULT_CROP_PADDING_RATIO,
): PixelCropRect {
  if (sourceWidth <= 0 || sourceHeight <= 0) {
    throw new Error("Dimensi frame kamera tidak valid.");
  }

  const padX = box.width * paddingRatio;
  const padY = box.height * paddingRatio;

  const nx1 = Math.max(0, Math.min(1, box.x - padX));
  const ny1 = Math.max(0, Math.min(1, box.y - padY));
  const nx2 = Math.max(0, Math.min(1, box.x + box.width + padX));
  const ny2 = Math.max(0, Math.min(1, box.y + box.height + padY));

  const sx = Math.floor(nx1 * sourceWidth);
  const sy = Math.floor(ny1 * sourceHeight);
  const ex = Math.ceil(nx2 * sourceWidth);
  const ey = Math.ceil(ny2 * sourceHeight);

  const sw = Math.max(1, Math.min(sourceWidth - sx, ex - sx));
  const sh = Math.max(1, Math.min(sourceHeight - sy, ey - sy));

  return { sx, sy, sw, sh };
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
    drawCropSource(source, sx, sy, sw, sh, targetWidth, targetHeight) {
      ctx.drawImage(source, sx, sy, sw, sh, 0, 0, targetWidth, targetHeight);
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

  let sampleCanvas: HTMLCanvasElement | null = null;

  async function compressSurface(surface: CanvasSurface): Promise<Blob> {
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

    return compressSurface(surface);
  }

  async function renderCropAndCompress(
    source: CanvasImageSource,
    sourceWidth: number,
    sourceHeight: number,
    box: NormalizedBox,
  ): Promise<Blob> {
    const crop = computePaddedCropRect(box, sourceWidth, sourceHeight);
    const target = computeScaledDimensions(crop.sw, crop.sh, MAX_IMAGE_EDGE_PX);
    const surface = createCanvas(target.width, target.height);

    if (surface.drawCropSource) {
      surface.drawCropSource(
        source,
        crop.sx,
        crop.sy,
        crop.sw,
        crop.sh,
        target.width,
        target.height,
      );
    } else {
      surface.drawSource(source, target.width, target.height);
    }

    return compressSurface(surface);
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

    async captureCropFromVideo(
      videoElement: HTMLVideoElement,
      box: NormalizedBox,
    ): Promise<Blob> {
      const width = videoElement.videoWidth;
      const height = videoElement.videoHeight;
      if (width <= 0 || height <= 0) {
        throw new Error(
          "Kamera belum siap menampilkan frame. Tunggu sebentar atau pilih foto uji.",
        );
      }
      return renderCropAndCompress(videoElement, width, height, box);
    },

    sampleCropPixels(
      videoElement: HTMLVideoElement,
      box: NormalizedBox,
      sampleWidth: number,
      sampleHeight: number,
    ): Uint8ClampedArray | null {
      const width = videoElement.videoWidth;
      const height = videoElement.videoHeight;
      if (width <= 0 || height <= 0 || sampleWidth <= 0 || sampleHeight <= 0) {
        return null;
      }

      try {
        if (!sampleCanvas) {
          sampleCanvas = document.createElement("canvas");
        }
        sampleCanvas.width = sampleWidth;
        sampleCanvas.height = sampleHeight;
        const ctx = sampleCanvas.getContext("2d", { willReadFrequently: true });
        if (!ctx) {
          return null;
        }
        const crop = computePaddedCropRect(box, width, height, 0.04);
        ctx.drawImage(
          videoElement,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
          0,
          0,
          sampleWidth,
          sampleHeight,
        );
        return ctx.getImageData(0, 0, sampleWidth, sampleHeight).data;
      } catch {
        return null;
      }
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
