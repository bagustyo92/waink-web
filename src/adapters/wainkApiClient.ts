import type {
  ApiError,
  ApiResult,
  RefreshCarOptions,
  ScanCarOptions,
  ScanResponse,
  SessionInfo,
  WainkApiClient,
} from "../types";

export interface WainkApiClientOptions {
  baseUrl: string;
  fetchFn?: typeof fetch;
}

interface ErrorPayload {
  error?: string;
  message?: string;
  resetAt?: string;
  scope?: "user" | "global";
}

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, "");
}

async function parseErrorResponse(res: Response): Promise<ApiError> {
  let payload: ErrorPayload = {};
  try {
    const parsed: unknown = await res.json();
    if (typeof parsed === "object" && parsed !== null) {
      payload = parsed as ErrorPayload;
    }
  } catch {
    // Response may not be JSON (e.g., proxy error)
  }

  if (res.status === 401) {
    return {
      code: "UNAUTHORIZED",
      status: 401,
      message: payload.message ?? "Unauthorized",
    };
  }
  if (res.status === 403) {
    return {
      code: "FORBIDDEN_EMAIL",
      status: 403,
      message: payload.message ?? "Forbidden",
    };
  }
  if (res.status === 413) {
    return {
      code: "PAYLOAD_TOO_LARGE",
      status: 413,
      message:
        payload.message ?? "Ukuran gambar terlalu besar (maksimal 1.5 MB).",
    };
  }
  if (res.status === 400) {
    return {
      code: "INVALID_REQUEST",
      status: 400,
      message: payload.message ?? "Permintaan gambar tidak valid.",
    };
  }
  if (res.status === 429) {
    return {
      code: "RATE_LIMIT_EXCEEDED",
      status: 429,
      message: payload.message ?? "Rate limit exceeded",
      resetAt: payload.resetAt,
      scope: payload.scope,
    };
  }
  return {
    code: "SERVER_ERROR",
    status: res.status,
    message: payload.message ?? `Request failed with status ${res.status}`,
  };
}

export function createWainkApiClient(
  options: WainkApiClientOptions,
): WainkApiClient {
  const baseUrl = normalizeBaseUrl(options.baseUrl);
  const fetchFn = options.fetchFn ?? ((input, init) => fetch(input, init));

  async function executeRequest<T>(
    path: string,
    init: RequestInit,
  ): Promise<ApiResult<T>> {
    try {
      const res = await fetchFn(`${baseUrl}${path}`, {
        mode: "cors",
        credentials: "omit",
        ...init,
      });

      if (!res.ok) {
        return { ok: false, error: await parseErrorResponse(res) };
      }

      const data = (await res.json()) as T;
      return { ok: true, data };
    } catch {
      return {
        ok: false,
        error: {
          code: "NETWORK_ERROR",
          status: 0,
          message: "Network request failed",
        },
      };
    }
  }

  return {
    verifySession(idToken: string): Promise<ApiResult<SessionInfo>> {
      return executeRequest<SessionInfo>("/api/session", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
      });
    },

    scanCar(
      idToken: string,
      scanOptions: ScanCarOptions,
    ): Promise<ApiResult<ScanResponse>> {
      const formData = new FormData();
      formData.append("image", scanOptions.image, "scan.jpg");
      if (scanOptions.forceRefresh) {
        formData.append("forceRefresh", "true");
      }

      return executeRequest<ScanResponse>("/api/scan", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
        },
        body: formData,
        signal: scanOptions.signal,
      });
    },

    refreshCar(
      idToken: string,
      refreshOptions: RefreshCarOptions,
    ): Promise<ApiResult<ScanResponse>> {
      return executeRequest<ScanResponse>("/api/scan", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${idToken}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          slug: refreshOptions.slug,
          identity: refreshOptions.identity,
          forceRefresh: true,
        }),
        signal: refreshOptions.signal,
      });
    },
  };
}
