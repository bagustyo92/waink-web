import type { NormalizedBox } from "../types";

export interface LockFrame {
  canvas: HTMLCanvasElement;
  sharpness: number;
  /** Tracked vehicle the frame belongs to, or null for a center-reticle scan */
  targetId: string | null;
  box: NormalizedBox | null;
}

/** Frees the pixel backing store right away instead of waiting for GC (UU PDP + mobile RAM). */
export function releaseLockFrame(frame: LockFrame): void {
  frame.canvas.width = 0;
  frame.canvas.height = 0;
}

/**
 * RAM-only holder for the single sharpest frame seen during one Hold-to-Lock.
 * Never keeps more than one frame and never mixes frames of different vehicles.
 */
export class LockFrameBuffer {
  private best: LockFrame | null = null;

  offer(frame: LockFrame): void {
    const current = this.best;
    // Motion blur makes the detector drop the vehicle mid-hold; a blurry frame without a
    // target must not replace the crisp one that still had it.
    const lostTarget =
      current !== null && current.targetId !== null && frame.targetId === null;
    const isLessSharp =
      current !== null &&
      current.targetId === frame.targetId &&
      current.sharpness > frame.sharpness;
    if (lostTarget || isLessSharp) {
      releaseLockFrame(frame);
      return;
    }
    this.clear();
    this.best = frame;
  }

  /**
   * Hands over the best frame for `targetId` and empties the buffer. With `null` (no vehicle
   * detected when the lock completed) any frame of this hold is used.
   */
  take(targetId: string | null): LockFrame | null {
    const frame = this.best;
    if (!frame || (targetId !== null && frame.targetId !== targetId)) {
      this.clear();
      return null;
    }
    this.best = null;
    return frame;
  }

  clear(): void {
    if (this.best) {
      releaseLockFrame(this.best);
      this.best = null;
    }
  }
}
