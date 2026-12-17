import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArTrackerEngine,
  type ArEngineUpdateResult,
} from "./ar/arTrackerEngine";
import {
  AR_DETECTION_INTERVAL_MS,
  createMediaPipeCarDetector,
} from "./ar/carDetector";
import {
  computeSafeDHashFromRgba,
  DHASH_SAMPLE_HEIGHT,
  DHASH_SAMPLE_WIDTH,
} from "./ar/perceptualHash";
import { parseJwtExpMs } from "./auth/jwtExp";
import { createBrowserImageProcessor } from "./capture/imageProcessor";
import { AuthGate } from "./components/AuthGate";
import { CameraShell } from "./components/CameraShell";
import { ManualSearchModal } from "./components/ManualSearchModal";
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
  ArDetectorStatus,
  ArTrackerSnapshot,
  CameraClient,
  CarDetector,
  CarProfile,
  GoogleAuthClient,
  ImageProcessor,
  ManualSearchRequest,
  NormalizedBox,
  PromptUnavailableReason,
  RawCarDetection,
  ScanHistoryEntry,
  ScanHistoryStore,
  ScanIdentifiedResponse,
  ScanResponse,
  SessionInfo,
  WainkApiClient,
} from "./types";

const SILENT_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before 1-hour expiry (Bearer fallback)

const INITIAL_AR_SNAPSHOT: ArTrackerSnapshot = {
  phase: "IDLE",
  paused: false,
  cars: [],
  activeCarId: null,
  activeResult: null,
};

export interface AppProps {
  authClient: GoogleAuthClient;
  apiClient: WainkApiClient;
  cameraClient: CameraClient;
  imageProcessor?: ImageProcessor;
  carDetector?: CarDetector;
  historyStore?: ScanHistoryStore;
  clock?: () => number;
  holdLockDurationMs?: number;
}

interface ExecuteScanParams {
  origin: "manual" | "auto";
  prepareImage: () => Promise<Blob>;
  prepareStoryFrame?: () => Promise<Blob | null>;
  arTargetId?: string;
  arHash?: string | null;
}

function isAuthRejectionCode(code: ApiErrorCode): boolean {
  return code === "UNAUTHORIZED" || code === "FORBIDDEN_EMAIL";
}

function isRetryableApiError(error: ApiError): boolean {
  return (
    error.code === "NETWORK_ERROR" ||
    error.code === "SERVER_ERROR" ||
    error.status >= 500
  );
}

function formatApiErrorMessage(error: ApiError, dailyLimit?: number): string {
  switch (error.code) {
    case "UNAUTHORIZED":
      return "Sesi WAiNK tidak valid atau habis. Masuk ulang dengan Google.";
    case "FORBIDDEN_EMAIL":
      return "Akun Google ini belum masuk daftar akses WAiNK.";
    case "PAYLOAD_TOO_LARGE":
      return error.message || "Ukuran gambar terlalu besar (maksimal 1.5 MB).";
    case "INVALID_REQUEST":
      return error.message || "Permintaan tidak dapat diproses. Coba ulang.";
    case "RATE_LIMIT_EXCEEDED": {
      const resetNote = error.resetAt
        ? ` Reset pukul 00:00 WIB (${error.resetAt}).`
        : " Reset pukul 00:00 WIB.";
      if (error.scope === "global") {
        return `Kuota harian global WAiNK habis.${resetNote}`;
      }
      const limitLabel = dailyLimit ? ` (${dailyLimit} scan)` : "";
      return `Kuota harian kamu${limitLabel} sudah habis.${resetNote}`;
    }
    case "NETWORK_ERROR":
      return "Gagal terhubung ke server WAiNK API. Periksa koneksi internet lalu coba lagi.";
    default:
      if (error.status === 502 || error.status === 503 || error.status === 504) {
        return (
          error.message ||
          "Layanan AI WAiNK sedang sibuk atau tidak merespons. Coba lagi."
        );
      }
      return error.message || "Terjadi gangguan pada server WAiNK.";
  }
}

export function App({
  authClient,
  apiClient,
  cameraClient,
  imageProcessor,
  carDetector,
  historyStore,
  clock = () => Date.now(),
  holdLockDurationMs,
}: AppProps) {
  const resolvedImageProcessor = useMemo(
    () => imageProcessor ?? createBrowserImageProcessor(),
    [imageProcessor],
  );
  const resolvedCarDetector = useMemo(
    () => carDetector ?? createMediaPipeCarDetector(),
    [carDetector],
  );
  const resolvedHistoryStore = useMemo(
    () => historyStore ?? createLocalStorageHistoryStore(),
    [historyStore],
  );

  const [idToken, setIdToken] = useState<string | null>(null);
  const [usesCookieSession, setUsesCookieSession] = useState(false);
  const [isRestoringSession, setIsRestoringSession] = useState(() =>
    Boolean(apiClient.restoreSession),
  );
  const [session, setSession] = useState<SessionInfo | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [isScanning, setIsScanning] = useState(false);
  const [scanResult, setScanResult] = useState<ScanResponse | null>(null);
  const [identifiedPreview, setIdentifiedPreview] =
    useState<ScanIdentifiedResponse | null>(null);
  const [authError, setAuthError] = useState<string | null>(null);
  const [shellNotice, setShellNotice] = useState<string | null>(null);
  const [shellNoticeCanRetry, setShellNoticeCanRetry] = useState(false);
  const [isOffline, setIsOffline] = useState(
    () => typeof navigator !== "undefined" && navigator.onLine === false,
  );
  const [showFallbackButton, setShowFallbackButton] = useState(false);

  const [arSnapshot, setArSnapshot] =
    useState<ArTrackerSnapshot>(INITIAL_AR_SNAPSHOT);
  const [arDetectorStatus, setArDetectorStatus] =
    useState<ArDetectorStatus>("loading");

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

  // Manual Search modal state
  const [isSearchOpen, setIsSearchOpen] = useState(false);
  const [isManualSearching, setIsManualSearching] = useState(false);
  const [manualSearchError, setManualSearchError] = useState<string | null>(
    null,
  );

  // Ephemeral RAM-only photo URL for IG Story card (strictly revoked on exit/new scan — UU PDP)
  const [capturedPhotoUrl, setCapturedPhotoUrl] = useState<string | null>(null);
  const lastCapturedBlobRef = useRef<Blob | null>(null);
  const activePhotoUrlRef = useRef<string | null>(null);

  const activeSessionRef = useRef<SessionInfo | null>(null);
  activeSessionRef.current = session;

  const idTokenRef = useRef<string | null>(null);
  idTokenRef.current = idToken;

  const clockRef = useRef(clock);
  clockRef.current = clock;

  const sessionGenerationRef = useRef(0);
  const scanSequenceRef = useRef(0);
  const scanAbortRef = useRef<AbortController | null>(null);
  const inFlightOriginRef = useRef<"manual" | "auto" | null>(null);
  const refreshAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const lastResultOriginRef = useRef<"manual" | "auto" | null>(null);
  const lastFailedScanRef = useRef<ExecuteScanParams | null>(null);
  const videoElementRef = useRef<HTMLVideoElement | null>(null);
  // Manual Hold-to-Lock mode: local AR detects & highlights vehicles with 0 automatic API calls
  const arEngineRef = useRef(new ArTrackerEngine({ autoScan: false }));

  const revokeCapturedPhotoUrl = useCallback(() => {
    if (
      activePhotoUrlRef.current &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(activePhotoUrlRef.current);
    }
    activePhotoUrlRef.current = null;
    setCapturedPhotoUrl(null);
  }, []);

  const setEphemeralDetailPhoto = useCallback((blob: Blob | null) => {
    if (
      activePhotoUrlRef.current &&
      typeof URL !== "undefined" &&
      typeof URL.revokeObjectURL === "function"
    ) {
      URL.revokeObjectURL(activePhotoUrlRef.current);
    }
    activePhotoUrlRef.current = null;
    if (
      !blob ||
      typeof URL === "undefined" ||
      typeof URL.createObjectURL !== "function"
    ) {
      setCapturedPhotoUrl(null);
      return;
    }
    const nextUrl = URL.createObjectURL(blob);
    activePhotoUrlRef.current = nextUrl;
    setCapturedPhotoUrl(nextUrl);
  }, []);

  const cancelInFlightScan = useCallback(() => {
    scanSequenceRef.current += 1;
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    inFlightOriginRef.current = null;
    setIsScanning(false);
  }, []);

  const cancelInFlightRefresh = useCallback(() => {
    refreshAbortRef.current?.abort();
    refreshAbortRef.current = null;
  }, []);

  const cancelInFlightSearch = useCallback(() => {
    searchAbortRef.current?.abort();
    searchAbortRef.current = null;
    setIsManualSearching(false);
  }, []);

  const resetToAuthGate = useCallback(
    (message: string | null) => {
      sessionGenerationRef.current += 1;
      cancelInFlightScan();
      cancelInFlightRefresh();
      cancelInFlightSearch();
      arEngineRef.current.resetSession();
      lastResultOriginRef.current = null;
      lastCapturedBlobRef.current = null;
      revokeCapturedPhotoUrl();
      setArSnapshot(arEngineRef.current.getSnapshot());
      setArDetectorStatus("loading");
      setIsRefreshing(false);
      setIsSearchOpen(false);
      setManualSearchError(null);
      setIdToken(null);
      setUsesCookieSession(false);
      setSession(null);
      setScanResult(null);
      setIdentifiedPreview(null);
      setSelectedProfile(null);
      setActiveView("camera");
      setShellNotice(null);
      setShellNoticeCanRetry(false);
      lastFailedScanRef.current = null;
      setRefreshFeedback(null);
      setAuthError(message);
    },
    [
      cancelInFlightRefresh,
      cancelInFlightScan,
      cancelInFlightSearch,
      revokeCapturedPhotoUrl,
    ],
  );

  // Restore 30-day HttpOnly cookie session automatically on app mount
  useEffect(() => {
    if (!apiClient.restoreSession) {
      setIsRestoringSession(false);
      return;
    }

    let cancelled = false;
    apiClient
      .restoreSession()
      .then((result) => {
        if (cancelled) {
          return;
        }
        setIsRestoringSession(false);
        if (result.ok) {
          setUsesCookieSession(true);
          setSession(result.data);
          setAuthError(null);
          setShowFallbackButton(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setIsRestoringSession(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [apiClient]);

  useEffect(() => {
    setHistoryEntries(resolvedHistoryStore.list());
  }, [resolvedHistoryStore]);

  useEffect(() => {
    if (typeof window === "undefined") {
      return;
    }
    const handleOffline = () => setIsOffline(true);
    const handleOnline = () => setIsOffline(false);
    window.addEventListener("offline", handleOffline);
    window.addEventListener("online", handleOnline);
    return () => {
      window.removeEventListener("offline", handleOffline);
      window.removeEventListener("online", handleOnline);
    };
  }, []);

  useEffect(
    () => () => {
      cancelInFlightScan();
      cancelInFlightRefresh();
      cancelInFlightSearch();
      lastCapturedBlobRef.current = null;
      revokeCapturedPhotoUrl();
    },
    [
      cancelInFlightRefresh,
      cancelInFlightScan,
      cancelInFlightSearch,
      revokeCapturedPhotoUrl,
    ],
  );

  const verifyCredential = useCallback(
    async (credential: string) => {
      const wasAuthenticated = activeSessionRef.current !== null;
      if (!wasAuthenticated) {
        setIsVerifying(true);
      }
      setAuthError(null);

      // Prefer cookie-minting loginWithGoogle; fallback to verifySession for legacy/test clients
      const usedCookieEndpoint = Boolean(apiClient.loginWithGoogle);
      const result = apiClient.loginWithGoogle
        ? await apiClient.loginWithGoogle(credential)
        : await apiClient.verifySession(credential);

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

      if (usedCookieEndpoint) {
        setUsesCookieSession(true);
        setIdToken(null);
      } else {
        setUsesCookieSession(false);
        setIdToken(credential);
      }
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

  // Proactive silent token refresh ONLY when operating in legacy 1-hour Bearer-only mode
  useEffect(() => {
    if (!idToken || usesCookieSession) {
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
  }, [authClient, idToken, usesCookieSession, resetToAuthGate]);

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
    void apiClient.logout?.();
    authClient.signOut();
    resetToAuthGate(null);
  }, [apiClient, authClient, resetToAuthGate]);

  const executeScan = useCallback(
    async ({
      origin,
      prepareImage,
      prepareStoryFrame,
      arTargetId,
      arHash,
    }: ExecuteScanParams) => {
      if (!activeSessionRef.current) {
        return;
      }
      const token = idTokenRef.current;

      // Strict concurrency = 1: abort any previous in-flight scan immediately
      scanAbortRef.current?.abort();
      const controller = new AbortController();
      scanAbortRef.current = controller;
      inFlightOriginRef.current = origin;
      const scanSeq = ++scanSequenceRef.current;
      const scanGeneration = sessionGenerationRef.current;

      if (origin === "manual") {
        const overrideUpdate = arEngineRef.current.onManualOverride();
        setArSnapshot(overrideUpdate.snapshot);
      }

      setIsScanning(true);
      setScanResult(null);
      setIdentifiedPreview(null);
      setShellNotice(null);
      setShellNoticeCanRetry(false);
      lastFailedScanRef.current = null;

      let compressedBlob: Blob;
      let storyBlob: Blob | null = null;
      try {
        compressedBlob = await prepareImage();
        if (prepareStoryFrame) {
          storyBlob = await prepareStoryFrame().catch(() => null);
        }
      } catch (err) {
        if (
          controller.signal.aborted ||
          scanSequenceRef.current !== scanSeq ||
          sessionGenerationRef.current !== scanGeneration
        ) {
          return;
        }
        scanAbortRef.current = null;
        inFlightOriginRef.current = null;
        setIsScanning(false);
        if (origin === "auto" && arTargetId) {
          const errorUpdate = arEngineRef.current.onScanError(arTargetId);
          setArSnapshot(errorUpdate.snapshot);
        }
        setShellNotice(
          err instanceof Error
            ? err.message
            : "Gagal memproses gambar dari kamera.",
        );
        return;
      }

      if (
        controller.signal.aborted ||
        scanSequenceRef.current !== scanSeq ||
        sessionGenerationRef.current !== scanGeneration
      ) {
        return;
      }

      // 2-Stage Progressive Scan when supported by API client (Stage 1 Identify -> Stage 2 Enrich)
      let finalResult: Awaited<ReturnType<WainkApiClient["scanCar"]>>;
      if (apiClient.identifyCar && apiClient.enrichCar) {
        const identifyRes = await apiClient.identifyCar(token, {
          image: compressedBlob,
          signal: controller.signal,
        });

        if (
          controller.signal.aborted ||
          scanSequenceRef.current !== scanSeq ||
          sessionGenerationRef.current !== scanGeneration
        ) {
          return;
        }

        if (!identifyRes.ok) {
          finalResult = identifyRes;
        } else if (identifyRes.data.status === "IDENTIFIED") {
          // Immediately surface identified vehicle name/year + skeleton loading while Stage 2 enriches
          setSession((prev) =>
            prev
              ? {
                  ...prev,
                  quotaRemaining: identifyRes.data.quotaRemaining,
                  dailyLimit: identifyRes.data.dailyLimit,
                  resetAt: identifyRes.data.resetAt,
                }
              : prev,
          );
          setIdentifiedPreview(identifyRes.data);

          finalResult = await apiClient.enrichCar(token, {
            slug: identifyRes.data.slug,
            identity: identifyRes.data.identity,
            signal: controller.signal,
          });
        } else {
          finalResult = { ok: true, data: identifyRes.data };
        }
      } else {
        finalResult = await apiClient.scanCar(token, {
          image: compressedBlob,
          signal: controller.signal,
        });
      }

      if (
        controller.signal.aborted ||
        scanSequenceRef.current !== scanSeq ||
        sessionGenerationRef.current !== scanGeneration
      ) {
        return;
      }

      scanAbortRef.current = null;
      inFlightOriginRef.current = null;
      setIsScanning(false);
      setIdentifiedPreview(null);

      const result = finalResult;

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
        if (origin === "auto" && arTargetId) {
          const errorUpdate = arEngineRef.current.onScanError(arTargetId);
          setArSnapshot(errorUpdate.snapshot);
        }
        const canRetry = isRetryableApiError(result.error);
        if (canRetry) {
          lastFailedScanRef.current = {
            origin: "manual",
            prepareImage,
            prepareStoryFrame,
          };
        }
        setShellNoticeCanRetry(canRetry);
        setShellNotice(
          formatApiErrorMessage(
            result.error,
            activeSessionRef.current?.dailyLimit,
          ),
        );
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

      if (result.data.status === "FOUND") {
        // Keep RAM-only snapshot ready for optional IG Story share (never persisted to storage)
        lastCapturedBlobRef.current = storyBlob ?? compressedBlob;
        const savedAt = new Date(clockRef.current()).toISOString();
        setHistoryEntries(resolvedHistoryStore.save(result.data, savedAt));
      }

      if (origin === "auto" && arTargetId) {
        const afterScan = arEngineRef.current.onScanResult(
          arTargetId,
          result.data,
          arHash ?? null,
        );
        setArSnapshot(afterScan.snapshot);

        if (result.data.status === "FOUND") {
          lastResultOriginRef.current = "auto";
          setScanResult(result.data);
        } else {
          // Auto-AR UNKNOWN resets reticle gracefully to standby without intrusive banners/modals
          if (lastResultOriginRef.current === "auto") {
            setScanResult(null);
          }
        }
        return;
      }

      lastResultOriginRef.current = "manual";
      setScanResult(result.data);
    },
    [apiClient, resetToAuthGate, resolvedHistoryStore],
  );

  const computeCropHashForVideo = useCallback(
    (videoEl: HTMLVideoElement | null, box: NormalizedBox): string | null => {
      if (!videoEl || !resolvedImageProcessor.sampleCropPixels) {
        return null;
      }
      const rgba = resolvedImageProcessor.sampleCropPixels(
        videoEl,
        box,
        DHASH_SAMPLE_WIDTH,
        DHASH_SAMPLE_HEIGHT,
      );
      if (!rgba) {
        return null;
      }
      return computeSafeDHashFromRgba(
        rgba,
        DHASH_SAMPLE_WIDTH,
        DHASH_SAMPLE_HEIGHT,
      );
    },
    [resolvedImageProcessor],
  );

  const applyArUpdate = useCallback(
    (update: ArEngineUpdateResult, videoEl: HTMLVideoElement | null) => {
      setArSnapshot(update.snapshot);

      if (update.shouldAbortScan) {
        cancelInFlightScan();
      }

      if (update.cacheHit) {
        lastResultOriginRef.current = "auto";
        setScanResult(update.cacheHit);
        setShellNotice(null);
        return;
      }

      if (update.scanRequest && videoEl) {
        if (lastResultOriginRef.current === "auto") {
          setScanResult(null);
        }
        const request = update.scanRequest;
        void executeScan({
          origin: "auto",
          arTargetId: request.targetId,
          arHash: request.hash,
          prepareImage: () =>
            resolvedImageProcessor.captureCropFromVideo
              ? resolvedImageProcessor.captureCropFromVideo(
                  videoEl,
                  request.box,
                )
              : resolvedImageProcessor.captureFromVideo(videoEl),
          prepareStoryFrame: () =>
            resolvedImageProcessor.captureFromVideo(videoEl),
        });
        return;
      }

      if (
        lastResultOriginRef.current === "auto" &&
        (update.snapshot.phase === "IDLE" ||
          (update.snapshot.phase === "TRACKING" &&
            update.snapshot.activeResult === null))
      ) {
        setScanResult(null);
      }
    },
    [cancelInFlightScan, executeScan, resolvedImageProcessor],
  );

  const handleArFrame = useCallback(
    (
      detections: RawCarDetection[],
      videoEl: HTMLVideoElement,
      nowMs: number,
    ) => {
      const update = arEngineRef.current.processFrame(
        detections,
        nowMs,
        (box) => computeCropHashForVideo(videoEl, box),
      );
      applyArUpdate(update, videoEl);
    },
    [applyArUpdate, computeCropHashForVideo],
  );

  const handleArFrameRef = useRef(handleArFrame);
  handleArFrameRef.current = handleArFrame;

  const isAuthenticated = session !== null;

  // On-device WebGL car detector initialization lifecycle (disposed on sign-out/unmount)
  useEffect(() => {
    if (!isAuthenticated) {
      return;
    }

    let cancelled = false;
    setArDetectorStatus("loading");

    resolvedCarDetector
      .init()
      .then(() => {
        if (cancelled) {
          resolvedCarDetector.dispose();
          return;
        }
        setArDetectorStatus("ready");
      })
      .catch(() => {
        if (!cancelled) {
          // Graceful fallback to manual Point & Shoot on non-WebGL / older devices
          setArDetectorStatus("fallback");
        }
      });

    return () => {
      cancelled = true;
      resolvedCarDetector.dispose();
    };
  }, [isAuthenticated, resolvedCarDetector]);

  // Throttled 10-15 fps detection loop — runs ONLY while camera view is active & search modal is closed
  useEffect(() => {
    if (
      !isAuthenticated ||
      activeView !== "camera" ||
      isSearchOpen ||
      arDetectorStatus !== "ready"
    ) {
      return;
    }

    let cancelled = false;
    let timerId: number | null = null;

    const scheduleNextTick = () => {
      if (cancelled) {
        return;
      }
      timerId = window.setTimeout(() => {
        void runDetectionTick();
      }, AR_DETECTION_INTERVAL_MS);
    };

    const runDetectionTick = async () => {
      if (cancelled) {
        return;
      }

      const videoEl = videoElementRef.current;
      const isManualScanInFlight = () => inFlightOriginRef.current === "manual";
      if (
        videoEl &&
        !arEngineRef.current.getSnapshot().paused &&
        !isManualScanInFlight()
      ) {
        const nowMs = clockRef.current();
        try {
          const detections = await resolvedCarDetector.detect(videoEl, nowMs);
          if (!cancelled && !isManualScanInFlight()) {
            handleArFrameRef.current(detections, videoEl, nowMs);
          }
        } catch {
          // Ignore single-frame inference hiccups; keep live camera running
        }
      }

      scheduleNextTick();
    };

    scheduleNextTick();

    return () => {
      cancelled = true;
      if (timerId !== null) {
        window.clearTimeout(timerId);
      }
    };
  }, [
    isAuthenticated,
    activeView,
    isSearchOpen,
    arDetectorStatus,
    resolvedCarDetector,
  ]);

  const handleVideoElementChange = useCallback(
    (videoEl: HTMLVideoElement | null) => {
      videoElementRef.current = videoEl;
    },
    [],
  );

  const handleSelectArCar = useCallback(
    (carId: string) => {
      const videoEl = videoElementRef.current;
      const update = arEngineRef.current.selectCar(
        carId,
        clockRef.current(),
        (box) => computeCropHashForVideo(videoEl, box),
      );
      setScanResult(null);
      setIdentifiedPreview(null);
      applyArUpdate(update, videoEl);
    },
    [applyArUpdate, computeCropHashForVideo],
  );

  const handleToggleArPause = useCallback(() => {
    const nextPaused = !arEngineRef.current.getSnapshot().paused;
    const update = arEngineRef.current.setPaused(nextPaused);
    setArSnapshot(update.snapshot);
    if (update.shouldAbortScan) {
      cancelInFlightScan();
    }
  }, [cancelInFlightScan]);

  const handleShutterCapture = useCallback(
    (videoElement: HTMLVideoElement) => {
      // Hold-to-Lock: lock active tracked vehicle if present (with dHash session cache + tight crop),
      // otherwise fall back seamlessly to scanning the center reticle full frame.
      const lockUpdate = arEngineRef.current.lockActiveTarget(
        clockRef.current(),
        (box) => computeCropHashForVideo(videoElement, box),
      );
      if (lockUpdate.cacheHit || lockUpdate.scanRequest) {
        applyArUpdate(lockUpdate, videoElement);
        return;
      }

      void executeScan({
        origin: "manual",
        prepareImage: () =>
          resolvedImageProcessor.captureFromVideo(videoElement),
      });
    },
    [
      applyArUpdate,
      computeCropHashForVideo,
      executeScan,
      resolvedImageProcessor,
    ],
  );

  const handleTestPhotoSelect = useCallback(
    (file: File) => {
      void executeScan({
        origin: "manual",
        prepareImage: () => resolvedImageProcessor.processFile(file),
      });
    },
    [executeScan, resolvedImageProcessor],
  );

  const handleDismissUnknown = useCallback(() => {
    setScanResult((prev) => (prev?.status === "UNKNOWN" ? null : prev));
  }, []);

  const handleDismissResult = useCallback(() => {
    cancelInFlightScan();
    const dismissed = arEngineRef.current.dismissResult();
    setArSnapshot(dismissed.snapshot);
    setScanResult(null);
    setIdentifiedPreview(null);
    lastResultOriginRef.current = null;
  }, [cancelInFlightScan]);

  const handleDismissNotice = useCallback(() => {
    setShellNotice(null);
    setShellNoticeCanRetry(false);
    lastFailedScanRef.current = null;
  }, []);

  const handleRetryNotice = useCallback(() => {
    const retryParams = lastFailedScanRef.current;
    if (retryParams) {
      void executeScan(retryParams);
      return;
    }
    if (videoElementRef.current) {
      handleShutterCapture(videoElementRef.current);
    }
  }, [executeScan, handleShutterCapture]);

  const handleOpenDetailFromCamera = useCallback(() => {
    if (scanResult?.status !== "FOUND") {
      return;
    }
    cancelInFlightScan();
    const suspended = arEngineRef.current.suspendView();
    setArSnapshot(suspended.snapshot);
    setEphemeralDetailPhoto(lastCapturedBlobRef.current);
    setSelectedProfile(scanResult);
    setRefreshFeedback(null);
    setActiveView("detail");
  }, [cancelInFlightScan, scanResult, setEphemeralDetailPhoto]);

  const handleOpenHistory = useCallback(() => {
    cancelInFlightScan();
    const suspended = arEngineRef.current.suspendView();
    setArSnapshot(suspended.snapshot);
    revokeCapturedPhotoUrl();
    setHistoryEntries(resolvedHistoryStore.list());
    setActiveView("history");
  }, [cancelInFlightScan, resolvedHistoryStore, revokeCapturedPhotoUrl]);

  const handleOpenSearch = useCallback(() => {
    setManualSearchError(null);
    setIsSearchOpen(true);
  }, []);

  const handleCloseSearch = useCallback(() => {
    cancelInFlightSearch();
    setManualSearchError(null);
    setIsSearchOpen(false);
  }, [cancelInFlightSearch]);

  const handleSelectManualSearchCar = useCallback(
    async (request: ManualSearchRequest) => {
      if (!activeSessionRef.current || isManualSearching) {
        return;
      }

      if (!apiClient.searchCar) {
        setManualSearchError(
          "Fitur pencarian manual belum tersedia pada koneksi API ini.",
        );
        return;
      }

      const searchGeneration = sessionGenerationRef.current;
      const controller = new AbortController();
      searchAbortRef.current = controller;

      setIsManualSearching(true);
      setManualSearchError(null);

      const result = await apiClient.searchCar(idTokenRef.current, {
        ...request,
        signal: controller.signal,
      });

      if (
        controller.signal.aborted ||
        sessionGenerationRef.current !== searchGeneration
      ) {
        return;
      }

      searchAbortRef.current = null;
      setIsManualSearching(false);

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
        setManualSearchError(
          formatApiErrorMessage(
            result.error,
            activeSessionRef.current?.dailyLimit,
          ),
        );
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
        setManualSearchError("Data mobil tidak ditemukan. Coba kata kunci lain.");
        return;
      }

      const savedAt = new Date(clockRef.current()).toISOString();
      setHistoryEntries(resolvedHistoryStore.save(result.data, savedAt));

      cancelInFlightScan();
      const suspended = arEngineRef.current.suspendView();
      setArSnapshot(suspended.snapshot);
      // Manual search has no live camera photo -> Story Share defaults cleanly to Dark Poster
      revokeCapturedPhotoUrl();
      setSelectedProfile(result.data);
      setRefreshFeedback(null);
      setIsSearchOpen(false);
      setActiveView("detail");
    },
    [
      apiClient,
      cancelInFlightScan,
      isManualSearching,
      resetToAuthGate,
      resolvedHistoryStore,
      revokeCapturedPhotoUrl,
    ],
  );

  const handleSelectHistoryEntry = useCallback(
    (profile: CarProfile) => {
      revokeCapturedPhotoUrl();
      setSelectedProfile(profile);
      setRefreshFeedback(null);
      setActiveView("detail");
    },
    [revokeCapturedPhotoUrl],
  );

  const handleClearHistory = useCallback(() => {
    resolvedHistoryStore.clear();
    setHistoryEntries([]);
  }, [resolvedHistoryStore]);

  const handleBackToCamera = useCallback(() => {
    cancelInFlightRefresh();
    revokeCapturedPhotoUrl();
    setIsRefreshing(false);
    setRefreshFeedback(null);
    // Clear previous floating card so returning from Detail/History never leaves a stuck overlay
    setScanResult(null);
    setIdentifiedPreview(null);
    const dismissed = arEngineRef.current.dismissResult();
    setArSnapshot(dismissed.snapshot);
    setActiveView("camera");
  }, [cancelInFlightRefresh, revokeCapturedPhotoUrl]);

  const handleRefreshDetail = useCallback(async () => {
    if (!activeSessionRef.current || !selectedProfile || isRefreshing) {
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

    const result = await apiClient.refreshCar(idTokenRef.current, {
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
    arEngineRef.current.updateCachedResult(refreshedProfile);
    setArSnapshot(arEngineRef.current.getSnapshot());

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
    isRefreshing,
    resetToAuthGate,
    resolvedHistoryStore,
    selectedProfile,
  ]);

  if (!session) {
    return (
      <AuthGate
        isVerifying={isVerifying}
        isRestoringSession={isRestoringSession}
        errorMessage={authError}
        showFallbackButton={showFallbackButton}
        onSignInClick={handleSignInClick}
        onMountFallbackButton={handleMountFallbackButton}
      />
    );
  }

  return (
    <>
      {activeView === "detail" && selectedProfile ? (
        <WainkDetailView
          profile={selectedProfile}
          capturedPhotoUrl={capturedPhotoUrl}
          onBackToCamera={handleBackToCamera}
          onRefresh={() => {
            void handleRefreshDetail();
          }}
          isRefreshing={isRefreshing}
          refreshFeedback={refreshFeedback}
        />
      ) : activeView === "history" ? (
        <ScanHistoryView
          entries={historyEntries}
          onBackToCamera={handleBackToCamera}
          onSelectEntry={handleSelectHistoryEntry}
          onClearHistory={handleClearHistory}
          onOpenSearch={handleOpenSearch}
          onSignOut={handleSignOut}
        />
      ) : (
        <CameraShell
          session={session}
          cameraClient={cameraClient}
          noticeMessage={shellNotice}
          noticeCanRetry={shellNoticeCanRetry}
          isOffline={isOffline}
          isScanning={isScanning}
          scanResult={scanResult}
          identifiedPreview={identifiedPreview}
          arSnapshot={arSnapshot}
          arDetectorStatus={arDetectorStatus}
          onShutterCapture={handleShutterCapture}
          onTestPhotoSelect={handleTestPhotoSelect}
          onDismissUnknown={handleDismissUnknown}
          onDismissResult={handleDismissResult}
          onRetryNotice={handleRetryNotice}
          onDismissNotice={handleDismissNotice}
          onToggleArPause={handleToggleArPause}
          onSelectArCar={handleSelectArCar}
          onVideoElementChange={handleVideoElementChange}
          onSignOut={handleSignOut}
          onOpenDetail={handleOpenDetailFromCamera}
          onOpenHistory={handleOpenHistory}
          onOpenSearch={handleOpenSearch}
          historyCount={historyEntries.length}
          holdLockDurationMs={holdLockDurationMs}
        />
      )}

      {isSearchOpen && (
        <ManualSearchModal
          isSearching={isManualSearching}
          errorMessage={manualSearchError}
          onClose={handleCloseSearch}
          onSelectCar={(req) => {
            void handleSelectManualSearchCar(req);
          }}
        />
      )}
    </>
  );
}
