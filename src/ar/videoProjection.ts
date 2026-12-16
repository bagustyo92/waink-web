import type { NormalizedBox } from "../types";

export interface ProjectedOverlayRect {
  leftPct: number;
  topPct: number;
  widthPct: number;
  heightPct: number;
}

/**
 * Projects a normalized [0, 1] box from source video coordinates into container percentage coordinates,
 * accurately accounting for CSS `object-cover` aspect-ratio scaling and overflow cropping.
 */
export function projectNormalizedBoxToContainer(
  box: NormalizedBox,
  videoWidth: number,
  videoHeight: number,
  containerWidth: number,
  containerHeight: number,
): ProjectedOverlayRect | null {
  if (
    videoWidth <= 0 ||
    videoHeight <= 0 ||
    containerWidth <= 0 ||
    containerHeight <= 0
  ) {
    return {
      leftPct: box.x * 100,
      topPct: box.y * 100,
      widthPct: box.width * 100,
      heightPct: box.height * 100,
    };
  }

  const scale = Math.max(
    containerWidth / videoWidth,
    containerHeight / videoHeight,
  );
  const renderedWidth = videoWidth * scale;
  const renderedHeight = videoHeight * scale;
  const offsetX = (containerWidth - renderedWidth) / 2;
  const offsetY = (containerHeight - renderedHeight) / 2;

  const rawLeft = offsetX + box.x * renderedWidth;
  const rawTop = offsetY + box.y * renderedHeight;
  const rawRight = offsetX + (box.x + box.width) * renderedWidth;
  const rawBottom = offsetY + (box.y + box.height) * renderedHeight;

  const left = Math.max(0, Math.min(containerWidth, rawLeft));
  const top = Math.max(0, Math.min(containerHeight, rawTop));
  const right = Math.max(0, Math.min(containerWidth, rawRight));
  const bottom = Math.max(0, Math.min(containerHeight, rawBottom));

  const visibleWidth = right - left;
  const visibleHeight = bottom - top;
  if (visibleWidth <= 2 || visibleHeight <= 2) {
    return null;
  }

  return {
    leftPct: (left / containerWidth) * 100,
    topPct: (top / containerHeight) * 100,
    widthPct: (visibleWidth / containerWidth) * 100,
    heightPct: (visibleHeight / containerHeight) * 100,
  };
}
