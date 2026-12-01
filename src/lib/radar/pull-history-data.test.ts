import { describe, it, expect } from "vitest";
import {
  calculateSavingsProjection,
  summarizeWishHistory,
  DEMO_WISH_HISTORY,
} from "@/lib/radar/pull-history-data";

describe("M3 Pull Planner Logic", () => {
  it("calculates savings projections correctly with Welkin", () => {
    const res = calculateSavingsProjection({
      daysRemaining: 30,
      dailyCommissionsPrimos: 60,
      welkinActive: true,
      battlePassActive: false,
      eventsEstimatedPrimos: 1000,
      abyssEstimatedPrimos: 600,
      starglitterFates: 5,
    });

    // 30 days * (60 + 90) = 4500
    // + 1000 + 600 = 6100 primos = 38 wishes
    // + 5 fates = 43 wishes
    expect(res.projectedPrimos).toBe(6100);
    expect(res.totalProjectedWishes).toBe(38 + 5);
    expect(res.dailyRate).toBe(150);
  });

  it("summarizes wish history metrics correctly", () => {
    const summary = summarizeWishHistory(DEMO_WISH_HISTORY);
    expect(summary.total5Stars).toBe(5);
    expect(summary.avgPity).toBeGreaterThan(60);
    expect(summary.winRate).not.toBeNull();
    expect(summary.winRate!).toBeGreaterThanOrEqual(0);
  });

  it("returns null winRate when no 50/50 pulls exist and tracks Capturing Radiance", () => {
    const empty = summarizeWishHistory([]);
    expect(empty.total5Stars).toBe(0);
    expect(empty.wonCount).toBe(0);
    expect(empty.lostCount).toBe(0);
    expect(empty.winRate).toBeNull();

    const withRadiance = summarizeWishHistory([
      {
        id: "cr-1",
        bannerType: "CHARACTER_EVENT",
        name: "Mavuika",
        itemType: "character",
        rarity: 5,
        pityCount: 77,
        date: "2026-11-01",
        won5050: true,
        resultType: "capturing_radiance",
      },
      {
        id: "g-1",
        bannerType: "CHARACTER_EVENT",
        name: "Furina",
        itemType: "character",
        rarity: 5,
        pityCount: 79,
        date: "2026-11-02",
        resultType: "guaranteed",
      },
    ]);
    expect(withRadiance.capturingRadianceCount).toBe(1);
    expect(withRadiance.wonCount).toBe(1);
    expect(withRadiance.lostCount).toBe(0);
    expect(withRadiance.winRate).toBe(100);
  });
});
