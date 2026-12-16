import { useRef, useState } from "react";
import type { ScanFoundResponse } from "../types";
import {
  BrandWatermark,
  formatLaunchPriceRange,
  formatUsedPriceRange,
  formatYearEra,
  StarRatingDisplay,
  StatusCircleBadge,
} from "./carCardHelpers";

export interface WainkSummaryCardProps {
  result: ScanFoundResponse;
  onOpenDetail?: () => void;
}

type SummaryPage = "pricing" | "specs";

const SWIPE_THRESHOLD_PX = 32;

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
        <span className="font-hud hud-text-legible truncate tabular-nums text-[15px] font-extrabold tracking-[0.03em] uppercase text-[var(--waink-ink-primary)]">
          {value}
        </span>
        {trailing}
      </span>
    </div>
  );
}

export function WainkSummaryCard({
  result,
  onOpenDetail,
}: WainkSummaryCardProps) {
  const [page, setPage] = useState<SummaryPage>("pricing");
  const pointerStartXRef = useRef<number | null>(null);
  const didSwipeRef = useRef(false);

  const handlePointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    pointerStartXRef.current = e.clientX;
    didSwipeRef.current = false;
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
    didSwipeRef.current = true;
    setPage(deltaX < 0 ? "specs" : "pricing");
  };

  const handlePointerCancel = () => {
    pointerStartXRef.current = null;
    didSwipeRef.current = false;
  };

  const handleBodyClick = () => {
    if (didSwipeRef.current) {
      didSwipeRef.current = false;
      return;
    }
    onOpenDetail?.();
  };

  return (
    <section
      data-testid="waink-summary-card"
      aria-label={`Ringkasan ${result.identity.make} ${result.identity.model}`}
      className="mx-auto w-full max-w-[336px] select-none"
    >
      {/* Top-Right Quick-Peek Pagination (● ○) + DETAIL ↗ pill matching GTA 6 WAiNK wireframe Screen B */}
      <div className="mb-1 flex items-center justify-end gap-1">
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

        {onOpenDetail && (
          <button
            type="button"
            onClick={onOpenDetail}
            className="flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center px-1"
          >
            <span className="font-hud inline-flex items-center rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-2.5 py-1 text-[11px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)]">
              DETAIL ↗
            </span>
          </button>
        )}
      </div>

      {/* Sharp 3px GTA 6 WAiNK Card Frame */}
      <div className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)]">
        {/* Solid Matte Charcoal Header (#24262E) + Monochrome Brand Watermark */}
        <div
          onClick={onOpenDetail}
          className={`flex items-center justify-between gap-2 bg-[var(--waink-header-bg)] px-3.5 py-2.5 ${
            onOpenDetail ? "cursor-pointer" : ""
          }`}
        >
          <div className="min-w-0">
            <p className="font-hud truncate text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
              {result.identity.make.toUpperCase()}
            </p>
            <h2 className="font-hud truncate text-[20px] leading-tight font-extrabold tracking-[0.04em] uppercase text-[var(--waink-ink-primary)]">
              {result.identity.model.toUpperCase()}
            </h2>
            {result.rating && (
              <div className="mt-0.5">
                <StarRatingDisplay rating={result.rating} compact />
              </div>
            )}
          </div>

          <BrandWatermark make={result.identity.make} />
        </div>

        {/* Frosted Translucent Body (SOLE glass surface — antislop R-10) */}
        <div
          data-testid="waink-card-body"
          onPointerDown={handlePointerDown}
          onPointerUp={handlePointerUp}
          onPointerCancel={handlePointerCancel}
          onClick={handleBodyClick}
          className={`touch-pan-y bg-[var(--waink-body-glass)] backdrop-blur-[14px] ${
            onOpenDetail ? "cursor-pointer" : ""
          }`}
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

        {/* Bottom Interactive Full-Detail Bar matching wireframe Screen B (>= 44px) */}
        {onOpenDetail && (
          <button
            type="button"
            onClick={onOpenDetail}
            className="font-hud flex min-h-[44px] w-full cursor-pointer items-center justify-center border-t border-[var(--waink-row-divider)] bg-[var(--waink-header-bg)] px-3 text-[12px] font-extrabold tracking-[0.07em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)]"
          >
            TAP FOR FULL DETAIL →
          </button>
        )}
      </div>
    </section>
  );
}
