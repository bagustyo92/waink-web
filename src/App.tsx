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
import { withRequestTimeout } from "./adapters/requestTimeout";
import { parseJwtExpMs } from "./auth/jwtExp";
import { createBrowserImageProcessor } from "./capture/imageProcessor";
import {
  type LockFrame,
  LockFrameBuffer,
  releaseLockFrame,
} from "./capture/lockFrameBuffer";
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
  ScanFoundResponse,
  ScanIdentifiedResponse,
  ScanIdentifyResponse,
  ScanResponse,
  SessionInfo,
  WainkApiClient,
} from "./types";

const SILENT_REFRESH_BUFFER_MS = 5 * 60 * 1000; // Refresh 5 minutes before 1-hour expiry (Bearer fallback)

// Safety nets for flaky mobile networks; server-side model timeouts normally answer well before these
const IDENTIFY_TIMEOUT_MS = 25_000;
const ENRICH_TIMEOUT_MS = 18_000;

// Local history younger than this skips Stage 2 entirely (measured from the price data, not the last view)
const LOCAL_PROFILE_FRESH_MS = 24 * 60 * 60 * 1000;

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

/** "locked" = Hold-to-Lock on a tracked vehicle, "manual" = center reticle or FOTO upload */
type ScanOrigin = "manual" | "locked";

interface ScanImages {
  scan: Blob;
  /** Full uncropped frame for the optional IG Story card */
  story: Blob | null;
}

interface ExecuteScanParams {
  origin: ScanOrigin;
  prepareImages: () => Promise<ScanImages>;
  arTargetId?: string;
  arHash?: string | null;
}

/** A committed scan whose photo is already captured, so the camera is no longer needed */
interface CommittedScan {
  origin: ScanOrigin;
  images: ScanImages;
  arTargetId?: string;
  arHash?: string | null;
}

interface ScanRun {
  controller: AbortController;
  sequence: number;
  generation: number;
}

interface EnrichFailure {
  message: string;
  canRetry: boolean;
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
  const [enrichFailure, setEnrichFailure] = useState<EnrichFailure | null>(
    null,
  );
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
  const inFlightOriginRef = useRef<ScanOrigin | null>(null);
  const refreshAbortRef = useRef<AbortController | null>(null);
  const searchAbortRef = useRef<AbortController | null>(null);
  const lastFailedScanRef = useRef<ExecuteScanParams | null>(null);
  const pendingEnrichRef = useRef<{
    scan: CommittedScan;
    preview: ScanIdentifiedResponse;
  } | null>(null);
  const lockFramesRef = useRef(new LockFrameBuffer());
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

  const clearEnrichState = useCallback(() => {
    pendingEnrichRef.current = null;
    setIdentifiedPreview(null);
    setEnrichFailure(null);
  }, []);

  const cancelInFlightScan = useCallback(() => {
    scanSequenceRef.current += 1;
    scanAbortRef.current?.abort();
    scanAbortRef.current = null;
    inFlightOriginRef.current = null;
    setIsScanning(false);
    // A cancelled scan must never leave a card stuck on "loading"
    clearEnrichState();
  }, [clearEnrichState]);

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
      lockFramesRef.current.clear();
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
      lockFramesRef.current.clear();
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

  /** Starts a new scan request, aborting any previous one (strict concurrency = 1) */
  const beginRun = useCallback((origin: ScanOrigin): ScanRun => {
    scanAbortRef.current?.abort();
    const controller = new AbortController();
    scanAbortRef.current = controller;
    inFlightOriginRef.current = origin;
    setIsScanning(true);
    setEnrichFailure(null);
    setShellNotice(null);
    setShellNoticeCanRetry(false);
    return {
      controller,
      sequence: ++scanSequenceRef.current,
      generation: sessionGenerationRef.current,
    };
  }, []);

  const isRunStale = useCallback(
    (run: ScanRun) =>
      run.controller.signal.aborted ||
      scanSequenceRef.current !== run.sequence ||
      sessionGenerationRef.current !== run.generation,
    [],
  );

  const endRun = useCallback(() => {
    scanAbortRef.current = null;
    inFlightOriginRef.current = null;
    setIsScanning(false);
  }, []);

  const releaseArTarget = useCallback((arTargetId: string | undefined) => {
    if (arTargetId) {
      setArSnapshot(arEngineRef.current.onScanError(arTargetId).snapshot);
    }
  }, []);

  const markQuotaExhausted = useCallback((error: ApiError) => {
    if (error.code !== "RATE_LIMIT_EXCEEDED") {
      return;
    }
    setSession((prev) =>
      prev
        ? { ...prev, quotaRemaining: 0, resetAt: error.resetAt ?? prev.resetAt }
        : prev,
    );
  }, []);

  const completeScan = useCallback(
    (scan: CommittedScan, result: ScanResponse) => {
      clearEnrichState();
      setSession((prev) =>
        prev
          ? {
              ...prev,
              quotaRemaining: result.quotaRemaining,
              dailyLimit: result.dailyLimit,
              resetAt: result.resetAt,
            }
          : prev,
      );

      if (result.status === "FOUND") {
        // Keep RAM-only snapshot ready for optional IG Story share (never persisted to storage)
        lastCapturedBlobRef.current = scan.images.story ?? scan.images.scan;
        const savedAt = new Date(clockRef.current()).toISOString();
        setHistoryEntries(resolvedHistoryStore.save(result, savedAt));
      }

      if (scan.arTargetId) {
        const afterScan = arEngineRef.current.onScanResult(
          scan.arTargetId,
          result,
          scan.arHash ?? null,
        );
        setArSnapshot(afterScan.snapshot);
      }

      setScanResult(result);
    },
    [clearEnrichState, resolvedHistoryStore],
  );

  const findFreshLocalProfile = useCallback(
    (preview: ScanIdentifiedResponse): ScanFoundResponse | null => {
      const entry = resolvedHistoryStore
        .list()
        .find((item) => item.profile.slug === preview.slug);
      if (!entry) {
        return null;
      }
      const ageMs = clockRef.current() - Date.parse(entry.profile.updatedAt);
      if (!(ageMs >= 0 && ageMs < LOCAL_PROFILE_FRESH_MS)) {
        return null;
      }
      return {
        ...entry.profile,
        identity: {
          ...entry.profile.identity,
          confidence: preview.identity.confidence,
        },
        status: "FOUND",
        source: "cache",
        quotaRemaining: preview.quotaRemaining,
        dailyLimit: preview.dailyLimit,
        resetAt: preview.resetAt,
      };
    },
    [resolvedHistoryStore],
  );

  /** Stage 2: needs only the identified vehicle, never the camera or the photo */
  const runEnrichStage = useCallback(
    async (
      run: ScanRun,
      scan: CommittedScan,
      preview: ScanIdentifiedResponse,
    ) => {
      const result = await withRequestTimeout(
        run.controller.signal,
        ENRICH_TIMEOUT_MS,
        (signal) =>
          apiClient.enrichCar!(idTokenRef.current, {
            slug: preview.slug,
            identity: preview.identity,
            signal,
          }),
      );
      if (isRunStale(run)) {
        return;
      }
      endRun();

      if (result.ok) {
        completeScan(scan, result.data);
        return;
      }
      if (isAuthRejectionCode(result.error.code)) {
        resetToAuthGate(formatApiErrorMessage(result.error));
        return;
      }

      // Keep the identified vehicle on screen and offer a Stage-2-only retry
      markQuotaExhausted(result.error);
      releaseArTarget(scan.arTargetId);
      const canRetry = isRetryableApiError(result.error);
      pendingEnrichRef.current = canRetry ? { scan, preview } : null;
      setEnrichFailure({
        message: formatApiErrorMessage(
          result.error,
          activeSessionRef.current?.dailyLimit,
        ),
        canRetry,
      });
    },
    [
      apiClient,
      completeScan,
      endRun,
      isRunStale,
      markQuotaExhausted,
      releaseArTarget,
      resetToAuthGate,
    ],
  );

  const executeScan = useCallback(
    async ({ origin, prepareImages, arTargetId, arHash }: ExecuteScanParams) => {
      if (!activeSessionRef.current) {
        return;
      }
      const token = idTokenRef.current;
      const run = beginRun(origin);

      if (origin === "manual") {
        const overrideUpdate = arEngineRef.current.onManualOverride();
        setArSnapshot(overrideUpdate.snapshot);
      }

      setScanResult(null);
      clearEnrichState();
      lastFailedScanRef.current = null;

      let images: ScanImages;
      try {
        images = await prepareImages();
      } catch (err) {
        if (isRunStale(run)) {
          return;
        }
        endRun();
        releaseArTarget(arTargetId);
        setShellNotice(
          err instanceof Error
            ? err.message
            : "Gagal memproses gambar dari kamera.",
        );
        return;
      }

      if (isRunStale(run)) {
        return;
      }

      const scan: CommittedScan = { origin, images, arTargetId, arHash };

      // 2-Stage Progressive Scan when supported by API client (Stage 1 Identify -> Stage 2 Enrich)
      const supportsStages = Boolean(
        apiClient.identifyCar && apiClient.enrichCar,
      );
      const result = await withRequestTimeout<ScanIdentifyResponse>(
        run.controller.signal,
        supportsStages
          ? IDENTIFY_TIMEOUT_MS
          : IDENTIFY_TIMEOUT_MS + ENRICH_TIMEOUT_MS,
        (signal) =>
          supportsStages
            ? apiClient.identifyCar!(token, { image: images.scan, signal })
            : apiClient.scanCar(token, { image: images.scan, signal }),
      );

      if (isRunStale(run)) {
        return;
      }

      if (!result.ok) {
        endRun();
        if (isAuthRejectionCode(result.error.code)) {
          resetToAuthGate(formatApiErrorMessage(result.error));
          return;
        }
        markQuotaExhausted(result.error);
        releaseArTarget(arTargetId);
        const canRetry = isRetryableApiError(result.error);
        if (canRetry) {
          // Retry resends the photo already taken; the phone may no longer point at the vehicle
          lastFailedScanRef.current = {
            origin,
            arTargetId,
            arHash,
            prepareImages: async () => images,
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

      if (result.data.status !== "IDENTIFIED") {
        endRun();
        completeScan(scan, result.data);
        return;
      }

      const preview = result.data;
      const localProfile = findFreshLocalProfile(preview);
      if (localProfile) {
        endRun();
        completeScan(scan, localProfile);
        return;
      }

      // Immediately surface identified vehicle name/year + skeleton loading while Stage 2 enriches
      setSession((prev) =>
        prev
          ? {
              ...prev,
              quotaRemaining: preview.quotaRemaining,
              dailyLimit: preview.dailyLimit,
              resetAt: preview.resetAt,
            }
          : prev,
      );
      setIdentifiedPreview(preview);
      await runEnrichStage(run, scan, preview);
    },
    [
      apiClient,
      beginRun,
      clearEnrichState,
      completeScan,
      endRun,
      findFreshLocalProfile,
      isRunStale,
      markQuotaExhausted,
      releaseArTarget,
      resetToAuthGate,
      runEnrichStage,
    ],
  );

  const handleRetryEnrich = useCallback(() => {
    const pending = pendingEnrichRef.current;
    if (!pending || !activeSessionRef.current) {
      return;
    }
    pendingEnrichRef.current = null;
    const run = beginRun(pending.scan.origin);
    void runEnrichStage(run, pending.scan, pending.preview);
  }, [beginRun, runEnrichStage]);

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
    (update: ArEngineUpdateResult) => {
      setArSnapshot(update.snapshot);

      if (update.shouldAbortScan) {
        cancelInFlightScan();
      }

      if (update.cacheHit) {
        clearEnrichState();
        setScanResult(update.cacheHit);
        setShellNotice(null);
      }
    },
    [cancelInFlightScan, clearEnrichState],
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
      applyArUpdate(update);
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
      if (scanAbortRef.current) {
        // A committed scan keeps running; this tap only moves the local focus
        setArSnapshot(update.snapshot);
        return;
      }
      setScanResult(null);
      clearEnrichState();
      applyArUpdate(update);
    },
    [applyArUpdate, clearEnrichState, computeCropHashForVideo],
  );

  const handleToggleArPause = useCallback(() => {
    const nextPaused = !arEngineRef.current.getSnapshot().paused;
    const update = arEngineRef.current.setPaused(nextPaused);
    setArSnapshot(update.snapshot);
    if (update.shouldAbortScan) {
      cancelInFlightScan();
    }
  }, [cancelInFlightScan]);

  /** Silently keeps the sharpest frame of the current Hold-to-Lock in RAM */
  const handleLockFrameSample = useCallback(
    (videoElement: HTMLVideoElement) => {
      const target = arEngineRef.current
        .getSnapshot()
        .cars.find((car) => car.isActive);
      const grabbed = resolvedImageProcessor.grabFrame?.(
        videoElement,
        target?.box,
      );
      if (grabbed) {
        lockFramesRef.current.offer({
          ...grabbed,
          targetId: target?.id ?? null,
          box: target?.box ?? null,
        });
      }
    },
    [resolvedImageProcessor],
  );

  const handleLockFrameDiscard = useCallback(() => {
    lockFramesRef.current.clear();
  }, []);

  const captureScanImages = useCallback(
    async (
      videoElement: HTMLVideoElement,
      frame: LockFrame | null,
      box: NormalizedBox | null,
    ): Promise<ScanImages> => {
      const { captureFromCanvas, captureCropFromVideo } = resolvedImageProcessor;
      if (frame && captureFromCanvas) {
        try {
          const [scan, story] = await Promise.all([
            captureFromCanvas(frame.canvas, frame.box ?? undefined),
            frame.box
              ? captureFromCanvas(frame.canvas).catch(() => null)
              : null,
          ]);
          return { scan, story };
        } finally {
          releaseLockFrame(frame);
        }
      }

      if (!box || !captureCropFromVideo) {
        return {
          scan: await resolvedImageProcessor.captureFromVideo(videoElement),
          story: null,
        };
      }
      const [scan, story] = await Promise.all([
        captureCropFromVideo(videoElement, box),
        resolvedImageProcessor.captureFromVideo(videoElement).catch(() => null),
      ]);
      return { scan, story };
    },
    [resolvedImageProcessor],
  );

  const handleShutterCapture = useCallback(
    (videoElement: HTMLVideoElement) => {
      handleLockFrameSample(videoElement);

      // Hold-to-Lock: lock active tracked vehicle if present (with dHash session cache + tight crop),
      // otherwise fall back seamlessly to scanning the center reticle full frame.
      const lockUpdate = arEngineRef.current.lockActiveTarget(
        clockRef.current(),
        (box) => computeCropHashForVideo(videoElement, box),
      );
      applyArUpdate(lockUpdate);
      if (lockUpdate.cacheHit) {
        lockFramesRef.current.clear();
        return;
      }

      const request = lockUpdate.scanRequest;
      const frame = lockFramesRef.current.take(request?.targetId ?? null);
      void executeScan({
        origin: request ? "locked" : "manual",
        arTargetId: request?.targetId,
        arHash: request?.hash,
        prepareImages: () =>
          captureScanImages(videoElement, frame, request?.box ?? null),
      });
    },
    [
      applyArUpdate,
      captureScanImages,
      computeCropHashForVideo,
      executeScan,
      handleLockFrameSample,
    ],
  );

  const handleTestPhotoSelect = useCallback(
    (file: File) => {
      void executeScan({
        origin: "manual",
        prepareImages: async () => ({
          scan: await resolvedImageProcessor.processFile(file),
          story: null,
        }),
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
    clearEnrichState();
    const dismissed = arEngineRef.current.dismissResult();
    setArSnapshot(dismissed.snapshot);
    setActiveView("camera");
  }, [cancelInFlightRefresh, clearEnrichState, revokeCapturedPhotoUrl]);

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
          enrichError={enrichFailure?.message ?? null}
          onRetryEnrich={
            enrichFailure?.canRetry ? handleRetryEnrich : undefined
          }
          arSnapshot={arSnapshot}
          arDetectorStatus={arDetectorStatus}
          onShutterCapture={handleShutterCapture}
          onLockFrameSample={handleLockFrameSample}
          onLockFrameDiscard={handleLockFrameDiscard}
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
