import { describe, it, expect, vi } from "vitest";
import {
  mergeHybridRadarPredictions,
  fetchBannerRadarFeedWithFallback,
  AutomatedRadarFeed,
} from "./BannerRadarRepository";
import { mergeUpcomingRadarCharacters } from "./CharacterCatalogRepository";
import { GENSHIN_DB_CHARACTERS } from "../data/genshin-db-catalog";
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

  it("falls back automatically to local /data/banner-radar.json when remote GitHub raw fetch fails", async () => {
    const localPayload: AutomatedRadarFeed = {
      generatedAt: "2026-12-06T01:00:00Z",
      currentVersion: "7.2",
      activeCharacters: ["zibai"],
      sourcesChecked: [{ name: "local", status: "ok" }],
      characterBanners: [],
      weaponBanners: [],
      predictions: [],
      weaponPredictions: [],
    };

    const mockFetch = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.includes("raw.githubusercontent.com")) {
        throw new Error("Simulated offline / network error");
      }
      return new Response(JSON.stringify(localPayload), {
        status: 200,
        headers: { "Content-Type": "application/json" },
      });
    }) as unknown as typeof fetch;

    const outcome = await fetchBannerRadarFeedWithFallback(mockFetch);
    expect(outcome.origin).toBe("local");
    expect(outcome.feed?.currentVersion).toBe("7.2");
    expect(mockFetch).toHaveBeenCalledTimes(2);
  });

  it("promotes HoYoLAB official announcements to 100% Officially confirmed at the top of the radar", () => {
    const now = new Date("2026-12-06T08:00:00Z");
    const feed: AutomatedRadarFeed = {
      generatedAt: "2026-12-06T08:00:00Z",
      currentVersion: "7.2",
      activeCharacters: ["zibai", "linnea"],
      sourcesChecked: [{ name: "HoYoLAB Official Announcements", status: "ok (1 official banner notice(s))" }],
      predictions: [
        {
          id: "official-hoyolab-anastasya-7-3",
          characterId: "anastasya",
          characterName: "Anastasya",
          rarity: 5,
          element: "Cryo",
          weaponType: "Bow",
          estimatedVersion: "7.3",
          estimatedPhase: 1,
          bannerType: "CHARACTER_EVENT",
          isRerun: false,
          automationSource: "hoyolab-official",
          lastUpdated: "2026-12-06T04:00:09Z",
          evidence: [
            {
              id: "ev-hoyolab-47695382-anastasya",
              sourceName: "HoYoverse Official (HoYoLAB): Darkest Night Turns to Dawn",
              platform: "Official",
              isOfficial: true,
              url: "https://www.hoyolab.com/article/47695382",
              publishedAt: "2026-12-06T04:00:09Z",
              claimType: "Official Teaser",
              credibilityScore: 1.0,
            },
          ],
        },
      ],
    };

    const result = mergeHybridRadarPredictions({ feed, historyBanners: [], now });
    const ana = result.predictions.find((p) => p.characterId === "anastasya");
    expect(ana).toBeDefined();
    expect(ana?.automationSource).toBe("hoyolab-official");
    expect(ana?.evaluation.isOfficiallyConfirmed).toBe(true);
    expect(ana?.evaluation.probabilityPercentage).toBe(100);
    expect(ana?.evidence[0]?.url).toBe("https://www.hoyolab.com/article/47695382");
  });

  it("ensures officially confirmed characters (Varka) and weapons (Gest of the Mighty Wolf) supersede non-official drought entries", () => {
    const now = new Date("2026-12-06T08:00:00Z");
    const feed: AutomatedRadarFeed = {
      generatedAt: "2026-12-06T08:00:00Z",
      currentVersion: "7.2",
      activeCharacters: ["zibai", "linnea"],
      activeWeapons: ["lightbearing-moonshard"],
      sourcesChecked: [{ name: "paimon.moe", status: "ok" }],
      predictions: [
        {
          id: "feed-drought-varka-7-3",
          characterId: "varka",
          characterName: "Varka",
          rarity: 5,
          element: "Anemo",
          weaponType: "Claymore",
          estimatedVersion: "7.3",
          estimatedPhase: 1,
          bannerType: "CHARACTER_EVENT",
          isRerun: true,
          automationSource: "drought-engine",
          lastUpdated: "2026-12-06T00:00:00Z",
          probabilityOverride: 81,
          droughtStats: {
            lastVersion: "6.4",
            lastEndDate: "2026-03-17",
            daysSinceLastRun: 263,
            patchesSinceLastRun: 6.3,
            runCount: 1,
          },
          evidence: [
            {
              id: "ev-drought-varka",
              sourceName: "First Rerun Window",
              platform: "Community",
              isOfficial: false,
              url: "https://paimon.moe/wish/tally",
              publishedAt: "2026-12-06T00:00:00Z",
              claimType: "Event Leak",
              credibilityScore: 0.81,
            },
          ],
        },
      ],
      weaponPredictions: [
        {
          id: "feed-weapon-gest-of-the-mighty-wolf-7-3",
          weaponId: "gest-of-the-mighty-wolf",
          weaponName: "Gest of the Mighty Wolf",
          rarity: 5,
          weaponType: "Claymore",
          secondaryStatType: "CRIT Rate",
          estimatedVersion: "7.3",
          estimatedPhase: 1,
          bannerType: "WEAPON_EVENT",
          probabilityPercentage: 79,
          tier: "first-rerun",
          lastUpdated: "2026-12-06T00:00:00Z",
          droughtStats: {
            lastVersion: "6.4",
            lastEndDate: "2026-03-17",
            daysSinceLastRun: 263,
            patchesSinceLastRun: 6.3,
            runCount: 1,
          },
        },
      ],
    };

    const result = mergeHybridRadarPredictions({ feed, historyBanners: [], now });

    // Varka appears once, officially confirmed at 100%, keeping v6.4 drought stats
    const varkas = result.predictions.filter((p) => p.characterId === "varka");
    expect(varkas).toHaveLength(1);
    expect(varkas[0].evaluation.isOfficiallyConfirmed).toBe(true);
    expect(varkas[0].evaluation.probabilityPercentage).toBe(100);
    expect(varkas[0].estimatedPhase).toBe(2);
    expect(varkas[0].droughtStats?.lastVersion).toBe("6.4");

    // Gest of the Mighty Wolf appears once, officially confirmed at 100%, sorted ahead of drought entries
    const gests = result.weaponPredictions.filter((w) => w.weaponId === "gest-of-the-mighty-wolf");
    expect(gests).toHaveLength(1);
    expect(gests[0].isOfficial).toBe(true);
    expect(gests[0].tier).toBe("official");
    expect(gests[0].probabilityPercentage).toBe(100);
    expect(gests[0].estimatedPhase).toBe(2);
    expect(gests[0].droughtStats.lastVersion).toBe("6.4");

    // All 4 v7.3 official signature weapons are present at the top of weaponPredictions
    const officialWeaponIds = result.weaponPredictions
      .filter((w) => w.isOfficial)
      .map((w) => w.weaponId);
    expect(officialWeaponIds).toEqual([
      "silverdawn",
      "torrents-of-spring",
      "gest-of-the-mighty-wolf",
      "angelos-heptades",
    ]);
  });

  it("exposes enriched upcomingCharacters from official & leak sources and merges them into the character catalog without duplicates", () => {
    const now = new Date("2026-12-13T08:00:00Z");
    const feed: AutomatedRadarFeed = {
      generatedAt: "2026-12-13T01:00:00Z",
      currentVersion: "7.2",
      activeCharacters: ["zibai", "linnea"],
      sourcesChecked: [{ name: "HoYoLAB Official Announcements", status: "ok" }],
      upcomingCharacters: [
        {
          id: "pulcinella",
          name: "Pulcinella",
          title: "The Rooster",
          rarity: 5,
          element: "Cryo",
          weaponType: "Catalyst",
          region: "Snezhnaya",
          estimatedVersion: "7.5",
          estimatedPhase: 2,
          isUpcoming: true,
          upcomingSource: "leak",
          probabilityPercentage: 72,
          radarSourceUrl: "https://www.reddit.com/r/Genshin_Impact_Leaks/",
        },
      ],
      predictions: [],
    };

    const result = mergeHybridRadarPredictions({ feed, historyBanners: [], now });
    const upcomingIds = result.upcomingCharacters.map((c) => c.id);

    // Official debuts + curated leaks + feed-discovered leaks are all included
    expect(upcomingIds).toContain("anastasya");
    expect(upcomingIds).toContain("danica");
    expect(upcomingIds).toContain("il-capitano");
    expect(upcomingIds).toContain("pulcinella");
    // Already-released / active characters are excluded from upcomingCharacters
    expect(upcomingIds).not.toContain("zibai");
    expect(upcomingIds).not.toContain("varka");

    const ana = result.upcomingCharacters.find((c) => c.id === "anastasya");
    expect(ana?.isUpcoming).toBe(true);
    expect(ana?.upcomingSource).toBe("official");
    expect(ana?.region).toBe("Snezhnaya");
    expect(ana?.signatureWeapon).toBe("Silverdawn");

    const cap = result.upcomingCharacters.find((c) => c.id === "il-capitano");
    expect(cap?.isUpcoming).toBe(true);
    expect(cap?.upcomingSource).toBe("leak");

    // Merging into shared catalog prepends upcoming characters without duplicating existing entries
    const mergedCatalog = mergeUpcomingRadarCharacters(
      GENSHIN_DB_CHARACTERS,
      result.upcomingCharacters
    );
    expect(mergedCatalog.length).toBe(
      GENSHIN_DB_CHARACTERS.length + result.upcomingCharacters.length
    );
    expect(mergedCatalog.slice(0, result.upcomingCharacters.length).every((c) => c.isUpcoming)).toBe(
      true
    );
  });
});
