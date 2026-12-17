import { afterEach, describe, expect, it, vi } from "vitest";
import { GET, POST } from "../api/index";

const envRef = (
  globalThis as { process?: { env: Record<string, string | undefined> } }
).process!.env;

describe("waink-web same-origin API proxy security seam", () => {
  const originalEnv = envRef.WAINK_API_ORIGIN;
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    if (originalEnv === undefined) {
      delete envRef.WAINK_API_ORIGIN;
    } else {
      envRef.WAINK_API_ORIGIN = originalEnv;
    }
    globalThis.fetch = originalFetch;
  });

  it("blocks non-allowlisted paths and path traversal attempts with 404 before touching upstream", async () => {
    envRef.WAINK_API_ORIGIN = "https://waink-api.example.vercel.app";
    const fetchSpy = vi.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const traversal = await GET(
      new Request("https://waink-web.vercel.app/api/../etc/passwd"),
    );
    expect(traversal.status).toBe(404);

    const unknown = await GET(
      new Request("https://waink-web.vercel.app/api/admin/secrets"),
    );
    expect(unknown.status).toBe(404);

    const wrongMethod = await GET(
      new Request("https://waink-web.vercel.app/api/scan"),
    );
    expect(wrongMethod.status).toBe(404);

    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("forwards allowlisted POST /api/auth/login with filtered headers and preserves Set-Cookie", async () => {
    envRef.WAINK_API_ORIGIN = "https://waink-api.example.vercel.app/";
    const fetchSpy = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      expect(String(input)).toBe(
        "https://waink-api.example.vercel.app/api/auth/login",
      );
      const headers = init?.headers as Headers;
      expect(headers.get("authorization")).toBe("Bearer jwt-123");
      expect(headers.get("x-waink-client")).toBe("1");
      expect(headers.get("x-forwarded-proto")).toBe("https");
      expect(headers.get("x-evil-header")).toBeNull();

      const resHeaders = new Headers({
        "Content-Type": "application/json",
        "Cache-Control": "no-store",
      });
      resHeaders.append(
        "Set-Cookie",
        "waink_session=tok123; Path=/api; HttpOnly; SameSite=Lax; Max-Age=2592000; Secure",
      );
      return new Response(JSON.stringify({ authenticated: true }), {
        status: 200,
        headers: resHeaders,
      });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const res = await POST(
      new Request("https://waink-web.vercel.app/api/auth/login", {
        method: "POST",
        headers: {
          Authorization: "Bearer jwt-123",
          "X-WAiNK-Client": "1",
          "X-Evil-Header": "should-be-stripped",
        },
      }),
    );

    expect(res.status).toBe(200);
    expect(res.headers.get("set-cookie")).toContain("waink_session=tok123");
    expect(res.headers.get("set-cookie")).toContain("HttpOnly");
    expect(await res.json()).toEqual({ authenticated: true });
  });

  it("allows 2-stage progressive scan routes /api/scan/identify and /api/scan/enrich", async () => {
    envRef.WAINK_API_ORIGIN = "https://waink-api.example.vercel.app";
    const fetchSpy = vi.fn(async (input: RequestInfo | URL) => {
      return new Response(JSON.stringify({ url: String(input) }), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    });
    globalThis.fetch = fetchSpy as unknown as typeof fetch;

    const identifyRes = await POST(
      new Request("https://waink-web.vercel.app/api/scan/identify", {
        method: "POST",
      }),
    );
    expect(identifyRes.status).toBe(200);

    const enrichRes = await POST(
      new Request("https://waink-web.vercel.app/api/scan/enrich", {
        method: "POST",
      }),
    );
    expect(enrichRes.status).toBe(200);
    expect(fetchSpy).toHaveBeenCalledTimes(2);
  });
});
