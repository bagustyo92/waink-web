import { MAX_SCAN_HISTORY_ENTRIES } from "../history/scanHistoryStore";
import type { CarProfile, ScanHistoryEntry } from "../types";
import {
  formatUpdatedAtId,
  formatUsedPriceRange,
  formatYearRangeDisplay,
  StarRatingDisplay,
  StatusCircleBadge,
} from "./carCardHelpers";

export interface ScanHistoryViewProps {
  entries: ScanHistoryEntry[];
  onBackToCamera: () => void;
  onSelectEntry: (profile: CarProfile) => void;
  onClearHistory: () => void;
  onOpenSearch?: () => void;
  onSignOut?: () => void;
}

export function ScanHistoryView({
  entries,
  onBackToCamera,
  onSelectEntry,
  onClearHistory,
  onOpenSearch,
  onSignOut,
}: ScanHistoryViewProps) {
  return (
    <main
      data-testid="scan-history-view"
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
            {onOpenSearch && (
              <button
                type="button"
                onClick={onOpenSearch}
                className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[12.5px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)]"
              >
                CARI
              </button>
            )}

            <button
              type="button"
              onClick={onClearHistory}
              disabled={entries.length === 0}
              className="font-hud inline-flex min-h-[44px] min-w-[44px] cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[12.5px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-panel-bg)] disabled:cursor-not-allowed disabled:opacity-45"
            >
              CLEAR HISTORY
            </button>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[480px] flex-col gap-3 px-3 py-3 pb-[max(24px,env(safe-area-inset-bottom))]">
        {/* Header & UU PDP Text-Only Privacy Note */}
        <section className="rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-3">
          <div className="flex items-center justify-between gap-2">
            <h1 className="font-hud text-[20px] leading-tight font-extrabold tracking-[0.05em] uppercase text-[var(--waink-ink-primary)]">
              SCAN HISTORY
            </h1>
            <span className="font-mono-code text-[12px] text-[var(--waink-ink-brand)]">
              {entries.length} / {MAX_SCAN_HISTORY_ENTRIES}
            </span>
          </div>
          <p className="mt-1 text-[12px] leading-snug text-[var(--waink-ink-muted)]">
            Riwayat tersimpan lokal di perangkat (teks saja, tanpa foto). Kamera
            paused saat membuka riwayat.
          </p>
        </section>

        {/* Empty State or Saved Car List */}
        {entries.length === 0 ? (
          <div className="rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-4 py-8 text-center">
            <p className="font-hud text-[16px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
              BELUM ADA RIWAYAT SCAN
            </p>
            <p className="mt-1.5 text-[12.5px] text-[var(--waink-ink-muted)]">
              Kembali ke kamera atau gunakan Cari Manual untuk melihat harga dan
              spek mobil.
            </p>
          </div>
        ) : (
          <ul className="m-0 flex list-none flex-col gap-2 p-0">
            {entries.map((entry) => {
              const { profile } = entry;
              const years = formatYearRangeDisplay(profile.identity.yearRange);
              return (
                <li key={profile.slug}>
                  <button
                    type="button"
                    onClick={() => onSelectEntry(profile)}
                    className="flex min-h-[44px] w-full cursor-pointer flex-col gap-1.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-3 text-left hover:bg-[var(--waink-header-bg)]"
                  >
                    <div className="flex w-full items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-hud truncate text-[11.5px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
                          {profile.identity.make.toUpperCase()}
                          {years ? ` · ${years}` : ""}
                        </p>
                        <p className="font-hud truncate text-[18px] leading-tight font-extrabold tracking-[0.04em] uppercase text-[var(--waink-ink-primary)]">
                          {profile.identity.model.toUpperCase()}
                        </p>
                        {profile.rating && (
                          <div className="mt-0.5">
                            <StarRatingDisplay rating={profile.rating} compact />
                          </div>
                        )}
                      </div>

                      <div className="flex shrink-0 items-center gap-2 pt-0.5">
                        <StatusCircleBadge
                          soldNew={profile.pricingIdr.stillSoldNew}
                        />
                      </div>
                    </div>

                    <div className="flex w-full items-center justify-between gap-2 border-t border-[var(--waink-border-subtle)] pt-1.5">
                      <span className="font-hud tabular-nums text-[14px] font-extrabold tracking-[0.03em] uppercase text-[var(--waink-ink-primary)]">
                        {formatUsedPriceRange(
                          profile.pricingIdr.usedMin,
                          profile.pricingIdr.usedMax,
                        )}
                      </span>
                      <span className="font-mono-code shrink-0 text-[11px] text-[var(--waink-ink-muted)]">
                        {formatUpdatedAtId(entry.savedAt)} →
                      </span>
                    </div>
                  </button>
                </li>
              );
            })}
          </ul>
        )}

        {/* Account Sign-Out safely placed inside History (freeing Camera HUD) */}
        {onSignOut && (
          <section className="mt-2 border-t border-[var(--waink-border-subtle)] pt-3">
            <button
              type="button"
              onClick={onSignOut}
              className="font-hud inline-flex min-h-[44px] w-full cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-4 text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-muted)] hover:border-[var(--waink-red)] hover:text-[var(--waink-ink-primary)]"
            >
              KELUAR AKUN
            </button>
          </section>
        )}
      </div>
    </main>
  );
}
