import { localDb, LocalWishHistoryRecord } from "@/lib/db/indexed-db";
import { localPlayerRepo, DEFAULT_PROFILE_ID } from "@/lib/repositories/LocalPlayerRepository";
import { DEMO_WISH_HISTORY } from "@/lib/radar/pull-history-data";

export interface WishPlannerState {
  primogems: number;
  intertwinedFates: number;
  acquaintFates: number;
  characterPity: number; // 0-89
  characterGuaranteed: boolean;
  weaponPity: number; // 0-79
  weaponGuaranteed: boolean;
  weaponFatePoints: number; // 0-2
  standardPity: number; // 0-89
  targetCharacterId: string;
  desiredConstellation: number; // 0-6
  notes: string;
  lastSavedAt?: string;
}

export interface WishPlannerMeta {
  targetCharacterId: string;
  desiredConstellation: number;
  notes?: string;
  lastSavedAt?: string;
}

export const WISH_PLANNER_META_KEY = "wish_planner_meta";

export class WishPlannerRepository {
  async saveAll(state: WishPlannerState): Promise<string> {
    await localPlayerRepo.initialize();

    // Validate against Genshin Impact banner mechanics
    const primogems = Math.max(0, Math.floor(Number(state.primogems) || 0));
    const intertwinedFates = Math.max(0, Math.floor(Number(state.intertwinedFates) || 0));
    const acquaintFates = Math.max(0, Math.floor(Number(state.acquaintFates) || 0));
    const characterPity = Math.max(0, Math.min(89, Math.floor(Number(state.characterPity) || 0)));
    const weaponPity = Math.max(0, Math.min(79, Math.floor(Number(state.weaponPity) || 0)));
    const weaponFatePoints = Math.max(0, Math.min(2, Math.floor(Number(state.weaponFatePoints) || 0)));
    const standardPity = Math.max(0, Math.min(89, Math.floor(Number(state.standardPity) || 0)));
    const desiredConstellation = Math.max(0, Math.min(6, Math.floor(Number(state.desiredConstellation) || 0)));
    const now = new Date().toISOString();

    await localDb.transaction(
      "rw",
      [localDb.profiles, localDb.resources, localDb.bannerTracking, localDb.settings],
      async () => {
        // 1. Update profile currencies
        await localDb.profiles.update(DEFAULT_PROFILE_ID, {
          primogems,
          intertwinedFates,
          acquaintFates,
          updatedAt: now,
        });

        // 2. Update centralized resource inventory (no duplicates)
        await localDb.resources.put({
          itemId: "primogems",
          name: "Primogems",
          category: "currency",
          quantity: primogems,
          targetQuantity: 0,
          updatedAt: now,
        });
        await localDb.resources.put({
          itemId: "intertwined-fate",
          name: "Intertwined Fate",
          category: "currency",
          quantity: intertwinedFates,
          targetQuantity: 0,
          updatedAt: now,
        });
        await localDb.resources.put({
          itemId: "acquaint-fate",
          name: "Acquaint Fate",
          category: "currency",
          quantity: acquaintFates,
          targetQuantity: 0,
          updatedAt: now,
        });

        // 3. Update separate banner pity records
        await localDb.bannerTracking.put({
          bannerType: "CHARACTER_EVENT",
          currentPity: characterPity,
          isGuaranteed: Boolean(state.characterGuaranteed),
          targetCharacterId: state.targetCharacterId,
          updatedAt: now,
        });
        await localDb.bannerTracking.put({
          bannerType: "WEAPON_EVENT",
          currentPity: weaponPity,
          isGuaranteed: Boolean(state.weaponGuaranteed),
          epitomizedPathPoints: weaponFatePoints,
          updatedAt: now,
        });
        await localDb.bannerTracking.put({
          bannerType: "STANDARD",
          currentPity: standardPity,
          isGuaranteed: false,
          updatedAt: now,
        });

        // 4. Save wish planner metadata
        await localDb.settings.put({
          key: WISH_PLANNER_META_KEY,
          value: {
            targetCharacterId: state.targetCharacterId,
            desiredConstellation,
            notes: state.notes ?? "",
            lastSavedAt: now,
          },
          updatedAt: now,
        });
      }
    );

    return now;
  }

  /**
   * Persists target character and desired constellation immediately so Dashboard
   * and Pull Planner stay reactively synchronized without overwriting other vault data.
   */
  async saveTargetSelection(
    targetCharacterId: string,
    desiredConstellation: number
  ): Promise<string> {
    await localPlayerRepo.initialize();
    const safeConstellation = Math.max(0, Math.min(6, Math.floor(Number(desiredConstellation) || 0)));
    const now = new Date().toISOString();

    await localDb.transaction("rw", [localDb.bannerTracking, localDb.settings], async () => {
      const existingBanner = await localDb.bannerTracking.get("CHARACTER_EVENT");
      await localDb.bannerTracking.put({
        bannerType: "CHARACTER_EVENT",
        currentPity: existingBanner?.currentPity ?? 0,
        isGuaranteed: existingBanner?.isGuaranteed ?? false,
        targetCharacterId,
        updatedAt: now,
      });

      const existingSetting = await localDb.settings.get(WISH_PLANNER_META_KEY);
      const prevMeta = (existingSetting?.value as Partial<WishPlannerMeta> | undefined) ?? {};
      await localDb.settings.put({
        key: WISH_PLANNER_META_KEY,
        value: {
          ...prevMeta,
          targetCharacterId,
          desiredConstellation: safeConstellation,
          lastSavedAt: now,
        },
        updatedAt: now,
      });
    });

    return now;
  }

  /**
   * Resets ONLY wish planner pity/targets/notes. Never touches Primogems, Fates, or Mora.
   */
  async resetWishPlannerOnly(): Promise<void> {
    await localPlayerRepo.initialize();
    const now = new Date().toISOString();
    await localDb.transaction("rw", [localDb.bannerTracking, localDb.settings], async () => {
      await localDb.bannerTracking.put({
        bannerType: "CHARACTER_EVENT",
        currentPity: 0,
        isGuaranteed: false,
        updatedAt: now,
      });
      await localDb.bannerTracking.put({
        bannerType: "WEAPON_EVENT",
        currentPity: 0,
        isGuaranteed: false,
        epitomizedPathPoints: 0,
        updatedAt: now,
      });
      await localDb.bannerTracking.put({
        bannerType: "STANDARD",
        currentPity: 0,
        isGuaranteed: false,
        updatedAt: now,
      });
      await localDb.settings.delete(WISH_PLANNER_META_KEY);
    });
  }

  /**
   * Explicitly resets all player resource balances to 0 (requires user confirmation in UI).
   */
  async resetAllResourceBalances(): Promise<void> {
    await localPlayerRepo.initialize();
    const now = new Date().toISOString();
    await localDb.transaction("rw", [localDb.profiles, localDb.resources], async () => {
      await localDb.profiles.update(DEFAULT_PROFILE_ID, {
        primogems: 0,
        intertwinedFates: 0,
        acquaintFates: 0,
        updatedAt: now,
      });
      const all = await localDb.resources.toArray();
      await localDb.resources.bulkPut(
        all.map((r) => ({ ...r, quantity: 0, updatedAt: now }))
      );
    });
  }

  /**
   * Adds a player-logged wish entry to the canonical local wishHistory table.
   * For limited CHARACTER_EVENT 5★ pulls, also updates the single shared
   * Character Event pity & guarantee state, increments owned constellation (if
   * characterId provided), and marks matching characterTargets as OBTAINED when
   * their constellation goal is reached — preventing duplicates.
   */
  async addWishRecord(record: Omit<LocalWishHistoryRecord, "id">): Promise<number> {
    await localPlayerRepo.initialize();
    const itemName = record.itemName.trim();
    if (!itemName) {
      throw new Error("Item name is required.");
    }
    const maxPity = record.bannerType === "WEAPON_EVENT" ? 80 : 90;
    const pityAtPull = Math.max(1, Math.min(maxPity, Math.floor(Number(record.pityAtPull) || 1)));
    const rarity: 3 | 4 | 5 = record.rarity === 5 ? 5 : record.rarity === 4 ? 4 : 3;
    const timestamp = record.timestamp || new Date().toISOString().slice(0, 10);
    const now = new Date().toISOString();

    return localDb.transaction(
      "rw",
      [localDb.wishHistory, localDb.bannerTracking, localDb.characters, localDb.characterTargets],
      async () => {
        const addedId = await localDb.wishHistory.add({
          bannerType: record.bannerType,
          bannerId: record.bannerId,
          itemName,
          itemType: record.itemType,
          characterId: record.characterId,
          rarity,
          pityAtPull,
          isFeatured: record.isFeatured,
          resultType: record.resultType,
          timestamp,
        });

        // Update shared Character Event pity, guarantee, constellation & target status
        if (record.bannerType === "CHARACTER_EVENT" && rarity === 5) {
          const existingBanner = await localDb.bannerTracking.get("CHARACTER_EVENT");
          const lost5050 =
            record.resultType === "lost" ||
            (record.resultType === undefined && record.isFeatured === false);
          const nextGuaranteed = lost5050;

          await localDb.bannerTracking.put({
            bannerType: "CHARACTER_EVENT",
            currentPity: 0,
            isGuaranteed: nextGuaranteed,
            targetCharacterId: existingBanner?.targetCharacterId,
            lastFiveStar: itemName,
            lastFiveStarFeatured: !lost5050,
            rulesetVersion: existingBanner?.rulesetVersion ?? "5.0-capturing-radiance",
            updatedAt: now,
          });

          if (record.characterId) {
            const cid = record.characterId;
            const ownedRec = await localDb.characters.get(cid);
            const nextConstellation = ownedRec?.owned
              ? Math.min(6, ownedRec.constellation + 1)
              : 0;

            await localDb.characters.put({
              characterId: cid,
              owned: true,
              constellation: nextConstellation,
              obtainedAt: ownedRec?.obtainedAt ?? now,
              updatedAt: now,
            });

            // Update matching character target progress if present
            const matchingTargets = await localDb.characterTargets
              .where("characterId")
              .equals(cid)
              .toArray();
            for (const target of matchingTargets) {
              const reached = nextConstellation >= target.targetConstellation;
              await localDb.characterTargets.update(target.id, {
                currentConstellationSnapshot: nextConstellation,
                status: reached ? "OBTAINED" : target.status,
                updatedAt: now,
              });
            }
          }
        }

        return addedId;
      }
    );
  }

  /**
   * Bulk-inserts imported wish records (UIGF / Paimon.moe / CSV / Backup JSON)
   * inside a single Dexie transaction, deduplicating against existing entries.
   */
  async bulkAddWishRecords(records: Array<Omit<LocalWishHistoryRecord, "id">>): Promise<{
    added: number;
    skipped: number;
  }> {
    await localPlayerRepo.initialize();
    const existing = await localDb.wishHistory.toArray();
    const existingKeys = new Set(
      existing.map((r) => `${r.bannerType}|${r.itemName.toLowerCase()}|${r.timestamp}|${r.pityAtPull}|${r.rarity}`)
    );

    const toInsert: Array<Omit<LocalWishHistoryRecord, "id">> = [];
    let skipped = 0;

    for (const rec of records) {
      const itemName = (rec.itemName || "").trim();
      if (!itemName) {
        skipped++;
        continue;
      }
      const maxPity = rec.bannerType === "WEAPON_EVENT" ? 80 : 90;
      const pityAtPull = Math.max(1, Math.min(maxPity, Math.floor(Number(rec.pityAtPull) || 1)));
      const rarity: 3 | 4 | 5 = rec.rarity === 5 ? 5 : rec.rarity === 4 ? 4 : 3;
      const timestamp = rec.timestamp || new Date().toISOString().slice(0, 10);
      const key = `${rec.bannerType}|${itemName.toLowerCase()}|${timestamp}|${pityAtPull}|${rarity}`;

      if (existingKeys.has(key)) {
        skipped++;
        continue;
      }
      existingKeys.add(key);
      toInsert.push({
        bannerType: rec.bannerType,
        itemName,
        itemType: rec.itemType,
        characterId: rec.characterId,
        rarity,
        pityAtPull,
        isFeatured: rec.isFeatured,
        resultType: rec.resultType,
        timestamp,
      });
    }

    if (toInsert.length > 0) {
      await localDb.wishHistory.bulkAdd(toInsert);
    }

    return { added: toInsert.length, skipped };
  }

  /**
   * Deletes a single local wish record by its auto-increment ID.
   */
  async deleteWishRecord(id: number): Promise<void> {
    await localPlayerRepo.initialize();
    await localDb.wishHistory.delete(id);
  }

  /**
   * Clears all local wish history entries (does not touch resources or pity counters).
   */
  async clearWishHistory(): Promise<void> {
    await localPlayerRepo.initialize();
    await localDb.wishHistory.clear();
  }

  /**
   * Optional helper to seed sample wish records into local wishHistory when user requests it.
   */
  async importSampleWishHistory(): Promise<void> {
    await localPlayerRepo.initialize();
    const records: Omit<LocalWishHistoryRecord, "id">[] = DEMO_WISH_HISTORY.map((item) => ({
      bannerType: item.bannerType,
      itemName: item.name,
      rarity: item.rarity,
      pityAtPull: item.pityCount,
      isFeatured: item.won5050,
      timestamp: item.date,
    }));
    await localDb.wishHistory.bulkAdd(records);
  }
}

export const wishPlannerRepo = new WishPlannerRepository();
