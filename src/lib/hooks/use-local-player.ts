import * as React from "react";
import Dexie from "dexie";
import { useLiveQuery } from "dexie-react-hooks";
import { localDb, LocalWishHistoryRecord, MultiTargetPlannerSettings } from "@/lib/db/indexed-db";
import { localPlayerRepo, DEFAULT_PROFILE_ID } from "@/lib/repositories/LocalPlayerRepository";
import { WISH_PLANNER_META_KEY, WishPlannerMeta } from "@/lib/repositories/WishPlannerRepository";
import {
  characterTargetRepo,
  DEFAULT_MULTI_TARGET_SETTINGS,
  MULTI_TARGET_SETTINGS_KEY,
  sortCharacterTargets,
} from "@/lib/repositories/CharacterTargetRepository";

/**
 * Initializes Dexie on mount (once) and returns reactive player profile.
 */
export function usePlayerProfile(profileId: string = DEFAULT_PROFILE_ID) {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const profile = useLiveQuery(
    () => (localDb ? localDb.profiles.get(profileId) : undefined),
    [profileId]
  );

  return {
    profile,
    isLoading: profile === undefined,
    saveProfile: localPlayerRepo.saveProfile.bind(localPlayerRepo),
  };
}

/**
 * Reactive resource inventory from Dexie.
 */
export function usePlayerResources() {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const resources = useLiveQuery(
    () => (localDb ? localDb.resources.toArray() : []),
    []
  );

  return {
    resources: resources ?? [],
    isLoading: resources === undefined,
    upsertResource: localPlayerRepo.upsertResource.bind(localPlayerRepo),
    deleteResource: localPlayerRepo.deleteResource.bind(localPlayerRepo),
  };
}

/**
 * Reactive banner pity tracking from Dexie.
 */
export function useBannerTracking() {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const banners = useLiveQuery(
    () => (localDb ? localDb.bannerTracking.toArray() : []),
    []
  );

  return {
    banners: banners ?? [],
    isLoading: banners === undefined,
    saveBannerTracking: localPlayerRepo.saveBannerTracking.bind(localPlayerRepo),
  };
}

/**
 * Reactive wish planner target metadata (selected target character, desired constellation, notes).
 */
export function useWishPlannerMeta() {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const setting = useLiveQuery(
    () => (localDb ? localDb.settings.get(WISH_PLANNER_META_KEY) : undefined),
    []
  );

  const meta = (setting?.value as WishPlannerMeta | undefined) ?? null;

  return {
    meta,
    isLoading: setting === undefined,
  };
}

/**
 * Reactive local wish history records from Dexie (newest first).
 * Uses the V3 `[bannerType+timestamp]` compound index when filtered by banner type
 * so tab switches stay instant even with thousands of logged wishes.
 */
export function useWishHistory(
  bannerFilter: "ALL" | LocalWishHistoryRecord["bannerType"] = "ALL"
) {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const records = useLiveQuery(async () => {
    if (!localDb) return [];
    let rows: LocalWishHistoryRecord[];
    if (bannerFilter === "ALL") {
      rows = await localDb.wishHistory.orderBy("timestamp").reverse().toArray();
    } else {
      rows = await localDb.wishHistory
        .where("[bannerType+timestamp]")
        .between([bannerFilter, Dexie.minKey], [bannerFilter, Dexie.maxKey])
        .reverse()
        .toArray();
    }
    return rows.sort((a, b) => {
      const dateCmp = (b.timestamp || "").localeCompare(a.timestamp || "");
      if (dateCmp !== 0) return dateCmp;
      return (b.id ?? 0) - (a.id ?? 0);
    });
  }, [bannerFilter]);

  const totalCount = useLiveQuery(
    () => (localDb ? localDb.wishHistory.count() : 0),
    []
  );

  return {
    records: records ?? [],
    totalCount: totalCount ?? 0,
    isLoading: records === undefined,
  };
}

/**
 * Reactive owned weapons from Dexie.
 */
export function usePlayerWeapons() {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const weapons = useLiveQuery(
    () => (localDb ? localDb.weapons.toArray() : []),
    []
  );

  return {
    weapons: weapons ?? [],
    isLoading: weapons === undefined,
  };
}

/**
 * Reactive owned characters + progression from Dexie.
 */
export function usePlayerCharacters() {
  React.useEffect(() => {
    localPlayerRepo.initialize().catch(console.error);
  }, []);

  const chars = useLiveQuery(() => (localDb ? localDb.characters.toArray() : []), []);
  const progs = useLiveQuery(() => (localDb ? localDb.characterProgression.toArray() : []), []);

  const combined = React.useMemo(() => {
    if (!chars) return [];
    const progMap = new Map((progs ?? []).map((p) => [p.characterId, p]));
    return chars
      .filter((c) => c.owned)
      .map((c) => {
        const p = progMap.get(c.characterId);
        return {
          characterId: c.characterId,
          constellation: c.constellation,
          level: p?.level ?? 1,
          ascension: p?.ascension ?? 0,
          friendshipLevel: p?.friendshipLevel ?? 1,
          talentNormal: p?.talentNormal ?? 1,
          talentSkill: p?.talentSkill ?? 1,
          talentBurst: p?.talentBurst ?? 1,
          updatedAt: p?.updatedAt ?? c.updatedAt,
        };
      });
  }, [chars, progs]);

  return {
    characters: combined,
    isLoading: chars === undefined,
  };
}

/**
 * Reactive multi-character banner targets (auto-migrates legacy single target idempotently).
 */
export function useCharacterTargets() {
  React.useEffect(() => {
    characterTargetRepo.ensureMigrated().catch(console.error);
  }, []);

  const rows = useLiveQuery(
    () => (localDb ? localDb.characterTargets.toArray() : []),
    []
  );

  const targets = React.useMemo(
    () => (rows ? sortCharacterTargets(rows) : []),
    [rows]
  );

  return {
    targets,
    isLoading: rows === undefined,
  };
}

/**
 * Reactive manual wish allocations keyed by targetId.
 */
export function useWishAllocations() {
  React.useEffect(() => {
    characterTargetRepo.ensureMigrated().catch(console.error);
  }, []);

  const rows = useLiveQuery(
    () => (localDb ? localDb.wishAllocations.toArray() : []),
    []
  );

  const allocationsByTargetId = React.useMemo(() => {
    const map = new Map<string, number>();
    for (const r of rows ?? []) {
      map.set(r.targetId, r.allocatedWishes);
    }
    return map;
  }, [rows]);

  return {
    allocations: rows ?? [],
    allocationsByTargetId,
    isLoading: rows === undefined,
  };
}

/**
 * Reactive multi-target planner settings (allocation mode, projected savings toggle, ruleset).
 */
export function useMultiTargetPlannerSettings() {
  React.useEffect(() => {
    characterTargetRepo.ensureMigrated().catch(console.error);
  }, []);

  const rec = useLiveQuery(
    () => (localDb ? localDb.settings.get(MULTI_TARGET_SETTINGS_KEY) : undefined),
    []
  );

  const settings: MultiTargetPlannerSettings = React.useMemo(() => {
    const raw = rec?.value as Partial<MultiTargetPlannerSettings> | undefined;
    return {
      ...DEFAULT_MULTI_TARGET_SETTINGS,
      ...raw,
    };
  }, [rec]);

  return {
    settings,
    isLoading: rec === undefined,
  };
}
