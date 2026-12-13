import {
  ASCENSION_COSTS_4STAR,
  ASCENSION_COSTS_5STAR,
  TALENT_COSTS,
} from "./progression-data";

// Canonical resource catalogue — game reference data only, no player quantities here

export type ResourceCategory =
  | "currency"
  | "exp"
  | "ascension_gem"
  | "boss_material"
  | "talent_book"
  | "talent_boss"
  | "local_specialty"
  | "common_material"
  | "weapon_material";

export interface ResourceDefinition {
  id: string;
  name: string;
  category: ResourceCategory;
  description: string;
  icon: string; // lucide icon name
  color: string; // tailwind color class
}

export type ResourceEntry = ResourceDefinition & {
  quantity: number;
  target: number;
};

export const RESOURCE_CATEGORY_LABELS: Record<ResourceCategory, string> = {
  currency: "Currency",
  exp: "EXP Books",
  ascension_gem: "Ascension Gems",
  talent_book: "Talent Books",
  talent_boss: "Boss Materials & Crowns",
  boss_material: "Boss Materials",
  local_specialty: "Local Specialties",
  common_material: "Common Materials",
  weapon_material: "Weapon Materials",
};

export const RESOURCE_CATALOGUE: ResourceDefinition[] = [
  // ── Currency ─────────────────────────────────────────────────────────
  { id: "mora", name: "Mora", category: "currency", description: "Primary in-game currency used for virtually all upgrades.", icon: "Coins", color: "amber" },
  { id: "primogems", name: "Primogems", category: "currency", description: "Premium currency used to obtain Intertwined Fates.", icon: "Gem", color: "blue" },
  { id: "intertwined-fate", name: "Intertwined Fate", category: "currency", description: "Used on Character and Weapon Event Wishes.", icon: "Sparkles", color: "purple" },

  // ── EXP Books ────────────────────────────────────────────────────────
  { id: "heros-wit", name: "Hero's Wit", category: "exp", description: "Provides 20,000 Character EXP.", icon: "BookOpen", color: "orange" },
  { id: "adventurers-experience", name: "Adventurer's Experience", category: "exp", description: "Provides 5,000 Character EXP.", icon: "BookOpen", color: "blue" },
  { id: "wanderers-advice", name: "Wanderer's Advice", category: "exp", description: "Provides 1,000 Character EXP.", icon: "BookOpen", color: "teal" },

  // ── Ascension Gems ───────────────────────────────────────────────────
  { id: "agnidus-agate-chunk", name: "Agnidus Agate Chunk", category: "ascension_gem", description: "Pyro ascension gem (Chunk tier).", icon: "Gem", color: "red" },
  { id: "varunada-lazurite-chunk", name: "Varunada Lazurite Chunk", category: "ascension_gem", description: "Hydro ascension gem (Chunk tier).", icon: "Gem", color: "blue" },
  { id: "vayuda-turquoise-chunk", name: "Vayuda Turquoise Chunk", category: "ascension_gem", description: "Anemo ascension gem (Chunk tier).", icon: "Gem", color: "teal" },
  { id: "vajrada-amethyst-chunk", name: "Vajrada Amethyst Chunk", category: "ascension_gem", description: "Electro ascension gem (Chunk tier).", icon: "Gem", color: "purple" },
  { id: "nagadus-emerald-chunk", name: "Nagadus Emerald Chunk", category: "ascension_gem", description: "Dendro ascension gem (Chunk tier).", icon: "Gem", color: "green" },
  { id: "shivada-jade-chunk", name: "Shivada Jade Chunk", category: "ascension_gem", description: "Cryo ascension gem (Chunk tier).", icon: "Gem", color: "sky" },
  { id: "prithiva-topaz-chunk", name: "Prithiva Topaz Chunk", category: "ascension_gem", description: "Geo ascension gem (Chunk tier).", icon: "Gem", color: "yellow" },

  // ── Talent Books ─────────────────────────────────────────────────────
  { id: "teachings-of-freedom", name: "Teachings of Freedom", category: "talent_book", description: "Mon/Thu talent book — Freedom series.", icon: "BookOpen", color: "teal" },
  { id: "guide-to-freedom", name: "Guide to Freedom", category: "talent_book", description: "Mon/Thu talent book — Freedom series (★★★).", icon: "BookOpen", color: "teal" },
  { id: "philosophies-of-freedom", name: "Philosophies of Freedom", category: "talent_book", description: "Mon/Thu talent book — Freedom series (★★★★).", icon: "BookOpen", color: "teal" },
  { id: "teachings-of-ballad", name: "Teachings of Ballad", category: "talent_book", description: "Wed/Sat talent book — Ballad series.", icon: "BookOpen", color: "purple" },
  { id: "guide-to-ballad", name: "Guide to Ballad", category: "talent_book", description: "Wed/Sat talent book — Ballad series (★★★).", icon: "BookOpen", color: "purple" },
  { id: "philosophies-of-ballad", name: "Philosophies of Ballad", category: "talent_book", description: "Wed/Sat talent book — Ballad series (★★★★).", icon: "BookOpen", color: "purple" },
  { id: "teachings-of-gold", name: "Teachings of Gold", category: "talent_book", description: "Tue/Fri talent book — Gold series.", icon: "BookOpen", color: "amber" },
  { id: "guide-to-gold", name: "Guide to Gold", category: "talent_book", description: "Tue/Fri talent book — Gold series (★★★).", icon: "BookOpen", color: "amber" },
  { id: "philosophies-of-gold", name: "Philosophies of Gold", category: "talent_book", description: "Tue/Fri talent book — Gold series (★★★★).", icon: "BookOpen", color: "amber" },

  // ── Boss / Crown ──────────────────────────────────────────────────────
  { id: "crown-of-insight", name: "Crown of Insight", category: "talent_boss", description: "Required to level any talent from 9 to 10.", icon: "Crown", color: "gold" },
  { id: "shadow-of-the-warrior", name: "Shadow of the Warrior", category: "talent_boss", description: "Raiden Shogun talent boss drop.", icon: "Zap", color: "purple" },
  { id: "tail-of-boreas", name: "Tail of Boreas", category: "talent_boss", description: "Wolf of the North weekly drop.", icon: "Wind", color: "sky" },
];

export function getResourceById(id: string): ResourceDefinition | undefined {
  return RESOURCE_CATALOGUE.find((r) => r.id === id);
}

export function getResourcesByCategory(category: ResourceCategory): ResourceDefinition[] {
  return RESOURCE_CATALOGUE.filter((r) => r.category === category);
}

const ELEMENT_TO_GEM_ID: Record<string, string> = {
  Pyro: "agnidus-agate-chunk",
  Hydro: "varunada-lazurite-chunk",
  Anemo: "vayuda-turquoise-chunk",
  Electro: "vajrada-amethyst-chunk",
  Dendro: "nagadus-emerald-chunk",
  Cryo: "shivada-jade-chunk",
  Geo: "prithiva-topaz-chunk",
};

const ASCENSION_EXP_BOOKS_PER_PHASE: Record<number, number> = {
  1: 6,
  2: 29,
  3: 29,
  4: 43,
  5: 60,
  6: 171,
};

function resolveTalentBookSeries(element: string): "freedom" | "ballad" | "gold" {
  if (element === "Geo" || element === "Pyro") return "gold";
  if (element === "Electro" || element === "Hydro") return "ballad";
  return "freedom";
}

/**
 * Builds the exact `ResourceEntry[]` progression list (same type as the Resources page)
 * for a character from current ascension/talents to target ascension/talents, hydrated with
 * the player's current Dexie resource quantities.
 */
export function buildCharacterMaterialProgressionEntries(input: {
  element: string;
  rarity: 4 | 5;
  currentAscension: number;
  targetAscension: number;
  currentTalents: [number, number, number];
  targetTalents: [number, number, number];
  storedResources: Array<{ itemId: string; quantity: number }>;
}): ResourceEntry[] {
  const ownedById = new Map<string, number>();
  for (const r of input.storedResources) {
    ownedById.set(r.itemId, r.quantity);
  }

  const startAsc = Math.max(0, Math.min(6, Math.floor(input.currentAscension)));
  const endAsc = Math.max(startAsc, Math.min(6, Math.floor(input.targetAscension)));
  const ascTable = input.rarity === 5 ? ASCENSION_COSTS_5STAR : ASCENSION_COSTS_4STAR;

  let totalMora = 0;
  let totalHerosWit = 0;
  let totalGemChunkEquiv = 0;

  for (let phase = startAsc + 1; phase <= endAsc; phase++) {
    const row = ascTable.find((r) => r.phase === phase);
    if (!row) continue;
    totalMora += row.mora;
    totalHerosWit += ASCENSION_EXP_BOOKS_PER_PHASE[phase] ?? 0;
    totalGemChunkEquiv +=
      row.gemSliver / 9 + row.gemFragment / 3 + row.gemChunk + row.gemGemstone * 3;
  }

  let totalTeachings = 0;
  let totalGuides = 0;
  let totalPhilosophies = 0;
  let totalWeeklyDrops = 0;
  let totalCrowns = 0;

  for (let i = 0; i < 3; i++) {
    const cur = Math.max(1, Math.min(10, Math.floor(input.currentTalents[i])));
    const tgt = Math.max(cur, Math.min(10, Math.floor(input.targetTalents[i])));
    for (let lv = cur + 1; lv <= tgt; lv++) {
      const row = TALENT_COSTS.find((t) => t.level === lv);
      if (!row) continue;
      totalMora += row.mora;
      totalTeachings += row.teachingBooks;
      totalGuides += row.guideBooks;
      totalPhilosophies += row.philosophyBooks;
      totalWeeklyDrops += row.weeklyBossDrop;
      totalCrowns += row.crownOfInsight;
    }
  }

  const gemId = ELEMENT_TO_GEM_ID[input.element] ?? "vayuda-turquoise-chunk";
  const series = resolveTalentBookSeries(input.element);
  const weeklyBossId =
    input.element === "Anemo" || input.element === "Cryo"
      ? "tail-of-boreas"
      : "shadow-of-the-warrior";

  const requiredPairs: Array<{ id: string; target: number }> = [
    { id: "mora", target: totalMora },
    { id: "heros-wit", target: totalHerosWit },
    { id: gemId, target: Math.ceil(totalGemChunkEquiv) },
    { id: `teachings-of-${series}`, target: totalTeachings },
    { id: `guide-to-${series}`, target: totalGuides },
    { id: `philosophies-of-${series}`, target: totalPhilosophies },
    { id: weeklyBossId, target: totalWeeklyDrops },
    { id: "crown-of-insight", target: totalCrowns },
  ];

  const entries: ResourceEntry[] = [];
  for (const req of requiredPairs) {
    if (req.target <= 0) continue;
    const def = getResourceById(req.id);
    if (!def) continue;
    entries.push({
      ...def,
      quantity: ownedById.get(def.id) ?? 0,
      target: req.target,
    });
  }

  return entries;
}
