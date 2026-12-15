import { useEffect, useRef, useState } from "react";
import type { CameraClient, SessionInfo } from "../types";

export interface CameraShellProps {
  session: SessionInfo;
  cameraClient: CameraClient;
  noticeMessage: string | null;
  isScanning: boolean;
  onShutterPress: () => void;
  onSignOut: () => void;
}

export function CameraShell({
  session,
  cameraClient,
  noticeMessage,
  isScanning,
  onShutterPress,
  onSignOut,
}: CameraShellProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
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
            "Akses kamera ditolak atau tidak tersedia. Izinkan kamera di browser untuk mulai scan.",
          );
        }
      });

    return () => {
      cancelled = true;
      activeHandle?.stop();
    };
  }, [cameraClient]);

  const isExhausted = session.quotaRemaining <= 0;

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

      {/* Optional Camera Error or API Notice */}
      <div className="relative z-10 mx-auto flex w-full max-w-[340px] flex-col gap-2 px-4">
        {cameraError && (
          <div
            role="status"
            className="rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3.5 py-3 text-center text-[12.5px] text-[var(--waink-ink-label)]"
          >
            {cameraError}
          </div>
        )}

        {noticeMessage && (
          <div
            role="alert"
            className="rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-header-bg)] px-3.5 py-2.5 text-center text-[12.5px] text-[var(--waink-ink-primary)]"
          >
            {noticeMessage}
          </div>
        )}
      </div>

      {/* Bottom Minimal Controls matching GTA 6 WAiNK wireframe (>= 44px targets) */}
      <footer className="relative z-10 grid grid-cols-3 items-center px-4 pb-[max(20px,env(safe-area-inset-bottom))]">
        <div />

        <div className="flex justify-center">
          <button
            type="button"
            aria-label="Scan mobil"
            onClick={onShutterPress}
            disabled={isScanning}
            className="flex h-14 w-14 cursor-pointer items-center justify-center rounded-full border-[2.5px] border-[var(--waink-ink-primary)] bg-transparent p-1 transition-opacity active:opacity-75 disabled:opacity-50"
          >
            <span className="h-10 w-10 rounded-full bg-[var(--waink-ink-primary)]" />
          </button>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            onClick={onSignOut}
            className="font-hud min-h-[44px] cursor-pointer rounded-[var(--r-btn)] border border-[var(--waink-border-subtle)] bg-[var(--waink-hud-scrim)] px-4 text-[13px] font-bold tracking-[0.06em] uppercase text-[var(--waink-ink-label)] hover:bg-[var(--waink-header-bg)]"
          >
            KELUAR
          </button>
        </div>
      </footer>
    </main>
  );
}
