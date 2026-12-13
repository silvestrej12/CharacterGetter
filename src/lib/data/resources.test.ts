import { describe, it, expect } from "vitest";
import {
  RESOURCE_CATALOGUE,
  calculateCharacterMaterialRequirements,
  calculateWeaponMaterialRequirements,
  getCharacterMaterialMap,
  getResourceById,
  getResourcesByCategory,
  normalizeResourceId,
} from "./resources";

describe("Centralized Resource Catalog & Progression Material Calculations", () => {
  it("contains unique stable IDs with zero duplicates and valid Enka icon URLs", () => {
    const ids = new Set<string>();
    for (const r of RESOURCE_CATALOGUE) {
      expect(r.id).toBeTruthy();
      expect(ids.has(r.id)).toBe(false);
      ids.add(r.id);
      expect(r.iconUrl).toMatch(/^https:\/\/gi\.yatta\.moe\/assets\/UI\/UI_ItemIcon_\d+\.png$/);
    }
    expect(RESOURCE_CATALOGUE.length).toBeGreaterThanOrEqual(450);
  });

  it("includes Talent Books, Normal Boss Materials, Weekly Boss Materials, and Crown of Insight", () => {
    const talentBooks = getResourcesByCategory("talent_book");
    const normalBoss = getResourcesByCategory("boss_material");
    const weeklyBoss = getResourcesByCategory("talent_boss");
    const crown = getResourceById("crown-of-insight");

    expect(talentBooks.length).toBeGreaterThanOrEqual(54);
    expect(normalBoss.length).toBeGreaterThanOrEqual(35);
    expect(weeklyBoss.length).toBeGreaterThanOrEqual(30);
    expect(crown?.category).toBe("crown");
    expect(crown?.rarity).toBe(5);
  });

  it("migrates legacy snake_case IDs to canonical kebab-case IDs", () => {
    expect(normalizeResourceId("crown_of_insight")).toBe("crown-of-insight");
    expect(normalizeResourceId("intertwined_fate")).toBe("intertwined-fate");
    expect(normalizeResourceId("primogem")).toBe("primogems");
  });

  it("calculates character talent & ascension materials independently and requires Crown for Lv 9->10", () => {
    const furinaMap = getCharacterMaterialMap("furina");
    expect(furinaMap).toBeDefined();
    expect(furinaMap?.talentBookIds.length).toBeGreaterThanOrEqual(3);

    const owned = new Map<string, number>([
      ["crown-of-insight", 1],
      ["mora", 1_000_000],
    ]);

    const reqs = calculateCharacterMaterialRequirements({
      characterId: "furina",
      currentAscension: 6,
      targetAscension: 6,
      currentTalents: [9, 9, 10],
      targetTalents: [10, 10, 10],
      ownedByResourceId: owned,
    });

    const crownReq = reqs.find((m) => m.resourceId === "crown-of-insight");
    expect(crownReq).toBeDefined();
    expect(crownReq?.required).toBe(2); // 2 talents upgraded from 9 -> 10
    expect(crownReq?.owned).toBe(1);
    expect(crownReq?.missing).toBe(1);

    const moraReq = reqs.find((m) => m.resourceId === "mora");
    expect(moraReq?.required).toBe(1_400_000); // 700,000 x 2
    expect(moraReq?.missing).toBe(400_000);
  });

  it("calculates weapon ascension materials and missing counts from shared inventory", () => {
    const owned = new Map<string, number>([["mora", 50_000]]);
    const reqs = calculateWeaponMaterialRequirements({
      weaponId: "staff-of-homa",
      currentAscension: 0,
      targetAscension: 6,
      ownedByResourceId: owned,
    });

    expect(reqs.length).toBeGreaterThan(0);
    const mora = reqs.find((m) => m.resourceId === "mora");
    expect(mora).toBeDefined();
    expect(mora!.required).toBeGreaterThan(50_000);
    expect(mora!.missing).toBe(mora!.required - 50_000);
  });
});
