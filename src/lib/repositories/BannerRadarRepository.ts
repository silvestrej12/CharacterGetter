import * as React from "react";
import { getBannerPredictions, BannerPrediction } from "../data/banner-radar-data";
import {
  evaluateBannerProbability,
  RadarEvidenceItem,
} from "../radar/probability-engine";
import {
  computeDeterministicRerunRadar,
  DroughtPrediction,
  normalizeCharacterSlug,
} from "../radar/rerun-drought-engine";
import {
  WishEventBanner,
  WishHistoryFetchResult,
  wishEventHistoryRepo,
  getActiveWishBanners,
} from "./WishEventHistoryRepository";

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
  rarity: number;
  element: string;
  weaponType: string;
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

export interface AutomatedRadarFeed {
  generatedAt: string;
  currentVersion: string;
  activeCharacters: string[];
  sourcesChecked: Array<{ name: string; status: string }>;
  predictions: FeedPredictionEntry[];
}

export interface HybridRadarResult {
  predictions: DroughtPrediction[];
  generatedAt?: string;
  mode: "hybrid" | "drought-only" | "feed-only" | "seed-fallback";
  sourcesChecked: Array<{ name: string; status: string }>;
}

export interface SharedRadarSnapshot {
  radar: HybridRadarResult;
  historyBanners: WishEventBanner[];
  historySource: WishHistoryFetchResult["source"];
}

const RADAR_FEED_URL = "/data/banner-radar.json";
const FEED_FRESH_MS = 24 * 60 * 60 * 1000;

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
    rarity: entry.rarity,
    element: entry.element,
    weaponType: entry.weaponType,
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

/**
 * Merges the zero-AI automated feed, live client-side Rerun Drought Engine, and curated upcoming debuts.
 * Skips redundant full drought recalculation when the daily feed is already fresh (<24h) and up to date.
 * Always strips any character currently running in active Wish Banners.
 */
export function mergeHybridRadarPredictions(options: {
  feed: AutomatedRadarFeed | null;
  historyBanners: WishEventBanner[];
  seedPredictions?: BannerPrediction[];
  now?: Date;
}): HybridRadarResult {
  const { feed, historyBanners, now = new Date() } = options;
  const seeds = options.seedPredictions ?? getBannerPredictions();

  const activeBanners = getActiveWishBanners(historyBanners, now);
  const activeSlugs = new Set<string>(
    (feed?.activeCharacters ?? []).map(normalizeCharacterSlug)
  );
  activeBanners.forEach((b) => {
    (b.featuredNames ?? []).forEach((n) => activeSlugs.add(normalizeCharacterSlug(n)));
    if (b.shortName) activeSlugs.add(normalizeCharacterSlug(b.shortName));
  });

  const feedPreds = (feed?.predictions ?? []).map((p) => hydrateFeedPrediction(p, now));

  // Fast path: if daily feed is fresh (<24h), covers the active version, and already has full predictions,
  // avoid redundantly re-scoring all 100+ historical banners on the main thread
  const feedAgeMs = feed?.generatedAt ? now.getTime() - Date.parse(feed.generatedAt) : Infinity;
  const activeVersion = activeBanners[0]?.version;
  const feedCoversLatest =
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
    if (!slug || activeSlugs.has(slug) || seen.has(slug)) return;
    seen.add(slug);
    merged.push(item);
  };

  // 1. Live scheduled official banners first (if paimon.moe already published next patch)
  liveDrought.filter((p) => p.automationSource === "paimon-moe-scheduled").forEach(pushUnique);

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

  merged.sort((a, b) => {
    if (a.evaluation.isOfficiallyConfirmed !== b.evaluation.isOfficiallyConfirmed) {
      return a.evaluation.isOfficiallyConfirmed ? -1 : 1;
    }
    const verCmp = a.estimatedVersion.localeCompare(b.estimatedVersion, undefined, { numeric: true });
    if (verCmp !== 0) return verCmp;
    if (a.estimatedPhase !== b.estimatedPhase) return a.estimatedPhase - b.estimatedPhase;
    return b.evaluation.probabilityPercentage - a.evaluation.probabilityPercentage;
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

  return {
    predictions: merged,
    generatedAt: feed?.generatedAt,
    mode,
    sourcesChecked: feed?.sourcesChecked ?? [],
  };
}

export class BannerRadarRepository {
  private cachedFeed: AutomatedRadarFeed | null = null;
  private inflightFeed: Promise<AutomatedRadarFeed | null> | null = null;
  private cachedSnapshot: SharedRadarSnapshot | null = null;
  private inflightSnapshot: Promise<SharedRadarSnapshot> | null = null;

  getCachedSnapshot(): SharedRadarSnapshot | null {
    return this.cachedSnapshot;
  }

  async getAutomatedFeed(forceRefresh = false): Promise<AutomatedRadarFeed | null> {
    if (!forceRefresh && this.cachedFeed) return this.cachedFeed;
    if (!forceRefresh && this.inflightFeed) return this.inflightFeed;

    this.inflightFeed = this.fetchFeed(forceRefresh).finally(() => {
      this.inflightFeed = null;
    });
    return this.inflightFeed;
  }

  /**
   * Shared cached loader for both Banner Radar and Pull Planner so navigating between
   * tabs/pages never double-fetches or recomputes the merged hybrid radar.
   */
  async getSharedSnapshot(forceRefresh = false): Promise<SharedRadarSnapshot> {
    if (!forceRefresh && this.cachedSnapshot) return this.cachedSnapshot;
    if (!forceRefresh && this.inflightSnapshot) return this.inflightSnapshot;

    this.inflightSnapshot = (async () => {
      const [feed, hist] = await Promise.all([
        this.getAutomatedFeed(forceRefresh),
        wishEventHistoryRepo.getBanners(forceRefresh),
      ]);
      const radar = mergeHybridRadarPredictions({
        feed,
        historyBanners: hist.banners,
      });
      const snapshot: SharedRadarSnapshot = {
        radar,
        historyBanners: hist.banners,
        historySource: hist.source,
      };
      this.cachedSnapshot = snapshot;
      return snapshot;
    })().finally(() => {
      this.inflightSnapshot = null;
    });

    return this.inflightSnapshot;
  }

  private async fetchFeed(forceRefresh: boolean): Promise<AutomatedRadarFeed | null> {
    try {
      const url = forceRefresh ? `${RADAR_FEED_URL}?t=${Date.now()}` : RADAR_FEED_URL;
      const res = await fetch(url, { cache: forceRefresh ? "no-store" : "default" });
      if (!res.ok) return this.cachedFeed;
      const json = (await res.json()) as AutomatedRadarFeed;
      this.cachedFeed = json;
      return json;
    } catch {
      return this.cachedFeed;
    }
  }
}

export const bannerRadarRepo = new BannerRadarRepository();

const INITIAL_SEED_RADAR: HybridRadarResult = {
  predictions: getBannerPredictions().map((p) => ({ ...p, automationSource: "seed" })),
  mode: "seed-fallback",
  sourcesChecked: [],
};

/**
 * Shared React hook backed by `bannerRadarRepo.getSharedSnapshot()` — keeps Banner Radar
 * and Pull Planner synchronized with zero duplicate network fetches.
 */
export function useHybridBannerRadar() {
  const cached = bannerRadarRepo.getCachedSnapshot();
  const [snapshot, setSnapshot] = React.useState<SharedRadarSnapshot>(
    cached ?? {
      radar: INITIAL_SEED_RADAR,
      historyBanners: [],
      historySource: "empty",
    }
  );
  const [isRefreshing, setIsRefreshing] = React.useState(false);

  const refresh = React.useCallback(async (forceRefresh = false) => {
    setIsRefreshing(true);
    try {
      const next = await bannerRadarRepo.getSharedSnapshot(forceRefresh);
      setSnapshot(next);
    } finally {
      setIsRefreshing(false);
    }
  }, []);

  React.useEffect(() => {
    let cancelled = false;
    bannerRadarRepo
      .getSharedSnapshot(false)
      .then((next) => {
        if (!cancelled) setSnapshot(next);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, []);

  return {
    radar: snapshot.radar,
    predictions: snapshot.radar.predictions,
    historyBanners: snapshot.historyBanners,
    historySource: snapshot.historySource,
    isRefreshing,
    refresh,
  };
}
