import { useState } from "react";
import { buildMarketplaceLinks } from "../links/marketplaceLinks";
import type { CarProfile, FeatureItem } from "../types";
import {
  BrandWatermark,
  FeatureStatusBadge,
  formatAvgFuelEconomy,
  formatLaunchPriceRange,
  formatUpdatedAtId,
  formatUsedPriceRange,
  formatYearRangeDisplay,
  StarRatingDisplay,
  StatusCircleBadge,
} from "./carCardHelpers";
import { StoryShareModal } from "./StoryShareModal";

export interface DetailFeedback {
  tone: "warning" | "error" | "success";
  message: string;
}

export interface WainkDetailViewProps {
  profile: CarProfile;
  capturedPhotoUrl?: string | null;
  onBackToCamera: () => void;
  onRefresh: () => void;
  isRefreshing?: boolean;
  refreshFeedback?: DetailFeedback | null;
}

interface DetailRowProps {
  label: string;
  value: string;
  trailing?: React.ReactNode;
  hasDivider?: boolean;
  isMutedLabel?: boolean;
}

function DetailRow({
  label,
  value,
  trailing,
  hasDivider = true,
  isMutedLabel = false,
}: DetailRowProps) {
  return (
    <div
      className={`flex items-center justify-between gap-3 px-3.5 py-2.5 ${
        hasDivider ? "border-b border-[var(--waink-border-subtle)]" : ""
      }`}
    >
      <span
        className={`font-hud min-w-0 max-w-[46%] shrink-0 break-words text-[13.5px] font-bold tracking-[0.05em] uppercase ${
          isMutedLabel
            ? "text-[var(--waink-ink-brand)]"
            : "text-[var(--waink-ink-label)]"
        }`}
      >
        {label}
      </span>
      <span className="flex min-w-0 flex-1 items-center justify-end gap-2 text-right">
        <span className="font-hud min-w-0 break-words tabular-nums text-[14.5px] font-extrabold tracking-[0.03em] uppercase text-[var(--waink-ink-primary)]">
          {value}
        </span>
        {trailing}
      </span>
    </div>
  );
}

interface FeatureGroupSectionProps {
  title: string;
  items: FeatureItem[];
  hasDivider?: boolean;
}

function FeatureGroupSection({
  title,
  items,
  hasDivider = true,
}: FeatureGroupSectionProps) {
  return (
    <div
      className={`px-3.5 py-2.5 ${
        hasDivider ? "border-b border-[var(--waink-border-subtle)]" : ""
      }`}
    >
      <h3 className="font-hud mb-2 text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
        {title}
      </h3>
      {items.length === 0 ? (
        <p className="text-[12.5px] text-[var(--waink-ink-muted)]">
          Belum ada data fitur.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
          {items.map((item) => (
            <li
              key={`${title}-${item.name}`}
              className="flex items-center justify-between gap-2.5"
            >
              <span className="min-w-0 break-words text-[13px] leading-snug text-[var(--waink-ink-label)]">
                {item.name}
              </span>
              <FeatureStatusBadge status={item.status} />
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function WainkDetailView({
  profile,
  capturedPhotoUrl = null,
  onBackToCamera,
  onRefresh,
  isRefreshing = false,
  refreshFeedback = null,
}: WainkDetailViewProps) {
  const [otherInfoExpanded, setOtherInfoExpanded] = useState(false);
  const [isStoryOpen, setIsStoryOpen] = useState(false);

  const links = buildMarketplaceLinks(profile.identity, profile.quickLinks);
  const isMotorcycle = profile.identity.vehicleType === "motorcycle";
  const pros = profile.pros.slice(0, 2);
  const cons = profile.cons.slice(0, 2);
  const yearDisplay = formatYearRangeDisplay(profile.identity.yearRange);
  const avgFuelDisplay = formatAvgFuelEconomy(profile.specs.fuelEconomy);
  const subtitleParts = [
    isMotorcycle ? "MOTOR" : "MOBIL",
    profile.identity.make.toUpperCase(),
    profile.identity.generation
      ? `${profile.identity.generation.toUpperCase()}${yearDisplay ? ` (${yearDisplay})` : ""}`
      : yearDisplay,
    profile.identity.bodyType.toUpperCase(),
  ].filter(Boolean);

  const newStatusLabel = profile.pricingIdr.stillSoldNew
    ? profile.pricingIdr.currentNewOtr
      ? `SOLD NEW (${profile.pricingIdr.currentNewOtr})`
      : "SOLD NEW"
    : "DISCONTINUED";

  const feedbackBorderClass =
    refreshFeedback?.tone === "error"
      ? "border-[var(--waink-red)] text-[var(--waink-ink-primary)]"
      : refreshFeedback?.tone === "warning"
        ? "border-[var(--waink-amber)] text-[var(--waink-ink-primary)]"
        : refreshFeedback?.tone === "success"
          ? "border-[var(--waink-green)] text-[var(--waink-ink-primary)]"
          : "border-[var(--waink-border-subtle)] text-[var(--waink-ink-label)]";

  return (
    <main
      data-testid="waink-detail-view"
      className="min-h-[100dvh] w-full overflow-x-hidden bg-[var(--waink-screen-bg)] text-[var(--waink-ink-primary)]"
    >
      {/* Sticky Top Action Bar (>= 44px touch targets) */}
      <header className="sticky top-0 z-20 border-b border-[var(--waink-border-subtle)] bg-[var(--waink-screen-bg)]">
        <div className="mx-auto flex w-full max-w-[480px] items-center justify-between gap-2 px-3 py-2 pt-[max(10px,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onBackToCamera}
            className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 text-[13px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)]"
          >
            ← CAMERA
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => setIsStoryOpen(true)}
              className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-3 text-[12.5px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)] hover:opacity-90"
            >
              SHARE STORY
            </button>

            <button
              type="button"
              onClick={onRefresh}
              disabled={isRefreshing}
              className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[12.5px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-panel-bg)] disabled:cursor-not-allowed disabled:opacity-60"
            >
              {isRefreshing ? "REFRESHING..." : "↻ REFRESH"}
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3 px-3 py-3 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* Inline Refresh Feedback (Cooldown / 429 / Network / Updated) */}
        {refreshFeedback && (
          <div
            role={
              refreshFeedback.tone === "error" ||
              refreshFeedback.tone === "warning"
                ? "alert"
                : "status"
            }
            aria-live="polite"
            className={`rounded-[var(--r-hud)] border bg-[var(--waink-panel-bg)] px-3.5 py-2.5 text-[13px] leading-snug ${feedbackBorderClass}`}
          >
            {refreshFeedback.message}
          </div>
        )}

        {/* Solid WAiNK Header Block (#24262E + Visual Stars + Monochrome Brand Watermark) */}
        <section
          aria-label="Identitas mobil"
          className="flex items-center justify-between gap-3 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-3"
        >
          <div className="min-w-0">
            <p className="font-hud break-words text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
              {subtitleParts.join(" · ")}
            </p>
            <h1 className="font-hud mt-0.5 break-words text-[24px] leading-tight font-extrabold tracking-[0.04em] uppercase text-[var(--waink-ink-primary)]">
              {profile.identity.model.toUpperCase()}
            </h1>
            {profile.rating && (
              <div className="mt-1.5">
                <StarRatingDisplay rating={profile.rating} />
              </div>
            )}
          </div>
          <BrandWatermark make={profile.identity.make} />
        </section>

        {/* PRICING (IDR) Table */}
        <section
          aria-label="Pricing IDR"
          className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)]"
        >
          <div className="border-b border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2">
            <h2 className="font-hud text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
              PRICING (IDR)
            </h2>
          </div>

          <DetailRow
            label="USED MARKET"
            value={formatUsedPriceRange(
              profile.pricingIdr.usedMin,
              profile.pricingIdr.usedMax,
            )}
          />

          {profile.pricingIdr.variants.map((variant) => (
            <DetailRow
              key={`${variant.label}-${variant.min}-${variant.max}`}
              label={variant.label}
              value={formatUsedPriceRange(variant.min, variant.max)}
              isMutedLabel
            />
          ))}

          <DetailRow
            label="LAUNCH NEW"
            value={formatLaunchPriceRange(profile.pricingIdr.launchNewRange)}
          />

          <DetailRow
            label="NEW STATUS"
            value={newStatusLabel}
            trailing={
              <StatusCircleBadge soldNew={profile.pricingIdr.stillSoldNew} />
            }
            hasDivider={false}
          />
        </section>

        {/* CORE SPECS Table */}
        <section
          aria-label="Core specs"
          className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)]"
        >
          <div className="border-b border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2">
            <h2 className="font-hud text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
              CORE SPECS
            </h2>
          </div>

          <DetailRow label="ENGINE" value={profile.specs.engine} />
          <DetailRow label="TRANSMISSION" value={profile.specs.transmission} />
          {!isMotorcycle && (
            <DetailRow label="SEATS" value={`${profile.specs.seats} SEATS`} />
          )}
          <DetailRow
            label="AVG BBM"
            value={`${avgFuelDisplay}${
              avgFuelDisplay !== profile.specs.fuelEconomy.trim().toUpperCase()
                ? ` (${profile.specs.fuelEconomy})`
                : ""
            }`}
            hasDivider={false}
          />
        </section>

        {/* GENERAL FEATURES (3 Groups) */}
        <section
          aria-label="General features"
          className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2">
            <h2 className="font-hud text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
              GENERAL FEATURES
            </h2>
            <span className="font-hud text-[11px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-muted)]">
              ✓ STD · ◐ TRIM · ✕ NONE
            </span>
          </div>

          <FeatureGroupSection
            title="SAFETY & ADAS"
            items={profile.features.safety}
          />
          <FeatureGroupSection
            title="COMFORT & CONVENIENCE"
            items={profile.features.comfort}
          />
          <FeatureGroupSection
            title="INFOTAINMENT & LIGHTING"
            items={profile.features.infotainment}
            hasDivider={false}
          />
        </section>

        {/* PROS & CONS (Compact 2+2 max) */}
        {(pros.length > 0 || cons.length > 0) && (
          <section
            aria-label="Pros and cons"
            className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)]"
          >
            <div className="border-b border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2">
              <h2 className="font-hud text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
                PROS &amp; CONS
              </h2>
            </div>

            <div className="divide-y divide-[var(--waink-border-subtle)]">
              {pros.map((item) => (
                <div
                  key={`pro-${item}`}
                  className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] leading-snug text-[var(--waink-ink-label)]"
                >
                  <span
                    aria-hidden="true"
                    className="font-hud shrink-0 font-extrabold text-[var(--waink-green)]"
                  >
                    +
                  </span>
                  <span className="min-w-0 break-words">{item}</span>
                </div>
              ))}
              {cons.map((item) => (
                <div
                  key={`con-${item}`}
                  className="flex items-start gap-2.5 px-3.5 py-2.5 text-[13px] leading-snug text-[var(--waink-ink-label)]"
                >
                  <span
                    aria-hidden="true"
                    className="font-hud shrink-0 font-extrabold text-[var(--waink-red)]"
                  >
                    −
                  </span>
                  <span className="min-w-0 break-words">{item}</span>
                </div>
              ))}
            </div>
          </section>
        )}

        {/* OTHER INFO (Preview 1 Row + Show More so it's noticeable without clutter) */}
        {profile.ownershipCost && (
          <section
            data-testid="other-info-section"
            aria-label="Other info"
            className="overflow-hidden rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)]"
          >
            <div className="flex items-center justify-between gap-2 border-b border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2">
              <h2 className="font-hud text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
                OTHER INFO · RUNNING COST
              </h2>
              <span className="font-mono-code text-[10.5px] uppercase text-[var(--waink-ink-muted)]">
                EST. ID
              </span>
            </div>

            {/* Always-visible 1st preview row so user notices immediately */}
            <DetailRow
              label="PAJAK PKB / THN"
              value={profile.ownershipCost.taxAnnualIdr}
              hasDivider={otherInfoExpanded}
            />

            {otherInfoExpanded && (
              <>
                <DetailRow
                  label="SERVIS RUTIN / THN"
                  value={profile.ownershipCost.serviceAnnualIdr}
                />
                <DetailRow
                  label="EST. BBM / BLN"
                  value={profile.ownershipCost.fuelMonthlyIdr}
                  hasDivider={Boolean(profile.ownershipCost.notes)}
                />
                {profile.ownershipCost.notes && (
                  <p className="m-0 px-3.5 py-2 text-[12px] leading-snug text-[var(--waink-ink-muted)]">
                    {profile.ownershipCost.notes}
                  </p>
                )}
              </>
            )}

            <button
              type="button"
              aria-expanded={otherInfoExpanded}
              onClick={() => setOtherInfoExpanded((prev) => !prev)}
              className="font-hud flex min-h-[44px] w-full cursor-pointer items-center justify-center border-t border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[12px] font-bold tracking-[0.07em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-panel-bg)]"
            >
              {otherInfoExpanded
                ? "SHOW LESS ▴"
                : "SHOW MORE (SERVIS & BBM) ▾"}
            </button>
          </section>
        )}

        {/* 1-TAP MARKETPLACE DEEP-LINKS (>= 44px touch targets) */}
        <section aria-label="Marketplace links" className="flex flex-col gap-2">
          <h2 className="font-hud px-0.5 text-[12px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
            MARKETPLACE LISTINGS &amp; SPECS (1-TAP)
          </h2>

          <a
            href={links.fbMarketplace}
            target="_blank"
            rel="noopener noreferrer"
            className="font-hud inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-4 text-[14px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)] no-underline hover:opacity-90"
          >
            FB MARKETPLACE ↗
          </a>

          <div
            className={links.mobil123 ? "grid grid-cols-2 gap-2" : "flex flex-col gap-2"}
          >
            <a
              href={links.olx}
              target="_blank"
              rel="noopener noreferrer"
              className="font-hud inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[13.5px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] no-underline hover:bg-[var(--waink-panel-bg)]"
            >
              OLX ↗
            </a>

            {links.mobil123 && (
              <a
                href={links.mobil123}
                target="_blank"
                rel="noopener noreferrer"
                className="font-hud inline-flex min-h-[44px] min-w-[44px] items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[13.5px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] no-underline hover:bg-[var(--waink-panel-bg)]"
              >
                MOBIL123 ↗
              </a>
            )}
          </div>

          <a
            href={links.oto}
            target="_blank"
            rel="noopener noreferrer"
            className="font-hud inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-4 text-[13.5px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] no-underline hover:bg-[var(--waink-panel-bg)]"
          >
            {isMotorcycle
              ? "OTO.COM MOTOR SPECS & REVIEW ↗"
              : "OTO.COM SPECS & REVIEW ↗"}
          </a>
        </section>

        {/* Footer Date + Camera Paused Note */}
        <footer className="pt-1 text-center">
          <p className="font-mono-code text-[11px] text-[var(--waink-ink-muted)]">
            Data: {formatUpdatedAtId(profile.updatedAt)} · Kamera paused (hemat
            baterai)
          </p>
        </footer>
      </div>

      {isStoryOpen && (
        <StoryShareModal
          profile={profile}
          capturedPhotoUrl={capturedPhotoUrl}
          onClose={() => setIsStoryOpen(false)}
        />
      )}
    </main>
  );
}
