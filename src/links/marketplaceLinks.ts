import type { CarIdentity, QuickLinks, VehicleType } from "../types";

const SAFE_OTO_PREFIXES = [
  "https://www.oto.com/",
  "https://oto.com/",
] as const;

const MODEL_SUFFIX_NOISE = new Set([
  "reborn",
  "bakpao",
  "lele",
  "joker",
  "gr",
  "sport",
  "rs",
  "hybrid",
  "turbo",
  "ultimate",
  "dakar",
  "satya",
  "vrz",
  "n7x",
  "prime",
  "alpha",
  "gk5",
  "ge8",
]);

function slugifyAscii(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

function computeYearMid(yearRange: string): number | null {
  const matches = yearRange.match(/\b(19\d{2}|20\d{2})\b/g);
  if (!matches || matches.length === 0) {
    return null;
  }

  const first = Number.parseInt(matches[0], 10);
  if (matches.length === 1) {
    return Number.isFinite(first) ? first : null;
  }

  const second = Number.parseInt(matches[1] ?? matches[0], 10);
  if (!Number.isFinite(first) || !Number.isFinite(second)) {
    return null;
  }

  return Math.round((first + second) / 2);
}

export function isSafeOtoUrl(url: string | null | undefined): url is string {
  if (!url || typeof url !== "string") {
    return false;
  }
  // Reject legacy broken /mobil-bekas?q= links and any Google Search fallback URLs
  if (url.startsWith("https://www.oto.com/mobil-bekas?q=")) {
    return false;
  }
  return SAFE_OTO_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function buildFallbackOtoUrl(
  make: string,
  model: string,
  vehicleType: VehicleType = "car",
): string {
  const makeSlug = slugifyAscii(make);
  const fullModelSlug = slugifyAscii(model);
  const parts = fullModelSlug.split("-").filter(Boolean);
  const strippedParts = parts.filter((part) => !MODEL_SUFFIX_NOISE.has(part));
  const modelSlug =
    strippedParts.length > 0 ? strippedParts.join("-") : fullModelSlug;
  const section = vehicleType === "motorcycle" ? "motor-baru" : "mobil-baru";

  if (makeSlug && modelSlug) {
    return `https://www.oto.com/${section}/${makeSlug}/${modelSlug}`;
  }
  const fallbackQuery = encodeURIComponent(`${make} ${model}`.trim());
  return `https://www.oto.com/search?q=${fallbackQuery}`;
}

export function buildMarketplaceLinks(
  identity: Pick<CarIdentity, "make" | "model" | "yearRange" | "vehicleType">,
  existingQuickLinks?: Partial<QuickLinks> | null,
): QuickLinks {
  const vehicleType: VehicleType = identity.vehicleType ?? "car";
  const isMotorcycle = vehicleType === "motorcycle";
  const yearMid = computeYearMid(identity.yearRange);
  const query = [
    identity.make.trim(),
    identity.model.trim(),
    yearMid !== null ? String(yearMid) : "",
  ]
    .filter(Boolean)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();

  const encodedQuery = encodeURIComponent(query);
  const olxSlug = slugifyAscii(query);
  const verifiedOto = isSafeOtoUrl(existingQuickLinks?.oto)
    ? existingQuickLinks.oto
    : buildFallbackOtoUrl(identity.make, identity.model, vehicleType);

  return {
    fbMarketplace: `https://www.facebook.com/marketplace/jakarta/search/?query=${encodedQuery}`,
    olx: `https://www.olx.co.id/items/q-${encodeURIComponent(olxSlug)}`,
    ...(isMotorcycle
      ? {}
      : {
          mobil123: `https://www.mobil123.com/mobil-dijual/indonesia?keyword=${encodedQuery}`,
        }),
    oto: verifiedOto,
  };
}
