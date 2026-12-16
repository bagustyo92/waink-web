import type { CarIdentity, QuickLinks } from "../types";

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

export function buildMarketplaceLinks(
  identity: Pick<CarIdentity, "make" | "model" | "yearRange">,
): QuickLinks {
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

  return {
    fbMarketplace: `https://www.facebook.com/marketplace/jakarta/search/?query=${encodedQuery}`,
    olx: `https://www.olx.co.id/items/q-${encodeURIComponent(olxSlug)}`,
    mobil123: `https://www.mobil123.com/mobil-dijual/indonesia?keyword=${encodedQuery}`,
    oto: `https://www.oto.com/mobil-bekas?q=${encodedQuery}`,
  };
}
