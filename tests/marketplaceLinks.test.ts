import { describe, expect, it } from "vitest";
import { buildMarketplaceLinks } from "../src/links/marketplaceLinks";

describe("buildMarketplaceLinks seam", () => {
  it("builds accurately encoded marketplace search URLs and targeted Oto.com specs URL", () => {
    const links = buildMarketplaceLinks({
      make: "Mitsubishi",
      model: "Xpander Cross",
      yearRange: "2019-2022",
    });

    // (2019 + 2022) / 2 = 2020.5 -> Math.round = 2021
    expect(links).toEqual({
      fbMarketplace:
        "https://www.facebook.com/marketplace/jakarta/search/?query=Mitsubishi%20Xpander%20Cross%202021",
      olx: "https://www.olx.co.id/items/q-mitsubishi-xpander-cross-2021",
      mobil123:
        "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Mitsubishi%20Xpander%20Cross%202021",
      oto: "https://www.oto.com/mobil-baru/mitsubishi/xpander-cross",
    });
  });

  it("handles hyphenated models, nickname stripping, en-dash ranges, and single years", () => {
    const crvLinks = buildMarketplaceLinks({
      make: "Honda",
      model: "CR-V Turbo",
      yearRange: "2017–2023",
    });

    expect(crvLinks.fbMarketplace).toBe(
      "https://www.facebook.com/marketplace/jakarta/search/?query=Honda%20CR-V%20Turbo%202020",
    );
    expect(crvLinks.olx).toBe(
      "https://www.olx.co.id/items/q-honda-cr-v-turbo-2020",
    );
    expect(crvLinks.mobil123).toBe(
      "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Honda%20CR-V%20Turbo%202020",
    );
    expect(crvLinks.oto).toBe("https://www.oto.com/mobil-baru/honda/cr-v");

    const singleYearLinks = buildMarketplaceLinks({
      make: "Hyundai",
      model: "IONIQ 5",
      yearRange: "2023",
    });

    expect(singleYearLinks.fbMarketplace).toBe(
      "https://www.facebook.com/marketplace/jakarta/search/?query=Hyundai%20IONIQ%205%202023",
    );
    expect(singleYearLinks.olx).toBe(
      "https://www.olx.co.id/items/q-hyundai-ioniq-5-2023",
    );
  });

  it("preserves server-verified Oto.com URLs, rejects Google Search / unsafe / legacy broken URLs, and builds motorcycle links without Mobil123", () => {
    const verified = buildMarketplaceLinks(
      { make: "Toyota", model: "Kijang Innova Reborn", yearRange: "2015-2022" },
      { oto: "https://www.oto.com/mobil-baru/toyota/kijang-innova" },
    );
    expect(verified.oto).toBe(
      "https://www.oto.com/mobil-baru/toyota/kijang-innova",
    );

    const legacyGoogle = buildMarketplaceLinks(
      { make: "Toyota", model: "Yaris", yearRange: "2014-2017" },
      { oto: "https://www.google.com/search?q=site%3Aoto.com+Toyota+Yaris" },
    );
    expect(legacyGoogle.oto).toBe("https://www.oto.com/mobil-baru/toyota/yaris");

    const legacyBroken = buildMarketplaceLinks(
      { make: "Toyota", model: "Yaris", yearRange: "2014-2017" },
      { oto: "https://www.oto.com/mobil-bekas?q=Toyota%20Yaris%202016" },
    );
    expect(legacyBroken.oto).toBe("https://www.oto.com/mobil-baru/toyota/yaris");

    const unsafe = buildMarketplaceLinks(
      { make: "Toyota", model: "Yaris", yearRange: "2014-2017" },
      { oto: "javascript:alert(1)" },
    );
    expect(unsafe.oto).toBe("https://www.oto.com/mobil-baru/toyota/yaris");

    const motorLinks = buildMarketplaceLinks({
      make: "Honda",
      model: "Vario 160",
      yearRange: "2022-2026",
      vehicleType: "motorcycle",
    });
    expect(motorLinks.mobil123).toBeUndefined();
    expect(motorLinks.oto).toBe("https://www.oto.com/motor-baru/honda/vario-160");
    expect(motorLinks.fbMarketplace).toContain("Honda%20Vario%20160");
    expect(motorLinks.olx).toContain("olx.co.id");
  });

  it("omits year gracefully when yearRange is empty or invalid and slugifies accented/symbol characters for OLX", () => {
    const links = buildMarketplaceLinks({
      make: "Citroën",
      model: "C3 Aircross / SUV+",
      yearRange: "unknown",
    });

    expect(links.fbMarketplace).toBe(
      "https://www.facebook.com/marketplace/jakarta/search/?query=Citro%C3%ABn%20C3%20Aircross%20%2F%20SUV%2B",
    );
    expect(links.olx).toBe(
      "https://www.olx.co.id/items/q-citroen-c3-aircross-suv",
    );
    expect(links.mobil123).toBe(
      "https://www.mobil123.com/mobil-dijual/indonesia?keyword=Citro%C3%ABn%20C3%20Aircross%20%2F%20SUV%2B",
    );
    expect(links.oto).toBe(
      "https://www.oto.com/mobil-baru/citroen/c3-aircross-suv",
    );
  });
});
