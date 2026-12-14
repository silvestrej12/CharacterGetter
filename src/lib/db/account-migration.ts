import {
  CharacterGetterLocalDB,
  GUEST_UID,
  LocalAccountSnapshot,
  LocalUserRecord,
  localDb,
} from "./indexed-db";

export interface MergeGuestResult {
  merged: boolean;
  targetUid: string;
  counts: {
    profiles: number;
    resources: number;
    characters: number;
    weapons: number;
    wishHistory: number;
    bannerTracking: number;
    characterTargets: number;
  };
}

/**
 * Ensures the default `"guest"` Local Guest profile exists in the Dexie `users` store.
 */
export async function ensureGuestUser(
  db: CharacterGetterLocalDB = localDb
): Promise<LocalUserRecord | null> {
  if (!db) return null;
  const existing = await db.users.where("uid").equals(GUEST_UID).first();
  if (existing) return existing;

  const now = new Date().toISOString();
  const guest: LocalUserRecord = {
    uid: GUEST_UID,
    displayName: "Local Guest",
    authProvider: "guest",
    createdAt: now,
    lastActive: now,
    isAnonymous: true,
  };
  const id = await db.users.add(guest);
  return { ...guest, id };
}

/**
 * Captures the current active workspace tables into `accountSnapshots` for `uid`.
 */
export async function captureAccountSnapshot(
  uid: string,
  db: CharacterGetterLocalDB = localDb
): Promise<LocalAccountSnapshot | null> {
  if (!db || !uid) return null;
  const now = new Date().toISOString();
  const [
    profiles,
    resources,
    characters,
    characterProgression,
    weapons,
    artifacts,
    wishHistory,
    bannerTracking,
    characterTargets,
    wishAllocations,
    teams,
  ] = await Promise.all([
    db.profiles.toArray(),
    db.resources.toArray(),
    db.characters.toArray(),
    db.characterProgression.toArray(),
    db.weapons.toArray(),
    db.artifacts.toArray(),
    db.wishHistory.toArray(),
    db.bannerTracking.toArray(),
    db.characterTargets.toArray(),
    db.wishAllocations.toArray(),
    db.teams.toArray(),
  ]);

  const snapshot: LocalAccountSnapshot = {
    uid,
    profiles: profiles.map((p) => ({ ...p, userId: uid })),
    resources: resources.map((r) => ({ ...r, userId: uid })),
    characters,
    characterProgression,
    weapons,
    artifacts,
    wishHistory: wishHistory.map((w) => ({ ...w, userId: uid })),
    bannerTracking: bannerTracking.map((b) => ({ ...b, userId: uid })),
    characterTargets: characterTargets.map((t) => ({ ...t, userId: uid })),
    wishAllocations,
    teams,
    updatedAt: now,
  };

  await db.accountSnapshots.put(snapshot);
  return snapshot;
}

/**
 * Restores a previously saved workspace snapshot for `toUid` into the active tables,
 * after safely saving `fromUid`'s current workspace first.
 * Never destroys `fromUid`'s data.
 */
export async function switchActiveAccountWorkspace(
  fromUid: string | null,
  toUid: string,
  db: CharacterGetterLocalDB = localDb
): Promise<void> {
  if (!db || !toUid || fromUid === toUid) return;

  if (fromUid) {
    await captureAccountSnapshot(fromUid, db);
  }

  const targetSnapshot = await db.accountSnapshots.get(toUid);
  if (!targetSnapshot) {
    // First time signing into a brand-new account: keep existing local data intact
    // and tag it to the newly active account unless the user explicitly isolates profiles later.
    await db.transaction(
      "rw",
      [db.profiles, db.resources, db.wishHistory, db.bannerTracking, db.characterTargets],
      async () => {
        await db.profiles.toCollection().modify((rec) => {
          rec.userId = toUid;
        });
        await db.resources.toCollection().modify((rec) => {
          rec.userId = toUid;
        });
        await db.wishHistory.toCollection().modify((rec) => {
          rec.userId = toUid;
        });
        await db.bannerTracking.toCollection().modify((rec) => {
          rec.userId = toUid;
        });
        await db.characterTargets.toCollection().modify((rec) => {
          rec.userId = toUid;
        });
      }
    );
    await captureAccountSnapshot(toUid, db);
    return;
  }

  await db.transaction(
    "rw",
    [
      db.profiles,
      db.resources,
      db.characters,
      db.characterProgression,
      db.weapons,
      db.artifacts,
      db.wishHistory,
      db.bannerTracking,
      db.characterTargets,
      db.wishAllocations,
      db.teams,
    ],
    async () => {
      await Promise.all([
        db.profiles.clear(),
        db.resources.clear(),
        db.characters.clear(),
        db.characterProgression.clear(),
        db.weapons.clear(),
        db.artifacts.clear(),
        db.wishHistory.clear(),
        db.bannerTracking.clear(),
        db.characterTargets.clear(),
        db.wishAllocations.clear(),
        db.teams.clear(),
      ]);

      if (targetSnapshot.profiles.length) await db.profiles.bulkPut(targetSnapshot.profiles);
      if (targetSnapshot.resources.length) await db.resources.bulkPut(targetSnapshot.resources);
      if (targetSnapshot.characters.length) await db.characters.bulkPut(targetSnapshot.characters);
      if (targetSnapshot.characterProgression.length)
        await db.characterProgression.bulkPut(targetSnapshot.characterProgression);
      if (targetSnapshot.weapons.length) await db.weapons.bulkPut(targetSnapshot.weapons);
      if (targetSnapshot.artifacts.length) await db.artifacts.bulkPut(targetSnapshot.artifacts);
      if (targetSnapshot.wishHistory.length) {
        const cleanWishes = targetSnapshot.wishHistory.map(({ id: _id, ...rest }) => rest);
        await db.wishHistory.bulkAdd(cleanWishes);
      }
      if (targetSnapshot.bannerTracking.length)
        await db.bannerTracking.bulkPut(targetSnapshot.bannerTracking);
      if (targetSnapshot.characterTargets.length)
        await db.characterTargets.bulkPut(targetSnapshot.characterTargets);
      if (targetSnapshot.wishAllocations.length)
        await db.wishAllocations.bulkPut(targetSnapshot.wishAllocations);
      if (targetSnapshot.teams.length) {
        const cleanTeams = targetSnapshot.teams.map(({ id: _id, ...rest }) => rest);
        await db.teams.bulkAdd(cleanTeams);
      }
    }
  );
}

/**
 * Checks whether there is local guest data (in active tables tagged `"guest"` or in the
 * `"guest"` snapshot) that can be merged into an authenticated account.
 */
export async function hasGuestDataToMerge(
  db: CharacterGetterLocalDB = localDb
): Promise<boolean> {
  if (!db) return false;
  const guestSnap = await db.accountSnapshots.get(GUEST_UID);
  if (
    guestSnap &&
    (guestSnap.wishHistory.length > 0 ||
      guestSnap.resources.length > 0 ||
      guestSnap.characters.length > 0 ||
      guestSnap.bannerTracking.length > 0 ||
      guestSnap.characterTargets.length > 0)
  ) {
    return true;
  }

  const [guestWishes, guestTargets, guestResources] = await Promise.all([
    db.wishHistory.where("userId").equals(GUEST_UID).count(),
    db.characterTargets.where("userId").equals(GUEST_UID).count(),
    db.resources.where("userId").equals(GUEST_UID).count(),
  ]);
  return guestWishes > 0 || guestTargets > 0 || guestResources > 0;
}

/**
 * Transfers and merges all local `"guest"` pity, wish history, inventory, characters,
 * weapons, and character targets into `targetUid` without destroying any existing data.
 */
export async function mergeGuestDataIntoAccount(
  targetUid: string,
  db: CharacterGetterLocalDB = localDb
): Promise<MergeGuestResult> {
  if (!db || !targetUid || targetUid === GUEST_UID) {
    return {
      merged: false,
      targetUid,
      counts: {
        profiles: 0,
        resources: 0,
        characters: 0,
        weapons: 0,
        wishHistory: 0,
        bannerTracking: 0,
        characterTargets: 0,
      },
    };
  }

  const counts = {
    profiles: 0,
    resources: 0,
    characters: 0,
    weapons: 0,
    wishHistory: 0,
    bannerTracking: 0,
    characterTargets: 0,
  };

  // 1. Re-tag any live table rows still owned by "guest" to targetUid
  await db.transaction(
    "rw",
    [db.profiles, db.resources, db.wishHistory, db.bannerTracking, db.characterTargets],
    async () => {
      counts.profiles += await db.profiles
        .where("userId")
        .equals(GUEST_UID)
        .modify({ userId: targetUid });
      counts.resources += await db.resources
        .where("userId")
        .equals(GUEST_UID)
        .modify({ userId: targetUid });
      counts.wishHistory += await db.wishHistory
        .where("userId")
        .equals(GUEST_UID)
        .modify({ userId: targetUid });
      counts.bannerTracking += await db.bannerTracking
        .where("userId")
        .equals(GUEST_UID)
        .modify({ userId: targetUid });
      counts.characterTargets += await db.characterTargets
        .where("userId")
        .equals(GUEST_UID)
        .modify({ userId: targetUid });
    }
  );

  // 2. If there is a saved guest snapshot, non-destructively merge missing/higher records
  const guestSnap = await db.accountSnapshots.get(GUEST_UID);
  if (guestSnap) {
    // Merge resources (keep the higher quantity so balances like 294 Fates are never lost)
    for (const gr of guestSnap.resources) {
      const existing = await db.resources.get(gr.itemId);
      if (!existing) {
        await db.resources.put({ ...gr, userId: targetUid });
        counts.resources += 1;
      } else if (gr.quantity > existing.quantity) {
        await db.resources.put({
          ...existing,
          quantity: gr.quantity,
          userId: targetUid,
        });
        counts.resources += 1;
      }
    }

    // Merge characters & progression
    for (const gc of guestSnap.characters) {
      const existing = await db.characters.get(gc.characterId);
      if (!existing) {
        await db.characters.put(gc);
        counts.characters += 1;
      }
    }
    for (const gp of guestSnap.characterProgression) {
      const existing = await db.characterProgression.get(gp.characterId);
      if (!existing) {
        await db.characterProgression.put(gp);
      }
    }

    // Merge weapons
    for (const gw of guestSnap.weapons) {
      const existing = await db.weapons.get(gw.id);
      if (!existing) {
        await db.weapons.put(gw);
        counts.weapons += 1;
      }
    }

    // Merge banner tracking / pity (prefer higher pity or guaranteed state if target is empty/0)
    for (const gb of guestSnap.bannerTracking) {
      const existing = await db.bannerTracking.get(gb.bannerType);
      if (!existing || (existing.currentPity === 0 && gb.currentPity > 0)) {
        await db.bannerTracking.put({ ...gb, userId: targetUid });
        counts.bannerTracking += 1;
      }
    }

    // Merge wish history deduplicated by (bannerType + timestamp + itemName + pityAtPull)
    const existingWishes = await db.wishHistory.toArray();
    const existingWishKeys = new Set(
      existingWishes.map((w) => `${w.bannerType}|${w.timestamp}|${w.itemName}|${w.pityAtPull}`)
    );
    const wishesToAdd = guestSnap.wishHistory
      .filter(
        (w) => !existingWishKeys.has(`${w.bannerType}|${w.timestamp}|${w.itemName}|${w.pityAtPull}`)
      )
      .map(({ id: _id, ...rest }) => ({ ...rest, userId: targetUid }));
    if (wishesToAdd.length > 0) {
      await db.wishHistory.bulkAdd(wishesToAdd);
      counts.wishHistory += wishesToAdd.length;
    }

    // Merge character targets & allocations
    for (const gt of guestSnap.characterTargets) {
      const existing = await db.characterTargets.get(gt.id);
      if (!existing) {
        await db.characterTargets.put({ ...gt, userId: targetUid });
        counts.characterTargets += 1;
      }
    }
    for (const ga of guestSnap.wishAllocations) {
      const existing = await db.wishAllocations.get(ga.targetId);
      if (!existing) {
        await db.wishAllocations.put(ga);
      }
    }

    // Merge profile currency if guest has higher balance
    for (const gp of guestSnap.profiles) {
      const existing = await db.profiles.get(gp.id);
      if (!existing) {
        await db.profiles.put({ ...gp, userId: targetUid });
        counts.profiles += 1;
      } else {
        const nextPrimos = Math.max(existing.primogems, gp.primogems);
        const nextFates = Math.max(existing.intertwinedFates, gp.intertwinedFates);
        const nextAcq = Math.max(existing.acquaintFates, gp.acquaintFates);
        if (
          nextPrimos !== existing.primogems ||
          nextFates !== existing.intertwinedFates ||
          nextAcq !== existing.acquaintFates
        ) {
          await db.profiles.put({
            ...existing,
            primogems: nextPrimos,
            intertwinedFates: nextFates,
            acquaintFates: nextAcq,
            userId: targetUid,
          });
          counts.profiles += 1;
        }
      }
    }

    // Remove the now-merged guest snapshot so we don't prompt repeatedly
    await db.accountSnapshots.delete(GUEST_UID);
  }

  // Save updated snapshot for targetUid
  await captureAccountSnapshot(targetUid, db);

  const totalMerged =
    counts.profiles +
    counts.resources +
    counts.characters +
    counts.weapons +
    counts.wishHistory +
    counts.bannerTracking +
    counts.characterTargets;

  return {
    merged: totalMerged > 0,
    targetUid,
    counts,
  };
}

/**
 * Exports all local player data for the active account as a structured JSON backup string.
 */
export async function exportAccountBackupJson(
  uid: string,
  db: CharacterGetterLocalDB = localDb
): Promise<string> {
  const snapshot = await captureAccountSnapshot(uid, db);
  return JSON.stringify(
    {
      format: "CharacterGetter-LocalBackup",
      schemaVersion: 5,
      exportedAt: new Date().toISOString(),
      accountUid: uid,
      data: snapshot,
    },
    null,
    2
  );
}
