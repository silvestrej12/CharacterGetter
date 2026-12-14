import Dexie, { Table } from "dexie";

// --- V1 Legacy Interfaces (preserved for backward compatibility & migration) ---
export interface LocalPlayerProfile {
  id: string; // 'default-traveler'
  userId?: string;
  travelerName: string;
  avatarId?: string;
  adventureRank: number;
  worldLevel: number;
  signature?: string;
  primogems: number;
  intertwinedFates: number;
  acquaintFates: number;
  updatedAt: string;
}

export interface LocalPlayerTarget {
  id?: number;
  characterId: string;
  priority: number; // 1 = highest
  targetVersion?: string;
  maxPullsBudget?: number;
  notes?: string;
  createdAt: string;
}

export interface LocalPlayerInventory {
  id?: number;
  itemId: string;
  category: string;
  quantity: number;
  targetQuantity: number;
  updatedAt: string;
}

export interface LocalEquippedBuild {
  id?: number;
  characterId: string;
  playstyleId: string;
  equippedWeapon?: {
    name: string;
    level: number;
    refinement: number;
  };
  equippedArtifacts?: {
    set1Name: string;
    set2Name?: string;
    sandsMainStat: string;
    gobletMainStat: string;
    circletMainStat: string;
  };
  characterLevel: number;
  constellation: number;
  talentNormal: number;
  talentSkill: number;
  talentBurst: number;
  notes?: string;
  updatedAt: string;
}

export interface LocalPityTracker {
  id?: number;
  bannerType: "CHARACTER_EVENT" | "WEAPON_EVENT" | "STANDARD" | "CHRONICLED";
  currentPity: number;
  isGuaranteed: boolean;
  targetCharacterId?: string;
  updatedAt: string;
}

export interface LocalRadarWatchlist {
  id?: number;
  characterId: string;
  alertThreshold: number; // probability % threshold
  notes?: string;
  createdAt: string;
}

// --- V2 Canonical Player Tables ---
export interface LocalResourceRecord {
  itemId: string; // Primary key - prevents duplicate inventory records
  userId?: string;
  name: string;
  category: string;
  quantity: number;
  targetQuantity: number;
  updatedAt: string;
}

export interface LocalCharacterRecord {
  characterId: string; // Primary key
  owned: boolean;
  constellation: number;
  obtainedAt?: string;
  updatedAt: string;
}

export interface LocalCharacterProgression {
  characterId: string; // Primary key
  level: number;
  ascension: number;
  friendshipLevel?: number;
  talentNormal: number;
  talentSkill: number;
  talentBurst: number;
  targetLevel: number;
  targetAscension: number;
  targetTalentNormal: number;
  targetTalentSkill: number;
  targetTalentBurst: number;
  updatedAt: string;
}

export interface LocalWeaponRecord {
  id: string; // Primary key
  weaponId: string;
  name: string;
  level: number;
  ascension: number;
  refinement: number;
  equippedTo?: string;
  notes?: string;
  updatedAt: string;
}

export interface LocalArtifactRecord {
  id: string; // Primary key
  setName: string;
  slot: "flower" | "plume" | "sands" | "goblet" | "circlet";
  mainStat: string;
  level: number;
  rarity: number;
  equippedTo?: string;
  updatedAt: string;
}

export type WishResultType =
  | "won"
  | "lost"
  | "guaranteed"
  | "capturing_radiance"
  | "won_75_25"
  | "other_featured"
  | "lost_75_25"
  | "fate_point";

export interface LocalWishHistoryRecord {
  id?: number;
  userId?: string;
  bannerType: "CHARACTER_EVENT" | "WEAPON_EVENT" | "STANDARD" | "CHRONICLED";
  bannerId?: string; // e.g., "CHARACTER_EVENT_1" | "CHARACTER_EVENT_2" | version-phase ID
  itemName: string;
  itemType?: "character" | "weapon";
  characterId?: string;
  rarity: 3 | 4 | 5;
  pityAtPull: number;
  isFeatured?: boolean;
  resultType?: WishResultType;
  timestamp: string;
}

export interface LocalBannerTracking {
  bannerType: "CHARACTER_EVENT" | "WEAPON_EVENT" | "STANDARD" | "CHRONICLED"; // Primary key
  userId?: string;
  currentPity: number;
  isGuaranteed: boolean;
  epitomizedPathPoints?: number;
  targetCharacterId?: string;
  lastFiveStar?: string;
  lastFiveStarFeatured?: boolean;
  rulesetVersion?: string; // e.g. "5.0-capturing-radiance"
  updatedAt: string;
}

export type CharacterTargetPriority = "MUST_PULL" | "HIGH" | "MEDIUM" | "LOW";

export type CharacterTargetStatus =
  | "PLANNED"
  | "UPCOMING"
  | "AVAILABLE"
  | "PULLING"
  | "OBTAINED"
  | "SKIPPED"
  | "PAUSED";

export type WishAllocationMode = "priority" | "manual" | "balanced";

export interface LocalCharacterTargetRecord {
  id: string; // Primary key (e.g. `target-${characterId}`)
  userId?: string;
  characterId: string; // Stable catalog character ID
  targetConstellation: number; // 0..6 (C0..C6)
  currentConstellationSnapshot?: number;
  priority: CharacterTargetPriority;
  sortOrder: number;
  status: CharacterTargetStatus;
  bannerId?: string; // Optional associated/expected banner label or version
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface LocalWishAllocationRecord {
  targetId: string; // Primary key referencing LocalCharacterTargetRecord.id
  allocatedWishes: number;
  updatedAt: string;
}

export interface MultiTargetPlannerSettings {
  allocationMode: WishAllocationMode;
  projectedSavingsEnabled: boolean;
  projectedWishes: number;
  rulesetVersion: string;
  updatedAt: string;
}

export interface LocalTeamRecord {
  id?: number;
  name: string;
  characterIds: string[];
  notes?: string;
  updatedAt: string;
}

export interface LocalSettingRecord {
  key: string; // Primary key
  value: unknown;
  updatedAt: string;
}

// --- V5 Multi-Account & Authentication Tables (non-destructive) ---
export type AuthProviderType = "guest" | "email" | "google" | "local";

export interface LocalUserRecord {
  id?: number;
  uid: string;
  email?: string;
  displayName: string;
  photoURL?: string;
  authProvider: AuthProviderType;
  passwordHash?: string; // Only populated for offline/local-only accounts
  createdAt: string;
  lastActive: string;
  isAnonymous: boolean;
}

export interface LocalAccountSnapshot {
  uid: string; // Primary key
  profiles: LocalPlayerProfile[];
  resources: LocalResourceRecord[];
  characters: LocalCharacterRecord[];
  characterProgression: LocalCharacterProgression[];
  weapons: LocalWeaponRecord[];
  artifacts: LocalArtifactRecord[];
  wishHistory: LocalWishHistoryRecord[];
  bannerTracking: LocalBannerTracking[];
  characterTargets: LocalCharacterTargetRecord[];
  wishAllocations: LocalWishAllocationRecord[];
  teams: LocalTeamRecord[];
  updatedAt: string;
}

export const GUEST_UID = "guest";

export class CharacterGetterLocalDB extends Dexie {
  // V1 tables (kept intact for safe schema upgrades)
  player_profiles!: Table<LocalPlayerProfile, string>;
  player_targets!: Table<LocalPlayerTarget, number>;
  player_inventory!: Table<LocalPlayerInventory, number>;
  player_equipped_builds!: Table<LocalEquippedBuild, number>;
  player_pity!: Table<LocalPityTracker, number>;
  radar_watchlists!: Table<LocalRadarWatchlist, number>;

  // V2-V4 canonical tables
  profiles!: Table<LocalPlayerProfile, string>;
  resources!: Table<LocalResourceRecord, string>;
  characters!: Table<LocalCharacterRecord, string>;
  characterProgression!: Table<LocalCharacterProgression, string>;
  weapons!: Table<LocalWeaponRecord, string>;
  artifacts!: Table<LocalArtifactRecord, string>;
  wishHistory!: Table<LocalWishHistoryRecord, number>;
  bannerTracking!: Table<LocalBannerTracking, string>;
  pullTargets!: Table<LocalPlayerTarget, number>;
  characterTargets!: Table<LocalCharacterTargetRecord, string>;
  wishAllocations!: Table<LocalWishAllocationRecord, string>;
  builds!: Table<LocalEquippedBuild, number>;
  teams!: Table<LocalTeamRecord, number>;
  settings!: Table<LocalSettingRecord, string>;

  // V5 multi-account tables
  users!: Table<LocalUserRecord, number>;
  accountSnapshots!: Table<LocalAccountSnapshot, string>;

  constructor(dbName = "CharacterGetterLocalDB") {
    super(dbName);

    this.version(1).stores({
      player_profiles: "id, updatedAt",
      player_targets: "++id, characterId, priority, targetVersion",
      player_inventory: "++id, itemId, category",
      player_equipped_builds: "++id, characterId, playstyleId",
      player_pity: "++id, bannerType",
      radar_watchlists: "++id, characterId",
    });

    this.version(2).stores({
      // Preserve v1 tables
      player_profiles: "id, updatedAt",
      player_targets: "++id, characterId, priority, targetVersion",
      player_inventory: "++id, itemId, category",
      player_equipped_builds: "++id, characterId, playstyleId",
      player_pity: "++id, bannerType",
      radar_watchlists: "++id, characterId",
      // V2 canonical tables
      profiles: "id, updatedAt",
      resources: "itemId, category, updatedAt",
      characters: "characterId, owned, updatedAt",
      characterProgression: "characterId, updatedAt",
      weapons: "id, weaponId, equippedTo, updatedAt",
      artifacts: "id, setName, slot, equippedTo, updatedAt",
      wishHistory: "++id, bannerType, timestamp, characterId, rarity",
      bannerTracking: "bannerType, updatedAt",
      pullTargets: "++id, characterId, priority, targetVersion",
      builds: "++id, characterId, playstyleId, updatedAt",
      teams: "++id, name, updatedAt",
      settings: "key, updatedAt",
    });

    // V3: Add compound indexes [bannerType+timestamp] & [bannerType+rarity] on wishHistory
    // for instant filtered tab queries across thousands of logged pulls (preserves all data).
    this.version(3).stores({
      player_profiles: "id, updatedAt",
      player_targets: "++id, characterId, priority, targetVersion",
      player_inventory: "++id, itemId, category",
      player_equipped_builds: "++id, characterId, playstyleId",
      player_pity: "++id, bannerType",
      radar_watchlists: "++id, characterId",
      profiles: "id, updatedAt",
      resources: "itemId, category, updatedAt",
      characters: "characterId, owned, updatedAt",
      characterProgression: "characterId, updatedAt",
      weapons: "id, weaponId, equippedTo, updatedAt",
      artifacts: "id, setName, slot, equippedTo, updatedAt",
      wishHistory: "++id, bannerType, timestamp, [bannerType+timestamp], characterId, rarity, [bannerType+rarity]",
      bannerTracking: "bannerType, updatedAt",
      pullTargets: "++id, characterId, priority, targetVersion",
      builds: "++id, characterId, playstyleId, updatedAt",
      teams: "++id, name, updatedAt",
      settings: "key, updatedAt",
    });

    // V4: Add Multi-Character Target & Wish Allocation tables (preserves all V1-V3 player data)
    this.version(4).stores({
      player_profiles: "id, updatedAt",
      player_targets: "++id, characterId, priority, targetVersion",
      player_inventory: "++id, itemId, category",
      player_equipped_builds: "++id, characterId, playstyleId",
      player_pity: "++id, bannerType",
      radar_watchlists: "++id, characterId",
      profiles: "id, updatedAt",
      resources: "itemId, category, updatedAt",
      characters: "characterId, owned, updatedAt",
      characterProgression: "characterId, updatedAt",
      weapons: "id, weaponId, equippedTo, updatedAt",
      artifacts: "id, setName, slot, equippedTo, updatedAt",
      wishHistory: "++id, bannerType, timestamp, [bannerType+timestamp], characterId, rarity, [bannerType+rarity]",
      bannerTracking: "bannerType, updatedAt",
      pullTargets: "++id, characterId, priority, targetVersion",
      characterTargets: "id, characterId, priority, sortOrder, status, updatedAt",
      wishAllocations: "targetId, updatedAt",
      builds: "++id, characterId, playstyleId, updatedAt",
      teams: "++id, name, updatedAt",
      settings: "key, updatedAt",
    });

    // V5: Non-destructive Multi-Account & Auth upgrade (preserves all V1-V4 player data;
    // existing unauthenticated data defaults to the "guest" Local Guest profile).
    this.version(5)
      .stores({
        player_profiles: "id, updatedAt",
        player_targets: "++id, characterId, priority, targetVersion",
        player_inventory: "++id, itemId, category",
        player_equipped_builds: "++id, characterId, playstyleId",
        player_pity: "++id, bannerType",
        radar_watchlists: "++id, characterId",
        profiles: "id, userId, updatedAt",
        resources: "itemId, userId, category, updatedAt",
        characters: "characterId, owned, updatedAt",
        characterProgression: "characterId, updatedAt",
        weapons: "id, weaponId, equippedTo, updatedAt",
        artifacts: "id, setName, slot, equippedTo, updatedAt",
        wishHistory:
          "++id, userId, bannerType, timestamp, [bannerType+timestamp], characterId, rarity, [bannerType+rarity]",
        bannerTracking: "bannerType, userId, updatedAt",
        pullTargets: "++id, characterId, priority, targetVersion",
        characterTargets: "id, userId, characterId, priority, sortOrder, status, updatedAt",
        wishAllocations: "targetId, updatedAt",
        builds: "++id, characterId, playstyleId, updatedAt",
        teams: "++id, name, updatedAt",
        settings: "key, updatedAt",
        users: "++id, &uid, email, displayName, photoURL, createdAt, lastActive, isAnonymous",
        accountSnapshots: "uid, updatedAt",
      })
      .upgrade(async (tx) => {
        const now = new Date().toISOString();
        const usersTable = tx.table<LocalUserRecord, number>("users");
        const existingGuest = await usersTable.where("uid").equals(GUEST_UID).first();
        if (!existingGuest) {
          await usersTable.add({
            uid: GUEST_UID,
            displayName: "Local Guest",
            authProvider: "guest",
            createdAt: now,
            lastActive: now,
            isAnonymous: true,
          });
        }

        // Tag existing unauthenticated records as belonging to the default guest profile
        await tx.table("profiles").toCollection().modify((rec: LocalPlayerProfile) => {
          if (!rec.userId) rec.userId = GUEST_UID;
        });
        await tx.table("resources").toCollection().modify((rec: LocalResourceRecord) => {
          if (!rec.userId) rec.userId = GUEST_UID;
        });
        await tx.table("wishHistory").toCollection().modify((rec: LocalWishHistoryRecord) => {
          if (!rec.userId) rec.userId = GUEST_UID;
        });
        await tx.table("bannerTracking").toCollection().modify((rec: LocalBannerTracking) => {
          if (!rec.userId) rec.userId = GUEST_UID;
        });
        await tx.table("characterTargets").toCollection().modify((rec: LocalCharacterTargetRecord) => {
          if (!rec.userId) rec.userId = GUEST_UID;
        });
      });
  }
}

// Singleton for browser environment
export const localDb =
  typeof window !== "undefined"
    ? new CharacterGetterLocalDB()
    : (null as unknown as CharacterGetterLocalDB);
