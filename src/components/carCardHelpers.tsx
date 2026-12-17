import type { CarRating, FeatureStatus } from "../types";

const ID_SHORT_MONTHS = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "Mei",
  "Jun",
  "Jul",
  "Agu",
  "Sep",
  "Okt",
  "Nov",
  "Des",
] as const;

export function formatIdrShortAmount(amountIdr: number): string {
  if (amountIdr >= 1_000_000_000) {
    const billions = amountIdr / 1_000_000_000;
    const formatted =
      billions % 1 === 0 ? billions.toFixed(0) : billions.toFixed(2);
    return `${formatted} M`;
  }
  const millions = Math.round(amountIdr / 1_000_000);
  return `${millions} JT`;
}

export function formatUsedPriceRange(usedMin: number, usedMax: number): string {
  if (usedMin <= 0 && usedMax <= 0) {
    return "ESTIMASI BELUM TERSEDIA";
  }
  if (usedMin >= 1_000_000_000 && usedMax >= 1_000_000_000) {
    const minB = (usedMin / 1_000_000_000).toFixed(2).replace(/\.00$/, "");
    const maxB = (usedMax / 1_000_000_000).toFixed(2).replace(/\.00$/, "");
    return `RP ${minB} – ${maxB} M`;
  }
  if (usedMin < 1_000_000_000 && usedMax < 1_000_000_000) {
    const minJt = Math.round(usedMin / 1_000_000);
    const maxJt = Math.round(usedMax / 1_000_000);
    return minJt === maxJt ? `RP ${minJt} JT` : `RP ${minJt} – ${maxJt} JT`;
  }
  return `RP ${formatIdrShortAmount(usedMin)} – ${formatIdrShortAmount(usedMax)}`;
}

export function formatLaunchPriceRange(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) {
    return "—";
  }
  return cleaned.startsWith("RP") ? cleaned : `RP ${cleaned}`;
}

export function formatYearRangeDisplay(yearRange: string): string {
  return yearRange.trim().replace(/\s*[-–]\s*/, " – ");
}

export function formatYearEra(yearRange: string, confidence: number): string {
  const formattedYears = formatYearRangeDisplay(yearRange);
  const confidencePct = Math.round(confidence * 100);
  return `${formattedYears} · ${confidencePct}%`;
}

/**
 * Normalizes a fuel economy string into a compact average display, e.g.:
 * "12-15 km/L" -> "AVG ~13.5 KM/L"
 * "~42 km/L" -> "AVG ~42 KM/L"
 * "10 km/liter" -> "AVG 10 KM/L"
 */
export function formatAvgFuelEconomy(raw: string): string {
  const cleaned = raw.trim();
  if (!cleaned) {
    return "—";
  }

  // If already mentions kWh or charge (EV), keep compact uppercase
  if (/kwh|charge|cas|listrik/i.test(cleaned)) {
    return cleaned.toUpperCase();
  }

  // Match range like "12-15 km/L" or "12 - 15 km/liter"
  const rangeMatch =
    /(\d+(?:[.,]\d+)?)\s*[-–]\s*(\d+(?:[.,]\d+)?)\s*km\s*\/\s*(?:l|liter)/i.exec(
      cleaned,
    );
  if (rangeMatch?.[1] && rangeMatch[2]) {
    const low = Number.parseFloat(rangeMatch[1].replace(",", "."));
    const high = Number.parseFloat(rangeMatch[2].replace(",", "."));
    if (Number.isFinite(low) && Number.isFinite(high)) {
      const avg = (low + high) / 2;
      const avgText = Number.isInteger(avg) ? String(avg) : avg.toFixed(1);
      return `~${avgText} KM/L`;
    }
  }

  // Match single value like "~10 km/L" or "10 km/liter"
  const singleMatch = /~?\s*(\d+(?:[.,]\d+)?)\s*km\s*\/\s*(?:l|liter)/i.exec(
    cleaned,
  );
  if (singleMatch?.[1]) {
    const val = singleMatch[1].replace(",", ".");
    return `~${val} KM/L`;
  }

  return cleaned.toUpperCase();
}

/**
 * Formats an ISO date timestamp into Indonesian short date in WIB (UTC+7),
 * e.g. "2026-12-15T05:00:00.000Z" -> "15 Des 2026".
 */
export function formatUpdatedAtId(isoString: string): string {
  const timestamp = Date.parse(isoString);
  if (!Number.isFinite(timestamp)) {
    return isoString || "—";
  }
  // Shift to Asia/Jakarta (UTC+7) deterministically without host ICU variance
  const wibDate = new Date(timestamp + 7 * 60 * 60 * 1000);
  const day = wibDate.getUTCDate();
  const month = ID_SHORT_MONTHS[wibDate.getUTCMonth()] ?? "";
  const year = wibDate.getUTCFullYear();
  return `${day} ${month} ${year}`;
}

export function BrandWatermark({ make }: { make: string }) {
  const normalized = make.trim().toLowerCase();

  if (normalized.includes("mitsubishi")) {
    return (
      <svg
        data-testid="waink-brand-watermark"
        aria-hidden="true"
        viewBox="0 0 64 52"
        className="pointer-events-none h-11 w-14 shrink-0 fill-white opacity-[0.16]"
      >
        <polygon points="32,2 42,20 32,29 22,20" />
        <polygon points="30,30 12,30 4,46 22,46" />
        <polygon points="34,30 52,30 60,46 42,46" />
      </svg>
    );
  }

  if (normalized.includes("toyota")) {
    return (
      <svg
        data-testid="waink-brand-watermark"
        aria-hidden="true"
        viewBox="0 0 72 48"
        className="pointer-events-none h-11 w-16 shrink-0 fill-none stroke-white opacity-[0.16]"
        strokeWidth="3.2"
      >
        <ellipse cx="36" cy="24" rx="31" ry="19" />
        <ellipse cx="36" cy="24" rx="9" ry="18" />
        <ellipse cx="36" cy="18" rx="22" ry="7" />
      </svg>
    );
  }

  if (normalized.includes("honda")) {
    return (
      <svg
        data-testid="waink-brand-watermark"
        aria-hidden="true"
        viewBox="0 0 60 50"
        className="pointer-events-none h-11 w-14 shrink-0 fill-white opacity-[0.16]"
      >
        <path d="M10 6h40c3 0 5 2 5 5l-3 28c-.4 3.5-3 5-6 5H14c-3 0-5.6-1.5-6-5L5 11c0-3 2-5 5-5Zm4 5 2 27h6l2-12h12l2 12h6l2-27h-7l-2 10H23l-2-10h-7Z" />
      </svg>
    );
  }

  if (normalized.includes("suzuki")) {
    return (
      <svg
        data-testid="waink-brand-watermark"
        aria-hidden="true"
        viewBox="0 0 56 52"
        className="pointer-events-none h-11 w-12 shrink-0 fill-white opacity-[0.16]"
      >
        <polygon points="28,3 48,16 32,27 48,37 28,49 8,36 24,25 8,15" />
      </svg>
    );
  }

  // Fallback monochrome embossed crest with uppercase brand monogram
  const monogram = make.trim().slice(0, 3).toUpperCase() || "CAR";
  return (
    <svg
      data-testid="waink-brand-watermark"
      aria-hidden="true"
      viewBox="0 0 68 46"
      className="pointer-events-none h-11 w-16 shrink-0 opacity-[0.16]"
    >
      <ellipse
        cx="34"
        cy="23"
        rx="30"
        ry="18"
        fill="none"
        stroke="#FFFFFF"
        strokeWidth="2.5"
      />
      <text
        x="34"
        y="29"
        textAnchor="middle"
        fill="#FFFFFF"
        fontSize="16"
        fontWeight="800"
        letterSpacing="1.5"
      >
        {monogram}
      </text>
    </svg>
  );
}

export function StatusCircleBadge({ soldNew }: { soldNew: boolean }) {
  if (soldNew) {
    return (
      <span
        data-testid="status-icon-sold-new"
        aria-label="Masih dijual baru"
        className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)]"
      >
        <svg
          aria-hidden="true"
          viewBox="0 0 16 16"
          className="h-3.5 w-3.5 fill-none stroke-[var(--waink-green)]"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <path d="M3.5 8.2 6.6 11.3 12.5 4.8" />
        </svg>
      </span>
    );
  }

  return (
    <span
      data-testid="status-icon-discontinued"
      aria-label="Sudah tidak dijual baru"
      className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)]"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 16 16"
        className="h-3.5 w-3.5 fill-none stroke-[var(--waink-red)]"
        strokeWidth="2.4"
        strokeLinecap="round"
      >
        <path d="M4.5 4.5 11.5 11.5M11.5 4.5 4.5 11.5" />
      </svg>
    </span>
  );
}

export function FeatureStatusBadge({ status }: { status: FeatureStatus }) {
  if (status === "standard") {
    return (
      <span
        data-testid="feature-status-standard"
        aria-label="Standard"
        className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)] text-[12px] leading-none font-bold text-[var(--waink-green)]"
      >
        ✓
      </span>
    );
  }

  if (status === "trim_only") {
    return (
      <span
        data-testid="feature-status-trim-only"
        aria-label="Trim tertentu"
        className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)] text-[12px] leading-none font-bold text-[var(--waink-amber)]"
      >
        ◐
      </span>
    );
  }

  return (
    <span
      data-testid="feature-status-unavailable"
      aria-label="Tidak tersedia"
      className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-[var(--r-pill)] border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)] text-[12px] leading-none font-bold text-[var(--waink-ink-muted)]"
    >
      ✕
    </span>
  );
}

function StarIcon({ filled }: { filled: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 16 16"
      className={`h-3 w-3 shrink-0 ${
        filled ? "fill-[var(--waink-amber)]" : "fill-white/20"
      }`}
    >
      <path d="M8 1.2l2.06 4.17 4.6.67-3.33 3.24.79 4.58L8 11.7l-4.12 2.16.79-4.58L1.34 6.04l4.6-.67L8 1.2z" />
    </svg>
  );
}

export function StarRatingDisplay({
  rating,
  compact = false,
}: {
  rating: CarRating;
  compact?: boolean;
}) {
  const roundedStars = Math.round(rating.score);

  return (
    <span
      data-testid={compact ? "car-rating-compact" : "car-rating-full"}
      aria-label={`Rating ${rating.score.toFixed(1)} dari 5 (${rating.sourceLabel})`}
      className="inline-flex flex-wrap items-center gap-1.5"
    >
      <span className="inline-flex items-center gap-0.5">
        {[1, 2, 3, 4, 5].map((index) => (
          <StarIcon key={index} filled={index <= roundedStars} />
        ))}
      </span>
      <span className="font-hud tabular-nums text-[12.5px] font-extrabold tracking-[0.04em] text-[var(--waink-ink-primary)]">
        {compact
          ? rating.score.toFixed(1)
          : `${rating.score.toFixed(1)} / 5`}
      </span>
      {!compact && (
        <span className="text-[11px] font-medium text-[var(--waink-ink-brand)]">
          · {rating.sourceLabel}
        </span>
      )}
    </span>
  );
}
