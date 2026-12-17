export interface QuotaSnapshot {
  quotaRemaining: number;
  dailyLimit: number;
  resetAt: string;
}

export interface SessionInfo extends QuotaSnapshot {
  authenticated: true;
}

export type FeatureStatus = "standard" | "trim_only" | "unavailable";

export interface FeatureItem {
  name: string;
  status: FeatureStatus;
}

export interface CarFeatures {
  safety: FeatureItem[];
  comfort: FeatureItem[];
  infotainment: FeatureItem[];
}

export interface PriceVariant {
  label: string;
  min: number;
  max: number;
}

export type VehicleType = "car" | "motorcycle";

export interface CarIdentity {
  make: string;
  model: string;
  generation: string;
  yearRange: string;
  bodyType: string;
  vehicleType?: VehicleType;
  confidence: number;
}

export interface PricingIdr {
  usedMin: number;
  usedMax: number;
  variants: PriceVariant[];
  launchNewRange: string;
  stillSoldNew: boolean;
  currentNewOtr: string | null;
}

export interface CarSpecs {
  engine: string;
  transmission: string;
  seats: number;
  fuelEconomy: string;
}

export interface QuickLinks {
  fbMarketplace: string;
  olx: string;
  mobil123?: string;
  oto: string;
}

export interface CarRating {
  score: number;
  reviewCount: number | null;
  source: "oto" | "ai";
  sourceLabel: string;
}

export interface OwnershipCost {
  taxAnnualIdr: string;
  serviceAnnualIdr: string;
  fuelMonthlyIdr: string;
  notes?: string | null;
}

export interface CarProfile {
  slug: string;
  identity: CarIdentity;
  pricingIdr: PricingIdr;
  specs: CarSpecs;
  features: CarFeatures;
  rating?: CarRating;
  ownershipCost?: OwnershipCost;
  pros: string[];
  cons: string[];
  quickLinks: QuickLinks;
  updatedAt: string;
}

export interface ScanFoundResponse extends CarProfile, QuotaSnapshot {
  status: "FOUND";
  source: "cache" | "fresh";
  refreshCooldownSeconds?: number;
}

export interface ScanIdentifiedResponse extends QuotaSnapshot {
  status: "IDENTIFIED";
  slug: string;
  identity: CarIdentity;
}

export interface ScanUnknownResponse extends QuotaSnapshot {
  status: "UNKNOWN";
  reason: "not_a_car" | "low_confidence";
  confidence: number;
}

export type ScanResponse = ScanFoundResponse | ScanUnknownResponse;

export type ScanIdentifyResponse =
  | ScanFoundResponse
  | ScanIdentifiedResponse
  | ScanUnknownResponse;

export interface EnrichCarOptions {
  slug: string;
  identity: CarIdentity;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}

export interface ScanCarOptions {
  image: Blob;
  signal?: AbortSignal;
  forceRefresh?: boolean;
}

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN_EMAIL"
  | "RATE_LIMIT_EXCEEDED"
  | "PAYLOAD_TOO_LARGE"
  | "INVALID_REQUEST"
  | "NETWORK_ERROR"
  | "SERVER_ERROR";

export interface ApiError {
  code: ApiErrorCode;
  status: number;
  message: string;
  resetAt?: string;
  scope?: "user" | "global";
}

export type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: ApiError };

export interface ManualSearchRequest {
  make: string;
  model: string;
  generation: string;
  yearStart: number;
  yearEnd: number;
  bodyType: string;
  vehicleType?: VehicleType;
  forceRefresh?: boolean;
  signal?: AbortSignal;
}

export interface WainkApiClient {
  verifySession(idToken: string): Promise<ApiResult<SessionInfo>>;
  restoreSession?(): Promise<ApiResult<SessionInfo>>;
  loginWithGoogle?(idToken: string): Promise<ApiResult<SessionInfo>>;
  logout?(): Promise<ApiResult<{ ok: true }>>;
  scanCar(
    idToken: string | null,
    options: ScanCarOptions,
  ): Promise<ApiResult<ScanResponse>>;
  identifyCar?(
    idToken: string | null,
    options: ScanCarOptions,
  ): Promise<ApiResult<ScanIdentifyResponse>>;
  enrichCar?(
    idToken: string | null,
    options: EnrichCarOptions,
  ): Promise<ApiResult<ScanResponse>>;
  refreshCar?(
    idToken: string | null,
    options: RefreshCarOptions,
  ): Promise<ApiResult<ScanResponse>>;
  searchCar?(
    idToken: string | null,
    options: ManualSearchRequest,
  ): Promise<ApiResult<ScanResponse>>;
}

export interface ImageProcessor {
  captureFromVideo(videoElement: HTMLVideoElement): Promise<Blob>;
  processFile(file: Blob): Promise<Blob>;
  captureCropFromVideo?(
    videoElement: HTMLVideoElement,
    box: NormalizedBox,
  ): Promise<Blob>;
  /** Silently snapshots the current frame into RAM and scores its sharpness */
  grabFrame?(
    videoElement: HTMLVideoElement,
    box?: NormalizedBox,
  ): { canvas: HTMLCanvasElement; sharpness: number } | null;
  captureFromCanvas?(
    canvas: HTMLCanvasElement,
    box?: NormalizedBox,
  ): Promise<Blob>;
  sampleCropPixels?(
    videoElement: HTMLVideoElement,
    box: NormalizedBox,
    sampleWidth: number,
    sampleHeight: number,
  ): Uint8ClampedArray | null;
}

export type PromptUnavailableReason = "suppressed" | "unconfigured";

export interface GoogleAuthHandlers {
  onCredential: (idToken: string) => void;
  onPromptUnavailable: (reason: PromptUnavailableReason) => void;
}

export interface GoogleAuthClient {
  initialize(handlers: GoogleAuthHandlers): void;
  promptSignIn(): void;
  renderFallbackButton(container: HTMLElement): boolean;
  requestSilentRefresh(): void;
  signOut(): void;
  dispose(): void;
}

export interface CameraStreamHandle {
  stop(): void;
}

export interface CameraClient {
  start(videoElement: HTMLVideoElement): Promise<CameraStreamHandle>;
}

// --- Ticket 03: Live AR Multi-Car Hover ---

/** Normalized [0, 1] bounding box in source video coordinates */
export interface NormalizedBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface RawCarDetection {
  box: NormalizedBox;
  score: number;
  label: string;
}

export interface CarDetector {
  init(): Promise<void>;
  detect(
    videoElement: HTMLVideoElement,
    timestampMs: number,
  ): RawCarDetection[] | Promise<RawCarDetection[]>;
  dispose(): void;
}

export type ArTrackerPhase =
  | "IDLE"
  | "TRACKING"
  | "LOCKED"
  | "SCANNING"
  | "RESULT_LOCKED";

export type ArDetectorStatus = "loading" | "ready" | "fallback";

export interface TrackedCar {
  id: string;
  box: NormalizedBox;
  score: number;
  vehicleType?: VehicleType;
  isActive: boolean;
  stabilityProgress: number;
}

export interface ArTrackerSnapshot {
  phase: ArTrackerPhase;
  paused: boolean;
  cars: TrackedCar[];
  activeCarId: string | null;
  activeResult: ScanFoundResponse | null;
}

// --- Ticket 04: Full Detail, Refresh & History ---

export type AppView = "camera" | "detail" | "history";

export interface RefreshCarOptions {
  slug: string;
  identity: CarIdentity;
  signal?: AbortSignal;
}

export interface ScanHistoryEntry {
  profile: CarProfile;
  savedAt: string;
}

export interface ScanHistoryStore {
  list(): ScanHistoryEntry[];
  save(profile: CarProfile, savedAt?: string): ScanHistoryEntry[];
  clear(): void;
}
