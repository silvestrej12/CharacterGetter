import {
  BannerPrediction,
  COMMUNITY_SOURCES,
} from "../data/banner-radar-data";
import { CANONICAL_CHARACTERS } from "../data/canonical-characters";
import {
  WishEventBanner,
  getActiveWishBanners,
  parseBannerTimestampMs,
} from "../repositories/WishEventHistoryRepository";
import { ServerRegion } from "../utils/reset-schedule";
import {
  evaluateBannerProbability,
  RadarEvidenceItem,
} from "./probability-engine";

// Standard Wish 5★ characters never get normal limited Character Event reruns
const STANDARD_FIVE_STAR_SLUGS = new Set([
  "diluc",
  "jean",
  "mona",
  "qiqi",
  "keqing",
  "tighnari",
  "dehya",
  "yumemizuki-mizuki",
  "mizuki",
]);

// Standard Wish 5★ weapons never get normal limited Weapon Event reruns
export const STANDARD_FIVE_STAR_WEAPON_SLUGS = new Set([
  "amos-bow",
  "aquila-favonia",
  "lost-prayer-to-the-sacred-winds",
  "primordial-jade-winged-spear",
  "skyward-atlas",
  "skyward-blade",
  "skyward-harp",
  "skyward-pride",
  "skyward-spine",
  "wolfs-gravestone",
]);

const ARCHON_SLUGS = new Set([
  "venti",
  "zhongli",
  "raiden-shogun",
  "nahida",
  "furina",
  "mavuika",
]);

const DAYS_PER_PATCH = 42;

export function normalizeCharacterSlug(nameOrSlug: string): string {
  return nameOrSlug
    .trim()
    .toLowerCase()
    .replace(/['’]/g, "")
    .replace(/[_\s]+/g, "-")
    .replace(/[^a-z0-9-]/g, "");
}

// Pre-indexed O(1) lookup map over canonical characters (avoids importing the 740 KB full genshin-db catalog)
const CANONICAL_LOOKUP = new Map<string, (typeof CANONICAL_CHARACTERS)[number]>();
for (const c of CANONICAL_CHARACTERS) {
  CANONICAL_LOOKUP.set(normalizeCharacterSlug(c.id), c);
  CANONICAL_LOOKUP.set(normalizeCharacterSlug(c.name), c);
}

/** Increments a Genshin version string by `patchSteps` (e.g., "7.2" + 1 -> "7.3", "7.8" + 1 -> "8.0"). */
export function advanceGenshinVersion(baseVersion: string, patchSteps: number): string {
  const [majRaw, minRaw] = baseVersion.split(".");
  let maj = parseInt(majRaw, 10);
  let min = parseInt(minRaw, 10);
  if (Number.isNaN(maj) || Number.isNaN(min)) return baseVersion;

  for (let i = 0; i < patchSteps; i++) {
    min += 1;
    if (min > 8) {
      maj += 1;
      min = 0;
    }
  }
  return `${maj}.${min}`;
}

function parseBannerDateMs(dateStr: string): number {
  if (!dateStr) return NaN;
  const iso = dateStr.includes("T") ? dateStr : dateStr.replace(" ", "T") + "Z";
  return Date.parse(iso);
}

function resolveCharacterMeta(slug: string, displayName: string) {
  const canon = CANONICAL_LOOKUP.get(slug);
  return {
    characterId: canon?.id ?? slug,
    characterName: canon?.name ?? displayName,
    rarity: canon?.rarity ?? 5,
    element: canon?.element ?? "Anemo",
    weaponType: canon?.weaponType ?? "Sword",
  };
}

type DroughtTier = "first-rerun" | "archon-cycle" | "chronicled" | "overdue-rerun";

/**
 * Smooth, non-flatlining rerun likelihood scorer matching `scripts/sync_banner_radar.py`.
 */
export function scoreDroughtCandidate(
  slug: string,
  runCount: number,
  patchesSince: number
): { score: number; tier: DroughtTier } {
  if (runCount === 1 && patchesSince >= 4 && patchesSince <= 10) {
    const distFromPeak = Math.abs(patchesSince - 7.0);
    return { score: Math.max(35, Math.min(84, Math.round(84 - distFromPeak * 4.0))), tier: "first-rerun" };
  }
  if (ARCHON_SLUGS.has(slug) && patchesSince >= 6) {
    return { score: Math.max(35, Math.min(82, Math.round(66 + (patchesSince - 6) * 2.4))), tier: "archon-cycle" };
  }
  const logBoost = Math.log2(Math.max(1.5, patchesSince - 2.0)) * 7.8;
  const score = Math.max(35, Math.min(77, Math.round(46 + logBoost)));
  return { score, tier: patchesSince >= 13 ? "chronicled" : "overdue-rerun" };
}

export interface DroughtPrediction extends BannerPrediction {
  automationSource: "hoyolab-official" | "drought-engine" | "paimon-moe-scheduled" | "automated-feed" | "seed";
  droughtStats?: {
    lastVersion: string;
    lastEndDate: string;
    daysSinceLastRun: number;
    patchesSinceLastRun: number;
    runCount: number;
  };
}

/**
 * Deterministic, zero-AI Rerun Drought Engine.
 *
 * Computes upcoming rerun & confirmed-future predictions directly from `WishEventBanner[]`:
 * 1. Promotes any future-scheduled Character Event banners (`startTime > now`) as Official.
 * 2. Automatically excludes any character currently running in `getActiveWishBanners()`.
 * 3. Uses a smooth, balanced scoring model (First Reruns + Archons + Overdue Chronicled Wish).
 */
export function computeDeterministicRerunRadar(
  banners: WishEventBanner[],
  now: Date = new Date(),
  limit = 8
): DroughtPrediction[] {
  if (!banners || banners.length === 0) return [];

  const nowMs = now.getTime();
  const activeBanners = getActiveWishBanners(banners, now);
  const activeCharSlugs = new Set<string>();
  activeBanners.forEach((b) => {
    (b.featuredNames ?? []).forEach((n) => activeCharSlugs.add(normalizeCharacterSlug(n)));
    if (b.shortName) activeCharSlugs.add(normalizeCharacterSlug(b.shortName));
  });

  const charBanners = banners.filter((b) => b.bannerCategory === "Character Event");
  if (charBanners.length === 0) return [];

  const currentVersion =
    activeBanners.find((b) => b.version && b.version !== "1.0+")?.version ??
    charBanners.find((b) => b.version && b.version !== "1.0+")?.version ??
    "7.2";

  const nextVersion = advanceGenshinVersion(currentVersion, 1);
  const nextNextVersion = advanceGenshinVersion(currentVersion, 2);

  // 1. Detect officially scheduled future Character Event banners already in paimon.moe
  const scheduledPredictions: DroughtPrediction[] = [];
  const scheduledSlugs = new Set<string>();

  for (const b of charBanners) {
    const startMs = parseBannerDateMs(b.startTime);
    if (Number.isNaN(startMs) || startMs <= nowMs + 18 * 3600_000) continue;

    const names = b.featuredNames && b.featuredNames.length > 0 ? b.featuredNames : b.shortName ? [b.shortName] : [];
    for (const rawName of names) {
      const slug = normalizeCharacterSlug(rawName);
      if (!slug || activeCharSlugs.has(slug) || scheduledSlugs.has(slug)) continue;
      scheduledSlugs.add(slug);

      const meta = resolveCharacterMeta(slug, rawName);
      const evidence: RadarEvidenceItem[] = [
        {
          id: `auto-sched-${b.id}-${slug}`,
          source: COMMUNITY_SOURCES.hoyoverse,
          url: "https://paimon.moe/wish/tally",
          publishedAt: now.toISOString(),
          stance: "Supports",
          claimType: "Official Teaser",
          credibilityScore: 1.0,
        },
      ];
      scheduledPredictions.push({
        id: `auto-sched-${meta.characterId}-${b.version.replace(".", "-")}`,
        characterId: meta.characterId,
        characterName: meta.characterName,
        rarity: meta.rarity,
        element: meta.element,
        weaponType: meta.weaponType,
        estimatedVersion: b.version || nextVersion,
        estimatedPhase: 1,
        bannerType: "CHARACTER_EVENT",
        isRerun: true,
        evidence,
        evaluation: evaluateBannerProbability(evidence, { referenceTimeMs: nowMs }),
        lastUpdated: now.toISOString(),
        automationSource: "paimon-moe-scheduled",
      });
    }
  }

  // 2. Track every limited 5★ character's completed run history (Character Event first, then Chronicled Wish)
  const runHistory = new Map<
    string,
    {
      displayName: string;
      runCount: number;
      lastEndMs: number;
      lastEndDate: string;
      lastVersion: string;
      lastBannerTitle: string;
    }
  >();

  for (const b of charBanners) {
    const endMs = parseBannerDateMs(b.endTime);
    if (Number.isNaN(endMs) || endMs > nowMs) continue;

    const names = b.featuredNames && b.featuredNames.length > 0 ? b.featuredNames : b.shortName ? [b.shortName] : [];
    for (const rawName of names) {
      const slug = normalizeCharacterSlug(rawName);
      if (!slug || STANDARD_FIVE_STAR_SLUGS.has(slug)) continue;

      const prev = runHistory.get(slug);
      if (!prev) {
        runHistory.set(slug, {
          displayName: rawName,
          runCount: 1,
          lastEndMs: endMs,
          lastEndDate: b.endTime.slice(0, 10),
          lastVersion: b.version || "?",
          lastBannerTitle: b.title,
        });
      } else {
        prev.runCount += 1;
        if (endMs > prev.lastEndMs) {
          prev.lastEndMs = endMs;
          prev.lastEndDate = b.endTime.slice(0, 10);
          prev.lastVersion = b.version || prev.lastVersion;
          prev.lastBannerTitle = b.title;
        }
      }
    }
  }

  // Update last-run timestamps from Chronicled Wish for characters already seen in Character Event
  for (const b of banners) {
    if (b.bannerCategory !== "Chronicled Wish") continue;
    const endMs = parseBannerDateMs(b.endTime);
    if (Number.isNaN(endMs) || endMs > nowMs) continue;

    for (const rawName of b.featuredNames ?? []) {
      const slug = normalizeCharacterSlug(rawName);
      const prev = runHistory.get(slug);
      if (prev && endMs > prev.lastEndMs) {
        prev.runCount += 1;
        prev.lastEndMs = endMs;
        prev.lastEndDate = b.endTime.slice(0, 10);
        prev.lastVersion = b.version || prev.lastVersion;
        prev.lastBannerTitle = b.title;
      }
    }
  }

  // 3. Score candidates & pick a balanced mix (priority reruns/first-reruns/Archons + Chronicled Wish)
  const scored = Array.from(runHistory.entries())
    .filter(([slug]) => !activeCharSlugs.has(slug) && !scheduledSlugs.has(slug))
    .map(([slug, stats]) => {
      const daysSince = Math.max(0, Math.floor((nowMs - stats.lastEndMs) / 86_400_000));
      const patchesSince = Math.round((daysSince / DAYS_PER_PATCH) * 10) / 10;
      const { score, tier } = scoreDroughtCandidate(slug, stats.runCount, patchesSince);
      return { slug, stats, daysSince, patchesSince, urgency: score, tier };
    })
    .filter((c) => c.patchesSince >= 4)
    .sort((a, b) => b.urgency - a.urgency || b.daysSince - a.daysSince);

  const remainingSlots = Math.max(0, limit - scheduledPredictions.length);
  const priorityLimit = Math.ceil(remainingSlots * 0.625); // e.g., 5 of 8
  const chronicledLimit = remainingSlots - priorityLimit; // e.g., 3 of 8

  const priorityReruns = scored.filter((c) => c.tier !== "chronicled").slice(0, priorityLimit);
  const chronicledDue = scored.filter((c) => c.tier === "chronicled").slice(0, chronicledLimit);
  const selected = [...priorityReruns, ...chronicledDue];

  if (selected.length < remainingSlots) {
    const selectedSlugs = new Set(selected.map((s) => s.slug));
    for (const item of scored) {
      if (!selectedSlugs.has(item.slug)) {
        selected.push(item);
        selectedSlugs.add(item.slug);
      }
      if (selected.length >= remainingSlots) break;
    }
  }
  selected.sort((a, b) => b.urgency - a.urgency || b.daysSince - a.daysSince);

  const droughtPredictions: DroughtPrediction[] = selected.map((c, idx) => {
    const meta = resolveCharacterMeta(c.slug, c.stats.displayName);
    const estVersion = idx < 4 ? nextVersion : nextNextVersion;
    const estPhase: 1 | 2 = idx % 2 === 0 ? 1 : 2;
    const credibility = Math.max(0.45, Math.min(0.86, c.urgency / 100));
    const tierLabel =
      c.tier === "first-rerun"
        ? "First Rerun Window"
        : c.tier === "archon-cycle"
          ? "Archon Cycle"
          : c.tier === "chronicled"
            ? "Chronicled Drought"
            : "Rerun Drought Model";

    const evidence: RadarEvidenceItem[] = [
      {
        id: `drought-${c.slug}-${c.stats.lastVersion}`,
        source: {
          id: "paimon-moe-drought",
          name: `${tierLabel} (v${c.stats.lastVersion} · ${Math.round(c.patchesSince)} patches ago)`,
          platform: "Community",
          historicalAccuracy: 0.78,
        },
        url: "https://paimon.moe/wish/tally",
        publishedAt: now.toISOString(),
        stance: "Supports",
        claimType: c.tier === "first-rerun" || c.tier === "archon-cycle" ? "Event Leak" : "Speculation",
        credibilityScore: credibility,
      },
    ];

    const baseEval = evaluateBannerProbability(evidence, { referenceTimeMs: nowMs });
    const status = c.urgency >= 72 ? "Corroborated" : "Developing";

    return {
      id: `drought-${meta.characterId}-${estVersion.replace(".", "-")}`,
      characterId: meta.characterId,
      characterName: meta.characterName,
      rarity: meta.rarity,
      element: meta.element,
      weaponType: meta.weaponType,
      estimatedVersion: estVersion,
      estimatedPhase: estPhase,
      bannerType: c.tier === "chronicled" ? "CHRONICLED_WISH" : "CHARACTER_EVENT",
      isRerun: true,
      evidence,
      evaluation: {
        ...baseEval,
        probabilityPercentage: c.urgency,
        status,
        confidenceLevel: c.urgency >= 72 ? "High" : "Moderate",
        summaryExplanation:
          c.tier === "first-rerun"
            ? `First rerun window: debuted in v${c.stats.lastVersion} (~${Math.round(c.patchesSince)} patches / ${c.daysSince} days ago).`
            : c.tier === "archon-cycle"
              ? `Archon rotation due: last featured in v${c.stats.lastVersion} (~${Math.round(c.patchesSince)} patches / ${c.daysSince} days ago).`
              : `Extended rerun drought: last seen in "${c.stats.lastBannerTitle}" (v${c.stats.lastVersion}, ${c.daysSince} days / ~${Math.round(c.patchesSince)} patches ago).`,
      },
      lastUpdated: now.toISOString(),
      automationSource: "drought-engine",
      droughtStats: {
        lastVersion: c.stats.lastVersion,
        lastEndDate: c.stats.lastEndDate,
        daysSinceLastRun: c.daysSince,
        patchesSinceLastRun: c.patchesSince,
        runCount: c.stats.runCount,
      },
    };
  });

  return [...scheduledPredictions, ...droughtPredictions];
}

export interface WeaponDroughtPrediction {
  id: string;
  weaponId: string;
  weaponName: string;
  rarity: number;
  weaponType: string;
  secondaryStatType?: string;
  estimatedVersion: string;
  estimatedPhase: 1 | 2;
  bannerType: "WEAPON_EVENT" | "CHRONICLED_WISH";
  probabilityPercentage: number;
  isOfficial?: boolean;
  officialUrl?: string;
  tier: "official" | "first-rerun" | "chronicled" | "overdue-rerun";
  lastUpdated: string;
  droughtStats: {
    lastVersion: string;
    lastEndDate: string;
    daysSinceLastRun: number;
    patchesSinceLastRun: number;
    runCount: number;
  };
}

export function scoreWeaponDroughtCandidate(
  runCount: number,
  patchesSince: number
): { score: number; tier: "first-rerun" | "chronicled" | "overdue-rerun" } {
  if (runCount === 1 && patchesSince >= 4 && patchesSince <= 10) {
    const distFromPeak = Math.abs(patchesSince - 7.0);
    return {
      score: Math.max(35, Math.min(82, Math.round(82 - distFromPeak * 4.0))),
      tier: "first-rerun",
    };
  }
  const logBoost = Math.log2(Math.max(1.5, patchesSince - 2.0)) * 7.8;
  const score = Math.max(35, Math.min(78, Math.round(46 + logBoost)));
  return { score, tier: patchesSince >= 13 ? "chronicled" : "overdue-rerun" };
}

/**
 * Deterministic, zero-AI Weapon Rerun Drought Engine.
 *
 * Computes rerun drought rankings for limited 5★ weapons from `Weapon Event` + `Chronicled Wish` banners,
 * automatically excluding standard-pool 5★ weapons and currently active weapons.
 */
export function computeDeterministicWeaponRerunRadar(
  banners: WishEventBanner[],
  now: Date = new Date(),
  limit = 10,
  serverRegion?: ServerRegion
): WeaponDroughtPrediction[] {
  if (!banners || banners.length === 0) return [];

  const nowMs = now.getTime();
  const activeBanners = getActiveWishBanners(banners, now, serverRegion);
  const activeWeaponSlugs = new Set<string>();
  activeBanners.forEach((b) => {
    if (b.bannerCategory === "Weapon Event" || b.bannerCategory === "Chronicled Wish") {
      (b.featuredNames ?? []).forEach((n) => activeWeaponSlugs.add(normalizeCharacterSlug(n)));
    }
  });

  const weaponBanners = banners.filter((b) => b.bannerCategory === "Weapon Event");
  if (weaponBanners.length === 0) return [];

  const currentVersion =
    activeBanners.find((b) => b.version && b.version !== "1.0+")?.version ??
    weaponBanners.find((b) => b.version && b.version !== "1.0+")?.version ??
    "7.2";
  const nextVersion = advanceGenshinVersion(currentVersion, 1);
  const nextNextVersion = advanceGenshinVersion(currentVersion, 2);

  const runHistory = new Map<
    string,
    {
      displayName: string;
      runCount: number;
      lastEndMs: number;
      lastEndDate: string;
      lastVersion: string;
    }
  >();

  for (const b of weaponBanners) {
    const endMs = serverRegion
      ? parseBannerTimestampMs(b.endTime, Boolean(b.timezoneDependent), serverRegion)
      : parseBannerDateMs(b.endTime);
    if (Number.isNaN(endMs) || endMs > nowMs) continue;

    for (const rawName of b.featuredNames ?? []) {
      const slug = normalizeCharacterSlug(rawName);
      if (!slug || STANDARD_FIVE_STAR_WEAPON_SLUGS.has(slug)) continue;

      const prev = runHistory.get(slug);
      if (!prev) {
        runHistory.set(slug, {
          displayName: rawName,
          runCount: 1,
          lastEndMs: endMs,
          lastEndDate: b.endTime.slice(0, 10),
          lastVersion: b.version || "?",
        });
      } else {
        prev.runCount += 1;
        if (endMs > prev.lastEndMs) {
          prev.lastEndMs = endMs;
          prev.lastEndDate = b.endTime.slice(0, 10);
          prev.lastVersion = b.version || prev.lastVersion;
        }
      }
    }
  }

  // Update last-run timestamps from Chronicled Wish for weapons already seen in Weapon Event
  for (const b of banners) {
    if (b.bannerCategory !== "Chronicled Wish") continue;
    const endMs = serverRegion
      ? parseBannerTimestampMs(b.endTime, Boolean(b.timezoneDependent), serverRegion)
      : parseBannerDateMs(b.endTime);
    if (Number.isNaN(endMs) || endMs > nowMs) continue;

    for (const rawName of b.featuredNames ?? []) {
      const slug = normalizeCharacterSlug(rawName);
      const prev = runHistory.get(slug);
      if (prev && endMs > prev.lastEndMs) {
        prev.runCount += 1;
        prev.lastEndMs = endMs;
        prev.lastEndDate = b.endTime.slice(0, 10);
        prev.lastVersion = b.version || prev.lastVersion;
      }
    }
  }

  const scored = Array.from(runHistory.entries())
    .filter(([slug]) => !activeWeaponSlugs.has(slug))
    .map(([slug, stats]) => {
      const daysSince = Math.max(0, Math.floor((nowMs - stats.lastEndMs) / 86_400_000));
      const patchesSince = Math.round((daysSince / DAYS_PER_PATCH) * 10) / 10;
      const { score, tier } = scoreWeaponDroughtCandidate(stats.runCount, patchesSince);
      return { slug, stats, daysSince, patchesSince, score, tier };
    })
    .filter((item) => item.patchesSince >= 4)
    .sort((a, b) => b.score - a.score || b.daysSince - a.daysSince || a.slug.localeCompare(b.slug));

  const priorityLimit = Math.ceil(limit * 0.6);
  const chronicledLimit = limit - priorityLimit;
  const selected = [
    ...scored.filter((s) => s.tier !== "chronicled").slice(0, priorityLimit),
    ...scored.filter((s) => s.tier === "chronicled").slice(0, chronicledLimit),
  ];

  if (selected.length < limit) {
    const picked = new Set(selected.map((s) => s.slug));
    for (const item of scored) {
      if (!picked.has(item.slug)) {
        selected.push(item);
        picked.add(item.slug);
      }
      if (selected.length >= limit) break;
    }
  }
  selected.sort((a, b) => b.score - a.score || b.daysSince - a.daysSince || a.slug.localeCompare(b.slug));

  return selected.map((item, idx) => {
    const estVersion = idx < Math.ceil(limit / 2) ? nextVersion : nextNextVersion;
    const estPhase: 1 | 2 = idx % 2 === 0 ? 1 : 2;
    return {
      id: `drought-weapon-${item.slug}-${estVersion.replace(".", "-")}`,
      weaponId: item.slug,
      weaponName: item.stats.displayName,
      rarity: 5,
      weaponType: "Weapon",
      estimatedVersion: estVersion,
      estimatedPhase: estPhase,
      bannerType: item.tier === "chronicled" ? "CHRONICLED_WISH" : "WEAPON_EVENT",
      probabilityPercentage: item.score,
      tier: item.tier,
      lastUpdated: now.toISOString(),
      droughtStats: {
        lastVersion: item.stats.lastVersion,
        lastEndDate: item.stats.lastEndDate,
        daysSinceLastRun: item.daysSince,
        patchesSinceLastRun: item.patchesSince,
        runCount: item.stats.runCount,
      },
    };
  });
}
