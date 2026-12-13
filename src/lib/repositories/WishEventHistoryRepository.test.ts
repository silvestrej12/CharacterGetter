import { describe, it, expect } from "vitest";
import {
  formatBannerSlugName,
  parsePaimonMoeBannersJs,
  getActiveWishBanners,
  getPastWishBanners,
  classifyBannerStatus,
  formatBannerCountdown,
} from "./WishEventHistoryRepository";

const SAMPLE_PAIMON_MOE_JS = `
export const banners = {
  // Commented out legacy entry
  // { name: 'Ignored', image: 1 },
  standard: [
    {
      name: 'Wanderlust Invocation',
      shortName: 'Wanderlust Invocation',
      image: 1,
      start: '2000-01-01 00:00:00',
      end: '2200-01-01 00:00:00',
    },
  ],
  characters: [
    {
      name: 'Ya-hoho! Compendium',
      image: 2,
      shortName: 'Linnea',
      start: '2026-11-24 18:00:00',
      end: '2026-12-15 14:59:59',
      featured: ['linnea'],
      featuredRare: ['bennett', 'fischl'],
      version: '7.2',
    },
    {
      name: 'Harmonious Abundance',
      image: 2,
      shortName: 'Zibai',
      start: '2026-11-24 18:00:00',
      end: '2026-12-15 14:59:59',
      featured: ['zibai'],
      featuredRare: ['bennett', 'fischl'],
      version: '7.2',
    },
  ],
  chronicled: [
    {
      name: "Names Forged Beneath Blazing Skies",
      image: 1,
      shortName: 'Natlan',
      start: '2026-11-24 18:00:00',
      end: '2026-12-15 14:59:59',
      featured: ['varesa', 'fang_of_the_mountain_king'],
      featuredRare: ['ororon'],
      version: '7.2',
    },
  ],
};
`;

describe("WishEventHistoryRepository paimon.moe parser", () => {
  it("formats slugs cleanly into readable display names", () => {
    expect(formatBannerSlugName("fang_of_the_mountain_king")).toBe("Fang of the Mountain King");
    expect(formatBannerSlugName("raiden_shogun")).toBe("Raiden Shogun");
    expect(formatBannerSlugName("linnea")).toBe("Linnea");
  });

  it("parses paimon-moe banners.js including comments, single quotes, and v7.2 banners", () => {
    const banners = parsePaimonMoeBannersJs(SAMPLE_PAIMON_MOE_JS);
    expect(banners).toHaveLength(4);
    expect(banners[0].version).toBe("7.2");
    expect(banners[0].bannerImage).toContain("Ya-hoho!%20Compendium%202.png");
    expect(banners[0].featuredNames).toEqual(["Linnea"]);
    expect(banners[banners.length - 1].bannerCategory).toBe("Standard");
  });

  it("detects currently active Wish Banners and excludes Standard Wish", () => {
    const banners = parsePaimonMoeBannersJs(SAMPLE_PAIMON_MOE_JS);
    const active = getActiveWishBanners(banners, new Date("2026-11-29T10:00:00Z"));
    expect(active.map((b) => b.title)).toEqual([
      "Ya-hoho! Compendium",
      "Harmonious Abundance",
      "Names Forged Beneath Blazing Skies",
    ]);

    // While active on Nov 29, 2026, they are excluded from Wish Event History
    const pastDuring = getPastWishBanners(banners, new Date("2026-11-29T10:00:00Z"));
    expect(pastDuring).toHaveLength(0);

    // After their duration ends (Dec 17, 2026), they leave Active and automatically move into History
    const activeAfter = getActiveWishBanners(banners, new Date("2026-12-17T00:00:00Z"));
    expect(activeAfter).toHaveLength(0);
    const pastAfter = getPastWishBanners(banners, new Date("2026-12-17T00:00:00Z"));
    expect(pastAfter.map((b) => b.title)).toEqual([
      "Ya-hoho! Compendium",
      "Harmonious Abundance",
      "Names Forged Beneath Blazing Skies",
    ]);
  });

  it("classifies timezone-dependent Phase 2 banners accurately across Asia, EU, and NA servers", () => {
    const phase2Banner = {
      bannerCategory: "Weapon Event" as const,
      startTime: "2026-11-24 18:00:00",
      endTime: "2026-12-15 14:59:59",
      timezoneDependent: true,
    };

    // 2026-11-24 12:00:00 UTC = 20:00 Asia (active!), 13:00 EU (upcoming), 07:00 NA (upcoming)
    const launchMidUtc = new Date("2026-11-24T12:00:00Z");
    expect(classifyBannerStatus(phase2Banner, launchMidUtc, "ASIA")).toBe("active");
    expect(classifyBannerStatus(phase2Banner, launchMidUtc, "EUROPE")).toBe("upcoming");
    expect(classifyBannerStatus(phase2Banner, launchMidUtc, "AMERICA")).toBe("upcoming");

    // 2026-12-15 10:00:00 UTC = 18:00 Asia (ended!), 11:00 EU (active!), 05:00 NA (active!)
    const endDayUtc = new Date("2026-12-15T10:00:00Z");
    expect(classifyBannerStatus(phase2Banner, endDayUtc, "ASIA")).toBe("ended");
    expect(classifyBannerStatus(phase2Banner, endDayUtc, "EUROPE")).toBe("active");
    expect(classifyBannerStatus(phase2Banner, endDayUtc, "AMERICA")).toBe("active");

    expect(formatBannerCountdown(2 * 86_400_000 + 5 * 3_600_000)).toBe("2d 5h");
    expect(formatBannerCountdown(0)).toBe("Ended");
  });
});
