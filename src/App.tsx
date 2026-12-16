import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { parseJwtExpMs } from "./auth/jwtExp";
import { createBrowserImageProcessor } from "./capture/imageProcessor";
import { AuthGate } from "./components/AuthGate";
import { CameraShell } from "./components/CameraShell";
import { ScanHistoryView } from "./components/ScanHistoryView";
import {
  type DetailFeedback,
  WainkDetailView,
} from "./components/WainkDetailView";
import { createLocalStorageHistoryStore } from "./history/scanHistoryStore";
import type {
  ApiError,
  ApiErrorCode,
  AppView,
  CameraClient,
  CarProfile,
  GoogleAuthClient,
  ImageProcessor,
  PromptUnavailableReason,
  ScanHistoryEntry,
  ScanHistoryStore,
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
  historyStore?: ScanHistoryStore;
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
  historyStore,
  clock = () => Date.now(),
}: AppProps) {
  const resolvedImageProcessor = useMemo(
    () => imageProcessor ?? createBrowserImageProcessor(),
    [imageProcessor],
  );

  const resolvedHistoryStore = useMemo(
    () => historyStore ?? createLocalStorageHistoryStore(),
    [historyStore],
  );

  const [idToken, setIdToken] = useState<string | null>(null);
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [shellNotice, setShellNotice] = useState<string | null>(null);
  const [showFallbackButton, setShowFallbackButton] = useState(false);

  const [activeView, setActiveView] = useState<AppView>("camera");
  const [selectedProfile, setSelectedProfile] = useState<CarProfile | null>(
    null,
  );
  const [historyEntries, setHistoryEntries] = useState<ScanHistoryEntry[]>(() =>
    resolvedHistoryStore.list(),
  );
  const [isRefreshing, setIsRefreshing] = useState(false);
  const [refreshFeedback, setRefreshFeedback] = useState<DetailFeedback | null>(
    null,
  );

  const activeSessionRef = useRef<SessionInfo | null>(null);
  activeSessionRef.current = session;

  const clockRef = useRef(clock);
  clockRef.current = clock;

  const sessionGenerationRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const refreshAbortRef = useRef<AbortController | null>(null);

  const cancelInFlightScan = useCallback(() => {
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
  }, []);

  const cancelInFlightRefresh = useCallback(() => {
    refreshAbortRef.current?.abort();
    refreshAbortRef.current = null;
  }, []);

  const resetToAuthGate = useCallback(
    (message: string | null) => {
      sessionGenerationRef.current += 1;
      cancelInFlightScan();
      cancelInFlightRefresh();
      setIsScanning(false);
      setIsRefreshing(false);
      setIdToken(null);
      setSession(null);
      setScanResult(null);
      setSelectedProfile(null);
      setActiveView("camera");
      setShellNotice(null);
      setRefreshFeedback(null);
      setAuthError(message);
    },
    [cancelInFlightRefresh, cancelInFlightScan],
  );

  useEffect(() => {
    setHistoryEntries(resolvedHistoryStore.list());
  }, [resolvedHistoryStore]);

  useEffect(
    () => () => {
      cancelInFlightScan();
      cancelInFlightRefresh();
    },
    [cancelInFlightRefresh, cancelInFlightScan],
  );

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
          // Keep active session alive on transient network/server errors during silent refresh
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

      if (result.data.status === "FOUND") {
        const savedAt = new Date(clockRef.current()).toISOString();
        const updatedEntries = resolvedHistoryStore.save(result.data, savedAt);
        setHistoryEntries(updatedEntries);
      }
    },
    [apiClient, idToken, isScanning, resetToAuthGate, resolvedHistoryStore],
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

  const handleOpenDetailFromCamera = useCallback(() => {
    if (scanResult?.status !== "FOUND") {
      return;
    }
    cancelInFlightScan();
    setIsScanning(false);
    setSelectedProfile(scanResult);
    setRefreshFeedback(null);
    setActiveView("detail");
  }, [cancelInFlightScan, scanResult]);

  const handleOpenHistory = useCallback(() => {
    cancelInFlightScan();
    setIsScanning(false);
    setHistoryEntries(resolvedHistoryStore.list());
    setActiveView("history");
  }, [cancelInFlightScan, resolvedHistoryStore]);

  const handleSelectHistoryEntry = useCallback((profile: CarProfile) => {
    setSelectedProfile(profile);
    setRefreshFeedback(null);
    setActiveView("detail");
  }, []);

  const handleClearHistory = useCallback(() => {
    resolvedHistoryStore.clear();
    setHistoryEntries([]);
  }, [resolvedHistoryStore]);

  const handleBackToCamera = useCallback(() => {
    cancelInFlightRefresh();
    setIsRefreshing(false);
    setRefreshFeedback(null);
    setActiveView("camera");
  }, [cancelInFlightRefresh]);

  const handleRefreshDetail = useCallback(async () => {
    if (!idToken || !selectedProfile || isRefreshing) {
      return;
    }

    if (!apiClient.refreshCar) {
      setRefreshFeedback({
        tone: "error",
        message: "Fitur refresh harga belum tersedia pada koneksi API ini.",
      });
      return;
    }

    const refreshGeneration = sessionGenerationRef.current;
    const controller = new AbortController();
    refreshAbortRef.current = controller;

    setIsRefreshing(true);
    setRefreshFeedback(null);

    const result = await apiClient.refreshCar(idToken, {
      slug: selectedProfile.slug,
      identity: selectedProfile.identity,
      signal: controller.signal,
    });

    if (
      controller.signal.aborted ||
      sessionGenerationRef.current !== refreshGeneration
    ) {
      return;
    }

    refreshAbortRef.current = null;
    setIsRefreshing(false);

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
      setRefreshFeedback({
        tone: "error",
        message: formatApiErrorMessage(
          result.error,
          activeSessionRef.current?.dailyLimit,
        ),
      });
      return;
    }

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

    if (result.data.status !== "FOUND") {
      setRefreshFeedback({
        tone: "warning",
        message:
          "Data terbaru belum dapat dimuat saat ini. Menampilkan data sebelumnya.",
      });
      return;
    }

    const refreshedProfile = result.data;
    setSelectedProfile(refreshedProfile);
    setScanResult((prev) =>
      prev?.status === "FOUND" && prev.slug === refreshedProfile.slug
        ? refreshedProfile
        : prev,
    );

    const savedAt = new Date(clockRef.current()).toISOString();
    setHistoryEntries(resolvedHistoryStore.save(refreshedProfile, savedAt));

    if (
      refreshedProfile.refreshCooldownSeconds &&
      refreshedProfile.refreshCooldownSeconds > 0
    ) {
      const remainingMinutes = Math.max(
        1,
        Math.ceil(refreshedProfile.refreshCooldownSeconds / 60),
      );
      setRefreshFeedback({
        tone: "warning",
        message: `Harga baru saja diperbarui. Coba refresh lagi dalam ${remainingMinutes} menit.`,
      });
      return;
    }

    setRefreshFeedback({
      tone: "success",
      message: "Harga dan data mobil berhasil diperbarui.",
    });
  }, [
    apiClient,
    idToken,
    isRefreshing,
    resetToAuthGate,
    resolvedHistoryStore,
    selectedProfile,
  ]);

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

  if (activeView === "detail" && selectedProfile) {
    return (
      <WainkDetailView
        profile={selectedProfile}
        onBackToCamera={handleBackToCamera}
        onRefresh={() => {
          void handleRefreshDetail();
        }}
        isRefreshing={isRefreshing}
        refreshFeedback={refreshFeedback}
      />
    );
  }

  if (activeView === "history") {
    return (
      <ScanHistoryView
        entries={historyEntries}
        onBackToCamera={handleBackToCamera}
        onSelectEntry={handleSelectHistoryEntry}
        onClearHistory={handleClearHistory}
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
      onOpenDetail={handleOpenDetailFromCamera}
      onOpenHistory={handleOpenHistory}
      historyCount={historyEntries.length}
    />
  );
}
