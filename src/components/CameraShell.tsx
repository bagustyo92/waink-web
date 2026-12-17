import { useCallback, useEffect, useRef, useState } from "react";
import type {
  ArDetectorStatus,
  ArTrackerSnapshot,
  CameraClient,
  ScanIdentifiedResponse,
  ScanResponse,
  SessionInfo,
} from "../types";
import { ArOverlay, type VideoViewportMetrics } from "./ArOverlay";
import { WainkSummaryCard } from "./WainkSummaryCard";

export const HOLD_LOCK_DURATION_MS = 750;

/** Hold progress at which an extra frame is sampled; the final one is taken at 100% */
const LOCK_SAMPLE_POINTS = [0.3, 0.65] as const;

const LOCK_FLASH_MS = 450;
const LOCK_HINT_MS = 1400;

/** "flash" = green check on the button, "hint" = only the status line still says it is safe to let go */
type LockConfirmation = "none" | "flash" | "hint";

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
  identifiedPreview?: ScanIdentifiedResponse | null;
  enrichError?: string | null;
  onRetryEnrich?: () => void;
  arSnapshot: ArTrackerSnapshot;
  arDetectorStatus: ArDetectorStatus;
  onShutterCapture: (videoElement: HTMLVideoElement) => void;
  onLockFrameSample?: (videoElement: HTMLVideoElement) => void;
  onLockFrameDiscard?: () => void;
  onTestPhotoSelect: (file: File) => void;
  onDismissUnknown: () => void;
  onDismissResult?: () => void;
  onRetryNotice?: () => void;
  onDismissNotice?: () => void;
  onToggleArPause?: () => void;
  onSelectArCar: (carId: string) => void;
  onVideoElementChange?: (videoElement: HTMLVideoElement | null) => void;
  onSignOut: () => void;
  onOpenDetail?: () => void;
  onOpenHistory?: () => void;
  onOpenSearch?: () => void;
  historyCount?: number;
  holdLockDurationMs?: number;
}

function formatArStatusLine(params: {
  detectorStatus: ArDetectorStatus;
  snapshot: ArTrackerSnapshot;
  isLocking: boolean;
  lockProgress: number;
  isScanning: boolean;
  isEnriching: boolean;
  hasEnrichError: boolean;
  lockConfirmation: LockConfirmation;
}): string {
  const {
    detectorStatus,
    snapshot,
    isLocking,
    lockProgress,
    isScanning,
    isEnriching,
    hasEnrichError,
    lockConfirmation,
  } = params;

  if (isEnriching) {
    return "TERIDENTIFIKASI · MEMUAT HARGA...";
  }
  if (lockConfirmation !== "none") {
    return "TERKUNCI · BOLEH LEPAS & TURUNKAN HP";
  }
  if (isScanning) {
    return "MENGANALISIS KENDARAAN...";
  }
  if (hasEnrichError && !isLocking) {
    return "TERIDENTIFIKASI · HARGA GAGAL DIMUAT";
  }
  if (isLocking) {
    const pct = Math.min(100, Math.round(lockProgress * 100));
    return `LOCKING TARGET... ${pct}% (TAHAN)`;
  }
  if (detectorStatus === "fallback") {
    return "HOLD LOCK BUTTON TO SCAN VEHICLE";
  }
  if (detectorStatus === "loading") {
    return "LOADING AR DETECTOR... · HOLD TO LOCK READY";
  }
  if (snapshot.cars.length > 0) {
    const active = snapshot.cars.find((c) => c.isActive);
    const kind = active?.vehicleType === "motorcycle" ? "MOTOR" : "MOBIL";
    const countLabel =
      snapshot.cars.length === 1
        ? `1 ${kind} TARGET`
        : `${snapshot.cars.length} TARGETS · ${kind} FOCUS`;
    return `${countLabel} · HOLD LOCK TO SCAN`;
  }
  return "AIM AT MOBIL / MOTOR · HOLD LOCK TO SCAN";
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

function TargetLockIcon({ active }: { active: boolean }) {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className={`h-6 w-6 fill-none stroke-current transition-transform duration-150 ${
        active ? "scale-90" : "scale-100"
      }`}
      strokeWidth="2.1"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M4 8V5a1 1 0 0 1 1-1h3" />
      <path d="M16 4h3a1 1 0 0 1 1 1v3" />
      <path d="M20 16v3a1 1 0 0 1-1 1h-3" />
      <path d="M8 20H5a1 1 0 0 1-1-1v-3" />
      <circle cx="12" cy="12" r="3.2" />
      <path d="M12 6.5v1.5M12 16v1.5M6.5 12H8M16 12h1.5" />
    </svg>
  );
}

function LockedCheckIcon() {
  return (
    <svg
      aria-hidden="true"
      viewBox="0 0 24 24"
      className="h-6 w-6 fill-none stroke-current"
      strokeWidth="3"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M5 12.5 10 17.5 19 7" />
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
  identifiedPreview = null,
  enrichError = null,
  onRetryEnrich,
  arSnapshot,
  arDetectorStatus,
  onShutterCapture,
  onLockFrameSample,
  onLockFrameDiscard,
  onTestPhotoSelect,
  onDismissUnknown,
  onDismissResult,
  onRetryNotice,
  onDismissNotice,
  onSelectArCar,
  onVideoElementChange,
  onOpenDetail,
  onOpenHistory,
  onOpenSearch,
  historyCount,
  holdLockDurationMs = HOLD_LOCK_DURATION_MS,
}: CameraShellProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [cameraAttempt, setCameraAttempt] = useState(0);
  const [viewport, setViewport] =
    useState<VideoViewportMetrics>(INITIAL_VIEWPORT);

  // Hold-to-Lock interaction state
  const [isLocking, setIsLocking] = useState(false);
  const [lockProgress, setLockProgress] = useState(0);
  const holdStartRef = useRef<number | null>(null);
  const holdRafRef = useRef<number | null>(null);
  const holdTimerRef = useRef<number | null>(null);
  const holdCompletedRef = useRef(false);
  const sampleTimersRef = useRef<number[]>([]);
  const confirmTimersRef = useRef<number[]>([]);
  const [lockConfirmation, setLockConfirmation] =
    useState<LockConfirmation>("none");

  const clearLockConfirmation = useCallback(() => {
    confirmTimersRef.current.forEach((id) => window.clearTimeout(id));
    confirmTimersRef.current = [];
    setLockConfirmation("none");
  }, []);

  const showLockConfirmation = useCallback(() => {
    clearLockConfirmation();
    setLockConfirmation("flash");
    confirmTimersRef.current = [
      window.setTimeout(() => setLockConfirmation("hint"), LOCK_FLASH_MS),
      window.setTimeout(() => setLockConfirmation("none"), LOCK_HINT_MS),
    ];
  }, [clearLockConfirmation]);

  const cancelHoldLock = useCallback(() => {
    holdStartRef.current = null;
    if (holdRafRef.current !== null && typeof cancelAnimationFrame === "function") {
      cancelAnimationFrame(holdRafRef.current);
      holdRafRef.current = null;
    }
    if (holdTimerRef.current !== null) {
      window.clearTimeout(holdTimerRef.current);
      holdTimerRef.current = null;
    }
    sampleTimersRef.current.forEach((id) => window.clearTimeout(id));
    sampleTimersRef.current = [];
    setIsLocking(false);
    setLockProgress(0);
  }, []);

  useEffect(
    () => () => {
      cancelHoldLock();
      clearLockConfirmation();
    },
    [cancelHoldLock, clearLockConfirmation],
  );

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

  const completeHoldLock = useCallback(() => {
    if (holdCompletedRef.current) {
      return;
    }
    holdCompletedRef.current = true;
    cancelHoldLock();
    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate([25, 35, 50]);
    }
    if (videoRef.current) {
      showLockConfirmation();
      onShutterCapture(videoRef.current);
    }
  }, [cancelHoldLock, onShutterCapture, showLockConfirmation]);

  const startHoldLock = useCallback(() => {
    if (isScanning || !videoRef.current) {
      return;
    }
    cancelHoldLock();
    clearLockConfirmation();
    onLockFrameDiscard?.();
    holdCompletedRef.current = false;
    const startTs = performance.now();
    holdStartRef.current = startTs;
    setIsLocking(true);
    setLockProgress(0.05);

    if (typeof navigator !== "undefined" && typeof navigator.vibrate === "function") {
      navigator.vibrate(12);
    }

    const tick = () => {
      if (holdStartRef.current === null) {
        return;
      }
      const elapsed = performance.now() - holdStartRef.current;
      const nextProgress = Math.min(1, elapsed / holdLockDurationMs);
      setLockProgress(nextProgress);
      if (nextProgress >= 1) {
        completeHoldLock();
        return;
      }
      holdRafRef.current = requestAnimationFrame(tick);
    };

    if (typeof requestAnimationFrame === "function") {
      holdRafRef.current = requestAnimationFrame(tick);
    }

    // Timers instead of RAF: a throttled RAF would skip the early, usually sharpest, samples
    sampleTimersRef.current = LOCK_SAMPLE_POINTS.map((point) =>
      window.setTimeout(() => {
        if (videoRef.current) {
          onLockFrameSample?.(videoRef.current);
        }
      }, holdLockDurationMs * point),
    );

    // Reliable timer guard (ensures completion even when RAF is throttled or in tests)
    holdTimerRef.current = window.setTimeout(() => {
      if (holdStartRef.current !== null) {
        completeHoldLock();
      }
    }, holdLockDurationMs);
  }, [
    cancelHoldLock,
    clearLockConfirmation,
    completeHoldLock,
    holdLockDurationMs,
    isScanning,
    onLockFrameDiscard,
    onLockFrameSample,
  ]);

  const handleLockPointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.preventDefault();
    startHoldLock();
  };

  const handleLockPointerEnd = () => {
    // Letting go after the lock completed never cancels the scan
    if (!holdCompletedRef.current) {
      cancelHoldLock();
      onLockFrameDiscard?.();
    }
  };

  const handleLockKeyDown = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if ((e.key === " " || e.key === "Enter") && !e.repeat && !isLocking) {
      e.preventDefault();
      startHoldLock();
    }
  };

  const handleLockKeyUp = (e: React.KeyboardEvent<HTMLButtonElement>) => {
    if (e.key === " " || e.key === "Enter") {
      e.preventDefault();
      handleLockPointerEnd();
    }
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (file) {
      onTestPhotoSelect(file);
    }
  };

  const isExhausted = session.quotaRemaining <= 0;
  const hasPreviewCard =
    Boolean(identifiedPreview) && scanResult?.status !== "FOUND";
  const hasEnrichError = hasPreviewCard && Boolean(enrichError);
  const isEnriching = hasPreviewCard && !hasEnrichError;
  const hasVisibleCard =
    (scanResult?.status === "FOUND" && !isScanning) || hasPreviewCard;
  const isLockFlash = lockConfirmation === "flash";
  const arStatusLine = formatArStatusLine({
    detectorStatus: arDetectorStatus,
    snapshot: arSnapshot,
    isLocking,
    lockProgress,
    isScanning: isScanning && !isEnriching,
    isEnriching,
    hasEnrichError,
    lockConfirmation,
  });

  // SVG ring circumference for 68px lock button (radius = 30)
  const ringRadius = 30;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringDashOffset =
    ringCircumference * (1 - (isScanning || isLockFlash ? 1 : lockProgress));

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

      {/* Tap empty viewfinder backdrop to dismiss open summary card */}
      {hasVisibleCard && onDismissResult && (
        <button
          type="button"
          data-testid="viewfinder-dismiss-backdrop"
          aria-label="Ketuk area kamera untuk menutup kartu"
          onClick={onDismissResult}
          className="absolute inset-0 z-[4] cursor-default bg-transparent"
        />
      )}

      {/* Responsive GTA 6 WAiNK AR Overlay with GTA VI translucent gradient envelop */}
      <ArOverlay
        cars={arSnapshot.cars}
        phase={arSnapshot.phase}
        paused={arSnapshot.paused}
        lockProgress={lockProgress}
        isLocking={isLocking}
        isScanning={isScanning}
        hasResult={hasVisibleCard}
        viewport={viewport}
        onSelectCar={onSelectArCar}
      />

      {/* Slim Anti-Slop Top HUD Strip */}
      <header className="relative z-10 flex items-center justify-between gap-2 bg-gradient-to-b from-black/60 via-black/25 to-transparent px-3.5 pt-[max(12px,env(safe-area-inset-top))] pb-3">
        <div className="flex min-w-0 items-center gap-2 rounded-[var(--r-hud)] bg-black/45 px-2.5 py-1.5 backdrop-blur-[4px]">
          <span
            aria-hidden="true"
            className={`h-2 w-2 shrink-0 rounded-full ${
              isLocking || isScanning
                ? "bg-[#a78bfa]"
                : arDetectorStatus === "fallback"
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
            aria-label="Cari mobil atau motor manual"
            className="font-hud inline-flex min-h-[44px] min-w-[44px] shrink-0 cursor-pointer items-center justify-center gap-1.5 rounded-[var(--r-btn)] border border-white/15 bg-black/45 px-3 text-[12px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-primary)] backdrop-blur-[4px] hover:bg-[var(--waink-header-bg)]"
          >
            <SearchIcon />
            <span>CARI</span>
          </button>
        )}
      </header>

      {/* Bottom Dock Overlay Slot — keeps center viewfinder & locked vehicle 100% unobstructed */}
      <div className="pointer-events-none relative z-10 mx-auto mt-auto flex w-full max-w-[368px] flex-col items-center gap-2 px-3 pb-1">
        {hasVisibleCard && (
          <div className="pointer-events-auto flex w-full justify-center">
            <WainkSummaryCard
              key={
                scanResult?.status === "FOUND"
                  ? `${scanResult.slug}:${scanResult.updatedAt}`
                  : identifiedPreview?.slug ?? "enriching"
              }
              result={scanResult?.status === "FOUND" ? scanResult : null}
              identifiedPreview={identifiedPreview}
              enrichError={enrichError}
              onRetryEnrich={onRetryEnrich}
              onOpenDetail={onOpenDetail}
              onClose={onDismissResult}
            />
          </div>
        )}

        {!isScanning && !hasPreviewCard && scanResult?.status === "UNKNOWN" && (
          <div
            data-testid="waink-unknown-banner"
            role="status"
            aria-live="polite"
            className="pointer-events-auto flex w-full max-w-[352px] items-center justify-between gap-2 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2"
          >
            <div className="flex min-w-0 items-center gap-2.5">
              <span
                aria-hidden="true"
                className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-[var(--waink-icon-bg)] text-[11px] font-bold text-[var(--waink-amber)]"
              >
                ?
              </span>
              <p className="font-hud truncate text-[12.5px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)]">
                KENDARAAN TIDAK TERDETEKSI · ARAHKAN KE MOBIL / MOTOR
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
            className="pointer-events-auto flex w-full max-w-[352px] items-center justify-between gap-2 rounded-[var(--r-hud)] border border-[var(--waink-amber)] bg-[var(--waink-header-bg)] px-3.5 py-2.5 text-[12px] text-[var(--waink-ink-primary)]"
          >
            <span>
              Koneksi internet terputus. Sambungkan kembali untuk memindai
              kendaraan.
            </span>
          </div>
        )}

        {cameraError && (
          <div
            data-testid="camera-error-banner"
            role="status"
            className="pointer-events-auto flex w-full max-w-[352px] flex-col gap-2.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-3 text-center text-[12.5px] text-[var(--waink-ink-label)]"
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
            className="pointer-events-auto flex w-full max-w-[352px] flex-col gap-2.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-3 text-center text-[12.5px] text-[var(--waink-ink-primary)]"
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

      {/* Symmetric 3-Column Bottom Controls: HISTORY · [HOLD TO LOCK] · FOTO */}
      <footer className="relative z-10 flex flex-col gap-1.5 bg-gradient-to-t from-black/75 via-black/35 to-transparent px-3.5 pt-3 pb-[max(14px,env(safe-area-inset-bottom))]">
        <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
          <div className="flex min-w-0 items-center justify-start">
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
                className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-white/15 bg-black/50 px-3 text-[12px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
              >
                HISTORY
                {historyCount && historyCount > 0 ? ` (${historyCount})` : ""}
              </button>
            )}
          </div>

          {/* Center Tactical Hold-to-Lock Target Button */}
          <div className="flex shrink-0 flex-col items-center">
            <button
              type="button"
              data-testid="hold-lock-button"
              aria-label="Tahan untuk lock dan scan kendaraan"
              disabled={isScanning}
              onPointerDown={handleLockPointerDown}
              onPointerUp={handleLockPointerEnd}
              onPointerLeave={handleLockPointerEnd}
              onPointerCancel={handleLockPointerEnd}
              onKeyDown={handleLockKeyDown}
              onKeyUp={handleLockKeyUp}
              onContextMenu={(e) => e.preventDefault()}
              className={`relative flex h-[68px] w-[68px] touch-none select-none cursor-pointer items-center justify-center rounded-full bg-black/55 text-[var(--waink-ink-primary)] backdrop-blur-[4px] transition-transform ${
                isLocking ? "scale-95" : "scale-100"
              } disabled:cursor-wait disabled:opacity-80`}
            >
              {/* Circular Lock Progress Ring */}
              <svg
                aria-hidden="true"
                viewBox="0 0 68 68"
                className="pointer-events-none absolute inset-0 h-full w-full -rotate-90"
              >
                <defs>
                  <linearGradient
                    id="waink-lock-ring-grad"
                    x1="0%"
                    y1="0%"
                    x2="100%"
                    y2="100%"
                  >
                    <stop offset="0%" stopColor="#60a5fa" />
                    <stop offset="50%" stopColor="#a78bfa" />
                    <stop offset="100%" stopColor="#f472b6" />
                  </linearGradient>
                </defs>
                <circle
                  cx="34"
                  cy="34"
                  r={ringRadius}
                  fill="none"
                  stroke="rgba(255,255,255,0.28)"
                  strokeWidth="3"
                />
                <circle
                  cx="34"
                  cy="34"
                  r={ringRadius}
                  fill="none"
                  stroke={
                    isLockFlash
                      ? "var(--waink-green)"
                      : "url(#waink-lock-ring-grad)"
                  }
                  strokeWidth="3.5"
                  strokeLinecap="round"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringDashOffset}
                />
              </svg>

              {isScanning && !isLockFlash && (
                <span
                  aria-hidden="true"
                  data-testid="lock-spinner"
                  className="pointer-events-none absolute inset-[7px] animate-spin rounded-full border-2 border-transparent border-t-white/80 motion-reduce:animate-none"
                />
              )}

              <span
                data-testid="lock-button-core"
                data-lock-state={
                  isLockFlash
                    ? "locked"
                    : isScanning
                      ? "scanning"
                      : isLocking
                        ? "locking"
                        : "ready"
                }
                className={`flex h-12 w-12 items-center justify-center rounded-full border transition-colors ${
                  isLockFlash
                    ? "border-[var(--waink-green)] bg-[var(--waink-green)] text-[var(--waink-screen-bg)]"
                    : isLocking || isScanning
                      ? "border-[#a78bfa]/70 bg-[#a78bfa]/25 text-white"
                      : "border-white/25 bg-[var(--waink-header-bg)]/90 text-white"
                }`}
              >
                {isLockFlash ? (
                  <LockedCheckIcon />
                ) : (
                  <TargetLockIcon active={isLocking || isScanning} />
                )}
              </span>
            </button>
          </div>

          <div className="flex min-w-0 items-center justify-end">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="font-hud min-h-[44px] min-w-[44px] cursor-pointer rounded-[var(--r-btn)] border border-white/15 bg-black/50 px-3 text-[12px] font-bold tracking-[0.05em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
            >
              FOTO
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
