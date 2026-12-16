import { useEffect, useRef, useState } from "react";
import type {
  ArDetectorStatus,
  ArTrackerSnapshot,
  CameraClient,
  ScanResponse,
  SessionInfo,
} from "../types";
import { ArOverlay, type VideoViewportMetrics } from "./ArOverlay";
import { WainkSummaryCard } from "./WainkSummaryCard";

const INITIAL_VIEWPORT: VideoViewportMetrics = {
  videoWidth: 0,
  videoHeight: 0,
  containerWidth: 0,
  containerHeight: 0,
};

export interface CameraShellProps {
  session: SessionInfo;
  cameraClient: CameraClient;
  noticeMessage: string | null;
  noticeCanRetry?: boolean;
  isOffline?: boolean;
  isScanning: boolean;
  scanResult: ScanResponse | null;
  arSnapshot: ArTrackerSnapshot;
  arDetectorStatus: ArDetectorStatus;
  onShutterCapture: (videoElement: HTMLVideoElement) => void;
  onTestPhotoSelect: (file: File) => void;
  onDismissUnknown: () => void;
  onRetryNotice?: () => void;
  onDismissNotice?: () => void;
  onToggleArPause: () => void;
  onSelectArCar: (carId: string) => void;
  onVideoElementChange?: (videoElement: HTMLVideoElement | null) => void;
  onSignOut: () => void;
  onOpenDetail?: () => void;
  onOpenHistory?: () => void;
  onOpenSearch?: () => void;
  historyCount?: number;
}

function formatArStatusLine(
  detectorStatus: ArDetectorStatus,
  snapshot: ArTrackerSnapshot,
): string {
  if (detectorStatus === "fallback") {
    return "MANUAL SHUTTER MODE";
  }
  if (snapshot.paused) {
    return "DETECTION PAUSED";
  }
  if (detectorStatus === "loading") {
    return "LOADING AR DETECTOR...";
  }
  if (snapshot.cars.length > 0) {
    const noun = snapshot.cars.length === 1 ? "CAR" : "CARS";
    return `${snapshot.cars.length} ${noun} DETECTED · 1 ACTIVE FOCUS`;
  }
  return "LIVE AR READY · POINT AT CAR";
}

function SearchIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 20 20"
      className="h-4 w-4 shrink-0 fill-none stroke-current"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <circle cx="9" cy="9" r="5.5" />
      <path d="M13.2 13.2 17 17" />
    </svg>
  );
}

export function CameraShell({
  session,
  cameraClient,
  noticeMessage,
  noticeCanRetry = false,
  isOffline = false,
  isScanning,
  scanResult,
  arSnapshot,
  arDetectorStatus,
  onShutterCapture,
  onTestPhotoSelect,
  onDismissUnknown,
  onRetryNotice,
  onDismissNotice,
  onToggleArPause,
  onSelectArCar,
  onVideoElementChange,
  onOpenDetail,
  onOpenHistory,
  onOpenSearch,
  historyCount,
}: CameraShellProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [viewport, setViewport] =
    useState<VideoViewportMetrics>(INITIAL_VIEWPORT);

  useEffect(() => {
    const videoEl = videoRef.current;
    onVideoElementChange?.(videoEl);
    if (!videoEl) {
      return;
    }

    const syncViewport = () => {
      setViewport({
        videoWidth: videoEl.videoWidth,
        videoHeight: videoEl.videoHeight,
        containerWidth: videoEl.clientWidth,
        containerHeight: videoEl.clientHeight,
      });
    };

    syncViewport();
    videoEl.addEventListener("loadedmetadata", syncViewport);
    videoEl.addEventListener("resize", syncViewport);

    let observer: ResizeObserver | null = null;
    if (typeof ResizeObserver !== "undefined") {
      observer = new ResizeObserver(syncViewport);
      observer.observe(videoEl);
    }

    return () => {
      videoEl.removeEventListener("loadedmetadata", syncViewport);
      videoEl.removeEventListener("resize", syncViewport);
      observer?.disconnect();
      onVideoElementChange?.(null);
    };
  }, [onVideoElementChange]);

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
  }, [cameraClient, cameraAttempt]);

  const isExhausted = session.quotaRemaining <= 0;
  const showCenterScanningPill = isScanning && arSnapshot.phase !== "SCANNING";
  const arStatusLine = formatArStatusLine(arDetectorStatus, arSnapshot);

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

      {/* Responsive GTA 6 WAiNK AR Overlay (multi-car dashed + 1 solid white L-corner reticle) */}
      <ArOverlay
        cars={arSnapshot.cars}
        phase={arSnapshot.phase}
        paused={arSnapshot.paused}
        viewport={viewport}
        onSelectCar={onSelectArCar}
      />

      {/* Slim Anti-Slop Top HUD Strip (unobtrusive gradient scrim, zero heavy mismatched boxes) */}
      <header className="relative z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-black/60 via-black/25 to-transparent px-3.5 pt-[max(12px,env(safe-area-inset-top))] pb-3">
        <div className="flex min-w-0 items-center gap-2 rounded-[var(--r-hud)] bg-black/45 px-2.5 py-1.5 backdrop-blur-[4px]">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              arSnapshot.paused || arDetectorStatus === "fallback"
                ? "bg-[var(--waink-amber)]"
                : "bg-[var(--waink-green)]"
            }`}
          />
          <span className="font-hud hud-text-legible text-[12.5px] font-bold tracking-[0.07em] uppercase text-[var(--waink-ink-primary)]">
            WAiNK
          </span>
          <span aria-hidden="true" className="text-white/30">
            ·
          </span>
          <span
            className={`font-hud hud-text-legible tabular-nums text-[12.5px] font-bold tracking-[0.05em] uppercase ${
              isExhausted
                ? "text-[var(--waink-red)]"
                : "text-[var(--waink-ink-label)]"
            }`}
          >
            {session.quotaRemaining} / {session.dailyLimit} LEFT
          </span>
        </div>

        {onOpenSearch && (
          <button
            type="button"
            onClick={onOpenSearch}
            aria-label="Cari mobil manual"
            className="font-hud inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--r-btn)] border border-white/15 bg-black/45 px-3 text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] backdrop-blur-[4px] hover:bg-[var(--waink-header-bg)]"
          >
            <SearchIcon />
            <span>CARI</span>
          </button>
        )}
      </header>

      {/* Center Overlay Slot: Manual Scanning Indicator / GTA 6 WAiNK Summary Card / Non-Intrusive UNKNOWN & Notices */}
      <div className="pointer-events-none relative z-10 mx-auto flex w-full max-w-[360px] flex-col items-center gap-2.5 px-3">
        {showCenterScanningPill && (
          <div
            data-testid="scanning-indicator"
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex items-center gap-2 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2"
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
          <div className="pointer-events-auto flex w-full justify-center">
            <WainkSummaryCard
              key={`${scanResult.slug}:${scanResult.updatedAt}`}
              result={scanResult}
              onOpenDetail={onOpenDetail}
            />
          </div>
        )}

        {!isScanning && scanResult?.status === "UNKNOWN" && (
          <div
            data-testid="waink-unknown-banner"
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex w-full max-w-[336px] items-center justify-between gap-2 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2"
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

        {isOffline && (
          <div
            data-testid="offline-banner"
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex w-full max-w-[336px] items-center justify-between gap-2 rounded-[var(--r-hud)] border border-[var(--waink-amber)] bg-[var(--waink-header-bg)] px-3.5 py-2.5 text-[12px] text-[var(--waink-ink-primary)]"
          >
            <span>
              Koneksi internet terputus. Sambungkan kembali untuk memindai
              mobil.
            </span>
          </div>
        )}

        {cameraError && (
          <div
            data-testid="camera-error-banner"
            role="status"
            className="pointer-events-auto flex w-full max-w-[336px] flex-col gap-2.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-3 text-center text-[12.5px] text-[var(--waink-ink-label)]"
          >
            <p className="m-0">{cameraError}</p>
            <div className="flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setCameraAttempt((prev) => prev + 1)}
                className="font-hud min-h-[44px] cursor-pointer rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3 text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] hover:bg-[var(--waink-icon-bg)]"
              >
                COBA IZIN KAMERA
              </button>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="font-hud min-h-[44px] cursor-pointer rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-3 text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)] hover:opacity-90"
              >
                PILIH FOTO UJI
              </button>
            </div>
          </div>
        )}

        {noticeMessage && (
          <div
            role="alert"
            className="pointer-events-auto flex w-full max-w-[336px] flex-col gap-2.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-3 text-center text-[12.5px] text-[var(--waink-ink-primary)]"
          >
            <p className="m-0">{noticeMessage}</p>
            {(noticeCanRetry || onDismissNotice) && (
              <div className="flex flex-wrap items-center justify-center gap-2">
                {noticeCanRetry && onRetryNotice && (
                  <button
                    type="button"
                    onClick={onRetryNotice}
                    className="font-hud min-h-[44px] cursor-pointer rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-3.5 text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--waink-screen-bg)] hover:opacity-90"
                  >
                    COBA LAGI
                  </button>
                )}
                {onDismissNotice && (
                  <button
                    type="button"
                    onClick={onDismissNotice}
                    className="font-hud min-h-[44px] cursor-pointer rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3 text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-muted)] hover:text-[var(--waink-ink-primary)]"
                  >
                    TUTUP
                  </button>
                )}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Symmetric 3-Column Bottom Controls — Shutter strictly dead-center (anti-slop mobile balance) */}
      <footer className="relative z-10 flex flex-col gap-2 bg-gradient-to-t from-black/70 via-black/30 to-transparent px-3.5 pt-4 pb-[max(16px,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex min-w-0 items-center justify-start gap-1.5">
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              aria-label="Pilih foto uji"
              onChange={handleFileChange}
              className="sr-only"
            />
            {onOpenHistory && (
              <button
                type="button"
                onClick={onOpenHistory}
                className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-white/15 bg-black/50 px-2.5 text-[12px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
              >
                HISTORY
                {historyCount && historyCount > 0 ? ` (${historyCount})` : ""}
              </button>
            )}
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-white/15 bg-black/50 px-2.5 text-[12px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
            >
              FOTO
            </button>
          </div>

          <div className="flex shrink-0 justify-center">
            <button
              type="button"
              aria-label="Scan mobil"
              onClick={handleShutterClick}
              className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border-[2.5px] border-[var(--waink-ink-primary)] bg-transparent p-1 transition-opacity active:opacity-75"
            >
              <span className="h-10 w-10 rounded-full bg-[var(--waink-ink-primary)]" />
            </button>
          </div>

          <div className="flex min-w-0 items-center justify-end">
            <button
              type="button"
              aria-pressed={arSnapshot.paused}
              onClick={onToggleArPause}
              className={`font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border px-3 text-[12px] font-bold tracking-[0.05em] uppercase transition-colors ${
                arSnapshot.paused
                  ? "border-[var(--waink-amber)] bg-[var(--waink-header-bg)] text-[var(--waink-amber)]"
                  : "border-white/15 bg-black/50 text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
              }`}
            >
              {arSnapshot.paused ? "RESUME" : "PAUSE"}
            </button>
          </div>
        </div>

        <p
          data-testid="ar-status-line"
          className="font-mono-code hud-text-legible m-0 text-center text-[10.5px] tracking-[0.04em] uppercase text-[var(--waink-ink-label)]"
        >
          {arStatusLine}
        </p>
      </footer>
    </main>
  );
}
