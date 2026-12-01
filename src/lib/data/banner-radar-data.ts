import {
  evaluateBannerProbability,
  RadarEvidenceItem,
  ProbabilityEvaluationResult,
} from "../radar/probability-engine";
import { CANONICAL_CHARACTERS } from "./canonical-characters";

const CANONICAL_BY_ID = new Map(CANONICAL_CHARACTERS.map((c) => [c.id, c]));

export interface BannerPrediction {
  id: string;
  characterId: string;
  characterName: string;
  rarity: number;
  element: string;
  weaponType: string;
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
}

// Upcoming banner predictions (Version 7.3 / 7.4 — excludes currently active v7.2 banners)
const RAW_PREDICTIONS: RawPredictionSeed[] = [
  {
    id: "pred-anastasya-7-3",
    characterId: "anastasya",
    fallbackName: "Anastasya (Cryo Archon)",
    fallbackElement: "Cryo",
    fallbackWeaponType: "Catalyst",
    estimatedVersion: "7.3",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: false,
    lastUpdated: "2026-11-26T14:00:00Z",
    evidence: [
      {
        id: "ev-ana-1",
        source: COMMUNITY_SOURCES.homdgcat,
        url: "https://homdgcat.wiki/gi/char",
        publishedAt: "2026-11-25T09:00:00Z",
        stance: "Supports",
        claimType: "Beta Datamine",
        credibilityScore: 0.94,
      },
      {
        id: "ev-ana-2",
        source: COMMUNITY_SOURCES.chalice,
        url: "https://discord.com/channels/chalice-leaks/7-3-lineup",
        publishedAt: "2026-11-26T12:00:00Z",
        stance: "Supports",
        claimType: "Event Leak",
        credibilityScore: 0.88,
      },
    ],
  },
  {
    id: "pred-danica-7-3",
    characterId: "danica",
    fallbackName: "Danica",
    fallbackElement: "Cryo",
    fallbackWeaponType: "Polearm",
    estimatedVersion: "7.3",
    estimatedPhase: 1,
    bannerType: "CHARACTER_EVENT",
    isRerun: false,
    lastUpdated: "2026-11-25T16:00:00Z",
    evidence: [
      {
        id: "ev-dan-1",
        source: COMMUNITY_SOURCES.homdgcat,
        url: "https://homdgcat.wiki/gi/char",
        publishedAt: "2026-11-24T14:00:00Z",
        stance: "Supports",
        claimType: "Beta Datamine",
        credibilityScore: 0.9,
      },
      {
        id: "ev-dan-2",
        source: COMMUNITY_SOURCES.foul,
        url: "https://x.com/foul_leaks/status/73_phase1",
        publishedAt: "2026-11-25T11:00:00Z",
        stance: "Supports",
        claimType: "Insider Whisper",
        credibilityScore: 0.82,
      },
    ],
  },
  {
    id: "pred-varka-7-3",
    characterId: "varka",
    fallbackName: "Varka",
    fallbackElement: "Anemo",
    fallbackWeaponType: "Claymore",
    estimatedVersion: "7.3",
    estimatedPhase: 2,
    bannerType: "CHARACTER_EVENT",
    isRerun: true,
    lastUpdated: "2026-11-22T15:00:00Z",
    evidence: [
      {
        id: "ev-var-1",
        source: COMMUNITY_SOURCES.chalice,
        url: "https://discord.com/channels/chalice/7-3-reruns",
        publishedAt: "2026-11-20T12:00:00Z",
        stance: "Supports",
        claimType: "Insider Whisper",
        credibilityScore: 0.8,
      },
      {
        id: "ev-var-2",
        source: COMMUNITY_SOURCES.white,
        url: "https://reddit.com/r/Genshin_Impact_Leaks/comments/varka_73",
        publishedAt: "2026-11-21T04:00:00Z",
        stance: "Supports",
        claimType: "Speculation",
        credibilityScore: 0.65,
      },
      {
        id: "ev-var-contra",
        source: COMMUNITY_SOURCES.foul,
        url: "https://x.com/foul_leaks/status/varka_74_shift",
        publishedAt: "2026-11-22T15:00:00Z",
        stance: "Contradicts",
        claimType: "Insider Whisper",
        credibilityScore: 0.72,
      },
    ],
  },
  {
    id: "pred-nicole-7-3",
    characterId: "nicole",
    fallbackName: "Nicole",
    fallbackElement: "Pyro",
    fallbackWeaponType: "Catalyst",
    estimatedVersion: "7.3",
    estimatedPhase: 2,
    bannerType: "CHARACTER_EVENT",
    isRerun: true,
    lastUpdated: "2026-11-24T09:00:00Z",
    evidence: [
      {
        id: "ev-nic-1",
        source: COMMUNITY_SOURCES.foul,
        url: "https://x.com/foul_leaks/status/nicole_73_rerun",
        publishedAt: "2026-11-23T20:00:00Z",
        stance: "Supports",
        claimType: "Story Leak",
        credibilityScore: 0.84,
      },
    ],
  },
  {
    id: "pred-sandrone-7-4",
    characterId: "sandrone",
    fallbackName: "Sandrone",
    fallbackElement: "Geo",
    fallbackWeaponType: "Catalyst",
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
      rarity: canon?.rarity ?? p.fallbackRarity ?? 5,
      element: canon?.element ?? p.fallbackElement,
      weaponType: canon?.weaponType ?? p.fallbackWeaponType,
      evaluation,
    };
  });
}
