import {
  evaluateBannerProbability,
  RadarEvidenceItem,
  ProbabilityEvaluationResult,
} from "../radar/probability-engine";
import type { WeaponDroughtPrediction } from "../radar/rerun-drought-engine";
import { CANONICAL_CHARACTERS } from "./canonical-characters";
import { GENSHIN_DB_CHARACTERS } from "./genshin-db-catalog";

const CANONICAL_BY_ID = new Map(
  [...GENSHIN_DB_CHARACTERS, ...CANONICAL_CHARACTERS].map((c) => [c.id, c])
);

export interface BannerPrediction {
  id: string;
  characterId: string;
  characterName: string;
  title?: string;
  rarity: number;
  element: string;
  weaponType: string;
  region?: string;
  signatureWeapon?: string;
  roleHint?: string;
  portraitUrl?: string;
  estimatedVersion: string;
  estimatedPhase: 1 | 2;
  bannerType: "CHARACTER_EVENT" | "CHRONICLED_WISH";
  isRerun: boolean;
  evidence: RadarEvidenceItem[];
  evaluation: ProbabilityEvaluationResult;
  lastUpdated: string;
}

// Version 7.2 Phase 1 launched Nov 4, 2026; Phase 2 runs Nov 24 – Dec 15, 2026.
// Version 7.3 Phase 1 launches Dec 16, 2026 (each patch = 42 days, each phase = 21 days).
const V7_2_PHASE1_START_UTC = Date.UTC(2026, 10, 4, 3, 0, 0); // 2026-11-04
const DAYS_PER_PATCH = 42;
const DAYS_PER_PHASE = 21;

function parseVersionIndex(version: string): number {
  const [majStr, minStr] = version.split(".");
  const maj = parseInt(majStr, 10) || 7;
  const min = parseInt(minStr, 10) || 0;
  // Treat each major cycle as ~9 patches (x.0–x.8) relative to v7.2
  return (maj - 7) * 9 + (min - 2);
}

/**
 * Estimates days remaining until a predicted banner's launch date relative to `now`.
 * Returns 0 if the banner is already live (e.g., v7.2 Phase 2 on Nov 29, 2026).
 */
export function estimateDaysUntilVersionPhase(
  version: string,
  phase: number | string,
  now: Date = new Date()
): number {
  const patchOffset = parseVersionIndex(version);
  const phaseOffset = Number(phase) >= 2 ? 1 : 0;
  const launchMs =
    V7_2_PHASE1_START_UTC +
    (patchOffset * DAYS_PER_PATCH + phaseOffset * DAYS_PER_PHASE) * 86_400_000;
  const diffDays = Math.ceil((launchMs - now.getTime()) / 86_400_000);
  return Math.max(0, diffDays);
}

// Canonical community sources with historical accuracy records
export const COMMUNITY_SOURCES = {
  homdgcat: {
    id: "homdgcat",
    name: "HomDGCat Datamines",
    platform: "Community" as const,
    historicalAccuracy: 0.94,
  },
  chalice: {
    id: "chalice",
    name: "Team Chalice",
    platform: "Discord" as const,
    historicalAccuracy: 0.88,
  },
  foul: {
    id: "foul",
    name: "Uncle Foul (Beta Leak Archive)",
    platform: "X" as const,
    historicalAccuracy: 0.86,
  },
  white: {
    id: "white",
    name: "White Leak Aggregator",
    platform: "Reddit" as const,
    historicalAccuracy: 0.65,
  },
  hoyoverse: {
    id: "hoyoverse",
    name: "HoYoverse Special Program",
    platform: "Official" as const,
    historicalAccuracy: 1.0,
    isOfficial: true,
  },
};

interface RawPredictionSeed
  extends Omit<BannerPrediction, "characterName" | "rarity" | "element" | "weaponType" | "evaluation"> {
  fallbackName: string;
  fallbackElement: string;
  fallbackWeaponType: string;
  fallbackRarity?: number;
  fallbackTitle?: string;
  fallbackRegion?: string;
  fallbackSignatureWeapon?: string;
  fallbackRoleHint?: string;
  fallbackPortraitUrl?: string;
}

// Upcoming banner predictions (Version 7.3 "The World She Loves" officially confirmed + 7.4–7.5 leaks)
const RAW_PREDICTIONS: RawPredictionSeed[] = [
  {
    id: "pred-anastasya-7-3",
    characterId: "anastasya",
    fallbackName: "Anastasya (The Tsaritsa)",
    fallbackTitle: "Darkest Night Turns to Dawn",
    fallbackElement: "Cryo",
    fallbackWeaponType: "Bow",
    fallbackRegion: "Snezhnaya",
    fallbackSignatureWeapon: "Silverdawn",
    fallbackRoleHint: "Cryo Archon · Main DPS / Cryo Enabler",
    estimatedVersion: "7.3",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: false,
    lastUpdated: "2026-12-09T00:00:00Z",
    evidence: [
      {
        id: "ev-ana-official",
        source: COMMUNITY_SOURCES.hoyoverse,
        url: "https://genshin.hoyoverse.com/en/news",
        publishedAt: "2026-12-04T12:00:00Z",
        stance: "Supports",
        claimType: "Official Teaser",
        credibilityScore: 1.0,
      },
      {
        id: "ev-ana-1",
        source: COMMUNITY_SOURCES.homdgcat,
        url: "https://homdgcat.wiki/gi/char",
        publishedAt: "2026-11-25T09:00:00Z",
        stance: "Supports",
        claimType: "Beta Datamine",
        credibilityScore: 0.94,
      },
    ],
  },
  {
    id: "pred-danica-7-3",
    characterId: "danica",
    fallbackName: "Danica",
    fallbackTitle: "Star of the Northern Frontier",
    fallbackElement: "Electro",
    fallbackWeaponType: "Claymore",
    fallbackRegion: "Snezhnaya",
    fallbackSignatureWeapon: "Torrents of Spring",
    fallbackRoleHint: "Electro On-Field DPS / Superconduct",
    estimatedVersion: "7.3",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: false,
    lastUpdated: "2026-12-09T00:00:00Z",
    evidence: [
      {
        id: "ev-dan-official",
        source: COMMUNITY_SOURCES.hoyoverse,
        url: "https://genshin.hoyoverse.com/en/news",
        publishedAt: "2026-12-04T12:00:00Z",
        stance: "Supports",
        claimType: "Official Teaser",
        credibilityScore: 1.0,
      },
      {
        id: "ev-dan-1",
        source: COMMUNITY_SOURCES.homdgcat,
        url: "https://homdgcat.wiki/gi/char",
        publishedAt: "2026-11-24T14:00:00Z",
        stance: "Supports",
        claimType: "Beta Datamine",
        credibilityScore: 0.9,
      },
    ],
  },
  {
    id: "pred-nicole-7-3",
    characterId: "nicole",
    fallbackName: "Nicole",
    fallbackTitle: "Hexenzirkel Mage N",
    fallbackElement: "Pyro",
    fallbackWeaponType: "Catalyst",
    fallbackRegion: "Mondstadt",
    fallbackSignatureWeapon: "Angelos' Heptades",
    estimatedVersion: "7.3",
    estimatedPhase: 2,
    bannerType: "CHARACTER_EVENT",
    isRerun: true,
    lastUpdated: "2026-12-09T00:00:00Z",
    evidence: [
      {
        id: "ev-nic-official",
        source: COMMUNITY_SOURCES.hoyoverse,
        url: "https://genshin.hoyoverse.com/en/news",
        publishedAt: "2026-12-04T12:00:00Z",
        stance: "Supports",
        claimType: "Official Teaser",
        credibilityScore: 1.0,
      },
    ],
  },
  {
    id: "pred-varka-7-3",
    characterId: "varka",
    fallbackName: "Varka",
    fallbackTitle: "Knight of Boreas",
    fallbackElement: "Anemo",
    fallbackWeaponType: "Claymore",
    fallbackRegion: "Mondstadt",
    fallbackSignatureWeapon: "Gest of the Mighty Wolf",
    estimatedVersion: "7.3",
    estimatedPhase: 2,
    bannerType: "CHARACTER_EVENT",
    isRerun: true,
    lastUpdated: "2026-12-09T00:00:00Z",
    evidence: [
      {
        id: "ev-var-official",
        source: COMMUNITY_SOURCES.hoyoverse,
        url: "https://genshin.hoyoverse.com/en/news",
        publishedAt: "2026-12-04T12:00:00Z",
        stance: "Supports",
        claimType: "Official Teaser",
        credibilityScore: 1.0,
      },
    ],
  },
  {
    id: "pred-capitano-7-4",
    characterId: "il-capitano",
    fallbackName: "Il Capitano",
    fallbackTitle: "The First of the Fatui Harbingers",
    fallbackElement: "Cryo",
    fallbackWeaponType: "Sword",
    fallbackRegion: "Snezhnaya",
    fallbackRoleHint: "Cryo Main DPS · Rumored Harbinger Debut",
    estimatedVersion: "7.4",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: false,
    lastUpdated: "2026-12-05T10:00:00Z",
    evidence: [
      {
        id: "ev-cap-1",
        source: COMMUNITY_SOURCES.homdgcat,
        url: "https://homdgcat.wiki/gi/char",
        publishedAt: "2026-12-02T11:00:00Z",
        stance: "Supports",
        claimType: "Beta Datamine",
        credibilityScore: 0.84,
      },
      {
        id: "ev-cap-2",
        source: COMMUNITY_SOURCES.foul,
        url: "https://reddit.com/r/Genshin_Impact_Leaks/",
        publishedAt: "2026-12-03T16:00:00Z",
        stance: "Supports",
        claimType: "Event Leak",
        credibilityScore: 0.78,
      },
    ],
  },
  {
    id: "pred-sandrone-7-4",
    characterId: "sandrone",
    fallbackName: "Sandrone",
    fallbackTitle: "Marionette of the Seventh Seat",
    fallbackElement: "Cryo",
    fallbackWeaponType: "Claymore",
    fallbackRegion: "Snezhnaya",
    estimatedVersion: "7.4",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: true,
    lastUpdated: "2026-11-18T12:00:00Z",
    evidence: [
      {
        id: "ev-san-1",
        source: COMMUNITY_SOURCES.white,
        url: "https://reddit.com/r/Genshin_Impact_Leaks/comments/sandrone_74",
        publishedAt: "2026-09-10T10:00:00Z", // Stale report (>60 days)
        stance: "Supports",
        claimType: "Speculation",
        credibilityScore: 0.45,
      },
    ],
  },
  {
    id: "pred-pantalone-7-5",
    characterId: "pantalone",
    fallbackName: "Pantalone",
    fallbackTitle: "Regrator of Northland Bank",
    fallbackElement: "Hydro",
    fallbackWeaponType: "Catalyst",
    fallbackRegion: "Snezhnaya",
    fallbackRoleHint: "Hydro Support / Sub-DPS · Early Leak",
    estimatedVersion: "7.5",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: false,
    lastUpdated: "2026-12-01T09:00:00Z",
    evidence: [
      {
        id: "ev-pan-1",
        source: COMMUNITY_SOURCES.chalice,
        url: "https://reddit.com/r/Genshin_Impact_Leaks/",
        publishedAt: "2026-11-28T15:00:00Z",
        stance: "Supports",
        claimType: "Insider Whisper",
        credibilityScore: 0.68,
      },
    ],
  },
];

export function getBannerPredictions(): BannerPrediction[] {
  return RAW_PREDICTIONS.map((p) => {
    const canon = CANONICAL_BY_ID.get(p.characterId);
    const evaluation = evaluateBannerProbability(p.evidence);

    return {
      id: p.id,
      characterId: p.characterId,
      estimatedVersion: p.estimatedVersion,
      estimatedPhase: p.estimatedPhase,
      bannerType: p.bannerType,
      isRerun: p.isRerun,
      evidence: p.evidence,
      lastUpdated: p.lastUpdated,
      characterName: canon?.name ?? p.fallbackName,
      title: canon?.title ?? p.fallbackTitle,
      rarity: canon?.rarity ?? p.fallbackRarity ?? 5,
      element: canon?.element ?? p.fallbackElement,
      weaponType: canon?.weaponType ?? p.fallbackWeaponType,
      region: canon?.region ?? p.fallbackRegion,
      signatureWeapon: p.fallbackSignatureWeapon,
      roleHint: p.fallbackRoleHint,
      portraitUrl: p.fallbackPortraitUrl,
      evaluation,
    };
  });
}

// Officially confirmed upcoming Weapon Event (Epitome Invocation) signature weapons (Version 7.3 Special Program)
const OFFICIAL_WEAPON_SEEDS: WeaponDroughtPrediction[] = [
  {
    id: "official-weapon-silverdawn-7-3",
    weaponId: "silverdawn",
    weaponName: "Silverdawn",
    rarity: 5,
    weaponType: "Bow",
    secondaryStatType: "Anastasya Signature",
    estimatedVersion: "7.3",
    estimatedPhase: 1,
    bannerType: "WEAPON_EVENT",
    probabilityPercentage: 100,
    isOfficial: true,
    officialUrl: "https://genshin.hoyoverse.com/en/news",
    tier: "official",
    lastUpdated: "2026-12-04T13:00:00Z",
    droughtStats: {
      lastVersion: "Debut",
      lastEndDate: "",
      daysSinceLastRun: 0,
      patchesSinceLastRun: 0,
      runCount: 0,
    },
  },
  {
    id: "official-weapon-torrents-of-spring-7-3",
    weaponId: "torrents-of-spring",
    weaponName: "Torrents of Spring",
    rarity: 5,
    weaponType: "Claymore",
    secondaryStatType: "Danica Signature",
    estimatedVersion: "7.3",
    estimatedPhase: 1,
    bannerType: "WEAPON_EVENT",
    probabilityPercentage: 100,
    isOfficial: true,
    officialUrl: "https://genshin.hoyoverse.com/en/news",
    tier: "official",
    lastUpdated: "2026-12-04T13:00:00Z",
    droughtStats: {
      lastVersion: "Debut",
      lastEndDate: "",
      daysSinceLastRun: 0,
      patchesSinceLastRun: 0,
      runCount: 0,
    },
  },
  {
    id: "official-weapon-gest-of-the-mighty-wolf-7-3",
    weaponId: "gest-of-the-mighty-wolf",
    weaponName: "Gest of the Mighty Wolf",
    rarity: 5,
    weaponType: "Claymore",
    secondaryStatType: "CRIT Rate",
    estimatedVersion: "7.3",
    estimatedPhase: 2,
    bannerType: "WEAPON_EVENT",
    probabilityPercentage: 100,
    isOfficial: true,
    officialUrl: "https://genshin.hoyoverse.com/en/news",
    tier: "official",
    lastUpdated: "2026-12-04T13:00:00Z",
    droughtStats: {
      lastVersion: "6.4",
      lastEndDate: "2026-03-17",
      daysSinceLastRun: 263,
      patchesSinceLastRun: 6.3,
      runCount: 1,
    },
  },
  {
    id: "official-weapon-angelos-heptades-7-3",
    weaponId: "angelos-heptades",
    weaponName: "Angelos' Heptades",
    rarity: 5,
    weaponType: "Catalyst",
    secondaryStatType: "Nicole Signature",
    estimatedVersion: "7.3",
    estimatedPhase: 2,
    bannerType: "WEAPON_EVENT",
    probabilityPercentage: 100,
    isOfficial: true,
    officialUrl: "https://genshin.hoyoverse.com/en/news",
    tier: "official",
    lastUpdated: "2026-12-04T13:00:00Z",
    droughtStats: {
      lastVersion: "6.6",
      lastEndDate: "2026-06-09",
      daysSinceLastRun: 180,
      patchesSinceLastRun: 4.3,
      runCount: 1,
    },
  },
];

export function getOfficialWeaponPredictions(): WeaponDroughtPrediction[] {
  return OFFICIAL_WEAPON_SEEDS.map((w) => ({
    ...w,
    droughtStats: { ...w.droughtStats },
  }));
}
