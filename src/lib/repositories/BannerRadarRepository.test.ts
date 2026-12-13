import { describe, it, expect } from "vitest";
import { mergeHybridRadarPredictions, AutomatedRadarFeed } from "./BannerRadarRepository";
import { WishEventBanner } from "./WishEventHistoryRepository";

describe("BannerRadarRepository hybrid merge", () => {
  it("combines automated feed + live drought engine + seeds while excluding active characters and deduplicating", () => {
    const now = new Date("2026-11-29T10:00:00Z");
    const historyBanners: WishEventBanner[] = [
      {
        id: "active-zibai",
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
      {
        id: "past-hutao",
        version: "5.1",
        startTime: "2024-10-29 18:00:00",
        endTime: "2024-11-19 14:59:59",
        uigfType: 301,
        bannerCategory: "Character Event",
        order: 2,
        title: "Moment of Bloom",
        featuredFiveStars: [1],
        featuredFourStars: [1],
        featuredNames: ["Hu Tao"],
      },
    ];

    const feed: AutomatedRadarFeed = {
      generatedAt: "2026-11-29T10:00:00Z",
      currentVersion: "7.2",
      activeCharacters: ["zibai", "linnea"],
      sourcesChecked: [{ name: "paimon.moe", status: "ok" }],
      predictions: [
        {
          id: "feed-hutao-7-4",
          characterId: "hu-tao",
          characterName: "Hu Tao",
          rarity: 5,
          element: "Pyro",
          weaponType: "Polearm",
          estimatedVersion: "7.4",
          estimatedPhase: 1,
          bannerType: "CHRONICLED_WISH",
          isRerun: true,
          automationSource: "drought-engine",
          lastUpdated: "2026-11-29T10:00:00Z",
          probabilityOverride: 74,
          droughtStats: {
            lastVersion: "5.1",
            lastEndDate: "2024-11-19",
            daysSinceLastRun: 739,
            patchesSinceLastRun: 17.6,
            runCount: 5,
          },
          evidence: [
            {
              id: "ev-1",
              sourceName: "Rerun Drought Model",
              platform: "Community",
              url: "https://paimon.moe/wish/tally",
              publishedAt: "2026-11-29T10:00:00Z",
              claimType: "Speculation",
              credibilityScore: 0.74,
            },
          ],
        },
        {
          id: "feed-ganyu-7-3-excess",
          characterId: "ganyu",
          characterName: "Ganyu",
          rarity: 5,
          element: "Cryo",
          weaponType: "Bow",
          estimatedVersion: "7.3",
          estimatedPhase: 2,
          bannerType: "CHRONICLED_WISH",
          isRerun: true,
          automationSource: "drought-engine",
          lastUpdated: "2026-11-29T10:00:00Z",
          probabilityOverride: 72,
          evidence: [
            {
              id: "ev-2",
              sourceName: "Rerun Drought Model",
              platform: "Community",
              url: "https://paimon.moe/wish/tally",
              publishedAt: "2026-11-29T10:00:00Z",
              claimType: "Speculation",
              credibilityScore: 0.72,
            },
          ],
        },
      ],
    };

    const result = mergeHybridRadarPredictions({ feed, historyBanners, now });

    expect(result.mode).toBe("hybrid");
    const ids = result.predictions.map((p) => p.characterId);
    // Hu Tao on v7.4 appears once (deduplicated between feed & live drought engine)
    expect(ids.filter((id) => id === "hu-tao")).toHaveLength(1);
    // Active v7.2 characters excluded
    expect(ids).not.toContain("zibai");
    expect(ids).not.toContain("linnea");
    // Officially confirmed v7.3 Phase 1 & Phase 2 characters remain
    expect(ids).toContain("anastasya");
    // Unconfirmed excess banner on v7.3 is stripped because v7.3 already has official Phase 1 & 2
    expect(ids).not.toContain("ganyu");
  });
});
