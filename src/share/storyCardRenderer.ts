import {
  formatLaunchPriceRange,
  formatUsedPriceRange,
  formatYearRangeDisplay,
} from "../components/carCardHelpers";
import type { CarProfile } from "../types";

export type StoryCardTheme = "photo" | "poster";

export interface RenderStoryCardOptions {
  profile: CarProfile;
  theme: StoryCardTheme;
  photoUrl?: string | null;
}

const STORY_WIDTH = 1080;
const STORY_HEIGHT = 1920;

function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("Gagal memuat gambar untuk Story."));
    img.src = src;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

function drawWainkStarburst(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  // Circular WAiNK gradient icon (strictly scoped to WAiNK mark per anti-slop R-01)
  ctx.save();
  const grad = ctx.createLinearGradient(
    cx - radius,
    cy - radius,
    cx + radius,
    cy + radius,
  );
  grad.addColorStop(0, "#60A5FA");
  grad.addColorStop(0.5, "#A78BFA");
  grad.addColorStop(1, "#F472B6");

  ctx.beginPath();
  ctx.arc(cx, cy, radius, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  ctx.translate(cx, cy);
  ctx.fillStyle = "#FFFFFF";
  const scale = radius / 118;
  for (let i = 0; i < 6; i += 1) {
    ctx.save();
    ctx.rotate((i * Math.PI) / 3);
    ctx.beginPath();
    ctx.moveTo(0, -18 * scale);
    ctx.bezierCurveTo(
      -10 * scale,
      -42 * scale,
      -13 * scale,
      -68 * scale,
      0,
      -86 * scale,
    );
    ctx.bezierCurveTo(
      13 * scale,
      -68 * scale,
      10 * scale,
      -42 * scale,
      0,
      -18 * scale,
    );
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();
}

function drawVisualStars(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  score: number,
  size: number,
): number {
  const gap = size * 0.24;
  let cursorX = x;
  for (let i = 1; i <= 5; i += 1) {
    const filled = score >= i - 0.25;
    ctx.save();
    ctx.translate(cursorX + size / 2, y);
    ctx.beginPath();
    const outer = size / 2;
    const inner = outer * 0.45;
    for (let p = 0; p < 10; p += 1) {
      const r = p % 2 === 0 ? outer : inner;
      const angle = (p * Math.PI) / 5 - Math.PI / 2;
      const px = Math.cos(angle) * r;
      const py = Math.sin(angle) * r;
      if (p === 0) {
        ctx.moveTo(px, py);
      } else {
        ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
    ctx.fillStyle = filled ? "#FBBF24" : "rgba(255, 255, 255, 0.22)";
    ctx.fill();
    ctx.restore();
    cursorX += size + gap;
  }
  return cursorX;
}

function drawCoverImage(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  targetW: number,
  targetH: number,
): void {
  const imgRatio = img.naturalWidth / Math.max(1, img.naturalHeight);
  const canvasRatio = targetW / targetH;

  let drawW = targetW;
  let drawH = targetH;
  let offsetX = 0;
  let offsetY = 0;

  if (imgRatio > canvasRatio) {
    drawH = targetH;
    drawW = targetH * imgRatio;
    offsetX = (targetW - drawW) / 2;
  } else {
    drawW = targetW;
    drawH = targetW / imgRatio;
    offsetY = (targetH - drawH) / 2;
  }

  ctx.drawImage(img, offsetX, offsetY, drawW, drawH);
}

function drawHudRow(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  label: string,
  value: string,
  hasDivider: boolean,
  accentColor?: string,
): void {
  const padX = 42;
  ctx.fillStyle = "#E2E4E9";
  ctx.font = '700 32px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textBaseline = "middle";
  ctx.textAlign = "left";
  ctx.fillText(label, x + padX, y + height / 2);

  ctx.fillStyle = accentColor ?? "#FFFFFF";
  ctx.font = '800 35px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.textAlign = "right";
  const maxValW = width * 0.58;
  ctx.fillText(value, x + width - padX, y + height / 2, maxValW);

  if (hasDivider) {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(x, y + height);
    ctx.lineTo(x + width, y + height);
    ctx.stroke();
  }
}

export async function renderStoryCardToBlob(
  options: RenderStoryCardOptions,
): Promise<Blob> {
  const { profile, theme, photoUrl } = options;

  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (!ctx) {
    throw new Error("Canvas 2D tidak tersedia pada browser ini.");
  }

  // 1. Background Layer
  let drewPhoto = false;
  if (theme === "photo" && photoUrl) {
    try {
      const img = await loadImage(photoUrl);
      drawCoverImage(ctx, img, STORY_WIDTH, STORY_HEIGHT);
      drewPhoto = true;

      // Subtle GTA 6 HUD top & bottom contrast scrims for crisp readability
      const topScrim = ctx.createLinearGradient(0, 0, 0, 360);
      topScrim.addColorStop(0, "rgba(14, 16, 21, 0.72)");
      topScrim.addColorStop(1, "rgba(14, 16, 21, 0)");
      ctx.fillStyle = topScrim;
      ctx.fillRect(0, 0, STORY_WIDTH, 360);

      const bottomScrim = ctx.createLinearGradient(0, 820, 0, STORY_HEIGHT);
      bottomScrim.addColorStop(0, "rgba(14, 16, 21, 0)");
      bottomScrim.addColorStop(0.45, "rgba(14, 16, 21, 0.72)");
      bottomScrim.addColorStop(1, "rgba(14, 16, 21, 0.94)");
      ctx.fillStyle = bottomScrim;
      ctx.fillRect(0, 820, STORY_WIDTH, STORY_HEIGHT - 820);

      // Subtle viewfinder L-brackets framing upper car subject
      const bx = 92;
      const by = 290;
      const bw = STORY_WIDTH - 184;
      const bh = 540;
      const arm = 54;
      ctx.strokeStyle = "rgba(255, 255, 255, 0.62)";
      ctx.lineWidth = 5;
      ctx.beginPath();
      // Top-left
      ctx.moveTo(bx, by + arm);
      ctx.lineTo(bx, by);
      ctx.lineTo(bx + arm, by);
      // Top-right
      ctx.moveTo(bx + bw - arm, by);
      ctx.lineTo(bx + bw, by);
      ctx.lineTo(bx + bw, by + arm);
      // Bottom-left
      ctx.moveTo(bx, by + bh - arm);
      ctx.lineTo(bx, by + bh);
      ctx.lineTo(bx + arm, by + bh);
      // Bottom-right
      ctx.moveTo(bx + bw - arm, by + bh);
      ctx.lineTo(bx + bw, by + bh);
      ctx.lineTo(bx + bw, by + bh - arm);
      ctx.stroke();
    } catch {
      drewPhoto = false;
    }
  }

  if (!drewPhoto) {
    // Pure WAiNK Matte Charcoal Studio Poster (anti-slop: solid charcoal + architectural hairlines)
    ctx.fillStyle = "#14161B";
    ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

    // Subtle HUD technical grid lines
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1.5;
    for (let x = 90; x < STORY_WIDTH; x += 90) {
      ctx.beginPath();
      ctx.moveTo(x, 0);
      ctx.lineTo(x, STORY_HEIGHT);
      ctx.stroke();
    }
    for (let y = 90; y < STORY_HEIGHT; y += 90) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(STORY_WIDTH, y);
      ctx.stroke();
    }

    // Large faint monochrome make watermark behind poster
    ctx.save();
    ctx.fillStyle = "rgba(255, 255, 255, 0.04)";
    ctx.font = '800 220px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(profile.identity.make.toUpperCase(), STORY_WIDTH / 2, 460, 980);
    ctx.restore();
  }

  // 2. Top WAiNK Brand Badge (safe from IG Story top bar ~120px)
  const badgeX = 76;
  const badgeY = 136;
  drawWainkStarburst(ctx, badgeX + 34, badgeY + 34, 34);

  ctx.textAlign = "left";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 44px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText("WAiNK", badgeX + 86, badgeY + 26);
  ctx.fillStyle = "#A1A5B0";
  ctx.font = '600 22px "Inter", system-ui, sans-serif';
  ctx.fillText("INDONESIA CAR SCANNER", badgeX + 86, badgeY + 58);

  // Top-right era pill
  const yearLabel = formatYearRangeDisplay(profile.identity.yearRange);
  if (yearLabel) {
    ctx.textAlign = "right";
    ctx.fillStyle = "#E2E4E9";
    ctx.font = '700 30px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.fillText(yearLabel.toUpperCase(), STORY_WIDTH - 76, badgeY + 36);
  }

  // 3. Main GTA 6 WAiNK HUD Card
  const cardW = STORY_WIDTH - 144;
  const cardX = 72;
  const rows: Array<{ label: string; value: string; accent?: string }> = [
    {
      label: "USED MARKET",
      value: formatUsedPriceRange(
        profile.pricingIdr.usedMin,
        profile.pricingIdr.usedMax,
      ),
    },
    {
      label: "NEW STATUS",
      value: profile.pricingIdr.stillSoldNew
        ? profile.pricingIdr.currentNewOtr
          ? `SOLD NEW (${profile.pricingIdr.currentNewOtr.toUpperCase()})`
          : "SOLD NEW"
        : "DISCONTINUED",
      accent: profile.pricingIdr.stillSoldNew ? "#4ADE80" : "#EF4444",
    },
    {
      label: "ENGINE",
      value: profile.specs.engine.toUpperCase(),
    },
    {
      label: "TRANSMISSION",
      value: `${profile.specs.transmission.toUpperCase()} · ${profile.specs.seats} SEATS`,
    },
    {
      label: "FUEL ECONOMY",
      value: profile.specs.fuelEconomy.toUpperCase(),
    },
  ];

  if (profile.ownershipCost?.taxAnnualIdr) {
    rows.push({
      label: "PAJAK PKB / THN",
      value: profile.ownershipCost.taxAnnualIdr.toUpperCase(),
    });
  } else if (profile.pricingIdr.launchNewRange) {
    rows.push({
      label: "LAUNCH NEW",
      value: formatLaunchPriceRange(profile.pricingIdr.launchNewRange),
    });
  }

  const headerH = profile.rating ? 228 : 172;
  const rowH = 92;
  const cardH = headerH + rows.length * rowH;
  const cardY = drewPhoto
    ? STORY_HEIGHT - cardH - 170
    : Math.round((STORY_HEIGHT - cardH) / 2) + 40;

  // Card frame with crisp 10px/3px HUD corner
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 10);
  ctx.clip();

  // Solid matte header (#24262E)
  ctx.fillStyle = "#24262E";
  ctx.fillRect(cardX, cardY, cardW, headerH);

  // Translucent / solid dark body
  ctx.fillStyle = drewPhoto ? "rgba(24, 26, 32, 0.86)" : "#1D2027";
  ctx.fillRect(cardX, cardY + headerH, cardW, cardH - headerH);

  // Header brand + generation + bodyType
  const subtitle = [
    profile.identity.make.toUpperCase(),
    profile.identity.generation.toUpperCase(),
    profile.identity.bodyType.toUpperCase(),
  ]
    .filter(Boolean)
    .join(" · ");

  ctx.textAlign = "left";
  ctx.textBaseline = "alphabetic";
  ctx.fillStyle = "#A1A5B0";
  ctx.font = '700 30px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(subtitle, cardX + 42, cardY + 58, cardW - 84);

  ctx.fillStyle = "#FFFFFF";
  ctx.font = '800 66px "Barlow Condensed", "Arial Narrow", sans-serif';
  ctx.fillText(
    profile.identity.model.toUpperCase(),
    cardX + 42,
    cardY + 132,
    cardW - 84,
  );

  // Visual stars + rating score in header
  if (profile.rating) {
    const starEndX = drawVisualStars(
      ctx,
      cardX + 42,
      cardY + 178,
      profile.rating.score,
      30,
    );
    ctx.fillStyle = "#FFFFFF";
    ctx.font = '800 32px "Barlow Condensed", "Arial Narrow", sans-serif';
    ctx.textBaseline = "middle";
    ctx.textAlign = "left";
    ctx.fillText(
      `${profile.rating.score.toFixed(1)} / 5`,
      starEndX + 12,
      cardY + 179,
    );

    ctx.fillStyle = "#A1A5B0";
    ctx.font = '600 24px "Inter", system-ui, sans-serif';
    ctx.fillText(
      `· ${profile.rating.sourceLabel}`,
      starEndX + 114,
      cardY + 179,
      cardW - (starEndX - cardX) - 150,
    );
  }

  // Header divider
  ctx.strokeStyle = "rgba(255, 255, 255, 0.16)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(cardX, cardY + headerH);
  ctx.lineTo(cardX + cardW, cardY + headerH);
  ctx.stroke();

  // Key-value rows
  rows.forEach((row, index) => {
    drawHudRow(
      ctx,
      cardX,
      cardY + headerH + index * rowH,
      cardW,
      rowH,
      row.label,
      row.value,
      index < rows.length - 1,
      row.accent,
    );
  });

  ctx.restore();

  // Outer hairline border
  ctx.save();
  drawRoundedRect(ctx, cardX, cardY, cardW, cardH, 10);
  ctx.strokeStyle = "rgba(255, 255, 255, 0.18)";
  ctx.lineWidth = 2.5;
  ctx.stroke();
  ctx.restore();

  // 4. Bottom subtle caption (above IG Story bottom reply bar)
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#8B909D";
  ctx.font = '600 24px "Inter", system-ui, sans-serif';
  ctx.fillText("SCANNED WITH WAiNK · MARKET PRICE ID", STORY_WIDTH / 2, STORY_HEIGHT - 96);

  return new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (!blob) {
          reject(new Error("Gagal merender kartu Story PNG."));
          return;
        }
        resolve(blob);
      },
      "image/png",
      0.95,
    );
  });
}

export async function shareOrDownloadStoryPng(
  blob: Blob,
  slug: string,
  carTitle: string,
): Promise<"shared" | "downloaded" | "cancelled"> {
  const safeSlug = slug.replace(/[^a-z0-9-]/gi, "-").slice(0, 48) || "car";
  const filename = `waink-story-${safeSlug}.png`;

  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      const file = new File([blob], filename, { type: "image/png" });
      const canShareFiles =
        typeof navigator.canShare !== "function" ||
        navigator.canShare({ files: [file] });

      if (canShareFiles) {
        await navigator.share({
          files: [file],
          title: `WAiNK — ${carTitle}`,
          text: `${carTitle} · Scanned with WAiNK`,
        });
        return "shared";
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === "AbortError") {
        return "cancelled";
      }
      // Fall through to direct download fallback
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const link = document.createElement("a");
    link.href = url;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  } finally {
    window.setTimeout(() => URL.revokeObjectURL(url), 1500);
  }
  return "downloaded";
}
