import { describe, it, expect, beforeEach } from "vitest";
import React from "react";
import { render, screen, act, waitFor } from "@testing-library/react";
import {
  evaluatePasswordStrength,
  mapAuthError,
  hashLocalPassword,
  registerWithEmailService,
  loginWithEmailService,
} from "@/lib/auth/firebase";
import { AuthProvider, useAuth } from "@/contexts/AuthContext";
import {
  CharacterGetterLocalDB,
  GUEST_UID,
  LocalUserRecord,
  LocalAccountSnapshot,
  LocalPlayerProfile,
  LocalResourceRecord,
  LocalWishHistoryRecord,
  LocalBannerTracking,
  LocalCharacterTargetRecord,
} from "@/lib/db/indexed-db";
import {
  ensureGuestUser,
  hasGuestDataToMerge,
  mergeGuestDataIntoAccount,
  switchActiveAccountWorkspace,
} from "@/lib/db/account-migration";

/**
 * Lightweight in-memory Dexie-compatible mock for testing V5 multi-account
 * migration, guest merge, and AuthContext flows in jsdom without native IndexedDB.
 */
function createMockLocalDb(): CharacterGetterLocalDB {
  let autoInc = 1;

  function makeTable<T extends Record<string, any>>(pkField: string, auto = false) {
    const rows: T[] = [];
    const table: any = {
      _rows: rows,
      async toArray() {
        return rows.map((r) => ({ ...r }));
      },
      async get(key: any) {
        const found = rows.find((r) => r[pkField] === key);
        return found ? { ...found } : undefined;
      },
      async add(item: T) {
        const copy = { ...item };
        if (auto && copy[pkField] === undefined) {
          copy[pkField] = autoInc++;
        }
        rows.push(copy);
        return copy[pkField];
      },
      async put(item: T) {
        const idx = rows.findIndex((r) => r[pkField] === item[pkField]);
        if (idx >= 0) rows[idx] = { ...item };
        else rows.push({ ...item });
        return item[pkField];
      },
      async bulkPut(items: T[]) {
        for (const it of items) await table.put(it);
      },
      async bulkAdd(items: T[]) {
        for (const it of items) await table.add(it);
      },
      async update(key: any, patch: Partial<T>) {
        const idx = rows.findIndex((r) => r[pkField] === key);
        if (idx >= 0) {
          rows[idx] = { ...rows[idx], ...patch };
          return 1;
        }
        return 0;
      },
      async delete(key: any) {
        const idx = rows.findIndex((r) => r[pkField] === key);
        if (idx >= 0) rows.splice(idx, 1);
      },
      async clear() {
        rows.length = 0;
      },
      toCollection() {
        return {
          async modify(fnOrPatch: any) {
            let count = 0;
            for (const row of rows) {
              if (typeof fnOrPatch === "function") fnOrPatch(row);
              else Object.assign(row, fnOrPatch);
              count++;
            }
            return count;
          },
        };
      },
      where(field: string) {
        return {
          equals(val: any) {
            const matching = () => rows.filter((r) => r[field] === val);
            return {
              async first() {
                const m = matching()[0];
                return m ? { ...m } : undefined;
              },
              async count() {
                return matching().length;
              },
              async delete() {
                let removed = 0;
                for (let i = rows.length - 1; i >= 0; i--) {
                  if (rows[i][field] === val) {
                    rows.splice(i, 1);
                    removed++;
                  }
                }
                return removed;
              },
              async modify(patch: any) {
                let count = 0;
                for (const r of rows) {
                  if (r[field] === val) {
                    if (typeof patch === "function") patch(r);
                    else Object.assign(r, patch);
                    count++;
                  }
                }
                return count;
              },
            };
          },
        };
      },
    };
    return table;
  }

  const db: any = {
    profiles: makeTable<LocalPlayerProfile>("id"),
    resources: makeTable<LocalResourceRecord>("itemId"),
    characters: makeTable<any>("characterId"),
    characterProgression: makeTable<any>("characterId"),
    weapons: makeTable<any>("id"),
    artifacts: makeTable<any>("id"),
    wishHistory: makeTable<LocalWishHistoryRecord>("id", true),
    bannerTracking: makeTable<LocalBannerTracking>("bannerType"),
    characterTargets: makeTable<LocalCharacterTargetRecord>("id"),
    wishAllocations: makeTable<any>("targetId"),
    teams: makeTable<any>("id", true),
    settings: makeTable<any>("key"),
    users: makeTable<LocalUserRecord>("id", true),
    accountSnapshots: makeTable<LocalAccountSnapshot>("uid"),
    async transaction(_mode: string, _tables: any, fn: () => Promise<any>) {
      return fn();
    },
  };

  return db as CharacterGetterLocalDB;
}

describe("Password Strength & Auth Error Mapping", () => {
  it("rejects passwords shorter than 6 characters and scores strong passwords higher", () => {
    expect(evaluatePasswordStrength("12345").valid).toBe(false);
    expect(evaluatePasswordStrength("12345").label).toBe("Too short");

    const weak = evaluatePasswordStrength("abcdef");
    expect(weak.valid).toBe(true);
    expect(weak.score).toBe(1);

    const strong = evaluatePasswordStrength("Teyvat#2026!");
    expect(strong.valid).toBe(true);
    expect(strong.score).toBe(4);
    expect(strong.label).toBe("Strong");
  });

  it("maps Firebase error codes into user-friendly messages", () => {
    expect(mapAuthError({ code: "auth/invalid-credential" })).toMatch(/Invalid email or password/i);
    expect(mapAuthError({ code: "auth/weak-password" })).toMatch(/too weak/i);
    expect(mapAuthError({ code: "auth/network-request-failed" })).toMatch(/Network unavailable/i);
    expect(mapAuthError({ code: "auth/email-already-in-use" })).toMatch(/already exists/i);
  });

  it("produces deterministic salted local password hashes", async () => {
    const h1 = await hashLocalPassword("Lumine@teyvat.gg", "Secret123!");
    const h2 = await hashLocalPassword("lumine@teyvat.gg", "Secret123!");
    const h3 = await hashLocalPassword("lumine@teyvat.gg", "Different123!");
    expect(h1).toBe(h2);
    expect(h1).not.toBe(h3);
  });
});

const memoryStorage = (() => {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => (map.has(k) ? map.get(k)! : null),
    setItem: (k: string, v: string) => {
      map.set(k, String(v));
    },
    removeItem: (k: string) => {
      map.delete(k);
    },
    clear: () => {
      map.clear();
    },
    get length() {
      return map.size;
    },
    key: (i: number) => Array.from(map.keys())[i] ?? null,
  };
})();

Object.defineProperty(window, "localStorage", {
  value: memoryStorage,
  configurable: true,
});

describe("Non-Destructive Multi-Account Migration & Guest Merge", () => {
  let db: CharacterGetterLocalDB;

  beforeEach(() => {
    db = createMockLocalDb();
    memoryStorage.clear();
  });

  it("seeds Local Guest and non-destructively merges guest pity, wishes, and 294 Intertwined Fates into a new account", async () => {
    const now = new Date().toISOString();
    await ensureGuestUser(db);

    // Seed existing unauthenticated/guest player data (including 294 Intertwined Fates)
    await db.profiles.put({
      id: "default-traveler",
      userId: GUEST_UID,
      travelerName: "Cymieus",
      adventureRank: 60,
      worldLevel: 9,
      primogems: 1600,
      intertwinedFates: 294,
      acquaintFates: 10,
      updatedAt: now,
    });
    await db.resources.put({
      itemId: "intertwined-fate",
      userId: GUEST_UID,
      name: "Intertwined Fate",
      category: "currency",
      quantity: 294,
      targetQuantity: 360,
      updatedAt: now,
    });
    await db.bannerTracking.put({
      bannerType: "CHARACTER_EVENT",
      userId: GUEST_UID,
      currentPity: 64,
      isGuaranteed: true,
      updatedAt: now,
    });
    await db.wishHistory.add({
      userId: GUEST_UID,
      bannerType: "CHARACTER_EVENT",
      itemName: "Furina",
      rarity: 5,
      pityAtPull: 76,
      isFeatured: true,
      timestamp: now,
    });

    expect(await hasGuestDataToMerge(db)).toBe(true);

    const mergeResult = await mergeGuestDataIntoAccount("user_abc", db);
    expect(mergeResult.merged).toBe(true);

    const profile = await db.profiles.get("default-traveler");
    expect(profile?.intertwinedFates).toBe(294);
    expect(profile?.userId).toBe("user_abc");

    const fates = await db.resources.get("intertwined-fate");
    expect(fates?.quantity).toBe(294);
    expect(fates?.userId).toBe("user_abc");

    const pity = await db.bannerTracking.get("CHARACTER_EVENT");
    expect(pity?.currentPity).toBe(64);
    expect(pity?.isGuaranteed).toBe(true);
    expect(pity?.userId).toBe("user_abc");

    const wishes = await db.wishHistory.toArray();
    expect(wishes).toHaveLength(1);
    expect(wishes[0].userId).toBe("user_abc");
  });

  it("isolates and restores workspaces cleanly when switching between accounts", async () => {
    const now = new Date().toISOString();
    await db.profiles.put({
      id: "default-traveler",
      userId: GUEST_UID,
      travelerName: "GuestTraveler",
      adventureRank: 45,
      worldLevel: 6,
      primogems: 500,
      intertwinedFates: 20,
      acquaintFates: 5,
      updatedAt: now,
    });

    // Save guest snapshot and switch to Account A
    await switchActiveAccountWorkspace(GUEST_UID, "acc_a", db);
    await db.profiles.put({
      id: "default-traveler",
      userId: "acc_a",
      travelerName: "AccountA",
      adventureRank: 60,
      worldLevel: 9,
      primogems: 14880,
      intertwinedFates: 294,
      acquaintFates: 0,
      updatedAt: now,
    });

    // Switch back to Guest — Guest's original 20 Fates must be restored intact
    await switchActiveAccountWorkspace("acc_a", GUEST_UID, db);
    const restoredGuest = await db.profiles.get("default-traveler");
    expect(restoredGuest?.travelerName).toBe("GuestTraveler");
    expect(restoredGuest?.intertwinedFates).toBe(20);

    // Switch back to Account A — Account A's 294 Fates must be restored intact
    await switchActiveAccountWorkspace(GUEST_UID, "acc_a", db);
    const restoredA = await db.profiles.get("default-traveler");
    expect(restoredA?.travelerName).toBe("AccountA");
    expect(restoredA?.intertwinedFates).toBe(294);
  });
});

describe("Local Auth Service Error Handling & AuthContext State Transitions", () => {
  let db: CharacterGetterLocalDB;

  beforeEach(() => {
    db = createMockLocalDb();
    memoryStorage.clear();
  });

  it("rejects weak passwords, duplicate emails, and invalid credentials", async () => {
    await expect(
      registerWithEmailService("traveler@teyvat.gg", "123", "Traveler", db)
    ).rejects.toThrow(/at least 6 characters/i);

    const created = await registerWithEmailService(
      "traveler@teyvat.gg",
      "StrongPass99!",
      "Aether",
      db
    );
    expect(created.email).toBe("traveler@teyvat.gg");
    expect(created.displayName).toBe("Aether");

    await expect(
      registerWithEmailService("traveler@teyvat.gg", "StrongPass99!", "Aether2", db)
    ).rejects.toThrow(/already exists/i);

    await expect(
      loginWithEmailService("traveler@teyvat.gg", "WrongPassword!", db)
    ).rejects.toThrow(/Invalid email or password/i);

    const loggedIn = await loginWithEmailService("traveler@teyvat.gg", "StrongPass99!", db);
    expect(loggedIn.uid).toBe(created.uid);
  });

  it("handles register -> authenticated -> logout -> guest state transitions in AuthContext", async () => {
    let authRef: ReturnType<typeof useAuth> | null = null;

    function Probe() {
      const auth = useAuth();
      authRef = auth;
      return React.createElement(
        "div",
        null,
        `${auth.user?.displayName ?? "none"}|${auth.isGuest ? "guest" : "auth"}`
      );
    }

    render(React.createElement(AuthProvider, { db }, React.createElement(Probe)));

    await waitFor(() => {
      expect(screen.getByText("Local Guest|guest")).toBeInTheDocument();
    });

    await act(async () => {
      await authRef!.register("lumine@teyvat.gg", "Celestia2026!", "Lumine");
    });

    await waitFor(() => {
      expect(screen.getByText("Lumine|auth")).toBeInTheDocument();
    });

    await act(async () => {
      await authRef!.logout();
    });

    await waitFor(() => {
      expect(screen.getByText("Local Guest|guest")).toBeInTheDocument();
    });
  });
});
