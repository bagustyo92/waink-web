export interface QuotaSnapshot {
  quotaRemaining: number;
  dailyLimit: number;
  resetAt: string;
}

export interface SessionInfo extends QuotaSnapshot {
  authenticated: true;
}

export interface ScanProbeResult extends QuotaSnapshot {
  status: "STUB";
}

export type ApiErrorCode =
  | "UNAUTHORIZED"
  | "FORBIDDEN_EMAIL"
  | "RATE_LIMIT_EXCEEDED"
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

export interface WainkApiClient {
  verifySession(idToken: string): Promise<ApiResult<SessionInfo>>;
  probeScan(idToken: string): Promise<ApiResult<ScanProbeResult>>;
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
