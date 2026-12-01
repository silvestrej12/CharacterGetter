import rawWeapons from "./generated/genshin-db-weapons.json";
import rawCharacters from "./generated/genshin-db-characters.json";
import { getGiLoadoutsWeaponIcon } from "@/lib/data/gi-loadouts-weapon-icons";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import type { GameCharacterType } from "@/lib/data/schemas";
import type { WeaponLevelBreakpoint } from "@/lib/data/weapon-catalog";

export interface GenshinDbWeaponEntry {
  id: string;
  name: string;
  weaponType: string;
  rarity: number;
  baseAtk?: number;
  secondaryStatType?: string;
  secondaryStatValue?: string;
  description?: string;
  passiveName?: string;
  passiveDescription?: string;
  refinementValues?: Record<number, string>;
  breakpoints?: WeaponLevelBreakpoint[];
  iconUrl?: string;
  gameVersion?: string;
  source?: string;
}

export const GENSHIN_DB_WEAPONS: GenshinDbWeaponEntry[] = (
  rawWeapons as GenshinDbWeaponEntry[]
).map((w) => ({
  ...w,
  iconUrl: getGiLoadoutsWeaponIcon(w.name) ?? w.iconUrl,
}));

const VALID_REGIONS = new Set([
  "Mondstadt",
  "Liyue",
  "Inazuma",
  "Sumeru",
  "Fontaine",
  "Natlan",
  "Snezhnaya",
  "Other",
]);

type RawCharacter = {
  id: string;
  name: string;
  title?: string;
  element: string;
  weaponType: string;
  rarity: 4 | 5;
  region?: string;
  portraitUrl?: string;
  releaseVersion?: string;
};

export const GENSHIN_DB_CHARACTERS: GameCharacterType[] = (() => {
  const byId = new Map<string, GameCharacterType>();

  for (const canonical of CANONICAL_CHARACTERS) {
    byId.set(canonical.id, canonical);
  }

  for (const rc of rawCharacters as RawCharacter[]) {
    const existing = byId.get(rc.id);
    const region = rc.region && VALID_REGIONS.has(rc.region) ? rc.region : "Other";
    const merged = {
      ...(existing ?? {}),
      id: rc.id,
      name: existing?.name ?? rc.name,
      title: existing?.title || rc.title || "",
      element: (existing?.element ?? rc.element) as GameCharacterType["element"],
      weaponType: (existing?.weaponType ?? rc.weaponType) as GameCharacterType["weaponType"],
      rarity: existing?.rarity ?? rc.rarity,
      region: (existing?.region ?? region) as GameCharacterType["region"],
      releaseVersion: existing?.releaseVersion ?? rc.releaseVersion,
      iconUrl: existing?.iconUrl ?? rc.portraitUrl,
      portraitUrl: rc.portraitUrl,
    } as GameCharacterType & { portraitUrl?: string };

    byId.set(rc.id, merged);
  }

  return Array.from(byId.values());
})();
