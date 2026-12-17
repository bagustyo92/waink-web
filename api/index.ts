const ALLOWED_ROUTES: Record<string, ReadonlySet<string>> = {
  GET: new Set(["/api/health", "/api/session"]),
  POST: new Set([
    "/api/auth/login",
    "/api/auth/logout",
    "/api/scan",
    "/api/scan/identify",
    "/api/scan/enrich",
    "/api/search",
  ]),
  OPTIONS: new Set([
    "/api/health",
    "/api/session",
    "/api/auth/login",
    "/api/auth/logout",
    "/api/scan",
    "/api/scan/identify",
    "/api/scan/enrich",
    "/api/search",
  ]),
};

const FORWARD_REQUEST_HEADERS = [
  "authorization",
  "cookie",
  "content-type",
  "x-waink-client",
  "accept",
  "origin",
  "sec-fetch-site",
] as const;

const FORWARD_RESPONSE_HEADERS = [
  "content-type",
  "retry-after",
  "cache-control",
  "x-content-type-options",
  "x-frame-options",
  "referrer-policy",
] as const;

const MAX_PROXY_BODY_BYTES = 2_097_152; // 2 MiB hard cap

function resolveSafeUpstreamOrigin(): string | null {
  const proc = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process;
  const raw =
    proc?.env?.WAINK_API_ORIGIN?.trim() ||
    proc?.env?.VITE_API_BASE_URL?.trim() ||
    "";
  if (!raw) {
    return null;
  }
  try {
    const parsed = new URL(raw);
    const isHttps = parsed.protocol === "https:";
    const isLocalHttp =
      parsed.protocol === "http:" &&
      (parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1");
    if (!isHttps && !isLocalHttp) {
      return null;
    }
    return parsed.origin;
  } catch {
    return null;
  }
}

function jsonError(status: number, error: string, message: string): Response {
  return new Response(JSON.stringify({ error, message }), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
    },
  });
}

async function proxyRequest(request: Request): Promise<Response> {
  const method = request.method.toUpperCase();
  const allowedPaths = ALLOWED_ROUTES[method];
  if (!allowedPaths) {
    return jsonError(405, "METHOD_NOT_ALLOWED", "Method not allowed.");
  }

  const incomingUrl = new URL(request.url);
  const rawPath = incomingUrl.pathname;

  // Strict anti-SSRF / anti-path-traversal: match exact allowlisted API paths only
  if (rawPath.includes("..") || rawPath.includes("%") || !allowedPaths.has(rawPath)) {
    return jsonError(404, "NOT_FOUND", "Endpoint not found.");
  }

  const upstreamOrigin = resolveSafeUpstreamOrigin();
  if (!upstreamOrigin) {
    return jsonError(
      503,
      "PROXY_UNCONFIGURED",
      "WAINK_API_ORIGIN belum dikonfigurasi pada server frontend.",
    );
  }

  const upstreamHeaders = new Headers();
  for (const name of FORWARD_REQUEST_HEADERS) {
    const val = request.headers.get(name);
    if (val !== null) {
      upstreamHeaders.set(name, val);
    }
  }

  // Ensure upstream knows the external client scheme so Secure cookies are set on HTTPS
  const incomingProto =
    request.headers.get("x-forwarded-proto") ||
    (incomingUrl.protocol === "https:" ? "https" : "http");
  upstreamHeaders.set("x-forwarded-proto", incomingProto);

  let bodyBuffer: ArrayBuffer | undefined;
  if (method !== "GET" && method !== "HEAD" && method !== "OPTIONS") {
    const declaredLen = Number.parseInt(
      request.headers.get("content-length") ?? "",
      10,
    );
    if (Number.isFinite(declaredLen) && declaredLen > MAX_PROXY_BODY_BYTES) {
      return jsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Ukuran permintaan melebihi batas maksimal.",
      );
    }
    bodyBuffer = await request.arrayBuffer();
    if (bodyBuffer.byteLength > MAX_PROXY_BODY_BYTES) {
      return jsonError(
        413,
        "PAYLOAD_TOO_LARGE",
        "Ukuran permintaan melebihi batas maksimal.",
      );
    }
  }

  let upstreamRes: Response;
  try {
    upstreamRes = await fetch(`${upstreamOrigin}${rawPath}`, {
      method,
      headers: upstreamHeaders,
      body: bodyBuffer && bodyBuffer.byteLength > 0 ? bodyBuffer : undefined,
      redirect: "manual",
    });
  } catch {
    return jsonError(
      502,
      "UPSTREAM_UNREACHABLE",
      "Gagal terhubung ke server WAiNK API.",
    );
  }

  const responseHeaders = new Headers();
  for (const name of FORWARD_RESPONSE_HEADERS) {
    const val = upstreamRes.headers.get(name);
    if (val !== null) {
      responseHeaders.set(name, val);
    }
  }

  // Forward all Set-Cookie headers cleanly on the same frontend origin
  const getSetCookie = (
    upstreamRes.headers as Headers & { getSetCookie?: () => string[] }
  ).getSetCookie;
  if (typeof getSetCookie === "function") {
    for (const cookie of getSetCookie.call(upstreamRes.headers)) {
      responseHeaders.append("Set-Cookie", cookie);
    }
  } else {
    const singleCookie = upstreamRes.headers.get("set-cookie");
    if (singleCookie) {
      responseHeaders.append("Set-Cookie", singleCookie);
    }
  }

  const resBody = method === "OPTIONS" ? null : await upstreamRes.arrayBuffer();
  return new Response(resBody, {
    status: upstreamRes.status,
    headers: responseHeaders,
  });
}

export async function GET(request: Request): Promise<Response> {
  return proxyRequest(request);
}

export async function POST(request: Request): Promise<Response> {
  return proxyRequest(request);
}

export async function OPTIONS(request: Request): Promise<Response> {
  return proxyRequest(request);
}
