import { useRef, useState } from "react";
import type { ScanFoundResponse, ScanIdentifiedResponse } from "../types";
import {
  BrandWatermark,
  formatAvgFuelEconomy,
  formatLaunchPriceRange,
  formatUsedPriceRange,
  formatYearRangeDisplay,
  StarRatingDisplay,
  StatusCircleBadge,
} from "./carCardHelpers";

export interface WainkSummaryCardProps {
  result?: ScanFoundResponse | null;
  identifiedPreview?: ScanIdentifiedResponse | null;
  enrichError?: string | null;
  onRetryEnrich?: () => void;
  onOpenDetail?: () => void;
  onClose?: () => void;
}

type SummaryPage = "pricing" | "specs";

const SWIPE_THRESHOLD_PX = 32;
const DISMISS_SWIPE_Y_PX = 48;

interface KeyValueRowProps {
  label: string;
  value?: string;
  loading?: boolean;
  trailing?: React.ReactNode;
  hasDivider?: boolean;
}

function KeyValueRow({
  label,
  value,
  loading = false,
  trailing,
  hasDivider = true,
}: KeyValueRowProps) {
  return (
    <div
      className={`flex items-center justify-between gap-2.5 px-3 py-1.5 ${
        hasDivider ? "border-b border-[var(--waink-row-divider)]" : ""
      }`}
    >
      <span className="font-hud hud-text-legible shrink-0 text-[12.5px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
        {label}
      </span>
      <span className="flex min-w-0 items-center gap-1.5 text-right">
        {loading ? (
          <span
            aria-label="Memuat data"
            className="waink-skeleton-pulse inline-block h-3.5 w-24 rounded-[2px] bg-white/25"
          />
        ) : (
          <span className="font-hud hud-text-legible truncate tabular-nums text-[14px] font-extrabold tracking-[0.03em] uppercase text-[var(--waink-ink-primary)]">
            {value}
          </span>
        )}
        {trailing}
      </span>
    </div>
  );
}

export function WainkSummaryCard({
  result = null,
  identifiedPreview = null,
  enrichError = null,
  onRetryEnrich,
  onOpenDetail,
  onClose,
}: WainkSummaryCardProps) {
  const [page, setPage] = useState<SummaryPage>("pricing");
  const pointerStartRef = useRef<{ x: number; y: number } | null>(null);
  const didGestureRef = useRef(false);

  const identity = result?.identity ?? identifiedPreview?.identity;
  if (!identity) {
    return null;
  }

  const isEnriching = !result && Boolean(identifiedPreview);
  const hasEnrichError = isEnriching && Boolean(enrichError);
  const isMotorcycle = identity.vehicleType === "motorcycle";
  const vehicleBadge = isMotorcycle ? "MOTOR" : "MOBIL";
  const yearDisplay = formatYearRangeDisplay(identity.yearRange);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartRef.current = { x: e.clientX, y: e.clientY };
    didGestureRef.current = false;
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    if (pointerStartRef.current === null) {
      return;
    }
    const deltaX = e.clientX - pointerStartRef.current.x;
    const deltaY = e.clientY - pointerStartRef.current.y;
    pointerStartRef.current = null;

    // Swipe down to dismiss card quickly
    if (deltaY > DISMISS_SWIPE_Y_PX && Math.abs(deltaY) > Math.abs(deltaX)) {
      didGestureRef.current = true;
      onClose?.();
      return;
    }

    if (Math.abs(deltaX) < SWIPE_THRESHOLD_PX || isEnriching) {
      return;
    }
    didGestureRef.current = true;
    setPage(deltaX < 0 ? "specs" : "pricing");
  };

  const handlePointerCancel = () => {
    pointerStartRef.current = null;
    didGestureRef.current = false;
  };

  const handleBodyClick = () => {
    if (didGestureRef.current) {
      didGestureRef.current = false;
      return;
    }
    if (!isEnriching) {
      onOpenDetail?.();
    }
  };

  return (
    <section
      data-testid="waink-summary-card"
      data-progressive-stage={
        hasEnrichError ? "enrich-error" : isEnriching ? "enriching" : "found"
      }
      aria-label={`Ringkasan ${identity.make} ${identity.model}`}
      className="mx-auto w-full max-w-[352px] select-none"
    >
      {/* Compact Top Utility Strip: Pagination Dots (● ○) + DETAIL ↗ + Close (×) */}
      <div className="mb-1 flex items-center justify-between gap-1">
        <span
          className={`font-mono-code hud-text-legible rounded-[var(--r-hud)] bg-black/55 px-2 py-0.5 text-[10px] font-bold tracking-[0.07em] uppercase ${
            hasEnrichError
              ? "text-[var(--waink-amber)]"
              : "text-[var(--waink-ink-label)]"
          }`}
        >
          {hasEnrichError
            ? "GAGAL MUAT HARGA"
            : isEnriching
              ? "MEMUAT HARGA & BBM..."
              : `${vehicleBadge} LOCKED`}
        </span>

        <div className="flex items-center gap-0.5">
          {!isEnriching && (
            <div
              role="tablist"
              aria-label="Halaman kartu ringkasan WAiNK"
              className="flex items-center"
            >
              <button
                type="button"
                role="tab"
                aria-selected={page === "pricing"}
                aria-label="Harga bekas dan BBM"
                onClick={() => setPage("pricing")}
                className="flex h-[36px] w-[32px] cursor-pointer items-center justify-center"
              >
                <span
                  className={`block h-2 w-2 rounded-[var(--r-pill)] transition-colors ${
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
                className="flex h-[36px] w-[32px] cursor-pointer items-center justify-center"
              >
                <span
                  className={`block h-2 w-2 rounded-[var(--r-pill)] transition-colors ${
                    page === "specs"
                      ? "bg-[var(--waink-ink-primary)]"
                      : "border border-white/40 bg-[var(--waink-ink-muted)]"
                  }`}
                />
              </button>
            </div>
          )}

          {!isEnriching && onOpenDetail && (
            <button
              type="button"
              onClick={onOpenDetail}
              className="flex min-h-[36px] cursor-pointer items-center justify-center px-1"
            >
              <span className="font-hud inline-flex items-center rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-2.5 py-1 text-[11px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)]">
                DETAIL ↗
              </span>
            </button>
          )}

          {onClose && (
            <button
              type="button"
              data-testid="waink-card-close"
              aria-label="Tutup kartu hasil scan"
              onClick={onClose}
              className="font-hud flex h-[36px] w-[36px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-white/20 bg-[var(--waink-header-bg)] text-[16px] leading-none font-bold text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)]"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Sharp 3px GTA 6 WAiNK Compact Dock Frame */}
      <div className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)]">
        {/* Compact Solid Matte Charcoal Header (#24262E) + Brand Watermark */}
        <div
          onClick={!isEnriching ? onOpenDetail : undefined}
          className={`flex items-center justify-between gap-2 bg-[var(--waink-header-bg)] px-3 py-2 ${
            !isEnriching && onOpenDetail ? "cursor-pointer" : ""
          }`}
        >
          <div className="min-w-0">
            <div className="flex items-center gap-1.5">
              <p className="font-hud m-0 truncate text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
                {identity.make.toUpperCase()}
              </p>
              <span className="font-mono-code rounded-[2px] border border-white/15 bg-[var(--waink-icon-bg)] px-1 py-0.2 text-[9px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
                {vehicleBadge}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <h2 className="font-hud m-0 truncate text-[18px] leading-tight font-extrabold tracking-[0.04em] uppercase text-[var(--waink-ink-primary)]">
                {identity.model.toUpperCase()}
              </h2>
              {result?.rating && (
                <StarRatingDisplay rating={result.rating} compact />
              )}
            </div>
          </div>

          <BrandWatermark make={identity.make} />
        </div>

        {/* Frosted Translucent Body (SOLE glass surface — antislop R-10) */}
        <div
          data-testid="waink-card-body"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onClick={handleBodyClick}
          className={`touch-pan-y bg-[var(--waink-body-glass)] backdrop-blur-[14px] ${
            !isEnriching && onOpenDetail ? "cursor-pointer" : ""
          }`}
        >
          {hasEnrichError ? (
            <div
              role="alert"
              data-testid="waink-enrich-error"
              className="flex flex-col gap-2 px-3 py-2.5"
            >
              <KeyValueRow
                label="YEAR / ERA"
                value={yearDisplay}
                hasDivider={false}
              />
              <p className="m-0 text-center text-[11.5px] leading-snug text-[var(--waink-ink-label)]">
                {enrichError}
              </p>
              {onRetryEnrich && (
                <button
                  type="button"
                  data-testid="waink-retry-enrich"
                  onClick={onRetryEnrich}
                  className="font-hud min-h-[38px] w-full cursor-pointer rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-3 text-[11.5px] font-extrabold tracking-[0.07em] uppercase text-[var(--waink-screen-bg)] hover:opacity-90"
                >
                  COBA MUAT ULANG HARGA
                </button>
              )}
            </div>
          ) : isEnriching ? (
            <div role="tabpanel" aria-label="Memuat harga dan BBM">
              <KeyValueRow label="USED RANGE" loading />
              <KeyValueRow label="AVG BBM" loading />
              <KeyValueRow
                label="YEAR / ERA"
                value={yearDisplay}
                hasDivider={false}
              />
            </div>
          ) : page === "pricing" && result ? (
            <div role="tabpanel" aria-label="Harga bekas dan BBM">
              <KeyValueRow
                label="USED RANGE"
                value={formatUsedPriceRange(
                  result.pricingIdr.usedMin,
                  result.pricingIdr.usedMax,
                )}
              />
              <KeyValueRow
                label="AVG BBM"
                value={formatAvgFuelEconomy(result.specs.fuelEconomy)}
              />
              <KeyValueRow
                label="YEAR / STATUS"
                value={`${yearDisplay} · ${
                  result.pricingIdr.stillSoldNew ? "SOLD NEW" : "DISCONTINUED"
                }`}
                trailing={
                  <StatusCircleBadge
                    soldNew={result.pricingIdr.stillSoldNew}
                  />
                }
                hasDivider={false}
              />
            </div>
          ) : result ? (
            <div role="tabpanel" aria-label="Spesifikasi ringkas">
              <KeyValueRow
                label="TYPE"
                value={result.identity.bodyType.toUpperCase()}
              />
              <KeyValueRow
                label="ENGINE"
                value={result.specs.engine.toUpperCase()}
              />
              {isMotorcycle ? (
                <KeyValueRow
                  label="TRANSMISSION"
                  value={result.specs.transmission.toUpperCase()}
                />
              ) : (
                <KeyValueRow
                  label="SEATS"
                  value={String(result.specs.seats)}
                />
              )}
              <KeyValueRow
                label="LAUNCH NEW"
                value={formatLaunchPriceRange(result.pricingIdr.launchNewRange)}
                hasDivider={false}
              />
            </div>
          ) : null}
        </div>

        {/* Slim Bottom Interactive Full-Detail Bar */}
        {!isEnriching && onOpenDetail && (
          <button
            type="button"
            onClick={onOpenDetail}
            className="font-hud flex min-h-[38px] w-full cursor-pointer items-center justify-center border-t border-[var(--waink-row-divider)] bg-[var(--waink-header-bg)] px-3 text-[11.5px] font-extrabold tracking-[0.07em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)]"
          >
            TAP FOR FULL DETAIL →
          </button>
        )}
      </div>
    </section>
  );
}
