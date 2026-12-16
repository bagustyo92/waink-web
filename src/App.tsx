import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseJwtExpMs } from "./auth/jwtExp";
import { createBrowserImageProcessor } from "./capture/imageProcessor";
import { AuthGate } from "./components/AuthGate";
import { CameraShell } from "./components/CameraShell";
import type {
  ApiError,
  ApiErrorCode,
  CameraClient,
  GoogleAuthClient,
  ImageProcessor,
  PromptUnavailableReason,
  ScanResponse,
  SessionInfo,
  WainkApiClient,
} from "./types";

const SILENT_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before 1-hour expiry

export interface AppProps {
  authClient: GoogleAuthClient;
  apiClient: WainkApiClient;
  cameraClient: CameraClient;
  imageProcessor?: ImageProcessor;
  clock?: () => number;
}

function isAuthRejectionCode(code: ApiErrorCode): boolean {
  return code === "UNAUTHORIZED" || code === "FORBIDDEN_EMAIL";
}

function formatApiErrorMessage(error: ApiError, dailyLimit?: number): string {
  switch (error.code) {
    case "UNAUTHORIZED":
      return "Sesi Google tidak valid atau habis. Masuk ulang dengan Google.";
    case "FORBIDDEN_EMAIL":
      return "Akun Google ini belum masuk daftar akses WAiNK.";
    case "PAYLOAD_TOO_LARGE":
      return error.message || "Ukuran gambar terlalu besar (maksimal 1.5 MB).";
    case "INVALID_REQUEST":
      return error.message || "Gambar tidak dapat diproses. Coba ambil ulang.";
    case "RATE_LIMIT_EXCEEDED": {
      const resetNote = error.resetAt
        ? ` Reset: ${error.resetAt}.`
        : " Reset pukul 00:00 WIB.";
      if (error.scope === "global") {
        return `Kuota harian global WAiNK habis.${resetNote}`;
      }
      const limitLabel = dailyLimit ? ` (${dailyLimit} scan)` : "";
      return `Kuota harian kamu${limitLabel} sudah habis.${resetNote}`;
    }
    case "NETWORK_ERROR":
      return "Gagal terhubung ke server WAiNK API. Periksa koneksi internet.";
    default:
      return error.message || "Terjadi gangguan pada server WAiNK.";
  }
}

export function App({
  authClient,
  apiClient,
  cameraClient,
  imageProcessor,
  clock = () => Date.now(),
}: AppProps) {
  const resolvedImageProcessor = useMemo(
    () => imageProcessor ?? createBrowserImageProcessor(),
    [imageProcessor],
  );

  const [idToken, setIdToken] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [shellNotice, setShellNotice] = useState<string | null>(null);
  const [showFallbackButton, setShowFallbackButton] = useState(false);

  const activeSessionRef = useRef<SessionInfo | null>(null);
  activeSessionRef.current = session;

  const clockRef = useRef(clock);
  clockRef.current = clock;

  const sessionGenerationRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);

  const cancelInFlightScan = useCallback(() => {
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
  }, []);

  const resetToAuthGate = useCallback(
    (message: string | null) => {
      sessionGenerationRef.current += 1;
      cancelInFlightScan();
      setIsScanning(false);
      setIdToken(null);
      setSession(null);
      setScanResult(null);
      setShellNotice(null);
      setAuthError(message);
    },
    [cancelInFlightScan],
  );

  useEffect(() => () => cancelInFlightScan(), [cancelInFlightScan]);

  const verifyCredential = useCallback(
    async (credential: string) => {
      const wasAuthenticated = activeSessionRef.current !== null;
      if (!wasAuthenticated) {
        setIsVerifying(true);
      }
      setAuthError(null);

      const result = await apiClient.verifySession(credential);

      setIsVerifying(false);

      if (!result.ok) {
        if (wasAuthenticated && !isAuthRejectionCode(result.error.code)) {
          // Keep active camera session alive on transient network/server errors during silent refresh
          setShellNotice(formatApiErrorMessage(result.error));
          return;
        }

        resetToAuthGate(formatApiErrorMessage(result.error));
        return;
      }

      setIdToken(credential);
      setSession(result.data);
      setShowFallbackButton(false);
      setShellNotice(null);
    },
    [apiClient, resetToAuthGate],
  );

  useEffect(() => {
    authClient.initialize({
      onCredential: (credential) => {
        void verifyCredential(credential);
      },
      onPromptUnavailable: (reason: PromptUnavailableReason) => {
        if (activeSessionRef.current) {
          return;
        }
        if (reason === "unconfigured") {
          setShowFallbackButton(false);
          setAuthError(
            "Google Sign-In belum siap atau Client ID belum dikonfigurasi.",
          );
          return;
        }
        setShowFallbackButton(true);
      },
    });

    return () => {
      authClient.dispose();
    };
  }, [authClient, verifyCredential]);

  // Proactive silent token refresh before 1-hour expiry + hard expiry eviction
  useEffect(() => {
    if (!idToken) {
      return;
    }

    const expMs = parseJwtExpMs(idToken);
    if (expMs === null) {
      return;
    }

    const nowMs = clockRef.current();
    const refreshDelayMs = Math.max(0, expMs - nowMs - SILENT_REFRESH_BUFFER_MS);
    const expiryDelayMs = Math.max(0, expMs - nowMs);

    const refreshTimerId = window.setTimeout(() => {
      authClient.requestSilentRefresh();
    }, refreshDelayMs);

    const expiryTimerId = window.setTimeout(() => {
      resetToAuthGate("Sesi Google habis. Masuk ulang dengan Google.");
    }, expiryDelayMs);

    const handleVisibilityChange = () => {
      if (document.visibilityState !== "visible") {
        return;
      }
      const remainingMs = expMs - clockRef.current();
      if (remainingMs <= 0) {
        resetToAuthGate("Sesi Google habis. Masuk ulang dengan Google.");
      } else if (remainingMs <= SILENT_REFRESH_BUFFER_MS) {
        authClient.requestSilentRefresh();
      }
    };

    document.addEventListener("visibilitychange", handleVisibilityChange);

    return () => {
      window.clearTimeout(refreshTimerId);
      window.clearTimeout(expiryTimerId);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [authClient, idToken, resetToAuthGate]);

  const handleSignInClick = useCallback(() => {
    setAuthError(null);
    authClient.promptSignIn();
  }, [authClient]);

  const handleMountFallbackButton = useCallback(
    (container: HTMLElement) => {
      const rendered = authClient.renderFallbackButton(container);
      if (!rendered) {
        setShowFallbackButton(false);
        setAuthError(
          "Tombol Google tidak dapat dimuat. Muat ulang halaman lalu coba lagi.",
        );
      }
    },
    [authClient],
  );

  const handleSignOut = useCallback(() => {
    authClient.signOut();
    resetToAuthGate(null);
  }, [authClient, resetToAuthGate]);

  const executeScan = useCallback(
    async (prepareImage: () => Promise<Blob>) => {
      if (!idToken || isScanning) {
        return;
      }

      const scanGeneration = sessionGenerationRef.current;
      const controller = new AbortController();
      scanAbortRef.current = controller;

      setIsScanning(true);
      setShellNotice(null);

      let compressedBlob: Blob;
      try {
        compressedBlob = await prepareImage();
      } catch (err) {
        if (sessionGenerationRef.current !== scanGeneration) {
          return;
        }
        scanAbortRef.current = null;
        setIsScanning(false);
        setShellNotice(
          err instanceof Error
            ? err.message
            : "Gagal memproses gambar dari kamera.",
        );
        return;
      }

      if (
        controller.signal.aborted ||
        sessionGenerationRef.current !== scanGeneration
      ) {
        return;
      }

      const result = await apiClient.scanCar(idToken, {
        image: compressedBlob,
        signal: controller.signal,
      });

      if (
        controller.signal.aborted ||
        sessionGenerationRef.current !== scanGeneration
      ) {
        return;
      }

      scanAbortRef.current = null;
      setIsScanning(false);

      if (!result.ok) {
        if (isAuthRejectionCode(result.error.code)) {
          resetToAuthGate(formatApiErrorMessage(result.error));
          return;
        }
        if (result.error.code === "RATE_LIMIT_EXCEEDED") {
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  quotaRemaining: 0,
                  resetAt: result.error.resetAt ?? prev.resetAt,
                }
              : prev,
          );
        }
        setShellNotice(
          formatApiErrorMessage(
            result.error,
            activeSessionRef.current?.dailyLimit,
          ),
        );
        return;
      }

      setScanResult(result.data);
      setSession((prev) =>
        prev
          ? {
              ...prev,
              quotaRemaining: result.data.quotaRemaining,
              dailyLimit: result.data.dailyLimit,
              resetAt: result.data.resetAt,
            }
          : prev,
      );
    },
    [apiClient, idToken, isScanning, resetToAuthGate],
  );

  const handleShutterCapture = useCallback(
    (videoElement: HTMLVideoElement) => {
      void executeScan(() =>
        resolvedImageProcessor.captureFromVideo(videoElement),
      );
    },
    [executeScan, resolvedImageProcessor],
  );

  const handleTestPhotoSelect = useCallback(
    (file: File) => {
      void executeScan(() => resolvedImageProcessor.processFile(file));
    },
    [executeScan, resolvedImageProcessor],
  );

  const handleDismissUnknown = useCallback(() => {
    setScanResult((prev) => (prev?.status === "UNKNOWN" ? null : prev));
  }, []);

  if (!session) {
    return (
      <AuthGate
        isVerifying={isVerifying}
        errorMessage={authError}
        showFallbackButton={showFallbackButton}
        onSignInClick={handleSignInClick}
        onMountFallbackButton={handleMountFallbackButton}
      />
    );
  }

  return (
    <CameraShell
      session={session}
      cameraClient={cameraClient}
      noticeMessage={shellNotice}
      isScanning={isScanning}
      scanResult={scanResult}
      onShutterCapture={handleShutterCapture}
      onTestPhotoSelect={handleTestPhotoSelect}
      onDismissUnknown={handleDismissUnknown}
      onSignOut={handleSignOut}
    />
  );
}
