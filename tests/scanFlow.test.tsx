import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createWainkApiClient } from "../src/adapters/wainkApiClient";
import { App } from "../src/App";
import { holdLockToScan } from "./helpers";
import type {
  CameraClient,
  GoogleAuthClient,
  ImageProcessor,
  ScanFoundResponse,
  WainkApiClient,
} from "../src/types";

function makeJwtWithExp(expSeconds: number): string {
  const header = btoa(JSON.stringify({ alg: "RS256", typ: "JWT" }))
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  const payload = btoa(
    JSON.stringify({ sub: "google-sub-1", exp: expSeconds }),
  )
    .replace(/\+/g, "-")
    .replace(/\//g, "_")
    .replace(/=+$/, "");
  return `${header}.${payload}.fake-signature`;
}

const SAMPLE_FOUND_SOLD_NEW: ScanFoundResponse = {
  status: "FOUND",
  source: "fresh",
  slug: "mitsubishi-xpander-cross-gen1-2019-2022",
  identity: {
    make: "Mitsubishi",
    model: "Xpander Cross",
    generation: "Gen 1",
    yearRange: "2019-2022",
    bodyType: "Low SUV",
    confidence: 0.92,
  },
  pricingIdr: {
    usedMin: 195_000_000,
    usedMax: 245_000_000,
    variants: [{ label: "AT Premium", min: 215_000_000, max: 245_000_000 }],
    launchNewRange: "267jt - 286jt",
    stillSoldNew: true,
    currentNewOtr: "~325jt",
  },
  specs: {
    engine: "1.5L Bensin",
    transmission: "MT/AT",
    seats: 7,
    fuelEconomy: "12-15 km/L",
  },
  features: {
    safety: [{ name: "Dual Airbags + ASC/HSA", status: "standard" }],
    comfort: [{ name: "Keyless + Push Start", status: "standard" }],
    infotainment: [{ name: "CarPlay / Android Auto", status: "standard" }],
  },
  pros: ["Suspensi empuk"],
  cons: ["Tarikan atas santai"],
  quickLinks: {
    fbMarketplace: "https://www.facebook.com/marketplace/jakarta/search/?query=Mitsubishi%20Xpander%20Cross%202021",
    olx: "https://www.olx.co.id/items/q-mitsubishi-xpander-cross-2021",
    mobil123: "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Mitsubishi%20Xpander%20Cross%202021",
    oto: "https://www.oto.com/mobil-bekas?q=Mitsubishi%20Xpander%20Cross%202021",
  },
  updatedAt: "2026-12-15T05:00:00.000Z",
  quotaRemaining: 14,
  dailyLimit: 15,
  resetAt: "2026-12-16T00:00:00+07:00",
};

const SAMPLE_FOUND_DISCONTINUED: ScanFoundResponse = {
  ...SAMPLE_FOUND_SOLD_NEW,
  source: "cache",
  slug: "honda-jazz-gen3-2014-2021",
  identity: {
    make: "Honda",
    model: "Jazz",
    generation: "Gen 3",
    yearRange: "2014-2021",
    bodyType: "Hatchback",
    confidence: 0.89,
  },
  pricingIdr: {
    usedMin: 165_000_000,
    usedMax: 235_000_000,
    variants: [{ label: "RS CVT", min: 185_000_000, max: 235_000_000 }],
    launchNewRange: "250jt - 298jt",
    stillSoldNew: false,
    currentNewOtr: null,
  },
  specs: {
    engine: "1.5L i-VTEC",
    transmission: "MT/CVT",
    seats: 5,
    fuelEconomy: "13-16 km/L",
  },
  quotaRemaining: 13,
};

function createScanHarness(overrides?: {
  apiClient?: WainkApiClient;
  imageProcessor?: ImageProcessor;
}) {
  let onCredential: ((idToken: string) => void) | null = null;
  const compressedBlob = new Blob([new Uint8Array(120_000)], {
    type: "image/jpeg",
  });

  const authClient: GoogleAuthClient = {
    initialize: vi.fn((handlers) => {
      onCredential = handlers.onCredential;
    }),
    promptSignIn: vi.fn(),
    renderFallbackButton: vi.fn(() => true),
    requestSilentRefresh: vi.fn(),
    signOut: vi.fn(),
    dispose: vi.fn(),
  };

  const apiClient: WainkApiClient = overrides?.apiClient ?? {
    verifySession: vi.fn(async () => ({
      ok: true as const,
      data: {
        authenticated: true as const,
        quotaRemaining: 15,
        dailyLimit: 15,
        resetAt: "2026-12-16T00:00:00+07:00",
      },
    })),
    scanCar: vi.fn(async () => ({
      ok: true as const,
      data: SAMPLE_FOUND_SOLD_NEW,
    })),
  };

  const cameraClient: CameraClient = {
    start: vi.fn(async () => ({ stop: vi.fn() })),
  };

  const imageProcessor: ImageProcessor = overrides?.imageProcessor ?? {
    captureFromVideo: vi.fn(async () => compressedBlob),
    processFile: vi.fn(async () => compressedBlob),
  };

  const nowMs = Date.parse("2026-12-15T05:00:00Z");

  return {
    authClient,
    apiClient,
    cameraClient,
    imageProcessor,
    compressedBlob,
    clock: () => nowMs,
    signIn: async () => {
      const token = makeJwtWithExp(Math.floor(nowMs / 1000) + 3600);
      await act(async () => {
        onCredential?.(token);
      });
      await waitFor(() => {
        expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
      });
      return token;
    },
  };
}

// A vehicle saved by an earlier test would otherwise skip Stage 2 via the local history short-circuit
beforeEach(() => {
  localStorage.clear();
});

describe("waink-web Car Scan & GTA 6 WAiNK Summary Card seam", () => {
  it("captures from Hold-to-Lock, renders Compact WAiNK Summary Card Page 1 with AVG BBM, toggles to Page 2, and closes cleanly with ×", async () => {
    const user = userEvent.setup();
    const harness = createScanHarness();

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    const token = await harness.signIn();

    // Hold tactical Lock button to scan
    await holdLockToScan();

    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });

    expect(harness.imageProcessor.captureFromVideo).toHaveBeenCalledTimes(1);
    expect(harness.apiClient.scanCar).toHaveBeenCalledWith(token, {
      image: harness.compressedBlob,
      signal: expect.any(AbortSignal),
    });
    expect(screen.getByText("14 / 15 LEFT")).toBeInTheDocument();

    // Header: solid #24262E + brand uppercase + model uppercase + faint brand watermark
    const card = screen.getByTestId("waink-summary-card");
    expect(card).toHaveTextContent("MITSUBISHI");
    expect(card).toHaveTextContent("XPANDER CROSS");
    expect(screen.getByTestId("waink-brand-watermark")).toBeInTheDocument();

    // Page 1 (Default): USED RANGE, AVG BBM, YEAR / STATUS (green icon)
    expect(card).toHaveTextContent("USED RANGE");
    expect(card).toHaveTextContent("RP 195 – 245 JT");
    expect(card).toHaveTextContent("AVG BBM");
    expect(card).toHaveTextContent("~13.5 KM/L");
    expect(card).toHaveTextContent("YEAR / STATUS");
    expect(card).toHaveTextContent("2019 – 2022 · SOLD NEW");
    expect(screen.getByTestId("status-icon-sold-new")).toBeInTheDocument();

    // Toggle to Page 2 via pagination dot
    await user.click(screen.getByRole("tab", { name: /spesifikasi/i }));

    expect(card).toHaveTextContent("TYPE");
    expect(card).toHaveTextContent("LOW SUV");
    expect(card).toHaveTextContent("ENGINE");
    expect(card).toHaveTextContent("1.5L BENSIN");
    expect(card).toHaveTextContent("SEATS");
    expect(card).toHaveTextContent("7");
    expect(card).toHaveTextContent("LAUNCH NEW");
    expect(card).toHaveTextContent("RP 267JT - 286JT");

    // Swipe right on card body returns to Page 1
    const cardBody = screen.getByTestId("waink-card-body");
    fireEvent.pointerDown(cardBody, { clientX: 100, clientY: 100, pointerId: 1 });
    fireEvent.pointerUp(cardBody, { clientX: 180, clientY: 100, pointerId: 1 });

    expect(card).toHaveTextContent("USED RANGE");
    expect(card).toHaveTextContent("SOLD NEW");

    // Close button (×) dismisses card cleanly (fixes stuck card bug)
    await user.click(screen.getByTestId("waink-card-close"));
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
  });

  it("supports test photo upload and renders red DISCONTINUED status icon cleanly", async () => {
    const user = userEvent.setup();
    const harness = createScanHarness();
    harness.apiClient.scanCar = vi.fn(async () => ({
      ok: true as const,
      data: SAMPLE_FOUND_DISCONTINUED,
    }));

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
      />,
    );

    await harness.signIn();

    const fileInput = screen.getByLabelText(/pilih foto uji/i);
    const photoFile = new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], "jazz.jpg", {
      type: "image/jpeg",
    });

    await user.upload(fileInput, photoFile);

    await waitFor(() => {
      expect(screen.getByTestId("waink-summary-card")).toBeInTheDocument();
    });

    expect(harness.imageProcessor.processFile).toHaveBeenCalledWith(photoFile);
    const card = screen.getByTestId("waink-summary-card");
    expect(card).toHaveTextContent("HONDA");
    expect(card).toHaveTextContent("JAZZ");
    expect(card).toHaveTextContent("DISCONTINUED");
    expect(screen.getByTestId("status-icon-discontinued")).toBeInTheDocument();
  });

  it("shows a non-intrusive UNKNOWN status strip without modal popups when car is unrecognized", async () => {
    const user = userEvent.setup();
    const harness = createScanHarness();
    harness.apiClient.scanCar = vi.fn(async () => ({
      ok: true as const,
      data: {
        status: "UNKNOWN" as const,
        reason: "low_confidence" as const,
        confidence: 0.32,
        quotaRemaining: 14,
        dailyLimit: 15,
        resetAt: "2026-12-16T00:00:00+07:00",
      },
    }));

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();

    await waitFor(() => {
      expect(screen.getByTestId("waink-unknown-banner")).toBeInTheDocument();
    });

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
    expect(screen.getByText("14 / 15 LEFT")).toBeInTheDocument();

    // User can dismiss non-intrusive banner cleanly
    await user.click(
      screen.getByRole("button", { name: /tutup notifikasi tidak terdeteksi/i }),
    );
    expect(
      screen.queryByTestId("waink-unknown-banner"),
    ).not.toBeInTheDocument();
  });

  it("shows scanning indicator, renders 2-stage progressive skeleton card on IDENTIFIED, then populates full card via /api/scan/enrich", async () => {
    let resolveIdentifyFetch: ((res: Response) => void) | null = null;
    let resolveEnrichFetch: ((res: Response) => void) | null = null;

    const fetchSpy = vi.fn<typeof fetch>((input, init) => {
      const url = String(input);
      if (
        url === "https://waink-api.vercel.app/api/session" ||
        url === "https://waink-api.vercel.app/api/auth/login"
      ) {
        return Promise.resolve(
          new Response(
            JSON.stringify({
              authenticated: true,
              quotaRemaining: 15,
              dailyLimit: 15,
              resetAt: "2026-12-16T00:00:00+07:00",
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        );
      }

      if (url === "https://waink-api.vercel.app/api/scan/identify") {
        expect(init?.method).toBe("POST");
        expect(init?.mode).toBe("cors");
        expect(init?.credentials).toBe("include");
        expect(init?.body).toBeInstanceOf(FormData);
        const bodyForm = init?.body as FormData;
        expect(bodyForm.get("image")).toBeInstanceOf(Blob);

        return new Promise<Response>((resolve) => {
          resolveIdentifyFetch = resolve;
        });
      }

      if (url === "https://waink-api.vercel.app/api/scan/enrich") {
        expect(init?.method).toBe("POST");
        return new Promise<Response>((resolve) => {
          resolveEnrichFetch = resolve;
        });
      }

      throw new Error(`Unexpected URL: ${url}`);
    });

    const realApiClient = createWainkApiClient({
      baseUrl: "https://waink-api.vercel.app",
      fetchFn: fetchSpy,
    });
    const harness = createScanHarness({ apiClient: realApiClient });

    render(
      <App
        authClient={harness.authClient}
        apiClient={realApiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();

    await waitFor(() => {
      expect(screen.getByTestId("scanning-indicator")).toBeInTheDocument();
    });

    // Stage 1 resolves -> card appears immediately with Make/Model while enriching!
    await act(async () => {
      resolveIdentifyFetch?.(
        new Response(
          JSON.stringify({
            status: "IDENTIFIED",
            slug: SAMPLE_FOUND_SOLD_NEW.slug,
            identity: SAMPLE_FOUND_SOLD_NEW.identity,
            quotaRemaining: 15,
            dailyLimit: 15,
            resetAt: "2026-12-16T00:00:00+07:00",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        ),
      );
    });

    await waitFor(() => {
      const card = screen.getByTestId("waink-summary-card");
      expect(card).toHaveAttribute("data-progressive-stage", "enriching");
      expect(card).toHaveTextContent("XPANDER CROSS");
    });

    // Stage 2 resolves -> full price & AVG BBM populate cleanly
    await act(async () => {
      resolveEnrichFetch?.(
        new Response(JSON.stringify(SAMPLE_FOUND_SOLD_NEW), {
          status: 200,
          headers: { "Content-Type": "application/json" },
        }),
      );
    });

    await waitFor(() => {
      const card = screen.getByTestId("waink-summary-card");
      expect(card).toHaveAttribute("data-progressive-stage", "found");
      expect(card).toHaveTextContent("RP 195 – 245 JT");
      expect(card).toHaveTextContent("~13.5 KM/L");
    });
    expect(screen.queryByTestId("scanning-indicator")).not.toBeInTheDocument();
  });

  it("handles 413 payload too large errors gracefully with inline alert", async () => {
    const fetchSpy = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/session") || url.endsWith("/api/auth/login")) {
        return new Response(
          JSON.stringify({
            authenticated: true,
            quotaRemaining: 15,
            dailyLimit: 15,
            resetAt: "2026-12-16T00:00:00+07:00",
          }),
          { status: 200, headers: { "Content-Type": "application/json" } },
        );
      }
      return new Response(
        JSON.stringify({
          error: "PAYLOAD_TOO_LARGE",
          message: "Ukuran gambar melebihi batas maksimal 1.5 MB.",
        }),
        { status: 413, headers: { "Content-Type": "application/json" } },
      );
    });

    const realApiClient = createWainkApiClient({
      baseUrl: "https://waink-api.vercel.app",
      fetchFn: fetchSpy,
    });
    const harness = createScanHarness({ apiClient: realApiClient });

    render(
      <App
        authClient={harness.authClient}
        apiClient={realApiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();

    await waitFor(() => {
      expect(screen.getByRole("alert")).toHaveTextContent(/1\.5\s*mb|terlalu besar/i);
    });
  });

  it("aborts an in-flight scan and ignores stale results if the user signs out", async () => {
    const user = userEvent.setup();
    let capturedSignal: AbortSignal | undefined;
    let resolveScan: ((res: { ok: true; data: ScanFoundResponse }) => void) | null =
      null;

    const harness = createScanHarness();
    harness.apiClient.scanCar = vi.fn<WainkApiClient["scanCar"]>(
      (_token, options) => {
        capturedSignal = options.signal;
        return new Promise((resolve) => {
          resolveScan = resolve;
        });
      },
    );

    render(
      <App
        authClient={harness.authClient}
        apiClient={harness.apiClient}
        cameraClient={harness.cameraClient}
        imageProcessor={harness.imageProcessor}
        clock={harness.clock}
        holdLockDurationMs={20}
      />,
    );

    await harness.signIn();
    await holdLockToScan();

    await waitFor(() => {
      expect(screen.getByTestId("scanning-indicator")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: /^history/i }));
    await user.click(screen.getByRole("button", { name: /keluar akun/i }));
    expect(capturedSignal?.aborted).toBe(true);
    expect(screen.getByTestId("auth-gate")).toBeInTheDocument();

    // Even if the aborted promise later resolves, state stays safely on Auth Gate
    await act(async () => {
      resolveScan?.({ ok: true, data: SAMPLE_FOUND_SOLD_NEW });
      await Promise.resolve();
    });
    expect(screen.getByTestId("auth-gate")).toBeInTheDocument();
    expect(screen.queryByTestId("waink-summary-card")).not.toBeInTheDocument();
  });
});
