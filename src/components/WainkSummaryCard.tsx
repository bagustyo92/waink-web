import { useRef, useState } from "react";
import type { ScanFoundResponse } from "../types";

export interface WainkSummaryCardProps {
  result: ScanFoundResponse;
}

type SummaryPage = "pricing" | "specs";

const SWIPE_THRESHOLD_PX = 32;

function formatIdrShortAmount(amountIdr: number): string {
  if (amountIdr >= 1_000_000_000) {
    const billions = amountIdr / 1_000_000_000;
    const formatted =
      billions % 1 === 0 ? billions.toFixed(0) : billions.toFixed(2);
    return `${formatted} M`;
  }
  const millions = Math.round(amountIdr / 1_000_000);
  return `${millions} JT`;
}

function formatUsedPriceRange(usedMin: number, usedMax: number): string {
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

function formatLaunchPriceRange(raw: string): string {
  const cleaned = raw.trim().toUpperCase();
  if (!cleaned) {
    return "—";
  }
  return cleaned.startsWith("RP") ? cleaned : `RP ${cleaned}`;
}

function formatYearEra(yearRange: string, confidence: number): string {
  const formattedYears = yearRange.replace(/\s*[-–]\s*/, " – ");
  const confidencePct = Math.round(confidence * 100);
  return `${formattedYears} · ${confidencePct}%`;
}

function BrandWatermark({ make }: { make: string }) {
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

function StatusCircleBadge({ soldNew }: { soldNew: boolean }) {
  if (soldNew) {
    return (
      <span
        data-testid="status-icon-sold-new"
        aria-label="Masih dijual baru"
        className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)]"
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
      className="inline-flex h-[22px] w-[22px] shrink-0 items-center justify-center rounded-full border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)]"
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

interface KeyValueRowProps {
  label: string;
  value: string;
  trailing?: React.ReactNode;
  hasDivider?: boolean;
}

function KeyValueRow({
  label,
  value,
  trailing,
  hasDivider = true,
}: KeyValueRowProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 ${
        hasDivider ? "border-b border-[var(--waink-row-divider)]" : ""
      }`}
    >
      <span className="font-hud hud-text-legible text-[14px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
        {label}
      </span>
      <span className="flex min-w-0 items-center gap-2 text-right">
        <span className="font-hud hud-text-legible truncate text-[15px] font-extrabold tracking-[0.03em] uppercase text-[var(--waink-ink-primary)]">
          {value}
        </span>
        {trailing}
      </span>
    </div>
  );
}

export function WainkSummaryCard({ result }: WainkSummaryCardProps) {
  const [page, setPage] = useState<SummaryPage>("pricing");
  const pointerStartXRef = useRef<number | null>(null);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartXRef.current = e.clientX;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartXRef.current === null) {
      return;
    }
    const deltaX = e.clientX - pointerStartXRef.current;
    pointerStartXRef.current = null;

    if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX) {
      return;
    }
    setPage(deltaX < 0 ? "specs" : "pricing");
  };

  const handlePointerCancel = () => {
    pointerStartXRef.current = null;
  };

  return (
    <section
      data-testid="waink-summary-card"
      aria-label={`Ringkasan ${result.identity.make} ${result.identity.model}`}
      className="mx-auto w-full max-w-[336px] select-none"
    >
      {/* Top-Right Quick-Peek Pagination (● ○) matching GTA 6 WAiNK ref-02/03 */}
      <div className="mb-1 flex items-center justify-end">
        <div
          role="tablist"
          aria-label="Halaman kartu ringkasan WAiNK"
          className="flex items-center"
        >
          <button
            type="button"
            role="tab"
            aria-selected={page === "pricing"}
            aria-label="Harga bekas dan status"
            onClick={() => setPage("pricing")}
            className="flex h-[44px] w-[44px] cursor-pointer items-center justify-center"
          >
            <span
              className={`block h-2.5 w-2.5 rounded-[var(--r-pill)] transition-colors ${
                page === "pricing"
                  ? "bg-[var(--waink-ink-primary)]"
                  : "border border-white/40 bg-[var(--waink-ink-muted)]"
              }`}
            />
          </button>

          <button
            type="button"
            role="tab"
            aria-selected={page === "specs"}
            aria-label="Spesifikasi ringkas"
            onClick={() => setPage("specs")}
            className="flex h-[44px] w-[44px] cursor-pointer items-center justify-center"
          >
            <span
              className={`block h-2.5 w-2.5 rounded-[var(--r-pill)] transition-colors ${
                page === "specs"
                  ? "bg-[var(--waink-ink-primary)]"
                  : "border border-white/40 bg-[var(--waink-ink-muted)]"
              }`}
            />
          </button>
        </div>
      </div>

      {/* Sharp 3px GTA 6 WAiNK Card Frame */}
      <div className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)]">
        {/* Solid Matte Charcoal Header (#24262E) + Monochrome Brand Watermark */}
        <div className="flex items-center justify-between gap-2 bg-[var(--waink-header-bg)] px-3.5 py-2.5">
          <div className="min-w-0">
            <p className="font-hud truncate text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
              {result.identity.make.toUpperCase()}
            </p>
            <h2 className="font-hud truncate text-[20px] leading-tight font-extrabold tracking-[0.04em] uppercase text-[var(--waink-ink-primary)]">
              {result.identity.model.toUpperCase()}
            </h2>
          </div>

          <BrandWatermark make={result.identity.make} />
        </div>

        {/* Frosted Translucent Body (SOLE glass surface — antislop R-10) */}
        <div
          data-testid="waink-card-body"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          className="touch-pan-y bg-[var(--waink-body-glass)] backdrop-blur-[14px]"
        >
          {page === "pricing" ? (
            <div role="tabpanel" aria-label="Harga bekas dan status">
              <KeyValueRow
                label="USED RANGE"
                value={formatUsedPriceRange(
                  result.pricingIdr.usedMin,
                  result.pricingIdr.usedMax,
                )}
              />
              <KeyValueRow
                label="NEW STATUS"
                value={
                  result.pricingIdr.stillSoldNew ? "SOLD NEW" : "DISCONTINUED"
                }
                trailing={
                  <StatusCircleBadge
                    soldNew={result.pricingIdr.stillSoldNew}
                  />
                }
              />
              <KeyValueRow
                label="YEAR / ERA"
                value={formatYearEra(
                  result.identity.yearRange,
                  result.identity.confidence,
                )}
                hasDivider={false}
              />
            </div>
          ) : (
            <div role="tabpanel" aria-label="Spesifikasi ringkas">
              <KeyValueRow
                label="TYPE"
                value={result.identity.bodyType.toUpperCase()}
              />
              <KeyValueRow
                label="ENGINE"
                value={result.specs.engine.toUpperCase()}
              />
              <KeyValueRow label="SEATS" value={String(result.specs.seats)} />
              <KeyValueRow
                label="LAUNCH NEW"
                value={formatLaunchPriceRange(result.pricingIdr.launchNewRange)}
                hasDivider={false}
              />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}
