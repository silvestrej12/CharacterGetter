import * as React from "react";
import {
  CharacterMaterialMap,
  MaterialCostEntry,
  ResourceCategory,
  ResourceDefinition,
  getCharacterMaterialMap,
  normalizeResourceId,
  registerDynamicResources,
} from "../data/resources";

const YATTA_AVATAR_LIST_URL = "https://gi.yatta.moe/api/v2/en/avatar";
const YATTA_MATERIAL_LIST_URL = "https://gi.yatta.moe/api/v2/en/material";
const YATTA_ICON_BASE = "https://gi.yatta.moe/assets/UI/";
const CACHE_KEY = "cg_yatta_char_materials_v1";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface YattaAvatarSummary {
  id: number | string;
  name: string;
  rank?: number;
  beta?: boolean;
}

interface YattaMaterialItem {
  id: number;
  name: string;
  type?: string;
  icon?: string;
  rank?: number;
}

interface YattaAvatarDetail {
  id: number;
  name: string;
  beta?: boolean;
  upgrade?: {
    promote?: Array<{
      promoteLevel?: number;
      costItems?: Record<string, number>;
      coinCost?: number;
    }>;
  };
  talent?: Record<
    string,
    {
      promote?: Record<
        string,
        {
          costItems?: Record<string, number>;
          coinCost?: number;
        }
      >;
    }
  >;
}

function normalizeSlug(val: string): string {
  return val
    .toLowerCase()
    .replace(/\([^)]*\)/g, "")
    .replace(/[^a-z0-9]/g, "");
}

function mapYattaCategory(type?: string, rank?: number): ResourceCategory {
  const t = (type ?? "").toLowerCase();
  if (t.includes("localspecialty")) return "local_specialty";
  if (t.includes("talentmaterial")) {
    return (rank ?? 0) >= 5 ? "talent_boss" : "talent_book";
  }
  if (t.includes("levelupmaterial")) {
    return (rank ?? 0) >= 5 ? "talent_boss" : "boss_material";
  }
  if (t.includes("ascensionmaterial") || t.includes("jewel")) return "ascension_gem";
  if (t.includes("crown")) return "crown";
  return "common_material";
}

function colorForRank(rank?: number): string {
  if ((rank ?? 0) >= 5) return "amber";
  if (rank === 4) return "purple";
  if (rank === 3) return "blue";
  if (rank === 2) return "emerald";
  return "slate";
}

function loadCachedMaps(): Record<string, { cachedAt: number; map: CharacterMaterialMap; defs: ResourceDefinition[] }> {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return {};
    return JSON.parse(raw) as Record<
      string,
      { cachedAt: number; map: CharacterMaterialMap; defs: ResourceDefinition[] }
    >;
  } catch {
    return {};
  }
}

function saveCachedMap(
  key: string,
  map: CharacterMaterialMap,
  defs: ResourceDefinition[]
): void {
  try {
    const all = loadCachedMaps();
    all[key] = { cachedAt: Date.now(), map, defs };
    localStorage.setItem(CACHE_KEY, JSON.stringify(all));
  } catch {
    // ignore storage quota errors
  }
}

export interface FeedUpcomingCharacterMaterialPayload {
  map: CharacterMaterialMap;
  resources: ResourceDefinition[];
}

export class LiveCharacterMaterialsRepository {
  private memoryCache = new Map<string, CharacterMaterialMap | null>();
  private inflight = new Map<string, Promise<CharacterMaterialMap | null>>();
  private avatarListPromise: Promise<YattaAvatarSummary[]> | null = null;
  private materialMapPromise: Promise<Record<string, YattaMaterialItem>> | null = null;

  /**
   * Hydrates pre-synced upcoming/leaked character material maps bundled in `banner-radar.json`
   * by the automated Banner Radar workflow (`scripts/sync_banner_radar.py`).
   */
  hydrateFeedMaterials(
    feedMaterials?: Record<string, FeedUpcomingCharacterMaterialPayload>
  ): void {
    if (!feedMaterials) return;
    for (const [rawKey, payload] of Object.entries(feedMaterials)) {
      if (!payload?.map) continue;
      const key = rawKey.trim().toLowerCase();
      if (Array.isArray(payload.resources) && payload.resources.length > 0) {
        registerDynamicResources(payload.resources);
      }
      this.memoryCache.set(key, payload.map);
      saveCachedMap(key, payload.map, payload.resources ?? []);
    }
  }

  /**
   * Automatically checks & syncs materials for all upcoming/leaked characters in parallel
   * whenever Banner Radar refreshes.
   */
  async syncMaterialsForCharacters(
    characters: Array<{ id: string; name?: string }>,
    forceRefresh = false
  ): Promise<void> {
    if (!characters || characters.length === 0) return;
    if (forceRefresh) {
      this.avatarListPromise = null;
      this.materialMapPromise = null;
    }
    await Promise.allSettled(
      characters.map((c) => this.getMaterialsForCharacter(c.id, c.name, forceRefresh))
    );
  }

  private async getAvatarList(): Promise<YattaAvatarSummary[]> {
    if (!this.avatarListPromise) {
      this.avatarListPromise = fetch(YATTA_AVATAR_LIST_URL)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => Object.values((json?.data?.items ?? {}) as Record<string, YattaAvatarSummary>))
        .catch(() => []);
    }
    return this.avatarListPromise;
  }

  private async getMaterialIndex(): Promise<Record<string, YattaMaterialItem>> {
    if (!this.materialMapPromise) {
      this.materialMapPromise = fetch(YATTA_MATERIAL_LIST_URL)
        .then((res) => (res.ok ? res.json() : null))
        .then((json) => (json?.data?.items ?? {}) as Record<string, YattaMaterialItem>)
        .catch(() => ({}));
    }
    return this.materialMapPromise;
  }

  async getMaterialsForCharacter(
    characterId: string,
    characterName?: string,
    forceRefresh = false
  ): Promise<CharacterMaterialMap | null> {
    const local = getCharacterMaterialMap(characterId);
    if (local) return local;

    const cacheKey = characterId.trim().toLowerCase();
    if (!forceRefresh && this.memoryCache.has(cacheKey)) {
      return this.memoryCache.get(cacheKey) ?? null;
    }

    if (!forceRefresh) {
      const cachedDisk = loadCachedMaps()[cacheKey];
      if (cachedDisk && Date.now() - cachedDisk.cachedAt < CACHE_TTL_MS) {
        registerDynamicResources(cachedDisk.defs);
        this.memoryCache.set(cacheKey, cachedDisk.map);
        return cachedDisk.map;
      }
    }

    if (!forceRefresh && this.inflight.has(cacheKey)) {
      return this.inflight.get(cacheKey)!;
    }

    const promise = this.fetchFromProjectAmber(cacheKey, characterName)
      .then((res) => {
        this.memoryCache.set(cacheKey, res);
        return res;
      })
      .finally(() => {
        this.inflight.delete(cacheKey);
      });

    this.inflight.set(cacheKey, promise);
    return promise;
  }

  private async fetchFromProjectAmber(
    characterId: string,
    characterName?: string
  ): Promise<CharacterMaterialMap | null> {
    const targetSlugs = new Set<string>([normalizeSlug(characterId)]);
    if (characterName) targetSlugs.add(normalizeSlug(characterName));

    const avatars = await this.getAvatarList();
    const matched = avatars.find((a) => targetSlugs.has(normalizeSlug(a.name ?? "")));
    if (!matched) return null;

    const [detailRes, matIndex] = await Promise.all([
      fetch(`${YATTA_AVATAR_LIST_URL}/${matched.id}`)
        .then((r) => (r.ok ? r.json() : null))
        .catch(() => null),
      this.getMaterialIndex(),
    ]);

    const detail = detailRes?.data as YattaAvatarDetail | undefined;
    if (!detail) return null;

    const discoveredDefs = new Map<string, ResourceDefinition>();
    const talentBookIds = new Set<string>();
    let normalBossMaterialId: string | undefined;
    let weeklyBossMaterialId: string | undefined;
    let localSpecialtyId: string | undefined;

    const resolveEntry = (rawItemId: string, count: number): MaterialCostEntry => {
      const mat = matIndex[rawItemId];
      const name = mat?.name ?? `Item #${rawItemId}`;
      const resourceId = normalizeResourceId(name);
      const category = mapYattaCategory(mat?.type, mat?.rank);

      if (category === "talent_book") talentBookIds.add(resourceId);
      if (category === "boss_material") normalBossMaterialId = resourceId;
      if (category === "talent_boss") weeklyBossMaterialId = resourceId;
      if (category === "local_specialty") localSpecialtyId = resourceId;

      if (!discoveredDefs.has(resourceId)) {
        discoveredDefs.set(resourceId, {
          id: resourceId,
          itemIdNum: mat?.id ?? Number(rawItemId),
          name,
          category,
          rarity: mat?.rank ?? 3,
          description: `Character progression material sourced from Project Amber (${detail.name}).`,
          iconUrl: mat?.icon ? `${YATTA_ICON_BASE}${mat.icon}.png` : undefined,
          icon: category === "talent_book" ? "BookOpen" : "Sparkles",
          color: colorForRank(mat?.rank),
          source: "Project Amber (gi.yatta.moe)",
        });
      }

      return { resourceId, name, count };
    };

    const ascensionCosts: Record<string, MaterialCostEntry[]> = {};
    for (const p of detail.upgrade?.promote ?? []) {
      const lvl = p.promoteLevel ?? 0;
      if (lvl < 1 || lvl > 6) continue;
      const entries: MaterialCostEntry[] = [];
      if (p.coinCost && p.coinCost > 0) {
        entries.push({ resourceId: "mora", name: "Mora", count: p.coinCost });
      }
      for (const [itemId, count] of Object.entries(p.costItems ?? {})) {
        if (count > 0) entries.push(resolveEntry(itemId, count));
      }
      ascensionCosts[`ascend${lvl}`] = entries;
    }

    const talentCosts: Record<string, MaterialCostEntry[]> = {};
    const firstTalent = detail.talent?.["0"] ?? Object.values(detail.talent ?? {})[0];
    for (const [lvlKey, p] of Object.entries(firstTalent?.promote ?? {})) {
      const lvl = Number(lvlKey);
      if (!Number.isFinite(lvl) || lvl < 2 || lvl > 10) continue;
      const entries: MaterialCostEntry[] = [];
      if (p.coinCost && p.coinCost > 0) {
        entries.push({ resourceId: "mora", name: "Mora", count: p.coinCost });
      }
      for (const [itemId, count] of Object.entries(p.costItems ?? {})) {
        if (count > 0) entries.push(resolveEntry(itemId, count));
      }
      talentCosts[`lvl${lvl}`] = entries;
    }

    const defs = Array.from(discoveredDefs.values());
    registerDynamicResources(defs);

    const map: CharacterMaterialMap = {
      characterId,
      characterName: characterName ?? detail.name,
      ascensionCosts,
      talentCosts,
      talentBookIds: Array.from(talentBookIds),
      normalBossMaterialId,
      weeklyBossMaterialId,
      localSpecialtyId,
      dataSource: detail.beta ? "beta-datamine" : "project-amber",
      dataSourceLabel: detail.beta
        ? "Project Amber Beta Datamine (gi.yatta.moe · Subject to Change)"
        : "Project Amber Live DB (gi.yatta.moe)",
    };

    saveCachedMap(characterId, map, defs);
    return map;
  }
}

export const liveCharacterMaterialsRepo = new LiveCharacterMaterialsRepository();

/**
 * Resolves a character's material map from:
 * 1) Local shared catalog + verified v7.3 beta datamine maps (`CHARACTER_MATERIAL_MAPS`)
 * 2) Live Project Amber (`gi.yatta.moe`) CN/EN datamine database for newer/beta characters
 */
export function useCharacterMaterialMap(characterId?: string, characterName?: string) {
  const localMap = React.useMemo(
    () => (characterId ? getCharacterMaterialMap(characterId) : undefined),
    [characterId]
  );

  const [liveMap, setLiveMap] = React.useState<CharacterMaterialMap | null>(null);
  const [isLoading, setIsLoading] = React.useState(false);

  React.useEffect(() => {
    setLiveMap(null);
    if (!characterId || localMap) {
      setIsLoading(false);
      return;
    }
    let cancelled = false;
    setIsLoading(true);
    liveCharacterMaterialsRepo
      .getMaterialsForCharacter(characterId, characterName)
      .then((res) => {
        if (!cancelled) setLiveMap(res);
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [characterId, characterName, localMap]);

  return {
    matMap: localMap ?? liveMap ?? undefined,
    isLoading,
  };
}
