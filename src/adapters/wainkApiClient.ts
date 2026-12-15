import type {
  ApiError,
  ApiResult,
  ScanProbeResult,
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

  async function requestJson<T>(
    path: string,
    method: "GET" | "POST",
    idToken: string,
  ): Promise<ApiResult<T>> {
    try {
      const headers: Record<string, string> = {
        Authorization: `Bearer ${idToken}`,
      };
      if (method === "POST") {
        headers["Content-Type"] = "application/json";
      }

      const res = await fetchFn(`${baseUrl}${path}`, {
        method,
        mode: "cors",
        credentials: "omit",
        headers,
        body: method === "POST" ? JSON.stringify({}) : undefined,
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
      return requestJson<SessionInfo>("/api/session", "GET", idToken);
    },

    probeScan(idToken: string): Promise<ApiResult<ScanProbeResult>> {
      return requestJson<ScanProbeResult>("/api/scan", "POST", idToken);
    },
  };
}
