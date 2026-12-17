import { buildMarketplaceLinks } from "../links/marketplaceLinks";
import type {
  CarProfile,
  CarRating,
  FeatureItem,
  FeatureStatus,
  OwnershipCost,
  PriceVariant,
  ScanHistoryEntry,
  ScanHistoryStore,
} from "../types";

export const SCAN_HISTORY_STORAGE_KEY = "waink:scan-history:v1";
export const MAX_SCAN_HISTORY_ENTRIES = 50;

const VALID_FEATURE_STATUSES = new Set<FeatureStatus>([
  "standard",
  "trim_only",
  "unavailable",
]);

function asSafeString(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function asSafeNumber(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function asSafeStringArray(value: unknown): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return value.filter((item): item is string => typeof item === "string");
}

function sanitizeFeatureList(value: unknown): FeatureItem[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: FeatureItem[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const candidate = item as { name?: unknown; status?: unknown };
    const name = asSafeString(candidate.name).trim();
    const status = candidate.status as FeatureStatus;
    if (name && VALID_FEATURE_STATUSES.has(status)) {
      result.push({ name, status });
    }
  }
  return result;
}

function sanitizeVariants(value: unknown): PriceVariant[] {
  if (!Array.isArray(value)) {
    return [];
  }
  const result: PriceVariant[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const candidate = item as { label?: unknown; min?: unknown; max?: unknown };
    const label = asSafeString(candidate.label).trim();
    if (!label) {
      continue;
    }
    result.push({
      label,
      min: asSafeNumber(candidate.min),
      max: asSafeNumber(candidate.max),
    });
  }
  return result;
}

function sanitizeRating(value: unknown): CarRating | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const candidate = value as {
    score?: unknown;
    reviewCount?: unknown;
    source?: unknown;
    sourceLabel?: unknown;
  };
  const score = asSafeNumber(candidate.score, NaN);
  if (!Number.isFinite(score) || score < 1 || score > 5) {
    return undefined;
  }
  const source = candidate.source === "oto" ? "oto" : candidate.source === "ai" ? "ai" : null;
  if (!source) {
    return undefined;
  }
  const reviewCount =
    typeof candidate.reviewCount === "number" &&
    Number.isFinite(candidate.reviewCount) &&
    candidate.reviewCount >= 0
      ? Math.round(candidate.reviewCount)
      : null;
  const sourceLabel =
    asSafeString(candidate.sourceLabel).trim() ||
    (source === "oto" ? "Oto.com" : "Est. AI");
  return {
    score: Number(score.toFixed(1)),
    reviewCount,
    source,
    sourceLabel,
  };
}

function sanitizeOwnershipCost(value: unknown): OwnershipCost | undefined {
  if (typeof value !== "object" || value === null) {
    return undefined;
  }
  const candidate = value as {
    taxAnnualIdr?: unknown;
    serviceAnnualIdr?: unknown;
    fuelMonthlyIdr?: unknown;
    notes?: unknown;
  };
  const taxAnnualIdr = asSafeString(candidate.taxAnnualIdr).trim();
  const serviceAnnualIdr = asSafeString(candidate.serviceAnnualIdr).trim();
  const fuelMonthlyIdr = asSafeString(candidate.fuelMonthlyIdr).trim();
  if (!taxAnnualIdr || !serviceAnnualIdr || !fuelMonthlyIdr) {
    return undefined;
  }
  const notes =
    typeof candidate.notes === "string" && candidate.notes.trim().length > 0
      ? candidate.notes.trim()
      : null;
  return {
    taxAnnualIdr,
    serviceAnnualIdr,
    fuelMonthlyIdr,
    notes,
  };
}

/**
 * UU PDP Privacy Guard:
 * Explicitly picks ONLY text/numeric/boolean CarProfile fields.
 * Never persists photos, blobs, data URLs, auth tokens, or user emails.
 */
export function sanitizeCarProfile(raw: unknown): CarProfile | null {
  if (typeof raw !== "object" || raw === null) {
    return null;
  }

  const candidate = raw as Partial<CarProfile>;
  const slug = asSafeString(candidate.slug).trim();
  if (!slug || typeof candidate.identity !== "object" || !candidate.identity) {
    return null;
  }

  const identity = {
    make: asSafeString(candidate.identity.make),
    model: asSafeString(candidate.identity.model),
    generation: asSafeString(candidate.identity.generation),
    yearRange: asSafeString(candidate.identity.yearRange),
    bodyType: asSafeString(candidate.identity.bodyType),
    ...(candidate.identity.vehicleType === "motorcycle"
      ? { vehicleType: "motorcycle" as const }
      : candidate.identity.vehicleType === "car"
        ? { vehicleType: "car" as const }
        : {}),
    confidence: asSafeNumber(candidate.identity.confidence),
  };

  if (!identity.make.trim() || !identity.model.trim()) {
    return null;
  }

  const rawPricing =
    typeof candidate.pricingIdr === "object" && candidate.pricingIdr !== null
      ? candidate.pricingIdr
      : undefined;

  const rawSpecs =
    typeof candidate.specs === "object" && candidate.specs !== null
      ? candidate.specs
      : undefined;

  const rawFeatures =
    typeof candidate.features === "object" && candidate.features !== null
      ? candidate.features
      : undefined;

  const rating = sanitizeRating(candidate.rating);
  const ownershipCost = sanitizeOwnershipCost(candidate.ownershipCost);

  return {
    slug,
    identity,
    pricingIdr: {
      usedMin: asSafeNumber(rawPricing?.usedMin),
      usedMax: asSafeNumber(rawPricing?.usedMax),
      variants: sanitizeVariants(rawPricing?.variants),
      launchNewRange: asSafeString(rawPricing?.launchNewRange),
      stillSoldNew: Boolean(rawPricing?.stillSoldNew),
      currentNewOtr:
        typeof rawPricing?.currentNewOtr === "string"
          ? rawPricing.currentNewOtr
          : null,
    },
    specs: {
      engine: asSafeString(rawSpecs?.engine),
      transmission: asSafeString(rawSpecs?.transmission),
      seats: asSafeNumber(rawSpecs?.seats),
      fuelEconomy: asSafeString(rawSpecs?.fuelEconomy),
    },
    features: {
      safety: sanitizeFeatureList(rawFeatures?.safety),
      comfort: sanitizeFeatureList(rawFeatures?.comfort),
      infotainment: sanitizeFeatureList(rawFeatures?.infotainment),
    },
    ...(rating ? { rating } : {}),
    ...(ownershipCost ? { ownershipCost } : {}),
    pros: asSafeStringArray(candidate.pros),
    cons: asSafeStringArray(candidate.cons),
    quickLinks: buildMarketplaceLinks(identity, candidate.quickLinks),
    updatedAt: asSafeString(candidate.updatedAt),
  };
}

function getBrowserLocalStorage(): Storage | null {
  try {
    if (typeof window !== "undefined" && window.localStorage) {
      return window.localStorage;
    }
  } catch {
    // Storage access blocked (private browsing / security policy)
  }
  return null;
}

export function createLocalStorageHistoryStore(
  storage?: Storage | null,
): ScanHistoryStore {
  const resolvedStorage =
    storage !== undefined ? storage : getBrowserLocalStorage();

  function readEntries(): ScanHistoryEntry[] {
    if (!resolvedStorage) {
      return [];
    }

    try {
      const raw = resolvedStorage.getItem(SCAN_HISTORY_STORAGE_KEY);
      if (!raw) {
        return [];
      }
      const parsed: unknown = JSON.parse(raw);
      if (!Array.isArray(parsed)) {
        return [];
      }

      const entries: ScanHistoryEntry[] = [];
      for (const item of parsed) {
        if (typeof item !== "object" || item === null) {
          continue;
        }
        const rawEntry = item as { profile?: unknown; savedAt?: unknown };
        const profile = sanitizeCarProfile(rawEntry.profile);
        if (!profile) {
          continue;
        }
        entries.push({
          profile,
          savedAt: asSafeString(rawEntry.savedAt, profile.updatedAt),
        });
      }
      return entries.slice(0, MAX_SCAN_HISTORY_ENTRIES);
    } catch {
      return [];
    }
  }

  return {
    list(): ScanHistoryEntry[] {
      return readEntries();
    },

    save(profile: CarProfile, savedAt?: string): ScanHistoryEntry[] {
      const sanitized = sanitizeCarProfile(profile);
      const existing = readEntries();
      if (!sanitized) {
        return existing;
      }

      const nextEntry: ScanHistoryEntry = {
        profile: sanitized,
        savedAt: savedAt ?? new Date().toISOString(),
      };

      const deduped = existing.filter(
        (entry) => entry.profile.slug !== sanitized.slug,
      );
      const nextEntries = [nextEntry, ...deduped].slice(
        0,
        MAX_SCAN_HISTORY_ENTRIES,
      );

      if (resolvedStorage) {
        try {
          resolvedStorage.setItem(
            SCAN_HISTORY_STORAGE_KEY,
            JSON.stringify(nextEntries),
          );
        } catch {
          // Ignore quota-exceeded or unavailable storage errors gracefully
        }
      }

      return nextEntries;
    },

    clear(): void {
      if (!resolvedStorage) {
        return;
      }
      try {
        resolvedStorage.removeItem(SCAN_HISTORY_STORAGE_KEY);
      } catch {
        // Ignore storage errors gracefully
      }
    },
  };
}
