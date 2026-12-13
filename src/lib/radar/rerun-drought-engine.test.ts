import { describe, it, expect } from "vitest";
import {
  advanceGenshinVersion,
  computeDeterministicRerunRadar,
  computeDeterministicWeaponRerunRadar,
} from "./rerun-drought-engine";
import { WishEventBanner } from "../repositories/WishEventHistoryRepository";

const MOCK_BANNERS: WishEventBanner[] = [
  // Currently active v7.2 Phase 2 banner -> MUST be excluded from Radar
  {
    id: "active-72",
    version: "7.2",
    startTime: "2026-11-24 18:00:00",
    endTime: "2026-12-15 14:59:59",
    uigfType: 301,
    bannerCategory: "Character Event",
    order: 1,
    title: "Harmonious Abundance",
    featuredFiveStars: [1, 2],
    featuredFourStars: [1],
    featuredNames: ["Zibai", "Linnea"],
  },
  // Officially scheduled future v7.3 banner -> promoted to Official
  {
    id: "future-73",
    version: "7.3",
    startTime: "2026-12-16 06:00:00",
    endTime: "2027-01-05 17:59:59",
    uigfType: 301,
    bannerCategory: "Character Event",
    order: 2,
    title: "Crown of Frost",
    featuredFiveStars: [1],
    featuredFourStars: [1],
    featuredNames: ["Anastasya"],
  },
  // Overdue first rerun (debuted 6 patches ago)
  {
    id: "past-first-rerun",
    version: "6.5",
    startTime: "2026-01-20 06:00:00",
    endTime: "2026-02-10 17:59:59",
    uigfType: 301,
    bannerCategory: "Character Event",
    order: 3,
    title: "Starlit Vow",
    featuredFiveStars: [1],
    featuredFourStars: [1],
    featuredNames: ["Skirk"],
  },
  // Archon due for rotation (Archons get Character Event reruns, never Chronicled Wish)
  {
    id: "past-archon-drought",
    version: "5.2",
    startTime: "2024-11-20 06:00:00",
    endTime: "2024-12-10 17:59:59",
    uigfType: 301,
    bannerCategory: "Character Event",
    order: 4,
    title: "Gentry of Hermitage",
    featuredFiveStars: [1],
    featuredFourStars: [1],
    featuredNames: ["Zhongli"],
  },
  // Non-Archon veteran with 14+ patches drought -> Chronicled Wish candidate
  {
    id: "past-veteran-drought",
    version: "5.1",
    startTime: "2024-10-29 06:00:00",
    endTime: "2024-11-19 17:59:59",
    uigfType: 301,
    bannerCategory: "Character Event",
    order: 5,
    title: "Moment of Bloom",
    featuredFiveStars: [1],
    featuredFourStars: [1],
    featuredNames: ["Hu Tao"],
  },
  // Standard character (should be ignored)
  {
    id: "past-standard",
    version: "5.4",
    startTime: "2025-02-12 06:00:00",
    endTime: "2025-03-04 17:59:59",
    uigfType: 301,
    bannerCategory: "Character Event",
    order: 6,
    title: "Dawn's Drifting Reverie",
    featuredFiveStars: [1],
    featuredFourStars: [1],
    featuredNames: ["Mizuki"],
  },
];

describe("Deterministic Rerun Drought Engine", () => {
  it("advances Genshin version numbers across major cycles", () => {
    expect(advanceGenshinVersion("7.2", 1)).toBe("7.3");
    expect(advanceGenshinVersion("7.2", 2)).toBe("7.4");
    expect(advanceGenshinVersion("7.8", 1)).toBe("8.0");
  });

  it("excludes active banners and Standard 5★ characters while promoting scheduled & overdue reruns", () => {
    const now = new Date("2026-11-29T10:00:00Z");
    const predictions = computeDeterministicRerunRadar(MOCK_BANNERS, now, 6);

    const names = predictions.map((p) => p.characterName);
    // Active v7.2 banners must NOT appear
    expect(names).not.toContain("Zibai");
    expect(names).not.toContain("Linnea");
    // Standard 5★ must NOT appear
    expect(names).not.toContain("Mizuki");

    // Future scheduled banner promoted first as Officially confirmed
    expect(predictions[0].characterName).toBe("Anastasya");
    expect(predictions[0].evaluation.isOfficiallyConfirmed).toBe(true);
    expect(predictions[0].automationSource).toBe("paimon-moe-scheduled");

    // Archons stay on Character Event rotation
    const zhongli = predictions.find((p) => p.characterName === "Zhongli");
    expect(zhongli).toBeDefined();
    expect(zhongli?.automationSource).toBe("drought-engine");
    expect(zhongli?.droughtStats?.lastVersion).toBe("5.2");
    expect(zhongli?.bannerType).toBe("CHARACTER_EVENT");

    // Non-Archon long-drought veterans route to Chronicled Wish
    const hutao = predictions.find((p) => p.characterName === "Hu Tao");
    expect(hutao).toBeDefined();
    expect(hutao?.droughtStats?.patchesSinceLastRun).toBeGreaterThan(13);
    expect(hutao?.bannerType).toBe("CHRONICLED_WISH");
  });

  it("computes limited 5★ weapon rerun droughts while excluding active and standard-pool weapons", () => {
    const now = new Date("2026-11-29T10:00:00Z");
    const weaponBanners: WishEventBanner[] = [
      {
        id: "wpn-active",
        version: "7.2",
        startTime: "2026-11-24 18:00:00",
        endTime: "2026-12-15 14:59:59",
        uigfType: 302,
        bannerCategory: "Weapon Event",
        order: 1,
        title: "Epitome Invocation",
        featuredFiveStars: [1, 2],
        featuredFourStars: [1],
        featuredNames: ["Staff of Homa", "Aqua Simulacra"],
      },
      {
        id: "wpn-first-rerun",
        version: "6.5",
        startTime: "2026-01-20 06:00:00",
        endTime: "2026-02-10 17:59:59",
        uigfType: 302,
        bannerCategory: "Weapon Event",
        order: 2,
        title: "Epitome Invocation",
        featuredFiveStars: [1, 2],
        featuredFourStars: [1],
        featuredNames: ["Azurelight", "Wolf's Gravestone"],
      },
      {
        id: "wpn-chronicled",
        version: "5.0",
        startTime: "2024-08-28 06:00:00",
        endTime: "2024-09-17 17:59:59",
        uigfType: 302,
        bannerCategory: "Weapon Event",
        order: 3,
        title: "Epitome Invocation",
        featuredFiveStars: [1, 2],
        featuredFourStars: [1],
        featuredNames: ["Mistsplitter Reforged", "Skyward Harp"],
      },
    ];

    const results = computeDeterministicWeaponRerunRadar(weaponBanners, now, 10, "ASIA");
    const names = results.map((r) => r.weaponName);

    expect(names).not.toContain("Staff of Homa");
    expect(names).not.toContain("Aqua Simulacra");
    expect(names).not.toContain("Wolf's Gravestone");
    expect(names).not.toContain("Skyward Harp");

    const azurelight = results.find((r) => r.weaponName === "Azurelight");
    expect(azurelight?.tier).toBe("first-rerun");
    expect(azurelight?.bannerType).toBe("WEAPON_EVENT");

    const mistsplitter = results.find((r) => r.weaponName === "Mistsplitter Reforged");
    expect(mistsplitter?.tier).toBe("chronicled");
    expect(mistsplitter?.bannerType).toBe("CHRONICLED_WISH");
  });
});
