import { useEffect, useRef, useState } from "react";
import type { CameraClient, ScanResponse, SessionInfo } from "../types";
import { WainkSummaryCard } from "./WainkSummaryCard";

export interface CameraShellProps {
  session: SessionInfo;
  cameraClient: CameraClient;
  noticeMessage: string | null;
  isScanning: boolean;
  scanResult: ScanResponse | null;
  onShutterCapture: (videoElement: HTMLVideoElement) => void;
  onTestPhotoSelect: (file: File) => void;
  onDismissUnknown: () => void;
  onSignOut: () => void;
  onOpenDetail?: () => void;
  onOpenHistory?: () => void;
  historyCount?: number;
}

export function CameraShell({
  session,
  cameraClient,
  noticeMessage,
  isScanning,
  scanResult,
  onShutterCapture,
  onTestPhotoSelect,
  onDismissUnknown,
  onSignOut,
  onOpenDetail,
  onOpenHistory,
  historyCount,
}: CameraShellProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);

  useEffect(() => {
    const videoEl = videoRef.current;
    if (!videoEl) {
      return;
    }

    let cancelled = false;
    let activeHandle: { stop(): void } | null = null;

    setCameraError(null);
    cameraClient
      .start(videoEl)
      .then((handle) => {
        if (cancelled) {
          handle.stop();
          return;
        }
        activeHandle = handle;
      })
      .catch(() => {
        if (!cancelled) {
          setCameraError(
            "Akses kamera ditolak atau tidak tersedia. Izinkan kamera atau gunakan tombol FOTO untuk foto uji.",
          );
        }
      });

    return () => {
      cancelled = true;
      activeHandle?.stop();
    };
  }, [cameraClient]);

  const isExhausted = session.quotaRemaining <= 0;

  const handleShutterClick = () => {
    if (videoRef.current) {
      onShutterCapture(videoRef.current);
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      onTestPhotoSelect(file);
    }
  };

  return (
    <main
      data-testid="camera-viewfinder"
      className="relative flex h-[100dvh] w-full flex-col justify-between overflow-hidden bg-[var(--waink-screen-bg)] text-[var(--waink-ink-primary)]"
    >
      {/* Full-Bleed Live Camera Feed */}
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        aria-label="WAiNK live camera viewfinder"
        className="absolute inset-0 h-full w-full object-cover"
      />

      {/* GTA 6 WAiNK White L-Corner Viewfinder Reticle (ref-06) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 flex items-center justify-center"
      >
        <div className="relative h-44 w-64">
          <span className="absolute top-0 left-0 h-6 w-6 border-t-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute top-0 right-0 h-6 w-6 border-t-[2.5px] border-r-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute bottom-0 left-0 h-6 w-6 border-b-[2.5px] border-l-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute right-0 bottom-0 h-6 w-6 border-r-[2.5px] border-b-[2.5px] border-[var(--waink-reticle)]" />
          <span className="absolute top-1/2 left-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-[var(--waink-reticle)]" />
        </div>
      </div>

      {/* Top Minimal Status Strip */}
      <header className="relative z-10 flex items-center justify-between px-4 pt-[max(16px,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2 rounded-[var(--r-hud)] bg-[var(--waink-hud-scrim)] px-3 py-1.5">
          <span
            aria-hidden="true"
            className="h-2 w-2 rounded-full bg-[var(--waink-green)]"
          />
          <span className="font-hud hud-text-legible text-[13px] font-bold tracking-[0.06em] uppercase">
            WAiNK LIVE
          </span>
        </div>

        <div className="rounded-[var(--r-hud)] bg-[var(--waink-hud-scrim)] px-3 py-1.5">
          <span
            className={`font-hud hud-text-legible text-[13px] font-bold tracking-[0.06em] uppercase ${
              isExhausted
                ? "text-[var(--waink-red)]"
                : "text-[var(--waink-ink-label)]"
            }`}
          >
            {session.quotaRemaining} / {session.dailyLimit} LEFT
          </span>
        </div>
      </header>

      {/* Center Overlay Slot: Scanning Indicator / GTA 6 WAiNK Summary Card / Non-Intrusive UNKNOWN & Notices */}
      <div className="relative z-10 mx-auto flex w-full max-w-[360px] flex-col items-center gap-2.5 px-3">
        {isScanning && (
          <div
            data-testid="scanning-indicator"
            role="status"
            aria-live="polite"
            className="flex items-center gap-2 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2"
          >
            <span
              aria-hidden="true"
              className="h-2 w-2 animate-pulse rounded-full bg-[var(--waink-amber)]"
            />
            <span className="font-hud text-[13px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-primary)]">
              SCANNING CAR...
            </span>
          </div>
        )}

        {!isScanning && scanResult?.status === "FOUND" && (
          <WainkSummaryCard
            key={`${scanResult.slug}:${scanResult.updatedAt}`}
            result={scanResult}
            onOpenDetail={onOpenDetail}
          />
        )}

        {!isScanning && scanResult?.status === "UNKNOWN" && (
          <div
            data-testid="waink-unknown-banner"
            role="status"
            aria-live="polite"
            className="flex w-full max-w-[336px] items-center justify-between gap-2 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--waink-icon-bg)] text-[11px] font-bold text-[var(--waink-amber)]"
              >
                ?
              </span>
              <p className="font-hud truncate text-[13px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
                MOBIL TIDAK TERDETEKSI · ARAHKAN KE BODI MOBIL
              </p>
            </div>
            <button
              type="button"
              onClick={onDismissUnknown}
              aria-label="Tutup notifikasi tidak terdeteksi"
              className="font-hud flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center text-[12px] font-bold uppercase text-[var(--waink-ink-muted)] hover:text-[var(--waink-ink-primary)]"
            >
              OK
            </button>
          </div>
        )}

        {cameraError && (
          <div
            role="status"
            className="w-full max-w-[336px] rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-2.5 text-center text-[12.5px] text-[var(--waink-ink-label)]"
          >
            {cameraError}
          </div>
        )}

        {noticeMessage && (
          <div
            role="alert"
            className="w-full max-w-[336px] rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2.5 text-center text-[12.5px] text-[var(--waink-ink-primary)]"
          >
            {noticeMessage}
          </div>
        )}
      </div>

      {/* Bottom Minimal Controls matching GTA 6 WAiNK wireframe (>= 44px targets) */}
      <footer className="relative z-10 flex items-center justify-between gap-2 px-3 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div className="flex min-w-0 items-center gap-1.5">
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            aria-label="Pilih foto uji"
            onChange={handleFileChange}
            className="sr-only"
          />
          <button
            type="button"
            disabled={isScanning}
            onClick={() => fileInputRef.current?.click()}
            className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-hud-scrim)] px-3 text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)] disabled:opacity-50"
          >
            FOTO
          </button>
          {onOpenHistory && (
            <button
              type="button"
              onClick={onOpenHistory}
              className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-hud-scrim)] px-2.5 text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
            >
              HISTORY{historyCount && historyCount > 0 ? ` (${historyCount})` : ""}
            </button>
          )}
        </div>

        <div className="flex shrink-0 justify-center">
          <button
            type="button"
            aria-label="Scan mobil"
            onClick={handleShutterClick}
            disabled={isScanning}
            className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border-[2.5px] border-[var(--waink-ink-primary)] bg-transparent p-1 transition-opacity active:opacity-75 disabled:opacity-50"
          >
            <span className="h-10 w-10 rounded-full bg-[var(--waink-ink-primary)]" />
          </button>
        </div>

        <div className="flex min-w-0 justify-end">
          <button
            type="button"
            onClick={onSignOut}
            className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-hud-scrim)] px-3 text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
          >
            KELUAR
          </button>
        </div>
      </footer>
    </main>
  );
}
