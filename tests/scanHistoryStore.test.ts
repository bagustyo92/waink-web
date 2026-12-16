import { beforeEach, describe, expect, it } from "vitest";
import {
  createLocalStorageHistoryStore,
  MAX_SCAN_HISTORY_ENTRIES,
  SCAN_HISTORY_STORAGE_KEY,
} from "../src/history/scanHistoryStore";
import type { CarProfile } from "../src/types";

function makeProfile(slug: string, overrides?: Partial<CarProfile>): CarProfile {
  return {
    slug,
    identity: {
      make: "Mitsubishi",
      model: `Model ${slug}`,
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
      safety: [{ name: "Dual Airbags", status: "standard" }],
      comfort: [{ name: "Keyless + Push Start", status: "trim_only" }],
      infotainment: [{ name: "CarPlay / Android Auto", status: "unavailable" }],
    },
    pros: ["Suspensi empuk"],
    cons: ["Tarikan atas santai"],
    quickLinks: {
      fbMarketplace: "https://www.facebook.com/marketplace/jakarta/search/?query=test",
      olx: "https://www.olx.co.id/items/q-test",
      mobil123: "https://www.mobil123.com/mobil-dijual/indonesia?keyword=test",
      oto: "https://www.oto.com/mobil-bekas?q=test",
    },
    updatedAt: "2026-12-15T05:00:00.000Z",
    ...overrides,
  };
}

describe("scanHistoryStore seam", () => {
  beforeEach(() => {
    window.localStorage.clear();
  });

  it("persists strictly text-only CarProfile fields and strips any extra photo, blob, token, or email properties", () => {
    const store = createLocalStorageHistoryStore(window.localStorage);
    const dirtyProfile = {
      ...makeProfile("mitsubishi-xpander-cross-gen1-2019-2022"),
      photo: "data:image/jpeg;base64,/9j/4AAQSkZJRg==",
      image: new Blob(["fake-bytes"], { type: "image/jpeg" }),
      idToken: "secret-google-jwt",
      email: "user@example.com",
      quotaRemaining: 14,
      status: "FOUND",
    } as unknown as CarProfile;

    store.save(dirtyProfile, "2026-12-15T06:00:00.000Z");

    const rawStored = window.localStorage.getItem(SCAN_HISTORY_STORAGE_KEY);
    expect(rawStored).toBeTruthy();
    expect(rawStored).not.toContain("data:image");
    expect(rawStored).not.toContain("secret-google-jwt");
    expect(rawStored).not.toContain("user@example.com");
    expect(rawStored).not.toContain('"photo"');
    expect(rawStored).not.toContain('"image"');
    expect(rawStored).not.toContain('"idToken"');

    const entries = store.list();
    expect(entries).toHaveLength(1);
    expect(entries[0]?.profile.slug).toBe(
      "mitsubishi-xpander-cross-gen1-2019-2022",
    );
    expect(entries[0]?.savedAt).toBe("2026-12-15T06:00:00.000Z");
  });

  it("deduplicates by slug, updates the entry, moves it to the top, and caps storage at 50 entries", () => {
    const store = createLocalStorageHistoryStore(window.localStorage);

    for (let i = 1; i <= MAX_SCAN_HISTORY_ENTRIES + 5; i += 1) {
      store.save(
        makeProfile(`car-${i}`, { updatedAt: `2026-12-15T00:${String(i).padStart(2, "0")}:00.000Z` }),
        `2026-12-15T01:${String(i).padStart(2, "0")}:00.000Z`,
      );
    }

    const capped = store.list();
    expect(capped).toHaveLength(MAX_SCAN_HISTORY_ENTRIES);
    expect(capped[0]?.profile.slug).toBe("car-55");
    expect(capped[capped.length - 1]?.profile.slug).toBe("car-6");

    // Re-saving an existing slug updates it and moves it to index 0
    store.save(
      makeProfile("car-10", {
        pricingIdr: {
          ...makeProfile("car-10").pricingIdr,
          usedMin: 205_000_000,
          usedMax: 255_000_000,
        },
      }),
      "2026-12-15T09:00:00.000Z",
    );

    const afterDedup = store.list();
    expect(afterDedup).toHaveLength(MAX_SCAN_HISTORY_ENTRIES);
    expect(afterDedup[0]?.profile.slug).toBe("car-10");
    expect(afterDedup[0]?.profile.pricingIdr.usedMin).toBe(205_000_000);
    expect(afterDedup.filter((e) => e.profile.slug === "car-10")).toHaveLength(1);

    // Clear empties storage and list
    store.clear();
    expect(store.list()).toEqual([]);
    expect(window.localStorage.getItem(SCAN_HISTORY_STORAGE_KEY)).toBeNull();
  });

  it("handles corrupted JSON and unavailable or quota-full storage gracefully without throwing", () => {
    window.localStorage.setItem(SCAN_HISTORY_STORAGE_KEY, "{not-valid-json");
    const store = createLocalStorageHistoryStore(window.localStorage);
    expect(store.list()).toEqual([]);

    // Non-array valid JSON
    window.localStorage.setItem(SCAN_HISTORY_STORAGE_KEY, '{"bad":true}');
    expect(store.list()).toEqual([]);

    // Quota-full / throwing Storage stub
    const throwingStorage: Storage = {
      length: 0,
      clear: () => {
        throw new Error("QuotaExceededError");
      },
      getItem: () => {
        throw new Error("SecurityError");
      },
      key: () => null,
      removeItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
    };
    const resilientStore = createLocalStorageHistoryStore(throwingStorage);
    expect(resilientStore.list()).toEqual([]);
    expect(() => resilientStore.save(makeProfile("car-x"))).not.toThrow();
    expect(() => resilientStore.clear()).not.toThrow();
  });
});
