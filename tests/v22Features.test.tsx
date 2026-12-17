import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { ArOverlay } from "../src/components/ArOverlay";
import { createLocalStorageHistoryStore } from "../src/history/scanHistoryStore";
import {
  parseCustomCarQuery,
  searchIndonesiaCatalog,
} from "../src/search/indonesiaCarCatalog";
import type {
  CameraClient,
  CarDetector,
  GoogleAuthClient,
  ImageProcessor,
  ScanFoundResponse,
  WainkApiClient,
} from "../src/types";

const YARIS_PROFILE: ScanFoundResponse = {
  status: "FOUND",
  source: "cache",
  slug: "toyota-yaris-gen2-2014-2017",
  identity: {
    make: "Toyota",
    model: "Yaris",
    generation: "Gen 2",
    yearRange: "2014-2017",
    bodyType: "Hatchback",
    confidence: 1,
  },
  pricingIdr: {
    usedMin: 145_000_000,
    usedMax: 175_000_000,
    variants: [{ label: "TRD Sportivo AT", min: 155_000_000, max: 175_000_000 }],
    launchNewRange: "225jt - 260jt",
    stillSoldNew: true,
    currentNewOtr: "~347jt",
  },
  specs: {
    engine: "1.5L Bensin",
    transmission: "MT/AT",
    seats: 5,
    fuelEconomy: "12-15 km/L",
  },
  features: {
    safety: [{ name: "Dual Airbags", status: "standard" }],
    comfort: [{ name: "Auto AC", status: "trim_only" }],
    infotainment: [{ name: "Touchscreen Head Unit", status: "standard" }],
  },
  rating: {
    score: 4.8,
    reviewCount: 41,
    source: "oto",
    sourceLabel: "41 ulasan Oto.com",
  },
  ownershipCost: {
    taxAnnualIdr: "Rp 2,6jt - 3,3jt / thn",
    serviceAnnualIdr: "Rp 2,0jt - 3,5jt / thn",
    fuelMonthlyIdr: "Rp 850rb - 1,1jt / bln",
    notes: "Estimasi area Jabodetabek.",
  },
  pros: ["Mesin 1NZ-FE sangat bandel"],
  cons: ["Radius putar cukup besar"],
  quickLinks: {
    fbMarketplace:
      "https://www.facebook.com/marketplace/jakarta/search/?query=Toyota%20Yaris%202016",
    olx: "https://www.olx.co.id/items/q-toyota-yaris-2016",
    mobil123:
      "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Toyota%20Yaris%202016",
    oto: "https://www.oto.com/mobil-baru/toyota/yaris",
  },
  updatedAt: "2026-12-16T03:00:00.000Z",
  quotaRemaining: 15,
  dailyLimit: 15,
  resetAt: "2026-12-17T00:00:00+07:00",
};

function makeDeps(overrides?: { apiClient?: Partial<WainkApiClient> }) {
  const authClient: GoogleAuthClient = {
    initialize: vi.fn(),
    promptSignIn: vi.fn(),
    renderFallbackButton: vi.fn(() => true),
    requestSilentRefresh: vi.fn(),
    signOut: vi.fn(),
    dispose: vi.fn(),
  };

  const apiClient: WainkApiClient = {
    restoreSession: vi.fn(async () => ({
      ok: true as const,
      data: {
        authenticated: true as const,
        quotaRemaining: 15,
        dailyLimit: 15,
        resetAt: "2026-12-17T00:00:00+07:00",
      },
    })),
    loginWithGoogle: vi.fn(async () => ({
      ok: true as const,
      data: {
        authenticated: true as const,
        quotaRemaining: 15,
        dailyLimit: 15,
        resetAt: "2026-12-17T00:00:00+07:00",
      },
    })),
    logout: vi.fn(async () => ({ ok: true as const, data: { ok: true as const } })),
    verifySession: vi.fn(async () => ({
      ok: true as const,
      data: {
        authenticated: true as const,
        quotaRemaining: 15,
        dailyLimit: 15,
        resetAt: "2026-12-17T00:00:00+07:00",
      },
    })),
    scanCar: vi.fn(async () => ({ ok: true as const, data: YARIS_PROFILE })),
    searchCar: vi.fn(async () => ({ ok: true as const, data: YARIS_PROFILE })),
    refreshCar: vi.fn(async () => ({ ok: true as const, data: YARIS_PROFILE })),
    ...overrides?.apiClient,
  };

  const cameraClient: CameraClient = {
    start: vi.fn(async () => ({ stop: vi.fn() })),
  };

  const imageProcessor: ImageProcessor = {
    captureFromVideo: vi.fn(async () => new Blob(["jpeg"], { type: "image/jpeg" })),
    processFile: vi.fn(async () => new Blob(["jpeg"], { type: "image/jpeg" })),
  };

  const carDetector: CarDetector = {
    init: vi.fn(async () => {}),
    detect: vi.fn(() => []),
    dispose: vi.fn(),
  };

  return { authClient, apiClient, cameraClient, imageProcessor, carDetector };
}

describe("WAiNK v2.2 Features (Persistent Session, Manual Search, Rating, Other Info, Story & Scan Animation)", () => {
  it("auto-restores 30-day cookie session on mount and skips Auth Gate straight to camera", async () => {
    const deps = makeDeps();
    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
        imageProcessor={deps.imageProcessor}
        carDetector={deps.carDetector}
        historyStore={createLocalStorageHistoryStore(null)}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    });
    expect(deps.apiClient.restoreSession).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId("auth-gate")).not.toBeInTheDocument();
  });

  it("opens Manual Search, filters Indonesian car generations locally, loads identical Detail View with Rating, Other Info Show More, verified Oto link, and Story Share modal", async () => {
    const user = userEvent.setup();
    const deps = makeDeps();
    render(
      <App
        authClient={deps.authClient}
        apiClient={deps.apiClient}
        cameraClient={deps.cameraClient}
        imageProcessor={deps.imageProcessor}
        carDetector={deps.carDetector}
        historyStore={createLocalStorageHistoryStore(null)}
      />,
    );

    await waitFor(() => {
      expect(screen.getByTestId("camera-viewfinder")).toBeInTheDocument();
    });

    // Open Manual Search from slim top bar
    await user.click(screen.getByRole("button", { name: /cari/i }));
    const modal = screen.getByTestId("manual-search-modal");
    const input = within(modal).getByRole("searchbox");
    await user.type(input, "Yaris");

    // Shows generation options locally (0 API calls until clicked)
    expect(within(modal).getByText(/BAKPAO/i)).toBeInTheDocument();
    expect(within(modal).getByText(/LELE/i)).toBeInTheDocument();
    expect(deps.apiClient.searchCar).not.toHaveBeenCalled();

    // Pick Yaris Lele (2014-2017) -> hits POST /api/search -> opens WainkDetailView
    await user.click(within(modal).getByText(/LELE/i));

    await waitFor(() => {
      expect(screen.getByTestId("waink-detail-view")).toBeInTheDocument();
    });
    expect(deps.apiClient.searchCar).toHaveBeenCalledWith(
      null,
      expect.objectContaining({
        make: "Toyota",
        model: "Yaris",
        yearStart: 2014,
        yearEnd: 2017,
      }),
    );

    const detail = screen.getByTestId("waink-detail-view");
    // Full visual star rating + source
    expect(within(detail).getByTestId("car-rating-full")).toHaveTextContent(
      "4.8 / 5",
    );
    expect(detail).toHaveTextContent("41 ulasan Oto.com");

    // Verified Oto.com direct specs URL
    expect(
      within(detail).getByRole("link", { name: /oto\.com/i }),
    ).toHaveAttribute("href", "https://www.oto.com/mobil-baru/toyota/yaris");

    // OTHER INFO shows 1 preview row (PAJAK PKB / THN) immediately, hides service/fuel until SHOW MORE
    const otherInfo = within(detail).getByTestId("other-info-section");
    expect(otherInfo).toHaveTextContent("PAJAK PKB / THN");
    expect(otherInfo).toHaveTextContent("Rp 2,6jt - 3,3jt / thn");
    expect(otherInfo).not.toHaveTextContent("SERVIS RUTIN / THN");

    await user.click(within(otherInfo).getByRole("button", { name: /show more/i }));
    expect(otherInfo).toHaveTextContent("SERVIS RUTIN / THN");
    expect(otherInfo).toHaveTextContent("Rp 2,0jt - 3,5jt / thn");
    expect(otherInfo).toHaveTextContent("EST. BBM / BLN");
    expect(otherInfo).toHaveTextContent("Rp 850rb - 1,1jt / bln");

    // Open Story Share Modal from Detail View
    await user.click(within(detail).getByRole("button", { name: /share story/i }));
    expect(screen.getByTestId("story-share-modal")).toBeInTheDocument();
    expect(screen.getByText(/IG STORY CARD/i)).toBeInTheDocument();
  });

  it("renders 60fps CSS scanline sweep and bracket breathe animation while AR reticle is SCANNING", () => {
    render(
      <ArOverlay
        cars={[
          {
            id: "car-1",
            box: { x: 0.25, y: 0.3, width: 0.5, height: 0.4 },
            score: 0.92,
            isActive: true,
            stabilityProgress: 1,
          },
        ]}
        phase="SCANNING"
        paused={false}
        viewport={{
          videoWidth: 1280,
          videoHeight: 720,
          containerWidth: 390,
          containerHeight: 844,
        }}
        onSelectCar={() => {}}
      />,
    );

    expect(screen.getByTestId("ar-scanline-animation")).toBeInTheDocument();
    expect(screen.getByTestId("scanning-indicator")).toHaveTextContent("SCANNING...");
  });

  it("searches Indonesian car & motorcycle catalog accurately and parses custom queries safely", () => {
    const innovaMatches = searchIndonesiaCatalog("innova reborn");
    expect(innovaMatches[0]?.model).toBe("Kijang Innova Reborn");

    const motorMatches = searchIndonesiaCatalog("nmax", 10, "motorcycle");
    expect(motorMatches[0]?.model).toBe("NMAX");
    expect(motorMatches[0]?.vehicleType).toBe("motorcycle");

    const custom = parseCustomCarQuery("Subaru WRX 2023");
    expect(custom).toEqual({
      make: "Subaru",
      model: "WRX",
      generation: "Gen 1",
      yearStart: 2021,
      yearEnd: 2025,
      bodyType: "Mobil",
      vehicleType: "car",
    });

    const customMotor = parseCustomCarQuery("Yamaha XSR 155 2024");
    expect(customMotor).toEqual({
      make: "Yamaha",
      model: "XSR 155",
      generation: "Gen 1",
      yearStart: 2022,
      yearEnd: 2026,
      bodyType: "Motor",
      vehicleType: "motorcycle",
    });
  });
});
