import { useEffect, useMemo, useRef, useState } from "react";
import {
  parseCustomCarQuery,
  searchIndonesiaCatalog,
  type CatalogCarEntry,
  type CatalogVehicleFilter,
} from "../search/indonesiaCarCatalog";
import type { ManualSearchRequest } from "../types";

export interface ManualSearchModalProps {
  isSearching: boolean;
  errorMessage: string | null;
  onClose: () => void;
  onSelectCar: (request: ManualSearchRequest) => void;
}

export function ManualSearchModal({
  isSearching,
  errorMessage,
  onClose,
  onSelectCar,
}: ManualSearchModalProps) {
  const [query, setQuery] = useState("");
  const [vehicleFilter, setVehicleFilter] =
    useState<CatalogVehicleFilter>("all");
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  const matches = useMemo(
    () => searchIndonesiaCatalog(query, 14, vehicleFilter),
    [query, vehicleFilter],
  );
  const customFallback = useMemo(
    () =>
      query.trim().length >= 3
        ? parseCustomCarQuery(
            query,
            vehicleFilter === "all" ? undefined : vehicleFilter,
          )
        : null,
    [query, vehicleFilter],
  );

  const handleSelectEntry = (entry: CatalogCarEntry) => {
    if (isSearching) {
      return;
    }
    onSelectCar({
      make: entry.make,
      model: entry.model,
      generation: entry.generation,
      yearStart: entry.yearStart,
      yearEnd: entry.yearEnd,
      bodyType: entry.bodyType,
      vehicleType: entry.vehicleType ?? "car",
    });
  };

  const handleSelectCustom = () => {
    if (isSearching || !customFallback) {
      return;
    }
    onSelectCar(customFallback);
  };

  return (
    <div
      data-testid="manual-search-modal"
      role="dialog"
      aria-modal="true"
      aria-label="Cari mobil secara manual"
      className="fixed inset-0 z-40 flex flex-col bg-[var(--waink-screen-bg)] text-[var(--waink-ink-primary)]"
    >
      {/* Top Bar */}
      <header className="border-b border-[var(--waink-border-subtle)] bg-[var(--waink-screen-bg)]">
        <div className="mx-auto flex w-full max-w-[480px] items-center gap-2 px-3 py-2 pt-[max(12px,env(safe-area-inset-top))]">
          <button
            type="button"
            onClick={onClose}
            disabled={isSearching}
            className="font-hud inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[13px] font-extrabold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)] disabled:opacity-50"
          >
            ← TUTUP
          </button>

          <div className="min-w-0 flex-1">
            <h1 className="font-hud truncate text-[18px] leading-tight font-extrabold tracking-[0.05em] uppercase text-[var(--waink-ink-primary)]">
              CARI MOBIL &amp; MOTOR
            </h1>
            <p className="m-0 truncate text-[11px] text-[var(--waink-ink-muted)]">
              0 token Vision · Cache hit tidak potong kuota
            </p>
          </div>
        </div>

        {/* Search Input + Vehicle Type Filter */}
        <div className="mx-auto flex w-full max-w-[480px] flex-col gap-2 px-3 pb-3">
          <div className="relative flex items-center">
            <input
              ref={inputRef}
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              disabled={isSearching}
              placeholder="Ketik mobil/motor, mis. Yaris, NMAX, Vario 160, Brio..."
              aria-label="Nama merek atau model mobil atau motor"
              className="min-h-[46px] w-full rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-2.5 text-[14px] text-[var(--waink-ink-primary)] placeholder:text-[var(--waink-ink-muted)] focus:border-[var(--waink-ink-primary)] focus:outline-none disabled:opacity-60"
            />
          </div>

          <div
            role="tablist"
            aria-label="Filter jenis kendaraan"
            className="grid grid-cols-3 gap-1.5"
          >
            {(
              [
                { value: "all", label: "SEMUA" },
                { value: "car", label: "MOBIL" },
                { value: "motorcycle", label: "MOTOR" },
              ] as const
            ).map((tab) => {
              const active = vehicleFilter === tab.value;
              return (
                <button
                  key={tab.value}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setVehicleFilter(tab.value)}
                  className={`font-hud min-h-[36px] cursor-pointer rounded-[var(--r-btn)] border text-[12px] font-bold tracking-[0.06em] uppercase transition-colors ${
                    active
                      ? "border-[var(--waink-ink-primary)] bg-[var(--waink-ink-primary)] text-[var(--waink-screen-bg)]"
                      : "border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] text-[var(--waink-ink-label)] hover:bg-[var(--waink-panel-bg)]"
                  }`}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>
      </header>

      {/* Results List */}
      <div className="mx-auto flex w-full max-w-[480px] flex-1 flex-col gap-2.5 overflow-y-auto px-3 py-3 pb-[max(24px,env(safe-area-inset-bottom))]">
        {isSearching && (
          <div
            role="status"
            aria-live="polite"
            className="flex items-center gap-2.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-3"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 animate-pulse rounded-full bg-[var(--waink-amber)]"
            />
            <span className="font-hud text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)]">
              MEMUAT DATA &amp; HARGA PASAR MOBIL...
            </span>
          </div>
        )}

        {errorMessage && (
          <div
            role="alert"
            className="rounded-[var(--r-hud)] border border-[var(--waink-red)] bg-[var(--waink-panel-bg)] px-3.5 py-2.5 text-[13px] text-[var(--waink-ink-primary)]"
          >
            {errorMessage}
          </div>
        )}

        <p className="font-hud m-0 px-0.5 text-[11.5px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
          {query.trim()
            ? `PILIH GENERASI / MODEL (${matches.length})`
            : vehicleFilter === "motorcycle"
              ? "MOTOR POPULER INDONESIA"
              : vehicleFilter === "car"
                ? "MOBIL POPULER INDONESIA"
                : "MOBIL & MOTOR POPULER INDONESIA"}
        </p>

        {matches.length > 0 ? (
          <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
            {matches.map((entry) => (
              <li key={entry.id}>
                <button
                  type="button"
                  disabled={isSearching}
                  onClick={() => handleSelectEntry(entry)}
                  className="flex min-h-[52px] w-full cursor-pointer items-center justify-between gap-3 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-2.5 text-left hover:bg-[var(--waink-header-bg)] disabled:cursor-not-allowed disabled:opacity-60"
                >
                  <div className="min-w-0">
                    <p className="font-hud m-0 truncate text-[11.5px] font-bold tracking-[0.07em] uppercase text-[var(--waink-ink-brand)]">
                      {entry.vehicleType === "motorcycle" ? "MOTOR" : "MOBIL"} ·{" "}
                      {entry.make.toUpperCase()} · {entry.bodyType.toUpperCase()}
                    </p>
                    <p className="font-hud m-0 truncate text-[17px] leading-tight font-extrabold tracking-[0.03em] uppercase text-[var(--waink-ink-primary)]">
                      {entry.model.toUpperCase()}
                      {entry.nickname ? ` (${entry.nickname.toUpperCase()})` : ""}
                    </p>
                  </div>

                  <div className="shrink-0 text-right">
                    <p className="font-hud m-0 tabular-nums text-[13px] font-bold tracking-[0.04em] uppercase text-[var(--waink-ink-label)]">
                      {entry.yearStart} – {entry.yearEnd}
                    </p>
                    <p className="font-mono-code m-0 text-[10.5px] text-[var(--waink-ink-muted)]">
                      {entry.generation} →
                    </p>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className="rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-4 py-5 text-center">
            <p className="font-hud m-0 text-[14px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
              TIDAK ADA DI KATALOG CEPAT
            </p>
            <p className="mt-1 mb-0 text-[12px] text-[var(--waink-ink-muted)]">
              Ketik format Merek + Model (mis. &ldquo;Subaru WRX 2023&rdquo;) untuk cari langsung.
            </p>
          </div>
        )}

        {customFallback && (
          <button
            type="button"
            disabled={isSearching}
            onClick={handleSelectCustom}
            className="font-hud mt-1 flex min-h-[48px] w-full cursor-pointer items-center justify-between gap-2 rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2.5 text-left text-[13px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-panel-bg)] disabled:opacity-60"
          >
            <span className="truncate">
              CARI LANGSUNG: {customFallback.make.toUpperCase()}{" "}
              {customFallback.model.toUpperCase()} ({customFallback.yearStart}–
              {customFallback.yearEnd})
            </span>
            <span className="shrink-0 text-[var(--waink-ink-brand)]">→</span>
          </button>
        )}
      </div>
    </div>
  );
}
