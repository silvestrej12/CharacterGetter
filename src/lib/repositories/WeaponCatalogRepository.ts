import { collection, getDocs } from "firebase/firestore";
import { firestoreDb, isFirebaseConfigured } from "@/lib/firebase/client";
import {
  WEAPON_CATALOG,
  WeaponDefinition,
  WeaponLevelBreakpoint,
  WeaponType,
} from "@/lib/data/weapon-catalog";
import { GENSHIN_DB_WEAPONS, GenshinDbWeaponEntry } from "@/lib/data/genshin-db-catalog";
import { getGiLoadoutsWeaponIcon } from "@/lib/data/gi-loadouts-weapon-icons";

const CACHE_KEY = "cg_shared_weapon_catalog_v3";

function normalizeWeaponNameKey(name: string): string {
  return name.trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ");
}

function mergeWeaponRecords(a: SharedWeaponSummary, b: SharedWeaponSummary): SharedWeaponSummary {
  return {
    ...a,
    ...b,
    // Preserve richer metadata from whichever record has it
    id: a.id || b.id,
    iconUrl: a.iconUrl ?? b.iconUrl,
    baseAtk: a.baseAtk ?? b.baseAtk,
    secondaryStatType: a.secondaryStatType ?? b.secondaryStatType,
    secondaryStatValue: a.secondaryStatValue ?? b.secondaryStatValue,
    description: a.description ?? b.description,
    passiveName: a.passiveName ?? b.passiveName,
    passiveDescription: a.passiveDescription ?? b.passiveDescription,
    refinementValues: a.refinementValues ?? b.refinementValues,
    breakpoints: (a.breakpoints?.length ?? 0) >= (b.breakpoints?.length ?? 0) ? a.breakpoints : b.breakpoints,
    ascensionMaterials: a.ascensionMaterials ?? b.ascensionMaterials,
    gameVersion: a.gameVersion ?? b.gameVersion,
    source: a.source ?? b.source,
  };
}

function deduplicateWeapons(weapons: SharedWeaponSummary[]): SharedWeaponSummary[] {
  const byName = new Map<string, SharedWeaponSummary>();
  for (const w of weapons) {
    const key = normalizeWeaponNameKey(w.name || w.id);
    const existing = byName.get(key);
    if (!existing) {
      byName.set(key, w);
    } else {
      byName.set(key, mergeWeaponRecords(existing, w));
    }
  }
  return Array.from(byName.values());
}

export interface SharedWeaponSummary {
  id: string;
  name: string;
  weaponType: WeaponType | string;
  rarity: number;
  baseAtk?: number;
  secondaryStatType?: string;
  secondaryStatValue?: string;
  description?: string;
  passiveName?: string;
  passiveDescription?: string;
  refinementValues?: Record<number, string>;
  breakpoints?: WeaponLevelBreakpoint[];
  ascensionMaterials?: Record<number, { itemId: string; quantity: number }[]>;
  iconUrl?: string;
  gameVersion?: string;
  source?: string;
}

type WeaponFetchResult = {
  weapons: SharedWeaponSummary[];
  source: "firestore" | "cache" | "builtin";
};

const GENSHIN_DB_BY_ID = new Map(GENSHIN_DB_WEAPONS.map((w) => [w.id, w]));
const GENSHIN_DB_BY_NAME = new Map(
  GENSHIN_DB_WEAPONS.map((w) => [w.name.trim().toLowerCase(), w])
);

function findBuiltinMatch(id: string, name?: string): WeaponDefinition | undefined {
  const byId = WEAPON_CATALOG.find((w) => w.id === id);
  if (byId) return byId;
  if (!name) return undefined;
  const normalized = name.trim().toLowerCase();
  return WEAPON_CATALOG.find((w) => w.name.toLowerCase() === normalized);
}

function findGenshinDbMatch(id: string, name?: string): GenshinDbWeaponEntry | undefined {
  const byId = GENSHIN_DB_BY_ID.get(id);
  if (byId) return byId;
  if (!name) return undefined;
  return GENSHIN_DB_BY_NAME.get(name.trim().toLowerCase());
}

function enrichWeaponSummary(raw: SharedWeaponSummary): SharedWeaponSummary {
  const gdb = findGenshinDbMatch(raw.id, raw.name);
  const builtin = findBuiltinMatch(raw.id, raw.name);
  const lv1 = builtin?.breakpoints?.[0];
  const lvMax = builtin?.breakpoints?.[builtin.breakpoints.length - 1];
  const secType = raw.secondaryStatType ?? gdb?.secondaryStatType ?? builtin?.secondaryStatType;
  const isFlat = secType === "Elemental Mastery";
  const formatSec = (v: number) => (isFlat ? String(Math.round(v)) : `${v}%`);

  return {
    ...raw,
    iconUrl: getGiLoadoutsWeaponIcon(raw.name) ?? raw.iconUrl ?? gdb?.iconUrl,
    baseAtk: raw.baseAtk ?? gdb?.baseAtk ?? lvMax?.baseAtk ?? lv1?.baseAtk,
    secondaryStatType: secType,
    secondaryStatValue:
      raw.secondaryStatValue ??
      gdb?.secondaryStatValue ??
      (lvMax ? formatSec(lvMax.secondaryStatValue) : lv1 ? formatSec(lv1.secondaryStatValue) : undefined),
    description: raw.description ?? gdb?.description,
    passiveName: raw.passiveName ?? gdb?.passiveName ?? builtin?.passiveName,
    passiveDescription:
      raw.passiveDescription ?? gdb?.passiveDescription ?? builtin?.passiveDescription,
    refinementValues:
      raw.refinementValues ?? gdb?.refinementValues ?? builtin?.refinementValues,
    breakpoints: raw.breakpoints ?? gdb?.breakpoints ?? builtin?.breakpoints,
    ascensionMaterials: raw.ascensionMaterials ?? builtin?.ascensionMaterials,
    gameVersion: raw.gameVersion ?? gdb?.gameVersion ?? builtin?.gameVersion,
    source: raw.source ?? gdb?.source ?? builtin?.source,
  };
}

function buildBuiltinWeapons(): SharedWeaponSummary[] {
  const byId = new Map<string, SharedWeaponSummary>();

  for (const w of GENSHIN_DB_WEAPONS) {
    byId.set(w.id, enrichWeaponSummary(w));
  }

  for (const w of WEAPON_CATALOG) {
    const existing = byId.get(w.id);
    byId.set(
      w.id,
      enrichWeaponSummary({
        ...(existing ?? {}),
        id: w.id,
        name: w.name,
        weaponType: w.weaponType,
        rarity: w.rarity,
        secondaryStatType: w.secondaryStatType,
        passiveName: w.passiveName,
        passiveDescription: w.passiveDescription,
        refinementValues: w.refinementValues,
        breakpoints: w.breakpoints,
        ascensionMaterials: w.ascensionMaterials,
        gameVersion: w.gameVersion,
        source: w.source,
      })
    );
  }

  return deduplicateWeapons(Array.from(byId.values()));
}

export class WeaponCatalogRepository {
  private memoryCache: WeaponFetchResult | null = null;
  private inflight: Promise<WeaponFetchResult> | null = null;

  async getWeapons(forceRefresh = false): Promise<WeaponFetchResult> {
    if (!forceRefresh && this.memoryCache) {
      return this.memoryCache;
    }
    if (!forceRefresh && this.inflight) {
      return this.inflight;
    }

    this.inflight = this.fetchWeapons().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchWeapons(): Promise<WeaponFetchResult> {
    if (isFirebaseConfigured && firestoreDb) {
      try {
        const snap = await getDocs(collection(firestoreDb, "weapons"));
        if (!snap.empty) {
          const weapons = deduplicateWeapons(
            snap.docs.map((d) => {
              const data = d.data() as Omit<SharedWeaponSummary, "id">;
              return enrichWeaponSummary({
                id: d.id,
                ...data,
              });
            })
          );
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ cachedAt: new Date().toISOString(), weapons }));
          } catch {
            // ignore quota errors
          }
          const result: WeaponFetchResult = { weapons, source: "firestore" };
          this.memoryCache = result;
          return result;
        }
      } catch {
        // offline fallback
      }
    }

    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { weapons?: SharedWeaponSummary[] };
        if (Array.isArray(parsed.weapons) && parsed.weapons.length > 0) {
          const result: WeaponFetchResult = {
            weapons: deduplicateWeapons(parsed.weapons.map((w) => enrichWeaponSummary(w))),
            source: "cache",
          };
          this.memoryCache = result;
          return result;
        }
      }
    } catch {
      // ignore
    }

    const result: WeaponFetchResult = {
      weapons: buildBuiltinWeapons(),
      source: "builtin",
    };
    this.memoryCache = result;
    return result;
  }
}

export const weaponCatalogRepo = new WeaponCatalogRepository();
