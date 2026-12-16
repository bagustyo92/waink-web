import { useEffect, useRef } from "react";

export interface AuthGateProps {
  isVerifying: boolean;
  isRestoringSession?: boolean;
  errorMessage: string | null;
  showFallbackButton: boolean;
  onSignInClick: () => void;
  onMountFallbackButton?: (container: HTMLElement) => void;
}

function GoogleMark() {
  return (
    <svg
      width="18"
      height="18"
      viewBox="0 0 18 18"
      aria-hidden="true"
      className="shrink-0"
    >
      <path
        fill="#4285F4"
        d="M17.64 9.2c0-.64-.06-1.25-.16-1.84H9v3.48h4.84a4.14 4.14 0 0 1-1.8 2.72v2.26h2.92c1.7-1.57 2.68-3.88 2.68-6.62Z"
      />
      <path
        fill="#34A853"
        d="M9 18c2.43 0 4.47-.8 5.96-2.18l-2.92-2.26c-.8.54-1.84.86-3.04.86-2.34 0-4.32-1.58-5.03-3.71H.96v2.33A9 9 0 0 0 9 18Z"
      />
      <path
        fill="#FBBC05"
        d="M3.97 10.71a5.41 5.41 0 0 1 0-3.42V4.96H.96a9 9 0 0 0 0 8.08l3.01-2.33Z"
      />
      <path
        fill="#EA4335"
        d="M9 3.58c1.32 0 2.51.45 3.44 1.35l2.58-2.58C13.46.89 11.43 0 9 0A9 9 0 0 0 .96 4.96l3.01 2.33C4.68 5.16 6.66 3.58 9 3.58Z"
      />
    </svg>
  );
}

export function AuthGate({
  isVerifying,
  isRestoringSession = false,
  errorMessage,
  showFallbackButton,
  onSignInClick,
  onMountFallbackButton,
}: AuthGateProps) {
  const fallbackRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (showFallbackButton && fallbackRef.current && onMountFallbackButton) {
      onMountFallbackButton(fallbackRef.current);
    }
  }, [showFallbackButton, onMountFallbackButton]);

  if (isRestoringSession) {
    return (
      <main
        className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[var(--waink-screen-bg)] px-6 py-8 text-[var(--waink-ink-primary)]"
        data-testid="session-restoring"
      >
        <div className="flex flex-col items-center gap-4 text-center">
          <img
            src="/waink-logo.svg"
            alt="WAiNK 6-petal app icon"
            width={72}
            height={72}
            className="h-[72px] w-[72px] rounded-full"
          />
          <span className="font-hud text-[13px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
            MEMUAT SESI WAiNK...
          </span>
        </div>
      </main>
    );
  }

  return (
    <main
      className="flex min-h-[100dvh] w-full flex-col items-center justify-center bg-[var(--waink-screen-bg)] px-6 py-8 text-[var(--waink-ink-primary)]"
      data-testid="auth-gate"
    >
      <div className="flex w-full max-w-[320px] flex-col items-center text-center">
        {/* GTA 6 WAiNK 6-Petal Circular Icon (sole gradient surface per R-01) */}
        <img
          src="/waink-logo.svg"
          alt="WAiNK 6-petal app icon"
          width={84}
          height={84}
          className="h-[84px] w-[84px] rounded-full"
        />

        {/* Iconic Dark WAiNK Pill Label (ref-04) */}
        <span className="mt-4 inline-flex items-center rounded-[var(--r-pill)] border border-[var(--waink-pill-border)] bg-[var(--waink-icon-bg)] px-5 py-1 text-[13px] font-bold tracking-[0.04em] text-[var(--waink-ink-primary)]">
          WAiNK
        </span>

        <h1 className="font-hud mt-5 text-[18px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-label)]">
          INDONESIA CAR SCANNER
        </h1>

        <p className="mt-2 text-[13px] leading-relaxed text-[var(--waink-ink-muted)]">
          Arahkan kamera → cek pasaran bekas, harga rilis, status jual &amp;
          fitur mobil.
        </p>

        {/* High-Contrast Solid Google CTA (>= 48px touch target) */}
        <div className="mt-7 w-full">
          <button
            type="button"
            disabled={isVerifying}
            onClick={onSignInClick}
            className="flex min-h-[48px] w-full cursor-pointer items-center justify-center gap-3 rounded-[var(--r-btn)] bg-[var(--waink-ink-primary)] px-4 text-[14px] font-bold text-[var(--waink-screen-bg)] transition-opacity hover:opacity-95 active:opacity-85 disabled:cursor-wait disabled:opacity-70"
          >
            <GoogleMark />
            <span>
              {isVerifying
                ? "Memverifikasi sesi Google..."
                : "Lanjut dengan Google"}
            </span>
          </button>

          {showFallbackButton && (
            <div className="mt-3 flex flex-col items-center gap-2">
              <p className="text-[11px] text-[var(--waink-ink-muted)]">
                Browser memblokir popup otomatis — gunakan tombol Google di
                bawah:
              </p>
              <div
                ref={fallbackRef}
                data-testid="gis-fallback-button"
                className="flex min-h-[48px] w-full items-center justify-center"
              />
            </div>
          )}
        </div>

        {errorMessage && (
          <div
            role="alert"
            className="mt-4 flex w-full items-start gap-2.5 rounded-[var(--r-hud)] border border-[var(--waink-border-subtle)] bg-[var(--waink-panel-bg)] px-3 py-2.5 text-left text-[12px] text-[var(--waink-ink-label)]"
          >
            <span
              aria-hidden="true"
              className="mt-0.5 inline-flex h-4 w-4 shrink-0 items-center justify-center rounded-full bg-[var(--waink-icon-bg)] text-[10px] font-bold text-[var(--waink-red)]"
            >
              !
            </span>
            <span>{errorMessage}</span>
          </div>
        )}

        {/* Honest 2-Line UU PDP Privacy Notice */}
        <div className="mt-8 w-full border-t border-[var(--waink-border-subtle)] pt-5">
          <p className="font-hud text-[11px] font-bold tracking-[0.08em] uppercase text-[var(--waink-ink-brand)]">
            STATELESS · UU PDP COMPLIANT
          </p>
          <p className="mt-1.5 text-[11.5px] leading-snug text-[var(--waink-ink-muted)]">
            Login 1x → sesi aman tersimpan 30 hari.
            <br />
            Foto dibuang dari RAM · Tanpa OCR pelat.
          </p>
          <p className="font-mono-code mt-3 text-[10.5px] tracking-[0.04em] text-[var(--waink-ink-muted)]">
            KUOTA HARIAN: 15 SCAN
          </p>
        </div>
      </div>
    </main>
  );
}
