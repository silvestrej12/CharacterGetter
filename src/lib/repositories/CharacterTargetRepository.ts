import {
  localDb,
  LocalCharacterTargetRecord,
  LocalWishAllocationRecord,
  CharacterTargetPriority,
  CharacterTargetStatus,
  MultiTargetPlannerSettings,
  WishAllocationMode,
} from "@/lib/db/indexed-db";
import { localPlayerRepo } from "@/lib/repositories/LocalPlayerRepository";
import { WISH_PLANNER_META_KEY, WishPlannerMeta } from "@/lib/repositories/WishPlannerRepository";

export const MULTI_TARGET_SETTINGS_KEY = "wish_planner_multi_state";
const MIGRATION_FLAG_KEY = "wish_planner_targets_migrated_v1";

export const DEFAULT_MULTI_TARGET_SETTINGS: MultiTargetPlannerSettings = {
  allocationMode: "priority",
  projectedSavingsEnabled: false,
  projectedWishes: 0,
  rulesetVersion: "5.0-capturing-radiance",
  updatedAt: new Date(0).toISOString(),
};

export const PRIORITY_WEIGHT: Record<CharacterTargetPriority, number> = {
  MUST_PULL: 4,
  HIGH: 3,
  MEDIUM: 2,
  LOW: 1,
};

export const PRIORITY_ORDER: Record<CharacterTargetPriority, number> = {
  MUST_PULL: 0,
  HIGH: 1,
  MEDIUM: 2,
  LOW: 3,
};

export function sortCharacterTargets(
  targets: LocalCharacterTargetRecord[]
): LocalCharacterTargetRecord[] {
  return [...targets].sort((a, b) => {
    const pDiff = (PRIORITY_ORDER[a.priority] ?? 9) - (PRIORITY_ORDER[b.priority] ?? 9);
    if (pDiff !== 0) return pDiff;
    if (a.sortOrder !== b.sortOrder) return a.sortOrder - b.sortOrder;
    return (a.createdAt || "").localeCompare(b.createdAt || "");
  });
}

let migrationPromise: Promise<void> | null = null;

export class CharacterTargetRepository {
  /**
   * Idempotent migration: migrates an existing single target (e.g. Mavuika in
   * wish_planner_meta or bannerTracking("CHARACTER_EVENT")) into characterTargets
   * inside a single transaction. Never overwrites existing targets, pity, or Fates.
   */
  async ensureMigrated(): Promise<void> {
    if (!localDb) return;
    if (migrationPromise) return migrationPromise;

    migrationPromise = (async () => {
      await localPlayerRepo.initialize();

      const flag = await localDb.settings.get(MIGRATION_FLAG_KEY);
      if (flag?.value === true) return;

      await localDb.transaction(
        "rw",
        [localDb.characterTargets, localDb.bannerTracking, localDb.settings, localDb.characters],
        async () => {
          const existingCount = await localDb.characterTargets.count();
          const now = new Date().toISOString();

          if (existingCount === 0) {
            const metaSetting = await localDb.settings.get(WISH_PLANNER_META_KEY);
            const meta = metaSetting?.value as Partial<WishPlannerMeta> | undefined;
            const charBanner = await localDb.bannerTracking.get("CHARACTER_EVENT");
            const legacyCharId = (meta?.targetCharacterId || charBanner?.targetCharacterId || "").trim();

            if (legacyCharId) {
              const ownedRec = await localDb.characters.get(legacyCharId);
              const desiredConst = Math.max(
                0,
                Math.min(6, Math.floor(Number(meta?.desiredConstellation) || 0))
              );
              await localDb.characterTargets.put({
                id: `target-${legacyCharId}`,
                characterId: legacyCharId,
                targetConstellation: desiredConst,
                currentConstellationSnapshot: ownedRec?.owned ? ownedRec.constellation : undefined,
                priority: "MUST_PULL",
                sortOrder: 0,
                status: "PLANNED",
                notes: meta?.notes || undefined,
                createdAt: now,
                updatedAt: now,
              });
            }
          }

          await localDb.settings.put({
            key: MIGRATION_FLAG_KEY,
            value: true,
            updatedAt: now,
          });
        }
      );
    })().catch((err) => {
      // Allow retry on next call if transaction failed
      migrationPromise = null;
      throw err;
    });

    return migrationPromise;
  }

  /**
   * Keeps legacy single-target metadata synced to the top-priority active target
   * so any legacy Dashboard/PullPlanner readers stay consistent.
   */
  private async syncTopTargetMeta(): Promise<void> {
    if (!localDb) return;
    const all = await localDb.characterTargets.toArray();
    const active = sortCharacterTargets(all).filter(
      (t) => t.status !== "OBTAINED" && t.status !== "SKIPPED" && t.status !== "PAUSED"
    );
    const top = active[0] ?? sortCharacterTargets(all)[0];
    const now = new Date().toISOString();

    await localDb.transaction("rw", [localDb.bannerTracking, localDb.settings], async () => {
      const existingBanner = await localDb.bannerTracking.get("CHARACTER_EVENT");
      await localDb.bannerTracking.put({
        bannerType: "CHARACTER_EVENT",
        currentPity: existingBanner?.currentPity ?? 0,
        isGuaranteed: existingBanner?.isGuaranteed ?? false,
        lastFiveStar: existingBanner?.lastFiveStar,
        lastFiveStarFeatured: existingBanner?.lastFiveStarFeatured,
        rulesetVersion: existingBanner?.rulesetVersion ?? "5.0-capturing-radiance",
        targetCharacterId: top?.characterId ?? "",
        updatedAt: now,
      });

      const existingSetting = await localDb.settings.get(WISH_PLANNER_META_KEY);
      const prevMeta = (existingSetting?.value as Partial<WishPlannerMeta> | undefined) ?? {};
      await localDb.settings.put({
        key: WISH_PLANNER_META_KEY,
        value: {
          ...prevMeta,
          targetCharacterId: top?.characterId ?? "",
          desiredConstellation: top?.targetConstellation ?? 0,
          lastSavedAt: now,
        },
        updatedAt: now,
      });
    });
  }

  async addTargets(
    entries: Array<{
      characterId: string;
      targetConstellation?: number;
      priority?: CharacterTargetPriority;
      status?: CharacterTargetStatus;
      bannerId?: string;
      notes?: string;
    }>
  ): Promise<LocalCharacterTargetRecord[]> {
    await this.ensureMigrated();
    const existing = await localDb.characterTargets.toArray();
    const existingByCharId = new Set(existing.map((t) => t.characterId));
    let nextOrder = existing.reduce((max, t) => Math.max(max, t.sortOrder), -1) + 1;
    const now = new Date().toISOString();
    const created: LocalCharacterTargetRecord[] = [];

    await localDb.transaction("rw", [localDb.characterTargets, localDb.characters], async () => {
      for (const entry of entries) {
        const cid = entry.characterId.trim();
        if (!cid || existingByCharId.has(cid)) continue;
        existingByCharId.add(cid);

        const ownedRec = await localDb.characters.get(cid);
        const defaultTargetConst = ownedRec?.owned
          ? Math.min(6, ownedRec.constellation + 1)
          : 0;
        const targetConstellation = Math.max(
          0,
          Math.min(6, Math.floor(entry.targetConstellation ?? defaultTargetConst))
        );

        const record: LocalCharacterTargetRecord = {
          id: `target-${cid}`,
          characterId: cid,
          targetConstellation,
          currentConstellationSnapshot: ownedRec?.owned ? ownedRec.constellation : undefined,
          priority: entry.priority ?? (existing.length === 0 && created.length === 0 ? "MUST_PULL" : "HIGH"),
          sortOrder: nextOrder++,
          status: entry.status ?? "PLANNED",
          bannerId: entry.bannerId,
          notes: entry.notes,
          createdAt: now,
          updatedAt: now,
        };
        await localDb.characterTargets.put(record);
        created.push(record);
      }
    });

    if (created.length > 0) {
      await this.syncTopTargetMeta();
    }
    return created;
  }

  async updateTarget(
    id: string,
    updates: Partial<
      Pick<
        LocalCharacterTargetRecord,
        "targetConstellation" | "priority" | "status" | "bannerId" | "notes" | "sortOrder"
      >
    >
  ): Promise<void> {
    await this.ensureMigrated();
    const existing = await localDb.characterTargets.get(id);
    if (!existing) return;

    const sanitized: Partial<LocalCharacterTargetRecord> = {
      ...updates,
      updatedAt: new Date().toISOString(),
    };
    if (updates.targetConstellation !== undefined) {
      sanitized.targetConstellation = Math.max(
        0,
        Math.min(6, Math.floor(Number(updates.targetConstellation) || 0))
      );
    }

    await localDb.characterTargets.update(id, sanitized);
    await this.syncTopTargetMeta();
  }

  async reorderTargets(orderedIds: string[]): Promise<void> {
    await this.ensureMigrated();
    const now = new Date().toISOString();
    await localDb.transaction("rw", [localDb.characterTargets], async () => {
      for (let i = 0; i < orderedIds.length; i++) {
        await localDb.characterTargets.update(orderedIds[i], {
          sortOrder: i,
          updatedAt: now,
        });
      }
    });
    await this.syncTopTargetMeta();
  }

  /**
   * Removes a target and its manual wish allocation WITHOUT deleting the character
   * from the player's owned collection or pull history.
   */
  async removeTarget(id: string): Promise<void> {
    await this.ensureMigrated();
    await localDb.transaction("rw", [localDb.characterTargets, localDb.wishAllocations], async () => {
      await localDb.characterTargets.delete(id);
      await localDb.wishAllocations.delete(id);
    });
    await this.syncTopTargetMeta();
  }

  async setManualAllocation(targetId: string, allocatedWishes: number): Promise<void> {
    await this.ensureMigrated();
    const safe = Math.max(0, Math.floor(Number(allocatedWishes) || 0));
    const rec: LocalWishAllocationRecord = {
      targetId,
      allocatedWishes: safe,
      updatedAt: new Date().toISOString(),
    };
    await localDb.wishAllocations.put(rec);
  }

  async savePlannerSettings(
    updates: Partial<Omit<MultiTargetPlannerSettings, "updatedAt">>
  ): Promise<MultiTargetPlannerSettings> {
    await this.ensureMigrated();
    const existing = await localDb.settings.get(MULTI_TARGET_SETTINGS_KEY);
    const prev = (existing?.value as Partial<MultiTargetPlannerSettings> | undefined) ?? {};
    const next: MultiTargetPlannerSettings = {
      allocationMode: (updates.allocationMode ?? prev.allocationMode ?? "priority") as WishAllocationMode,
      projectedSavingsEnabled:
        updates.projectedSavingsEnabled ?? prev.projectedSavingsEnabled ?? false,
      projectedWishes: Math.max(
        0,
        Math.floor(Number(updates.projectedWishes ?? prev.projectedWishes ?? 0) || 0)
      ),
      rulesetVersion: updates.rulesetVersion ?? prev.rulesetVersion ?? "5.0-capturing-radiance",
      updatedAt: new Date().toISOString(),
    };
    await localDb.settings.put({
      key: MULTI_TARGET_SETTINGS_KEY,
      value: next,
      updatedAt: next.updatedAt,
    });
    return next;
  }
}

export const characterTargetRepo = new CharacterTargetRepository();
