import { buildMarketplaceLinks } from "../links/marketplaceLinks";
import type {
  CarProfile,
  FeatureItem,
  FeatureStatus,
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
    pros: asSafeStringArray(candidate.pros),
    cons: asSafeStringArray(candidate.cons),
    quickLinks: buildMarketplaceLinks(identity),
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
