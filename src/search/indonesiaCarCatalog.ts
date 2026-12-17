import type { VehicleType } from "../types";

export interface CatalogCarEntry {
  id: string;
  make: string;
  model: string;
  generation: string;
  nickname?: string;
  yearStart: number;
  yearEnd: number;
  bodyType: string;
  vehicleType?: VehicleType;
  keywords?: string[];
}

export const INDONESIA_CAR_CATALOG: readonly CatalogCarEntry[] = [
  // Toyota
  { id: "toyota-avanza-gen1", make: "Toyota", model: "Avanza", generation: "Gen 1", yearStart: 2004, yearEnd: 2011, bodyType: "Low MPV" },
  { id: "toyota-avanza-gen2", make: "Toyota", model: "Avanza", generation: "Gen 2", nickname: "Grand New", yearStart: 2012, yearEnd: 2021, bodyType: "Low MPV" },
  { id: "toyota-avanza-gen3", make: "Toyota", model: "Avanza", generation: "Gen 3", nickname: "FWD All New", yearStart: 2022, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "toyota-veloz-gen1", make: "Toyota", model: "Veloz", generation: "Gen 1", yearStart: 2022, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "toyota-innova-gen1", make: "Toyota", model: "Kijang Innova", generation: "Gen 1", nickname: "Barong / Old", yearStart: 2004, yearEnd: 2015, bodyType: "MPV" },
  { id: "toyota-innova-reborn", make: "Toyota", model: "Kijang Innova Reborn", generation: "Gen 2", nickname: "Reborn / Venturer", yearStart: 2015, yearEnd: 2022, bodyType: "MPV", keywords: ["venturer", "diesel", "2gd"] },
  { id: "toyota-innova-zenix", make: "Toyota", model: "Kijang Innova Zenix", generation: "Gen 3", nickname: "Zenix / Hybrid", yearStart: 2023, yearEnd: 2026, bodyType: "MPV", keywords: ["hybrid"] },
  { id: "toyota-yaris-gen1", make: "Toyota", model: "Yaris", generation: "Gen 1", nickname: "Bakpao", yearStart: 2006, yearEnd: 2013, bodyType: "Hatchback", keywords: ["bakpao", "ncp91"] },
  { id: "toyota-yaris-gen2", make: "Toyota", model: "Yaris", generation: "Gen 2", nickname: "Lele", yearStart: 2014, yearEnd: 2017, bodyType: "Hatchback", keywords: ["lele", "trd"] },
  { id: "toyota-yaris-gen3", make: "Toyota", model: "Yaris", generation: "Gen 3", nickname: "Joker / GR Sport", yearStart: 2018, yearEnd: 2026, bodyType: "Hatchback", keywords: ["joker", "gr sport"] },
  { id: "toyota-yaris-cross", make: "Toyota", model: "Yaris Cross", generation: "Gen 1", nickname: "Hybrid / Bensin", yearStart: 2023, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "toyota-calya", make: "Toyota", model: "Calya", generation: "Gen 1", yearStart: 2016, yearEnd: 2026, bodyType: "LCGC MPV" },
  { id: "toyota-agya-gen1", make: "Toyota", model: "Agya", generation: "Gen 1", yearStart: 2013, yearEnd: 2022, bodyType: "LCGC Hatchback" },
  { id: "toyota-agya-gen2", make: "Toyota", model: "Agya", generation: "Gen 2", nickname: "GR Sport", yearStart: 2023, yearEnd: 2026, bodyType: "Hatchback" },
  { id: "toyota-rush-gen1", make: "Toyota", model: "Rush", generation: "Gen 1", nickname: "Konde", yearStart: 2006, yearEnd: 2017, bodyType: "Low SUV", keywords: ["konde"] },
  { id: "toyota-rush-gen2", make: "Toyota", model: "Rush", generation: "Gen 2", nickname: "GR Sport", yearStart: 2018, yearEnd: 2026, bodyType: "Low SUV" },
  { id: "toyota-fortuner-gen1", make: "Toyota", model: "Fortuner", generation: "Gen 1", nickname: "VNT", yearStart: 2005, yearEnd: 2015, bodyType: "SUV", keywords: ["vnt"] },
  { id: "toyota-fortuner-gen2", make: "Toyota", model: "Fortuner", generation: "Gen 2", nickname: "VRZ / GR Sport", yearStart: 2016, yearEnd: 2026, bodyType: "SUV", keywords: ["vrz", "2.8", "gr sport"] },
  { id: "toyota-raize", make: "Toyota", model: "Raize", generation: "Gen 1", nickname: "1.0T / 1.2", yearStart: 2021, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "toyota-vios-gen3", make: "Toyota", model: "Vios", generation: "Gen 3", yearStart: 2013, yearEnd: 2021, bodyType: "Sedan" },
  { id: "toyota-vios-gen4", make: "Toyota", model: "Vios", generation: "Gen 4", yearStart: 2022, yearEnd: 2026, bodyType: "Sedan" },
  { id: "toyota-camry-xv70", make: "Toyota", model: "Camry", generation: "Gen 8", nickname: "XV70 / Hybrid", yearStart: 2019, yearEnd: 2026, bodyType: "Sedan" },
  { id: "toyota-alphard-ah30", make: "Toyota", model: "Alphard", generation: "Gen 3", nickname: "AH30", yearStart: 2015, yearEnd: 2022, bodyType: "Luxury MPV" },
  { id: "toyota-alphard-ah40", make: "Toyota", model: "Alphard", generation: "Gen 4", nickname: "AH40 Hybrid", yearStart: 2023, yearEnd: 2026, bodyType: "Luxury MPV" },
  { id: "toyota-voxy-r90", make: "Toyota", model: "Voxy", generation: "Gen 4", yearStart: 2022, yearEnd: 2026, bodyType: "MPV" },
  { id: "toyota-sienta", make: "Toyota", model: "Sienta", generation: "Gen 2", yearStart: 2016, yearEnd: 2022, bodyType: "MPV" },
  { id: "toyota-corolla-cross", make: "Toyota", model: "Corolla Cross", generation: "Gen 1", nickname: "Hybrid", yearStart: 2020, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "toyota-hilux-revo", make: "Toyota", model: "Hilux", generation: "Gen 8", nickname: "Double Cabin", yearStart: 2015, yearEnd: 2026, bodyType: "Pickup" },

  // Honda
  { id: "honda-brio-gen1", make: "Honda", model: "Brio", generation: "Gen 1", nickname: "Satya / RS", yearStart: 2012, yearEnd: 2018, bodyType: "City Car" },
  { id: "honda-brio-gen2", make: "Honda", model: "Brio", generation: "Gen 2", nickname: "All New Satya / RS", yearStart: 2018, yearEnd: 2026, bodyType: "City Car" },
  { id: "honda-jazz-gd3", make: "Honda", model: "Jazz", generation: "Gen 1", nickname: "GD3", yearStart: 2004, yearEnd: 2007, bodyType: "Hatchback", keywords: ["gd3"] },
  { id: "honda-jazz-ge8", make: "Honda", model: "Jazz", generation: "Gen 2", nickname: "GE8", yearStart: 2008, yearEnd: 2013, bodyType: "Hatchback", keywords: ["ge8"] },
  { id: "honda-jazz-gk5", make: "Honda", model: "Jazz", generation: "Gen 3", nickname: "GK5 RS", yearStart: 2014, yearEnd: 2021, bodyType: "Hatchback", keywords: ["gk5", "rs"] },
  { id: "honda-city-hb", make: "Honda", model: "City Hatchback", generation: "Gen 1", nickname: "RS", yearStart: 2021, yearEnd: 2026, bodyType: "Hatchback" },
  { id: "honda-hrv-gen2", make: "Honda", model: "HR-V", generation: "Gen 2", nickname: "Prestige / 1.5", yearStart: 2015, yearEnd: 2021, bodyType: "Compact SUV", keywords: ["hrv"] },
  { id: "honda-hrv-gen3", make: "Honda", model: "HR-V", generation: "Gen 3", nickname: "SE / RS Turbo", yearStart: 2022, yearEnd: 2026, bodyType: "Compact SUV", keywords: ["hrv", "turbo"] },
  { id: "honda-wrv", make: "Honda", model: "WR-V", generation: "Gen 1", nickname: "RS", yearStart: 2022, yearEnd: 2026, bodyType: "Compact SUV", keywords: ["wrv"] },
  { id: "honda-brv-gen1", make: "Honda", model: "BR-V", generation: "Gen 1", yearStart: 2016, yearEnd: 2021, bodyType: "Low SUV", keywords: ["brv"] },
  { id: "honda-brv-gen2", make: "Honda", model: "BR-V", generation: "Gen 2", nickname: "N7X", yearStart: 2022, yearEnd: 2026, bodyType: "Low SUV", keywords: ["brv", "n7x"] },
  { id: "honda-crv-gen4", make: "Honda", model: "CR-V", generation: "Gen 4", nickname: "RM / Kura-kura", yearStart: 2012, yearEnd: 2017, bodyType: "SUV", keywords: ["crv"] },
  { id: "honda-crv-gen5", make: "Honda", model: "CR-V", generation: "Gen 5", nickname: "Turbo Prestige", yearStart: 2017, yearEnd: 2023, bodyType: "SUV", keywords: ["crv", "turbo"] },
  { id: "honda-crv-gen6", make: "Honda", model: "CR-V", generation: "Gen 6", nickname: "RS e:HEV Hybrid", yearStart: 2023, yearEnd: 2026, bodyType: "SUV", keywords: ["crv", "hybrid"] },
  { id: "honda-mobilio", make: "Honda", model: "Mobilio", generation: "Gen 1", nickname: "E / RS", yearStart: 2014, yearEnd: 2023, bodyType: "Low MPV" },
  { id: "honda-freed", make: "Honda", model: "Freed", generation: "Gen 1", nickname: "PSD", yearStart: 2009, yearEnd: 2016, bodyType: "MPV" },
  { id: "honda-civic-fb", make: "Honda", model: "Civic", generation: "Gen 9", nickname: "FB", yearStart: 2012, yearEnd: 2015, bodyType: "Sedan" },
  { id: "honda-civic-fc", make: "Honda", model: "Civic", generation: "Gen 10", nickname: "FC Turbo / Hatchback", yearStart: 2016, yearEnd: 2021, bodyType: "Sedan", keywords: ["turbo", "fc", "fk"] },
  { id: "honda-civic-fe", make: "Honda", model: "Civic", generation: "Gen 11", nickname: "FE RS Turbo", yearStart: 2021, yearEnd: 2026, bodyType: "Sedan", keywords: ["fe", "rs", "turbo"] },
  { id: "honda-accord-gen10", make: "Honda", model: "Accord", generation: "Gen 10", nickname: "1.5 Turbo", yearStart: 2019, yearEnd: 2023, bodyType: "Sedan" },

  // Mitsubishi
  { id: "mitsubishi-xpander", make: "Mitsubishi", model: "Xpander", generation: "Gen 1", nickname: "Exceed / Ultimate", yearStart: 2017, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "mitsubishi-xpander-cross", make: "Mitsubishi", model: "Xpander Cross", generation: "Gen 1", yearStart: 2019, yearEnd: 2026, bodyType: "Low SUV" },
  { id: "mitsubishi-xforce", make: "Mitsubishi", model: "Xforce", generation: "Gen 1", yearStart: 2023, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "mitsubishi-pajero-gen2", make: "Mitsubishi", model: "Pajero Sport", generation: "Gen 2", nickname: "Exceed / Dakar Old", yearStart: 2009, yearEnd: 2015, bodyType: "SUV" },
  { id: "mitsubishi-pajero-gen3", make: "Mitsubishi", model: "Pajero Sport", generation: "Gen 3", nickname: "All New Dakar", yearStart: 2016, yearEnd: 2026, bodyType: "SUV", keywords: ["dakar"] },
  { id: "mitsubishi-destinator", make: "Mitsubishi", model: "Destinator", generation: "Gen 1", yearStart: 2025, yearEnd: 2026, bodyType: "SUV" },
  { id: "mitsubishi-outlander", make: "Mitsubishi", model: "Outlander Sport", generation: "Gen 1", yearStart: 2012, yearEnd: 2020, bodyType: "Compact SUV" },

  // Daihatsu
  { id: "daihatsu-sigra", make: "Daihatsu", model: "Sigra", generation: "Gen 1", yearStart: 2016, yearEnd: 2026, bodyType: "LCGC MPV" },
  { id: "daihatsu-xenia-gen2", make: "Daihatsu", model: "Xenia", generation: "Gen 2", yearStart: 2012, yearEnd: 2021, bodyType: "Low MPV" },
  { id: "daihatsu-xenia-gen3", make: "Daihatsu", model: "Xenia", generation: "Gen 3", nickname: "All New FWD", yearStart: 2022, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "daihatsu-terios-gen2", make: "Daihatsu", model: "Terios", generation: "Gen 2", yearStart: 2018, yearEnd: 2026, bodyType: "Low SUV" },
  { id: "daihatsu-ayla-gen1", make: "Daihatsu", model: "Ayla", generation: "Gen 1", yearStart: 2013, yearEnd: 2022, bodyType: "LCGC Hatchback" },
  { id: "daihatsu-ayla-gen2", make: "Daihatsu", model: "Ayla", generation: "Gen 2", yearStart: 2023, yearEnd: 2026, bodyType: "LCGC Hatchback" },
  { id: "daihatsu-rocky", make: "Daihatsu", model: "Rocky", generation: "Gen 1", yearStart: 2021, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "daihatsu-sirion", make: "Daihatsu", model: "Sirion", generation: "Gen 3", yearStart: 2018, yearEnd: 2026, bodyType: "Hatchback" },

  // Suzuki
  { id: "suzuki-ertiga-gen1", make: "Suzuki", model: "Ertiga", generation: "Gen 1", yearStart: 2012, yearEnd: 2017, bodyType: "Low MPV" },
  { id: "suzuki-ertiga-gen2", make: "Suzuki", model: "Ertiga", generation: "Gen 2", nickname: "All New / Hybrid", yearStart: 2018, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "suzuki-xl7", make: "Suzuki", model: "XL7", generation: "Gen 1", nickname: "Alpha / Hybrid", yearStart: 2020, yearEnd: 2026, bodyType: "Low SUV" },
  { id: "suzuki-baleno", make: "Suzuki", model: "Baleno", generation: "Gen 4", nickname: "Hatchback", yearStart: 2017, yearEnd: 2026, bodyType: "Hatchback" },
  { id: "suzuki-ignis", make: "Suzuki", model: "Ignis", generation: "Gen 1", yearStart: 2017, yearEnd: 2024, bodyType: "City Car" },
  { id: "suzuki-jimny", make: "Suzuki", model: "Jimny", generation: "Gen 4", nickname: "3-Door / 5-Door", yearStart: 2019, yearEnd: 2026, bodyType: "SUV" },
  { id: "suzuki-grand-vitara", make: "Suzuki", model: "Grand Vitara", generation: "Gen 5", nickname: "Smart Hybrid", yearStart: 2023, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "suzuki-spresso", make: "Suzuki", model: "S-Presso", generation: "Gen 1", yearStart: 2022, yearEnd: 2026, bodyType: "City Car", keywords: ["spresso"] },
  { id: "suzuki-swift-gen2", make: "Suzuki", model: "Swift", generation: "Gen 2", yearStart: 2012, yearEnd: 2017, bodyType: "Hatchback" },

  // Hyundai
  { id: "hyundai-stargazer", make: "Hyundai", model: "Stargazer", generation: "Gen 1", nickname: "Prime / X", yearStart: 2022, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "hyundai-creta", make: "Hyundai", model: "Creta", generation: "Gen 2", nickname: "Prime / Alpha / N Line", yearStart: 2022, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "hyundai-ioniq-5", make: "Hyundai", model: "Ioniq 5", generation: "Gen 1", yearStart: 2022, yearEnd: 2026, bodyType: "EV SUV", keywords: ["ev", "listrik"] },
  { id: "hyundai-kona-ev", make: "Hyundai", model: "Kona Electric", generation: "Gen 2", yearStart: 2024, yearEnd: 2026, bodyType: "EV SUV", keywords: ["ev"] },
  { id: "hyundai-palisade", make: "Hyundai", model: "Palisade", generation: "Gen 1", yearStart: 2021, yearEnd: 2026, bodyType: "SUV" },
  { id: "hyundai-santa-fe-gen5", make: "Hyundai", model: "Santa Fe", generation: "Gen 5", nickname: "All New Hybrid", yearStart: 2024, yearEnd: 2026, bodyType: "SUV" },

  // Wuling, BYD, Chery, EV & Chinese Brands
  { id: "wuling-air-ev", make: "Wuling", model: "Air ev", generation: "Gen 1", yearStart: 2022, yearEnd: 2026, bodyType: "Micro EV", keywords: ["airev", "listrik"] },
  { id: "wuling-binguo-ev", make: "Wuling", model: "BinguoEV", generation: "Gen 1", yearStart: 2023, yearEnd: 2026, bodyType: "EV Hatchback", keywords: ["binguo", "ev"] },
  { id: "wuling-cloud-ev", make: "Wuling", model: "Cloud EV", generation: "Gen 1", yearStart: 2024, yearEnd: 2026, bodyType: "EV Hatchback" },
  { id: "wuling-almaz", make: "Wuling", model: "Almaz", generation: "Gen 1", nickname: "RS / Hybrid", yearStart: 2019, yearEnd: 2026, bodyType: "SUV" },
  { id: "wuling-confero", make: "Wuling", model: "Confero", generation: "Gen 1", yearStart: 2017, yearEnd: 2026, bodyType: "Low MPV" },
  { id: "byd-atto-3", make: "BYD", model: "Atto 3", generation: "Gen 1", yearStart: 2024, yearEnd: 2026, bodyType: "EV SUV", keywords: ["ev", "listrik"] },
  { id: "byd-dolphin", make: "BYD", model: "Dolphin", generation: "Gen 1", yearStart: 2024, yearEnd: 2026, bodyType: "EV Hatchback", keywords: ["ev"] },
  { id: "byd-seal", make: "BYD", model: "Seal", generation: "Gen 1", yearStart: 2024, yearEnd: 2026, bodyType: "EV Sedan", keywords: ["ev"] },
  { id: "byd-m6", make: "BYD", model: "M6", generation: "Gen 1", yearStart: 2024, yearEnd: 2026, bodyType: "EV MPV", keywords: ["ev"] },
  { id: "byd-sealion-7", make: "BYD", model: "Sealion 7", generation: "Gen 1", yearStart: 2025, yearEnd: 2026, bodyType: "EV SUV", keywords: ["ev"] },
  { id: "chery-omoda-5", make: "Chery", model: "Omoda 5", generation: "Gen 1", nickname: "RZ / GT / E5", yearStart: 2023, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "chery-tiggo-8", make: "Chery", model: "Tiggo 8", generation: "Gen 1", nickname: "Pro / CSH", yearStart: 2022, yearEnd: 2026, bodyType: "SUV" },
  { id: "chery-j6", make: "Chery", model: "J6", generation: "Gen 1", yearStart: 2024, yearEnd: 2026, bodyType: "EV SUV", keywords: ["ev", "boxy"] },

  // Mazda, Nissan, Kia, Premium
  { id: "mazda-2-dj", make: "Mazda", model: "2", generation: "Gen 3", nickname: "Skyactiv", yearStart: 2015, yearEnd: 2026, bodyType: "Hatchback", keywords: ["mazda2", "skyactiv"] },
  { id: "mazda-3-bp", make: "Mazda", model: "3", generation: "Gen 4", nickname: "Hatchback / Sedan", yearStart: 2019, yearEnd: 2026, bodyType: "Hatchback", keywords: ["mazda3"] },
  { id: "mazda-cx3", make: "Mazda", model: "CX-3", generation: "Gen 1", yearStart: 2017, yearEnd: 2026, bodyType: "Compact SUV", keywords: ["cx3"] },
  { id: "mazda-cx5-kf", make: "Mazda", model: "CX-5", generation: "Gen 2", nickname: "Elite / Kuro", yearStart: 2017, yearEnd: 2026, bodyType: "SUV", keywords: ["cx5"] },
  { id: "nissan-grand-livina", make: "Nissan", model: "Grand Livina", generation: "Gen 1", yearStart: 2007, yearEnd: 2018, bodyType: "Low MPV", keywords: ["livina"] },
  { id: "nissan-livina-gen2", make: "Nissan", model: "Livina", generation: "Gen 2", yearStart: 2019, yearEnd: 2025, bodyType: "Low MPV" },
  { id: "nissan-serena-c27", make: "Nissan", model: "Serena", generation: "Gen 5", nickname: "C27", yearStart: 2019, yearEnd: 2024, bodyType: "MPV" },
  { id: "nissan-serena-c28", make: "Nissan", model: "Serena", generation: "Gen 6", nickname: "C28 e-Power", yearStart: 2024, yearEnd: 2026, bodyType: "MPV" },
  { id: "nissan-kicks", make: "Nissan", model: "Kicks e-Power", generation: "Gen 1", yearStart: 2020, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "kia-sonet", make: "Kia", model: "Sonet", generation: "Gen 1", yearStart: 2020, yearEnd: 2026, bodyType: "Compact SUV" },
  { id: "kia-carens", make: "Kia", model: "Carens", generation: "Gen 4", yearStart: 2022, yearEnd: 2026, bodyType: "MPV" },
  { id: "bmw-3-series-f30", make: "BMW", model: "3 Series", generation: "Gen 6", nickname: "F30 320i / 330i", yearStart: 2012, yearEnd: 2019, bodyType: "Sedan", keywords: ["f30", "320i", "330i"] },
  { id: "bmw-3-series-g20", make: "BMW", model: "3 Series", generation: "Gen 7", nickname: "G20 320i / 330i", yearStart: 2019, yearEnd: 2026, bodyType: "Sedan", keywords: ["g20", "320i", "330i"] },
  { id: "mercedes-c-class-w205", make: "Mercedes-Benz", model: "C-Class", generation: "Gen 4", nickname: "W205 C200 / C300", yearStart: 2015, yearEnd: 2021, bodyType: "Sedan", keywords: ["mercy", "w205", "c200", "c300"] },
  { id: "mercedes-c-class-w206", make: "Mercedes-Benz", model: "C-Class", generation: "Gen 5", nickname: "W206 C200 / C300", yearStart: 2022, yearEnd: 2026, bodyType: "Sedan", keywords: ["mercy", "w206", "c200", "c300"] },

  // --- Popular Indonesian Motorcycles ---
  // Honda Motor
  { id: "honda-beat-gen5", make: "Honda", model: "BeAT", generation: "Gen 5", nickname: "CBS / Deluxe / Street", yearStart: 2020, yearEnd: 2026, bodyType: "Matic 110cc", vehicleType: "motorcycle", keywords: ["motor", "matic", "beat"] },
  { id: "honda-vario-125", make: "Honda", model: "Vario 125", generation: "Gen 3", nickname: "eSP / ISS", yearStart: 2018, yearEnd: 2026, bodyType: "Matic 125cc", vehicleType: "motorcycle", keywords: ["motor", "matic", "vario"] },
  { id: "honda-vario-160", make: "Honda", model: "Vario 160", generation: "Gen 1", nickname: "CBS / ABS", yearStart: 2022, yearEnd: 2026, bodyType: "Matic 160cc", vehicleType: "motorcycle", keywords: ["motor", "matic", "vario"] },
  { id: "honda-pcx-160", make: "Honda", model: "PCX 160", generation: "Gen 3", nickname: "CBS / ABS / RoadSync", yearStart: 2021, yearEnd: 2026, bodyType: "Maxi Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "pcx"] },
  { id: "honda-adv-160", make: "Honda", model: "ADV 160", generation: "Gen 2", nickname: "CBS / ABS", yearStart: 2022, yearEnd: 2026, bodyType: "Adventure Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "adv"] },
  { id: "honda-scoopy-gen5", make: "Honda", model: "Scoopy", generation: "Gen 5", nickname: "Stylish / Prestige", yearStart: 2020, yearEnd: 2026, bodyType: "Retro Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "scoopy"] },
  { id: "honda-stylo-160", make: "Honda", model: "Stylo 160", generation: "Gen 1", nickname: "CBS / ABS", yearStart: 2024, yearEnd: 2026, bodyType: "Retro Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "stylo"] },
  { id: "honda-cbr150r", make: "Honda", model: "CBR150R", generation: "Gen 4", nickname: "K45R USD", yearStart: 2021, yearEnd: 2026, bodyType: "Sport Fairing", vehicleType: "motorcycle", keywords: ["motor", "sport", "cbr"] },
  { id: "honda-crf150l", make: "Honda", model: "CRF150L", generation: "Gen 1", yearStart: 2018, yearEnd: 2026, bodyType: "Trail", vehicleType: "motorcycle", keywords: ["motor", "trail", "crf"] },

  // Yamaha Motor
  { id: "yamaha-nmax-gen2", make: "Yamaha", model: "NMAX", generation: "Gen 2", nickname: "Connected / Neo / Turbo", yearStart: 2020, yearEnd: 2026, bodyType: "Maxi Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "nmax", "155"] },
  { id: "yamaha-aerox-155", make: "Yamaha", model: "Aerox 155", generation: "Gen 2", nickname: "Connected / Alpha", yearStart: 2020, yearEnd: 2026, bodyType: "Sport Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "aerox"] },
  { id: "yamaha-fazzio", make: "Yamaha", model: "Fazzio", generation: "Gen 1", nickname: "Hybrid Neo / Lux", yearStart: 2022, yearEnd: 2026, bodyType: "Retro Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "fazzio"] },
  { id: "yamaha-grand-filano", make: "Yamaha", model: "Grand Filano", generation: "Gen 1", nickname: "Hybrid Connected", yearStart: 2023, yearEnd: 2026, bodyType: "Retro Matic", vehicleType: "motorcycle", keywords: ["motor", "matic", "filano"] },
  { id: "yamaha-xmax-250", make: "Yamaha", model: "XMAX 250", generation: "Gen 2", nickname: "Connected / Tech Max", yearStart: 2023, yearEnd: 2026, bodyType: "Maxi Matic 250cc", vehicleType: "motorcycle", keywords: ["motor", "matic", "xmax"] },
  { id: "yamaha-r15-v4", make: "Yamaha", model: "R15", generation: "Gen 4", nickname: "Connected / R15M", yearStart: 2022, yearEnd: 2026, bodyType: "Sport Fairing", vehicleType: "motorcycle", keywords: ["motor", "sport", "r15"] },
  { id: "yamaha-mx-king", make: "Yamaha", model: "MX King 150", generation: "Gen 2", yearStart: 2019, yearEnd: 2026, bodyType: "Bebek Sport", vehicleType: "motorcycle", keywords: ["motor", "bebek", "mx king"] },

  // Kawasaki, Suzuki, Vespa & Electric Motorbikes
  { id: "kawasaki-ninja-250", make: "Kawasaki", model: "Ninja 250", generation: "Gen 2", nickname: "FI / ABS", yearStart: 2018, yearEnd: 2026, bodyType: "Sport Fairing", vehicleType: "motorcycle", keywords: ["motor", "sport", "ninja"] },
  { id: "kawasaki-zx25r", make: "Kawasaki", model: "Ninja ZX-25R", generation: "Gen 1", nickname: "4-Silinder", yearStart: 2020, yearEnd: 2026, bodyType: "Sport 4-Silinder", vehicleType: "motorcycle", keywords: ["motor", "sport", "zx25r"] },
  { id: "kawasaki-klx-150", make: "Kawasaki", model: "KLX 150", generation: "Gen 2", nickname: "S / SE / SM", yearStart: 2019, yearEnd: 2026, bodyType: "Trail", vehicleType: "motorcycle", keywords: ["motor", "trail", "klx"] },
  { id: "kawasaki-w175", make: "Kawasaki", model: "W175", generation: "Gen 1", nickname: "SE / Cafe / TR", yearStart: 2018, yearEnd: 2026, bodyType: "Retro Classic", vehicleType: "motorcycle", keywords: ["motor", "retro", "w175"] },
  { id: "suzuki-satria-f150", make: "Suzuki", model: "Satria F150", generation: "Gen 3", nickname: "FI", yearStart: 2016, yearEnd: 2026, bodyType: "Underbone", vehicleType: "motorcycle", keywords: ["motor", "satria", "fu"] },
  { id: "suzuki-burgman-125", make: "Suzuki", model: "Burgman Street 125EX", generation: "Gen 1", yearStart: 2023, yearEnd: 2026, bodyType: "Matic 125cc", vehicleType: "motorcycle", keywords: ["motor", "matic", "burgman"] },
  { id: "vespa-sprint-150", make: "Vespa", model: "Sprint 150", generation: "Gen 1", nickname: "i-get ABS / S", yearStart: 2018, yearEnd: 2026, bodyType: "Retro Scooter", vehicleType: "motorcycle", keywords: ["motor", "vespa", "sprint"] },
  { id: "vespa-primavera-150", make: "Vespa", model: "Primavera 150", generation: "Gen 1", nickname: "i-get ABS", yearStart: 2018, yearEnd: 2026, bodyType: "Retro Scooter", vehicleType: "motorcycle", keywords: ["motor", "vespa", "primavera"] },
  { id: "alva-cervo", make: "Alva", model: "Cervo", generation: "Gen 1", nickname: "Boost Charge", yearStart: 2023, yearEnd: 2026, bodyType: "Motor Listrik", vehicleType: "motorcycle", keywords: ["motor", "listrik", "ev", "alva"] },
  { id: "polytron-fox-r", make: "Polytron", model: "Fox-R", generation: "Gen 1", yearStart: 2023, yearEnd: 2026, bodyType: "Motor Listrik", vehicleType: "motorcycle", keywords: ["motor", "listrik", "ev", "polytron"] },
];

function normalizeSearchText(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export type CatalogVehicleFilter = "all" | VehicleType;

export function searchIndonesiaCatalog(
  rawQuery: string,
  limit = 12,
  vehicleFilter: CatalogVehicleFilter = "all",
): CatalogCarEntry[] {
  const pool =
    vehicleFilter === "all"
      ? INDONESIA_CAR_CATALOG
      : INDONESIA_CAR_CATALOG.filter(
          (item) => (item.vehicleType ?? "car") === vehicleFilter,
        );

  const normalized = normalizeSearchText(rawQuery);
  if (!normalized) {
    // Popular Indonesian quick-picks when query is empty
    const popularIds =
      vehicleFilter === "motorcycle"
        ? [
            "yamaha-nmax-gen2",
            "honda-vario-160",
            "honda-pcx-160",
            "honda-beat-gen5",
            "yamaha-aerox-155",
            "honda-scoopy-gen5",
            "vespa-sprint-150",
            "kawasaki-ninja-250",
          ]
        : vehicleFilter === "car"
          ? [
              "toyota-yaris-gen2",
              "toyota-innova-reborn",
              "toyota-avanza-gen3",
              "honda-brio-gen2",
              "honda-hrv-gen3",
              "mitsubishi-xpander",
              "mitsubishi-pajero-gen3",
              "byd-atto-3",
            ]
          : [
              "toyota-yaris-gen2",
              "toyota-innova-reborn",
              "honda-brio-gen2",
              "mitsubishi-xpander",
              "yamaha-nmax-gen2",
              "honda-vario-160",
              "honda-pcx-160",
              "vespa-sprint-150",
            ];
    return pool.filter((item) => popularIds.includes(item.id));
  }

  const tokens = normalized.split(" ").filter(Boolean);
  const yearToken = tokens.find((token) => /^(19|20)\d{2}$/.test(token));
  const yearNum = yearToken ? Number.parseInt(yearToken, 10) : null;
  const textTokens = tokens.filter((token) => token !== yearToken);

  const scored: Array<{ entry: CatalogCarEntry; score: number }> = [];

  for (const entry of pool) {
    const haystack = normalizeSearchText(
      [
        entry.make,
        entry.model,
        entry.generation,
        entry.nickname ?? "",
        entry.bodyType,
        entry.vehicleType === "motorcycle" ? "motor motorcycle" : "mobil car",
        ...(entry.keywords ?? []),
      ].join(" "),
    );

    const allTextMatch = textTokens.every((token) => haystack.includes(token));
    if (!allTextMatch) {
      continue;
    }

    let score = 10;
    const makeModel = normalizeSearchText(`${entry.make} ${entry.model}`);
    if (makeModel.startsWith(textTokens.join(" "))) {
      score += 20;
    }
    if (yearNum !== null) {
      if (yearNum >= entry.yearStart && yearNum <= entry.yearEnd) {
        score += 30;
      } else {
        // Year explicitly specified and out of this generation's range -> demote strongly
        score -= 15;
      }
    }
    // Prefer newer generation slightly when tied
    score += (entry.yearEnd - 2000) * 0.05;

    if (score > 0) {
      scored.push({ entry, score });
    }
  }

  scored.sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((item) => item.entry);
}

export interface ParsedCustomCarQuery {
  make: string;
  model: string;
  generation: string;
  yearStart: number;
  yearEnd: number;
  bodyType: string;
  vehicleType?: VehicleType;
}

const KNOWN_MOTORCYCLE_MAKES = new Set([
  "yamaha",
  "kawasaki",
  "vespa",
  "ducati",
  "ktm",
  "triumph",
  "harley-davidson",
  "royal enfield",
  "alva",
  "polytron",
  "gesits",
  "benelli",
  "aprilia",
  "piaggio",
  "tvs",
  "bajaj",
]);

const KNOWN_MAKES = [
  "Toyota",
  "Honda",
  "Mitsubishi",
  "Daihatsu",
  "Suzuki",
  "Yamaha",
  "Kawasaki",
  "Vespa",
  "Alva",
  "Polytron",
  "Ducati",
  "KTM",
  "Hyundai",
  "Wuling",
  "BYD",
  "Chery",
  "Mazda",
  "Nissan",
  "Kia",
  "BMW",
  "Mercedes-Benz",
  "Lexus",
  "Subaru",
  "Volkswagen",
  "Audi",
  "Mini",
  "Porsche",
  "Ford",
  "Chevrolet",
  "Isuzu",
  "MG",
  "Neta",
  "Aion",
  "GWM",
  "VinFast",
  "Geely",
  "Jaecoo",
  "Jetour",
  "Denza",
  "Citroen",
  "Peugeot",
  "Volvo",
] as const;

export function parseCustomCarQuery(
  raw: string,
  preferredVehicleType?: VehicleType,
): ParsedCustomCarQuery | null {
  const cleaned = raw.replace(/[^A-Za-z0-9 .\-/&+]/g, " ").replace(/\s+/g, " ").trim();
  if (cleaned.length < 3) {
    return null;
  }

  const yearMatch = /\b(19[89]\d|20[0-3]\d)\b/.exec(cleaned);
  const year = yearMatch?.[1] ? Number.parseInt(yearMatch[1], 10) : 2022;
  const withoutYear = cleaned.replace(/\b(19[89]\d|20[0-3]\d)\b/g, "").replace(/\s+/g, " ").trim();
  if (!withoutYear) {
    return null;
  }

  const lower = withoutYear.toLowerCase();
  const matchedMake = KNOWN_MAKES.find((m) => lower.startsWith(m.toLowerCase() + " "));
  if (matchedMake) {
    const model = withoutYear.slice(matchedMake.length).trim();
    if (!model) {
      return null;
    }
    const vehicleType: VehicleType =
      preferredVehicleType ??
      (KNOWN_MOTORCYCLE_MAKES.has(matchedMake.toLowerCase())
        ? "motorcycle"
        : "car");
    return {
      make: matchedMake,
      model,
      generation: "Gen 1",
      yearStart: Math.max(1985, year - 2),
      yearEnd: Math.min(2026, year + 2),
      bodyType: vehicleType === "motorcycle" ? "Motor" : "Mobil",
      vehicleType,
    };
  }

  const parts = withoutYear.split(" ").filter(Boolean);
  if (parts.length < 2) {
    return null;
  }

  const make = parts[0]!;
  const model = parts.slice(1).join(" ");
  const vehicleType: VehicleType =
    preferredVehicleType ??
    (KNOWN_MOTORCYCLE_MAKES.has(make.toLowerCase()) ? "motorcycle" : "car");
  return {
    make: make.charAt(0).toUpperCase() + make.slice(1),
    model,
    generation: "Gen 1",
    yearStart: Math.max(1985, year - 2),
    yearEnd: Math.min(2026, year + 2),
    bodyType: vehicleType === "motorcycle" ? "Motor" : "Mobil",
    vehicleType,
  };
}
