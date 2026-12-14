// Centralized shared Resource Catalog & Character/Weapon material mappings.
// Pure game reference data (sourced from genshin-db + Enka.Network UI) — NO player quantities here.

import generatedResources from "./generated/genshin-db-resources.json";
import generatedCharacterMaterials from "./generated/genshin-db-character-materials.json";
import generatedWeaponMaterials from "./generated/genshin-db-weapon-materials.json";
import {
  BETA_CHARACTER_MATERIAL_MAPS,
  BETA_RESOURCE_DEFINITIONS,
} from "./beta-character-materials";

export type ResourceCategory =
  | "currency"
  | "exp"
  | "weapon_exp"
  | "ascension_gem"
  | "boss_material"
  | "talent_book"
  | "talent_boss"
  | "crown"
  | "local_specialty"
  | "common_material"
  | "weapon_material";

export interface ResourceDefinition {
  id: string;
  itemIdNum?: number;
  name: string;
  category: ResourceCategory;
  subcategory?: string;
  rarity: number;
  description: string;
  iconUrl?: string;
  icon: string; // lucide fallback icon name
  color: string; // tailwind color key
  domainName?: string;
  bossName?: string;
  farmingDays?: string[];
  sources?: string[];
  associatedCharacters?: string[];
  associatedWeapons?: string[];
  gameVersion?: string;
  source?: string;
}

export interface MaterialCostEntry {
  resourceId: string;
  name: string;
  count: number;
}

export interface CharacterMaterialMap {
  characterId: string;
  characterName: string;
  ascensionCosts: Record<string, MaterialCostEntry[]>;
  talentCosts: Record<string, MaterialCostEntry[]>;
  talentBookIds: string[];
  normalBossMaterialId?: string;
  weeklyBossMaterialId?: string;
  localSpecialtyId?: string;
  farmingDays?: string[];
  domainName?: string;
  dataSource?: "shared-catalog" | "project-amber" | "beta-datamine";
  dataSourceLabel?: string;
}

export interface WeaponMaterialMap {
  weaponId: string;
  weaponName: string;
  ascensionCosts: Record<string, MaterialCostEntry[]>;
  domainMaterialIds: string[];
  farmingDays?: string[];
  domainName?: string;
}

export interface MaterialRequirementSummary {
  resourceId: string;
  name: string;
  category: ResourceCategory;
  rarity: number;
  iconUrl?: string;
  required: number;
  owned: number;
  missing: number;
  domainName?: string;
  bossName?: string;
  farmingDays?: string[];
}

export const RESOURCE_CATALOG_VERSION = "5.2.15";

export const RESOURCE_CATALOGUE: ResourceDefinition[] =
  generatedResources as unknown as ResourceDefinition[];

export const CHARACTER_MATERIAL_MAPS: Record<string, CharacterMaterialMap> = {
  ...(generatedCharacterMaterials as unknown as Record<string, CharacterMaterialMap>),
  ...BETA_CHARACTER_MATERIAL_MAPS,
};

export const WEAPON_MATERIAL_MAPS: Record<string, WeaponMaterialMap> =
  generatedWeaponMaterials as unknown as Record<string, WeaponMaterialMap>;

const RESOURCE_BY_ID = new Map<string, ResourceDefinition>(
  RESOURCE_CATALOGUE.map((r) => [r.id, r])
);

for (const betaDef of BETA_RESOURCE_DEFINITIONS) {
  if (!RESOURCE_BY_ID.has(betaDef.id)) {
    RESOURCE_BY_ID.set(betaDef.id, betaDef);
  }
}

/**
 * Registers newly discovered materials fetched live from Project Amber / CN datamine APIs
 * so `getResourceById()` and `<ResourceIcon>` resolve their names & icons seamlessly.
 */
export function registerDynamicResources(defs: ResourceDefinition[]): void {
  for (const def of defs) {
    if (!RESOURCE_BY_ID.has(def.id)) {
      RESOURCE_BY_ID.set(def.id, def);
    }
  }
}

/** Legacy snake_case or alias resource IDs mapped to canonical kebab-case IDs. */
export const LEGACY_RESOURCE_ID_MAP: Record<string, string> = {
  crown_of_insight: "crown-of-insight",
  intertwined_fate: "intertwined-fate",
  acquaint_fate: "acquaint-fate",
  heros_wit: "heros-wit",
  primogem: "primogems",
};

export function normalizeResourceId(id: string): string {
  const trimmed = id.trim().toLowerCase();
  if (LEGACY_RESOURCE_ID_MAP[trimmed]) return LEGACY_RESOURCE_ID_MAP[trimmed];
  if (RESOURCE_BY_ID.has(trimmed)) return trimmed;
  const kebab = trimmed.replace(/[’']/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
  return LEGACY_RESOURCE_ID_MAP[kebab] ?? kebab;
}

export function getResourceById(id: string): ResourceDefinition | undefined {
  return RESOURCE_BY_ID.get(normalizeResourceId(id));
}

export function getResourcesByCategory(category: ResourceCategory): ResourceDefinition[] {
  return RESOURCE_CATALOGUE.filter((r) => r.category === category);
}

export function getCharacterMaterialMap(characterId: string): CharacterMaterialMap | undefined {
  const key = characterId.trim().toLowerCase();
  return CHARACTER_MATERIAL_MAPS[key];
}

export function getWeaponMaterialMap(weaponId: string): WeaponMaterialMap | undefined {
  const key = weaponId.trim().toLowerCase();
  return WEAPON_MATERIAL_MAPS[key];
}

/**
 * Calculates exact required and missing materials for a character's ascension phases
 * and each individual talent (Normal / Skill / Burst) against local player inventory.
 */
export function calculateCharacterMaterialRequirements(input: {
  characterId: string;
  currentAscension: number;
  targetAscension: number;
  currentTalents: [number, number, number];
  targetTalents: [number, number, number];
  ownedByResourceId: ReadonlyMap<string, number>;
  matMapOverride?: CharacterMaterialMap;
}): MaterialRequirementSummary[] {
  const matMap = input.matMapOverride ?? getCharacterMaterialMap(input.characterId);
  if (!matMap) return [];

  const totals = new Map<string, { name: string; required: number }>();

  const addCost = (entry: MaterialCostEntry) => {
    const rid = normalizeResourceId(entry.resourceId);
    const prev = totals.get(rid);
    if (prev) {
      prev.required += entry.count;
    } else {
      totals.set(rid, { name: entry.name, required: entry.count });
    }
  };

  // Ascension phases strictly between currentAscension and targetAscension
  const startAsc = Math.max(0, Math.min(6, input.currentAscension));
  const endAsc = Math.max(startAsc, Math.min(6, input.targetAscension));
  for (let phase = startAsc + 1; phase <= endAsc; phase++) {
    const items = matMap.ascensionCosts[`ascend${phase}`];
    if (items) items.forEach(addCost);
  }

  // Talent levels independently for Normal, Skill, Burst
  for (let i = 0; i < 3; i++) {
    const cur = Math.max(1, Math.min(10, input.currentTalents[i]));
    const tgt = Math.max(cur, Math.min(10, input.targetTalents[i]));
    for (let lvl = cur + 1; lvl <= tgt; lvl++) {
      const items = matMap.talentCosts[`lvl${lvl}`];
      if (items) items.forEach(addCost);
    }
  }

  return Array.from(totals.entries())
    .map(([resourceId, { name, required }]) => {
      const def = getResourceById(resourceId);
      const owned = input.ownedByResourceId.get(resourceId) ?? 0;
      return {
        resourceId,
        name: def?.name ?? name,
        category: def?.category ?? "common_material",
        rarity: def?.rarity ?? 1,
        iconUrl: def?.iconUrl,
        required,
        owned,
        missing: Math.max(0, required - owned),
        domainName: def?.domainName,
        bossName: def?.bossName,
        farmingDays: def?.farmingDays,
      };
    })
    .sort((a, b) => b.rarity - a.rarity || b.missing - a.missing || a.name.localeCompare(b.name));
}

/**
 * Calculates exact required and missing weapon ascension materials
 * between currentAscension and targetAscension against local player inventory.
 */
export function calculateWeaponMaterialRequirements(input: {
  weaponId: string;
  currentAscension: number;
  targetAscension: number;
  ownedByResourceId: ReadonlyMap<string, number>;
}): MaterialRequirementSummary[] {
  const matMap = getWeaponMaterialMap(input.weaponId);
  if (!matMap) return [];

  const totals = new Map<string, { name: string; required: number }>();

  const startAsc = Math.max(0, Math.min(6, input.currentAscension));
  const endAsc = Math.max(startAsc, Math.min(6, input.targetAscension));
  for (let phase = startAsc + 1; phase <= endAsc; phase++) {
    const items = matMap.ascensionCosts[`ascend${phase}`];
    if (!items) continue;
    for (const entry of items) {
      const rid = normalizeResourceId(entry.resourceId);
      const prev = totals.get(rid);
      if (prev) prev.required += entry.count;
      else totals.set(rid, { name: entry.name, required: entry.count });
    }
  }

  return Array.from(totals.entries())
    .map(([resourceId, { name, required }]) => {
      const def = getResourceById(resourceId);
      const owned = input.ownedByResourceId.get(resourceId) ?? 0;
      return {
        resourceId,
        name: def?.name ?? name,
        category: def?.category ?? "weapon_material",
        rarity: def?.rarity ?? 1,
        iconUrl: def?.iconUrl,
        required,
        owned,
        missing: Math.max(0, required - owned),
        domainName: def?.domainName,
        bossName: def?.bossName,
        farmingDays: def?.farmingDays,
      };
    })
    .sort((a, b) => b.rarity - a.rarity || b.missing - a.missing || a.name.localeCompare(b.name));
}
