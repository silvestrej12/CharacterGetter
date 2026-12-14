import * as React from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  getBannerPredictions,
  getOfficialWeaponPredictions,
  BannerPrediction,
} from "../data/banner-radar-data";
import { GENSHIN_DB_CHARACTERS } from "../data/genshin-db-catalog";
import type { GameCharacterType } from "../data/schemas";
import {
  CHARACTER_CATALOG_QUERY_KEY,
  characterCatalogRepo,
} from "./CharacterCatalogRepository";
import {
  liveCharacterMaterialsRepo,
  type FeedUpcomingCharacterMaterialPayload,
} from "./LiveCharacterMaterialsRepository";
import {
  evaluateBannerProbability,
  RadarEvidenceItem,
} from "../radar/probability-engine";
import {
  computeDeterministicRerunRadar,
  computeDeterministicWeaponRerunRadar,
  DroughtPrediction,
  WeaponDroughtPrediction,
  normalizeCharacterSlug,
} from "../radar/rerun-drought-engine";
import {
  WishEventBanner,
  WishHistoryFetchResult,
  SerializedFeedBanner,
  wishEventHistoryRepo,
  getActiveWishBanners,
  mapFeedBannersToWishEventBanners,
} from "./WishEventHistoryRepository";
import { ServerRegion } from "../utils/reset-schedule";

interface FeedEvidenceEntry {
  id: string;
  sourceName: string;
  platform: "Reddit" | "X" | "Discord" | "Official" | "Community";
  isOfficial?: boolean;
  url: string;
  publishedAt: string;
  claimType:
    | "Official Teaser"
    | "Beta Datamine"
    | "Event Leak"
    | "Story Leak"
    | "Insider Whisper"
    | "Speculation";
  credibilityScore: number;
}

interface FeedPredictionEntry {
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
  isUpcoming?: boolean;
  estimatedVersion: string;
  estimatedPhase: 1 | 2;
  bannerType: "CHARACTER_EVENT" | "CHRONICLED_WISH";
  isRerun: boolean;
  automationSource: DroughtPrediction["automationSource"];
  lastUpdated: string;
  probabilityOverride?: number;
  droughtStats?: DroughtPrediction["droughtStats"];
  evidence: FeedEvidenceEntry[];
}

export interface UpcomingRadarCharacter {
  id: string;
  name: string;
  title?: string;
  rarity: number;
  element: string;
  weaponType: string;
  region?: string;
  releaseVersion?: string;
  estimatedVersion?: string;
  estimatedPhase?: 1 | 2;
  isUpcoming?: boolean;
  upcomingSource?: "official" | "leak";
  probabilityPercentage?: number;
  signatureWeapon?: string;
  roleHint?: string;
  portraitUrl?: string;
  radarSourceUrl?: string;
  lastUpdated?: string;
}

export interface AutomatedRadarFeed {
  generatedAt: string;
  source?: {
    repo: string;
    url: string;
  };
  currentVersion: string;
  activeCharacters: string[];
  activeWeapons?: string[];
  sourcesChecked: Array<{ name: string; status: string }>;
  characterBanners?: SerializedFeedBanner[];
  weaponBanners?: SerializedFeedBanner[];
  chronicledBanners?: SerializedFeedBanner[];
  upcomingCharacters?: UpcomingRadarCharacter[];
  upcomingCharacterMaterials?: Record<string, FeedUpcomingCharacterMaterialPayload>;
  predictions: FeedPredictionEntry[];
  weaponPredictions?: WeaponDroughtPrediction[];
}

export interface HybridRadarResult {
  predictions: DroughtPrediction[];
  weaponPredictions: WeaponDroughtPrediction[];
  upcomingCharacters: GameCharacterType[];
  generatedAt?: string;
  feedOrigin?: "remote" | "local" | "cache";
  mode: "hybrid" | "drought-only" | "feed-only" | "seed-fallback";
  sourcesChecked: Array<{ name: string; status: string }>;
}

export interface SharedRadarSnapshot {
  radar: HybridRadarResult;
  historyBanners: WishEventBanner[];
  historySource: WishHistoryFetchResult["source"];
  fetchedAtMs: number;
}

export const REMOTE_RADAR_FEED_URL =
  "https://raw.githubusercontent.com/silvestrej12/CharacterGetter/main/public/data/banner-radar.json";
export const LOCAL_RADAR_FEED_URL = "/data/banner-radar.json";

const FEED_FRESH_MS = 24 * 60 * 60 * 1000;
export const RADAR_STALE_TIME_MS = 60 * 60 * 1000; // 1 hour
const FEED_STORAGE_KEY = "cg_banner_radar_feed_v2";
const FEED_STORAGE_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours

export type FeedFetchOutcome = {
  feed: AutomatedRadarFeed | null;
  origin: "remote" | "local" | "cache" | "none";
};

/**
 * Fetches the latest `public/data/banner-radar.json` from GitHub Raw first so banner updates
 * arrive without needing a site redeploy, falling back automatically to the local bundled
 * `/data/banner-radar.json` if offline or if the remote request fails.
 */
export async function fetchBannerRadarFeedWithFallback(
  fetchImpl: typeof fetch = fetch,
  options: { forceRefresh?: boolean; remoteUrl?: string; localUrl?: string } = {}
): Promise<FeedFetchOutcome> {
  const {
    forceRefresh = false,
    remoteUrl = REMOTE_RADAR_FEED_URL,
    localUrl = LOCAL_RADAR_FEED_URL,
  } = options;
  const cacheBust = forceRefresh ? `?t=${Date.now()}` : "";

  // 1. Remote GitHub Raw (live updates pushed by GitHub Actions without site redeploy)
  try {
    const res = await fetchImpl(`${remoteUrl}${cacheBust}`, {
      cache: forceRefresh ? "no-store" : "default",
    });
    if (res.ok) {
      const json = (await res.json()) as AutomatedRadarFeed;
      if (
        json &&
        typeof json === "object" &&
        (Array.isArray(json.predictions) || Array.isArray(json.characterBanners))
      ) {
        return { feed: json, origin: "remote" };
      }
    }
  } catch {
    // fall through to local bundled feed
  }

  // 2. Local bundled fallback (/data/banner-radar.json)
  try {
    const res = await fetchImpl(`${localUrl}${cacheBust}`, {
      cache: forceRefresh ? "no-store" : "default",
    });
    if (res.ok) {
      const json = (await res.json()) as AutomatedRadarFeed;
      if (
        json &&
        typeof json === "object" &&
        (Array.isArray(json.predictions) || Array.isArray(json.characterBanners))
      ) {
        return { feed: json, origin: "local" };
      }
    }
  } catch {
    // offline or unavailable
  }

  return { feed: null, origin: "none" };
}

function hydrateFeedPrediction(entry: FeedPredictionEntry, now: Date): DroughtPrediction {
  const evidence: RadarEvidenceItem[] = (entry.evidence ?? []).map((ev) => ({
    id: ev.id,
    source: {
      id: ev.id,
      name: ev.sourceName,
      platform: ev.platform,
      historicalAccuracy: ev.isOfficial ? 1.0 : ev.credibilityScore,
      isOfficial: ev.isOfficial,
    },
    url: ev.url,
    publishedAt: ev.publishedAt,
    stance: "Supports",
    claimType: ev.claimType,
    credibilityScore: ev.credibilityScore,
  }));

  const baseEval = evaluateBannerProbability(evidence, { referenceTimeMs: now.getTime() });
  const pct =
    !baseEval.isOfficiallyConfirmed && typeof entry.probabilityOverride === "number"
      ? entry.probabilityOverride
      : baseEval.probabilityPercentage;
  const status = baseEval.isOfficiallyConfirmed
    ? "Officially confirmed"
    : pct >= 72
      ? "Corroborated"
      : "Developing";

  return {
    id: entry.id,
    characterId: entry.characterId,
    characterName: entry.characterName,
    title: entry.title,
    rarity: entry.rarity,
    element: entry.element,
    weaponType: entry.weaponType,
    region: entry.region,
    signatureWeapon: entry.signatureWeapon,
    roleHint: entry.roleHint,
    portraitUrl: entry.portraitUrl,
    estimatedVersion: entry.estimatedVersion,
    estimatedPhase: entry.estimatedPhase,
    bannerType: entry.bannerType,
    isRerun: entry.isRerun,
    evidence,
    evaluation: {
      ...baseEval,
      probabilityPercentage: pct,
      status,
      confidenceLevel: baseEval.isOfficiallyConfirmed
        ? "Official"
        : pct >= 72
          ? "High"
          : "Moderate",
      summaryExplanation: entry.droughtStats
        ? `Automated drought score: last featured in v${entry.droughtStats.lastVersion} (${entry.droughtStats.daysSinceLastRun} days / ~${Math.round(entry.droughtStats.patchesSinceLastRun)} patches ago).`
        : baseEval.summaryExplanation,
    },
    lastUpdated: entry.lastUpdated,
    automationSource: entry.automationSource,
    droughtStats: entry.droughtStats,
  };
}

const VALID_ELEMENTS = new Set<GameCharacterType["element"]>([
  "Pyro",
  "Hydro",
  "Anemo",
  "Electro",
  "Dendro",
  "Cryo",
  "Geo",
]);
const VALID_WEAPONS = new Set<GameCharacterType["weaponType"]>([
  "Sword",
  "Claymore",
  "Polearm",
  "Bow",
  "Catalyst",
]);
const VALID_REGIONS = new Set<GameCharacterType["region"]>([
  "Mondstadt",
  "Liyue",
  "Inazuma",
  "Sumeru",
  "Fontaine",
  "Natlan",
  "Snezhnaya",
  "Other",
]);
const RELEASED_CATALOG_IDS = new Set(
  GENSHIN_DB_CHARACTERS.map((c) => normalizeCharacterSlug(c.id))
);

/**
 * Rejects HoYoLAB / news announcement cover posters (e.g. upload-os-bbs.hoyolab.com JPEGs)
 * so only proper character portraits/icons are used on character cards; otherwise cards
 * cleanly fall back to the character's ElementIcon.
 */
function sanitizeCharacterPortraitUrl(url?: string): string | undefined {
  if (!url) return undefined;
  const lower = url.toLowerCase();
  if (
    lower.includes("upload-os-bbs.hoyolab.com") ||
    lower.includes("hoyolab.com/upload") ||
    lower.includes("fastcdn.hoyoverse.com") ||
    lower.endsWith(".jpeg") ||
    lower.endsWith(".jpg")
  ) {
    return undefined;
  }
  return url;
}

/**
 * Extracts unreleased/upcoming characters from merged Banner Radar predictions and
 * `feed.upcomingCharacters` so they can be surfaced on the Characters page for pre-planning.
 */
export function buildUpcomingCharactersFromRadar(
  predictions: DroughtPrediction[],
  feedUpcoming: UpcomingRadarCharacter[] = [],
  activeCharSlugs: Set<string> = new Set(),
  seedPredictions: BannerPrediction[] = []
): GameCharacterType[] {
  const seedMetaBySlug = new Map<string, BannerPrediction>();
  for (const s of seedPredictions) {
    const slug = normalizeCharacterSlug(s.characterId || s.characterName);
    if (slug && !seedMetaBySlug.has(slug)) seedMetaBySlug.set(slug, s);
  }

  const bySlug = new Map<string, GameCharacterType>();

  const upsert = (raw: {
    id: string;
    name: string;
    title?: string;
    rarity: number;
    element: string;
    weaponType: string;
    region?: string;
    estimatedVersion?: string;
    estimatedPhase?: 1 | 2;
    isOfficial: boolean;
    probabilityPercentage: number;
    signatureWeapon?: string;
    roleHint?: string;
    portraitUrl?: string;
    radarSourceUrl?: string;
  }) => {
    const slug = normalizeCharacterSlug(raw.id || raw.name);
    if (!slug || activeCharSlugs.has(slug) || RELEASED_CATALOG_IDS.has(slug)) return;
    if (bySlug.has(slug)) return;

    const seedFallback = seedMetaBySlug.get(slug);
    const elRaw = raw.element || seedFallback?.element || "Anemo";
    const wpRaw = raw.weaponType || seedFallback?.weaponType || "Sword";
    const regRaw = raw.region || seedFallback?.region || "Other";
    const element = VALID_ELEMENTS.has(elRaw as GameCharacterType["element"])
      ? (elRaw as GameCharacterType["element"])
      : "Anemo";
    const weaponType = VALID_WEAPONS.has(wpRaw as GameCharacterType["weaponType"])
      ? (wpRaw as GameCharacterType["weaponType"])
      : "Sword";
    const region = VALID_REGIONS.has(regRaw as GameCharacterType["region"])
      ? (regRaw as GameCharacterType["region"])
      : "Other";

    bySlug.set(slug, {
      id: raw.id || slug,
      name: raw.name || seedFallback?.characterName || slug,
      title: raw.title || seedFallback?.title || `Upcoming v${raw.estimatedVersion ?? "TBD"} Character`,
      rarity: raw.rarity === 4 ? 4 : 5,
      element,
      weaponType,
      region,
      releaseVersion: raw.estimatedVersion,
      estimatedVersion: raw.estimatedVersion,
      estimatedPhase: raw.estimatedPhase,
      isUpcoming: true,
      upcomingSource: raw.isOfficial ? "official" : "leak",
      probabilityPercentage: Math.max(0, Math.min(100, Math.round(raw.probabilityPercentage))),
      signatureWeapon: raw.signatureWeapon || seedFallback?.signatureWeapon,
      roleHint: raw.roleHint || seedFallback?.roleHint,
      portraitUrl: sanitizeCharacterPortraitUrl(raw.portraitUrl || seedFallback?.portraitUrl),
      radarSourceUrl: raw.radarSourceUrl || seedFallback?.evidence?.[0]?.url,
    });
  };

  // 1. Debut predictions (already sorted with Official first, then version/phase/probability)
  for (const p of predictions) {
    if (p.isRerun) continue;
    upsert({
      id: p.characterId,
      name: p.characterName,
      title: p.title,
      rarity: p.rarity,
      element: p.element,
      weaponType: p.weaponType,
      region: p.region,
      estimatedVersion: p.estimatedVersion,
      estimatedPhase: p.estimatedPhase,
      isOfficial: p.evaluation.isOfficiallyConfirmed,
      probabilityPercentage: p.evaluation.probabilityPercentage,
      signatureWeapon: p.signatureWeapon,
      roleHint: p.roleHint,
      portraitUrl: p.portraitUrl,
      radarSourceUrl: p.evidence[0]?.url,
    });
  }

  // 2. Any additional unreleased entries published in feed.upcomingCharacters
  for (const u of feedUpcoming) {
    upsert({
      id: u.id,
      name: u.name,
      title: u.title,
      rarity: u.rarity,
      element: u.element,
      weaponType: u.weaponType,
      region: u.region,
      estimatedVersion: u.estimatedVersion ?? u.releaseVersion,
      estimatedPhase: u.estimatedPhase,
      isOfficial: u.upcomingSource === "official",
      probabilityPercentage: u.probabilityPercentage ?? (u.upcomingSource === "official" ? 100 : 70),
      signatureWeapon: u.signatureWeapon,
      roleHint: u.roleHint,
      portraitUrl: u.portraitUrl,
      radarSourceUrl: u.radarSourceUrl,
    });
  }

  return Array.from(bySlug.values());
}

/**
 * Merges the zero-AI automated feed, live client-side Rerun Drought Engine (Characters & Weapons),
 * and curated upcoming debuts. Always strips any character/weapon currently running in active banners,
 * and removes speculative excess banners on versions where Phase 1 and Phase 2 are both officially confirmed.
 */
export function mergeHybridRadarPredictions(options: {
  feed: AutomatedRadarFeed | null;
  historyBanners: WishEventBanner[];
  seedPredictions?: BannerPrediction[];
  seedWeaponPredictions?: WeaponDroughtPrediction[];
  now?: Date;
  serverRegion?: ServerRegion;
  feedOrigin?: HybridRadarResult["feedOrigin"];
  forceRecalculate?: boolean;
}): HybridRadarResult {
  const {
    feed,
    historyBanners,
    now = new Date(),
    serverRegion,
    feedOrigin,
    forceRecalculate = false,
  } = options;
  const seeds = options.seedPredictions ?? getBannerPredictions();
  const weaponSeeds = options.seedWeaponPredictions ?? getOfficialWeaponPredictions();

  const activeBanners = getActiveWishBanners(historyBanners, now, serverRegion);
  const activeCharSlugs = new Set<string>(
    (feed?.activeCharacters ?? []).map(normalizeCharacterSlug)
  );
  const activeWeaponSlugs = new Set<string>(
    (feed?.activeWeapons ?? []).map(normalizeCharacterSlug)
  );

  activeBanners.forEach((b) => {
    if (b.bannerCategory === "Character Event") {
      (b.featuredNames ?? []).forEach((n) => activeCharSlugs.add(normalizeCharacterSlug(n)));
      if (b.shortName) activeCharSlugs.add(normalizeCharacterSlug(b.shortName));
    } else if (b.bannerCategory === "Weapon Event") {
      (b.featuredNames ?? []).forEach((n) => activeWeaponSlugs.add(normalizeCharacterSlug(n)));
    } else if (b.bannerCategory === "Chronicled Wish") {
      (b.featuredNames ?? []).forEach((n) => {
        const slug = normalizeCharacterSlug(n);
        activeCharSlugs.add(slug);
        activeWeaponSlugs.add(slug);
      });
    } else {
      (b.featuredNames ?? []).forEach((n) => activeCharSlugs.add(normalizeCharacterSlug(n)));
      if (b.shortName) activeCharSlugs.add(normalizeCharacterSlug(b.shortName));
    }
  });

  const feedPreds = (feed?.predictions ?? []).map((p) => hydrateFeedPrediction(p, now));

  // Fast path: if daily feed is fresh (<24h), covers the active version, and already has full predictions,
  // avoid redundantly re-scoring all 100+ historical banners on the main thread (unless user clicked Refresh)
  const feedAgeMs = feed?.generatedAt ? now.getTime() - Date.parse(feed.generatedAt) : Infinity;
  const activeVersion = activeBanners[0]?.version;
  const feedCoversLatest =
    !forceRecalculate &&
    Boolean(feed) &&
    feedPreds.length >= 6 &&
    !Number.isNaN(feedAgeMs) &&
    feedAgeMs >= 0 &&
    feedAgeMs < FEED_FRESH_MS &&
    (!activeVersion || feed?.currentVersion === activeVersion);

  const liveDrought = feedCoversLatest
    ? []
    : computeDeterministicRerunRadar(historyBanners, now, 8);

  const seen = new Set<string>();
  const merged: DroughtPrediction[] = [];

  const pushUnique = (item: DroughtPrediction) => {
    const slug = normalizeCharacterSlug(item.characterId || item.characterName);
    if (!slug || activeCharSlugs.has(slug) || seen.has(slug)) return;
    seen.add(slug);
    merged.push(item);
  };

  // 1. Live scheduled official banners first (if paimon.moe already published next patch)
  liveDrought.filter((p) => p.automationSource === "paimon-moe-scheduled").forEach(pushUnique);

  // 1b. Officially confirmed Special Program announcements (always supersede non-official drought guesses)
  feedPreds.filter((p) => p.evaluation.isOfficiallyConfirmed).forEach(pushUnique);
  seeds
    .filter((s) => s.evaluation.isOfficiallyConfirmed)
    .forEach((s) =>
      pushUnique({
        ...s,
        automationSource: "seed",
      })
    );

  // 2. Automated GitHub Action feed (pre-resolved metadata + Reddit reliable citations + drought)
  feedPreds.forEach(pushUnique);

  // 3. Live client-side drought engine (fills in fresh overdue reruns if feed is stale or unavailable)
  liveDrought.filter((p) => p.automationSource !== "paimon-moe-scheduled").forEach(pushUnique);

  // 4. Upcoming new debuts / curated community entries (non-overlapping)
  seeds.forEach((s) =>
    pushUnique({
      ...s,
      automationSource: "seed",
    })
  );

  // If a version already has officially confirmed banners for BOTH Phase 1 and Phase 2,
  // remove any unconfirmed/speculative excess banners targeting that same version.
  const officialPhasesByVersion = new Map<string, Set<number>>();
  for (const item of merged) {
    if (item.evaluation.isOfficiallyConfirmed) {
      const phases = officialPhasesByVersion.get(item.estimatedVersion) ?? new Set<number>();
      phases.add(item.estimatedPhase);
      officialPhasesByVersion.set(item.estimatedVersion, phases);
    }
  }
  const finalized = merged.filter((item) => {
    const phases = officialPhasesByVersion.get(item.estimatedVersion);
    if (phases && phases.has(1) && phases.has(2)) {
      return item.evaluation.isOfficiallyConfirmed;
    }
    return true;
  });

  finalized.sort((a, b) => {
    if (a.evaluation.isOfficiallyConfirmed !== b.evaluation.isOfficiallyConfirmed) {
      return a.evaluation.isOfficiallyConfirmed ? -1 : 1;
    }
    const verCmp = a.estimatedVersion.localeCompare(b.estimatedVersion, undefined, { numeric: true });
    if (verCmp !== 0) return verCmp;
    if (a.estimatedPhase !== b.estimatedPhase) return a.estimatedPhase - b.estimatedPhase;
    return b.evaluation.probabilityPercentage - a.evaluation.probabilityPercentage;
  });

  // --- Weapon predictions (Official seeds + Feed + Live Weapon Drought Engine) ---
  const feedWeapons = feed?.weaponPredictions ?? [];
  const baseWeapons =
    feedWeapons.length > 0 && !forceRecalculate
      ? feedWeapons
      : computeDeterministicWeaponRerunRadar(historyBanners, now, 10, serverRegion);

  const weaponDroughtStatsBySlug = new Map<string, WeaponDroughtPrediction["droughtStats"]>();
  baseWeapons.forEach((w) => {
    const slug = normalizeCharacterSlug(w.weaponId || w.weaponName);
    if (slug && w.droughtStats && w.droughtStats.runCount > 0 && !weaponDroughtStatsBySlug.has(slug)) {
      weaponDroughtStatsBySlug.set(slug, w.droughtStats);
    }
  });

  const seenWeapons = new Set<string>();
  const rawWeaponPredictions: WeaponDroughtPrediction[] = [];
  const pushUniqueWeapon = (item: WeaponDroughtPrediction) => {
    const slug = normalizeCharacterSlug(item.weaponId || item.weaponName);
    if (!slug || activeWeaponSlugs.has(slug) || seenWeapons.has(slug)) return;
    seenWeapons.add(slug);
    const liveStats = weaponDroughtStatsBySlug.get(slug);
    const enriched =
      liveStats && item.droughtStats.runCount > 0
        ? { ...item, droughtStats: liveStats }
        : item;
    rawWeaponPredictions.push(enriched);
  };

  // Priority 1: Officially confirmed weapons (from feed first, then official seeds)
  baseWeapons.filter((w) => w.isOfficial || w.tier === "official").forEach(pushUniqueWeapon);
  weaponSeeds.filter((w) => w.isOfficial || w.tier === "official").forEach(pushUniqueWeapon);
  // Priority 2: Non-official weapon drought predictions
  baseWeapons.filter((w) => !(w.isOfficial || w.tier === "official")).forEach(pushUniqueWeapon);
  weaponSeeds.filter((w) => !(w.isOfficial || w.tier === "official")).forEach(pushUniqueWeapon);

  // Apply the same excess-banner cleanup for weapon predictions when both Phase 1 & 2 are official
  const officialWeaponPhasesByVersion = new Map<string, Set<number>>();
  for (const w of rawWeaponPredictions) {
    if (w.isOfficial || w.tier === "official") {
      const phases = officialWeaponPhasesByVersion.get(w.estimatedVersion) ?? new Set<number>();
      phases.add(w.estimatedPhase);
      officialWeaponPhasesByVersion.set(w.estimatedVersion, phases);
    }
  }
  const weaponPredictions = rawWeaponPredictions.filter((w) => {
    const phases = officialWeaponPhasesByVersion.get(w.estimatedVersion);
    if (phases && phases.has(1) && phases.has(2)) {
      return Boolean(w.isOfficial || w.tier === "official");
    }
    return true;
  });

  weaponPredictions.sort((a, b) => {
    const aOff = Boolean(a.isOfficial || a.tier === "official");
    const bOff = Boolean(b.isOfficial || b.tier === "official");
    if (aOff !== bOff) return aOff ? -1 : 1;
    const verCmp = a.estimatedVersion.localeCompare(b.estimatedVersion, undefined, { numeric: true });
    if (verCmp !== 0) return verCmp;
    if (a.estimatedPhase !== b.estimatedPhase) return a.estimatedPhase - b.estimatedPhase;
    return b.probabilityPercentage - a.probabilityPercentage;
  });

  const hasFeed = feedPreds.length > 0;
  const hasDrought = liveDrought.length > 0 || historyBanners.length > 0;
  const mode: HybridRadarResult["mode"] =
    hasFeed && hasDrought
      ? "hybrid"
      : liveDrought.length > 0
        ? "drought-only"
        : hasFeed
          ? "feed-only"
          : "seed-fallback";

  const upcomingCharacters = buildUpcomingCharactersFromRadar(
    finalized,
    feed?.upcomingCharacters ?? [],
    activeCharSlugs,
    seeds
  );

  return {
    predictions: finalized,
    weaponPredictions,
    upcomingCharacters,
    generatedAt: feed?.generatedAt,
    feedOrigin,
    mode,
    sourcesChecked: feed?.sourcesChecked ?? [],
  };
}

export class BannerRadarRepository {
  private cachedFeed: AutomatedRadarFeed | null = null;
  private cachedOrigin: HybridRadarResult["feedOrigin"] = undefined;
  private cachedFeedAtMs = 0;
  private inflightFeed: Promise<FeedFetchOutcome> | null = null;
  private cachedSnapshot: SharedRadarSnapshot | null = null;
  private inflightSnapshot: Promise<SharedRadarSnapshot> | null = null;

  getCachedSnapshot(): SharedRadarSnapshot | null {
    return this.cachedSnapshot;
  }

  async getAutomatedFeed(forceRefresh = false): Promise<FeedFetchOutcome> {
    if (
      !forceRefresh &&
      this.cachedFeed &&
      Date.now() - this.cachedFeedAtMs < RADAR_STALE_TIME_MS
    ) {
      return { feed: this.cachedFeed, origin: this.cachedOrigin ?? "cache" };
    }
    if (!forceRefresh && this.inflightFeed) return this.inflightFeed;

    this.inflightFeed = this.fetchFeed(forceRefresh).finally(() => {
      this.inflightFeed = null;
    });
    return this.inflightFeed;
  }

  /**
   * Shared cached loader for both Banner Radar and Pull Planner.
   * Uses a single unified `banner-radar.json` fetch when raw character/weapon banners are bundled,
   * eliminating duplicate network calls.
   */
  async getSharedSnapshot(
    forceRefresh = false,
    serverRegion?: ServerRegion
  ): Promise<SharedRadarSnapshot> {
    if (
      !forceRefresh &&
      this.cachedSnapshot &&
      Date.now() - this.cachedSnapshot.fetchedAtMs < RADAR_STALE_TIME_MS
    ) {
      return this.cachedSnapshot;
    }
    if (!forceRefresh && this.inflightSnapshot) return this.inflightSnapshot;

    this.inflightSnapshot = (async () => {
      const { feed, origin } = await this.getAutomatedFeed(forceRefresh);

      // 1-fetch efficiency: if unified banner-radar.json already includes character & weapon banners,
      // hydrate directly without making a second request to paimon.moe
      let historyBanners: WishEventBanner[] = [];
      let historySource: WishHistoryFetchResult["source"] = "empty";

      if (feed && (feed.characterBanners?.length || feed.weaponBanners?.length)) {
        historyBanners = mapFeedBannersToWishEventBanners(feed);
        historySource = "radar-feed";
      } else {
        const hist = await wishEventHistoryRepo.getBanners(forceRefresh);
        historyBanners = hist.banners;
        historySource = hist.source;
      }

      if (feed?.upcomingCharacterMaterials) {
        liveCharacterMaterialsRepo.hydrateFeedMaterials(feed.upcomingCharacterMaterials);
      }

      const radar = mergeHybridRadarPredictions({
        feed,
        historyBanners,
        serverRegion,
        feedOrigin: origin === "none" ? undefined : origin,
        forceRecalculate: forceRefresh,
      });

      // Automatically sync leaked/upcoming character materials alongside the banner radar check
      const upcomingToSync = radar.upcomingCharacters.map((c) => ({
        id: c.id,
        name: c.name,
      }));
      if (upcomingToSync.length > 0) {
        liveCharacterMaterialsRepo
          .syncMaterialsForCharacters(upcomingToSync, forceRefresh)
          .catch(() => {});
      }

      const snapshot: SharedRadarSnapshot = {
        radar,
        historyBanners,
        historySource,
        fetchedAtMs: Date.now(),
      };
      this.cachedSnapshot = snapshot;
      return snapshot;
    })().finally(() => {
      this.inflightSnapshot = null;
    });

    return this.inflightSnapshot;
  }

  private async fetchFeed(forceRefresh: boolean): Promise<FeedFetchOutcome> {
    if (!forceRefresh) {
      try {
        const raw = localStorage.getItem(FEED_STORAGE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            cachedAt?: number;
            origin?: "remote" | "local";
            feed?: AutomatedRadarFeed;
          };
          if (
            parsed.feed &&
            parsed.cachedAt &&
            Date.now() - parsed.cachedAt < FEED_STORAGE_TTL_MS
          ) {
            this.cachedFeed = parsed.feed;
            this.cachedOrigin = "cache";
            this.cachedFeedAtMs = Date.now();
            return { feed: parsed.feed, origin: "cache" };
          }
        }
      } catch {
        // ignore storage errors
      }
    }

    const outcome = await fetchBannerRadarFeedWithFallback(fetch, { forceRefresh });
    if (outcome.feed) {
      this.cachedFeed = outcome.feed;
      this.cachedOrigin = outcome.origin === "none" ? undefined : outcome.origin;
      this.cachedFeedAtMs = Date.now();
      try {
        localStorage.setItem(
          FEED_STORAGE_KEY,
          JSON.stringify({
            cachedAt: Date.now(),
            origin: outcome.origin,
            feed: outcome.feed,
          })
        );
      } catch {
        // ignore quota errors
      }
      return outcome;
    }

    return { feed: this.cachedFeed, origin: this.cachedOrigin ?? "none" };
  }
}

export const bannerRadarRepo = new BannerRadarRepository();

const INITIAL_SEED_PREDICTIONS: DroughtPrediction[] = getBannerPredictions().map((p) => ({
  ...p,
  automationSource: "seed",
}));

const INITIAL_SEED_RADAR: HybridRadarResult = {
  predictions: INITIAL_SEED_PREDICTIONS,
  weaponPredictions: getOfficialWeaponPredictions(),
  upcomingCharacters: buildUpcomingCharactersFromRadar(
    INITIAL_SEED_PREDICTIONS,
    [],
    new Set(),
    INITIAL_SEED_PREDICTIONS
  ),
  mode: "seed-fallback",
  sourcesChecked: [],
};

const RADAR_QUERY_KEY = ["banner-radar-unified"] as const;

/**
 * TanStack Query backed Banner Radar hook (`staleTime: 1 hour`) shared across Banner Radar and Pull Planner.
 * Fetches remote `raw.githubusercontent.com/.../public/data/banner-radar.json` with automatic local fallback.
 */
export function useHybridBannerRadar(serverRegion?: ServerRegion) {
  const queryClient = useQueryClient();
  const cached = bannerRadarRepo.getCachedSnapshot();
  const [lastRefreshedAt, setLastRefreshedAt] = React.useState<string | null>(null);
  const [refreshError, setRefreshError] = React.useState<string | null>(null);
  const [isManualRefreshing, setIsManualRefreshing] = React.useState(false);

  const { data, isFetching } = useQuery<SharedRadarSnapshot>({
    queryKey: RADAR_QUERY_KEY,
    queryFn: () => bannerRadarRepo.getSharedSnapshot(false, serverRegion),
    staleTime: RADAR_STALE_TIME_MS,
    initialData: cached ?? undefined,
  });

  const snapshot: SharedRadarSnapshot = data ?? {
    radar: INITIAL_SEED_RADAR,
    historyBanners: [],
    historySource: "empty",
    fetchedAtMs: 0,
  };

  const refresh = React.useCallback(
    async (forceRefresh = true) => {
      setIsManualRefreshing(true);
      setRefreshError(null);
      try {
        const [next, catalogRes] = await Promise.all([
          bannerRadarRepo.getSharedSnapshot(forceRefresh, serverRegion),
          forceRefresh
            ? characterCatalogRepo.getCharacters(true).catch(() => null)
            : Promise.resolve(null),
        ]);
        queryClient.setQueryData(RADAR_QUERY_KEY, next);
        if (catalogRes) {
          queryClient.setQueryData(CHARACTER_CATALOG_QUERY_KEY, catalogRes);
        }
        if (forceRefresh) {
          setLastRefreshedAt(
            new Date().toLocaleTimeString([], {
              hour: "2-digit",
              minute: "2-digit",
              second: "2-digit",
            })
          );
        }
      } catch (err) {
        setRefreshError(err instanceof Error ? err.message : "Failed to refresh banner radar.");
      } finally {
        setIsManualRefreshing(false);
      }
    },
    [queryClient, serverRegion]
  );

  return {
    radar: snapshot.radar,
    predictions: snapshot.radar.predictions,
    weaponPredictions: snapshot.radar.weaponPredictions,
    upcomingCharacters: snapshot.radar.upcomingCharacters,
    historyBanners: snapshot.historyBanners,
    historySource: snapshot.historySource,
    isRefreshing: isFetching || isManualRefreshing,
    lastRefreshedAt,
    refreshError,
    refresh,
  };
}
