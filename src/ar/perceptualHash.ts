import type { ScanFoundResponse } from "../types";

export const DHASH_SAMPLE_WIDTH = 9;
export const DHASH_SAMPLE_HEIGHT = 8;
export const DEFAULT_HASH_HAMMING_THRESHOLD = 10;

const NIBBLE_POPCOUNT = [
  0, 1, 1, 2, 1, 2, 2, 3, 1, 2, 2, 3, 2, 3, 3, 4,
] as const;

function sampleLuma(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
  sampleX: number,
  sampleY: number,
): number {
  const srcX = Math.min(
    width - 1,
    Math.floor((sampleX / DHASH_SAMPLE_WIDTH) * width),
  );
  const srcY = Math.min(
    height - 1,
    Math.floor((sampleY / DHASH_SAMPLE_HEIGHT) * height),
  );
  const idx = (srcY * width + srcX) * 4;
  const r = rgba[idx] ?? 0;
  const g = rgba[idx + 1] ?? 0;
  const b = rgba[idx + 2] ?? 0;
  // Standard Rec.601 luminance approximation
  return 0.299 * r + 0.587 * g + 0.114 * b;
}

/**
 * Computes a 64-bit horizontal difference hash (dHash) encoded as 16 lowercase hex chars.
 * Operates on RGBA pixel buffers of any size >= 2x1 (optimal when already 9x8).
 */
export function computeDHashFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string {
  if (width < 2 || height < 1 || rgba.length < width * height * 4) {
    return "0000000000000000";
  }

  let hex = "";
  let nibble = 0;
  let bitsInNibble = 0;

  for (let y = 0; y < DHASH_SAMPLE_HEIGHT; y += 1) {
    let leftLuma = sampleLuma(rgba, width, height, 0, y);
    for (let x = 0; x < DHASH_SAMPLE_WIDTH - 1; x += 1) {
      const rightLuma = sampleLuma(rgba, width, height, x + 1, y);
      nibble = (nibble << 1) | (leftLuma < rightLuma ? 1 : 0);
      bitsInNibble += 1;
      if (bitsInNibble === 4) {
        hex += nibble.toString(16);
        nibble = 0;
        bitsInNibble = 0;
      }
      leftLuma = rightLuma;
    }
  }

  return hex;
}

export const MIN_HASH_LUMA_SPREAD = 4;

/**
 * Computes a 64-bit dHash only when pixel dimensions are valid and the crop has
 * real visual contrast (preventing flat/blank frames from colliding on an all-zero hash).
 */
export function computeSafeDHashFromRgba(
  rgba: Uint8ClampedArray,
  width: number,
  height: number,
): string | null {
  if (width < 2 || height < 1 || rgba.length < width * height * 4) {
    return null;
  }

  let minLuma = 255;
  let maxLuma = 0;
  for (let y = 0; y < DHASH_SAMPLE_HEIGHT; y += 1) {
    for (let x = 0; x < DHASH_SAMPLE_WIDTH; x += 1) {
      const luma = sampleLuma(rgba, width, height, x, y);
      if (luma < minLuma) {
        minLuma = luma;
      }
      if (luma > maxLuma) {
        maxLuma = luma;
      }
    }
  }

  if (maxLuma - minLuma < MIN_HASH_LUMA_SPREAD) {
    return null;
  }

  return computeDHashFromRgba(rgba, width, height);
}

/**
 * Computes Hamming distance between two equal-length hex strings (0..64 for 16-char dHash).
 */
export function hammingDistanceHex(a: string, b: string): number {
  if (a.length !== b.length) {
    return 64;
  }

  let distance = 0;
  for (let i = 0; i < a.length; i += 1) {
    const nibbleA = Number.parseInt(a[i] ?? "0", 16);
    const nibbleB = Number.parseInt(b[i] ?? "0", 16);
    if (Number.isNaN(nibbleA) || Number.isNaN(nibbleB)) {
      return 64;
    }
    const xor = (nibbleA ^ nibbleB) & 0xf;
    distance += NIBBLE_POPCOUNT[xor] ?? 0;
  }
  return distance;
}

export class SessionScanCache {
  private readonly entries = new Map<string, ScanFoundResponse>();
  private readonly maxDistance: number;

  constructor(maxDistance: number = DEFAULT_HASH_HAMMING_THRESHOLD) {
    this.maxDistance = maxDistance;
  }

  get size(): number {
    return this.entries.size;
  }

  set(hash: string, result: ScanFoundResponse): void {
    if (!hash) {
      return;
    }
    this.entries.set(hash, result);
  }

  findMatch(
    hash: string | null,
    overrideMaxDistance?: number,
  ): ScanFoundResponse | null {
    if (!hash) {
      return null;
    }

    const exact = this.entries.get(hash);
    if (exact) {
      return exact;
    }

    const threshold = overrideMaxDistance ?? this.maxDistance;
    let bestMatch: ScanFoundResponse | null = null;
    let bestDistance = threshold + 1;

    for (const [cachedHash, result] of this.entries.entries()) {
      const dist = hammingDistanceHex(hash, cachedHash);
      if (dist <= threshold && dist < bestDistance) {
        bestDistance = dist;
        bestMatch = result;
      }
    }

    return bestMatch;
  }

  updateBySlug(updated: ScanFoundResponse): void {
    for (const [hash, existing] of this.entries.entries()) {
      if (existing.slug === updated.slug) {
        this.entries.set(hash, updated);
      }
    }
  }

  clear(): void {
    this.entries.clear();
  }
}
