import * as fs from "node:fs";
import * as path from "node:path";
import * as genshindb from "genshin-db";

function slugify(name: string): string {
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function slugifyResource(name: string): string {
  return name
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function normalizeElement(el?: string): string {
  const valid = ["Pyro", "Hydro", "Anemo", "Electro", "Dendro", "Cryo", "Geo"];
  if (!el) return "None";
  const match = valid.find((v) => v.toLowerCase() === el.toLowerCase());
  return match ?? el;
}

function normalizeWeaponType(wt?: string): string {
  const valid = ["Sword", "Claymore", "Polearm", "Bow", "Catalyst"];
  if (!wt) return "Sword";
  const match = valid.find((v) => v.toLowerCase() === wt.toLowerCase());
  return match ?? wt;
}

function formatTemplate(template: string | undefined, values: (string | number)[] | undefined): string {
  if (!template) return "";
  if (!values || values.length === 0) return template;
  return template.replace(/\{(\d+)\}/g, (_, idxStr) => {
    const idx = Number(idxStr);
    return values[idx] !== undefined ? String(values[idx]) : `{${idxStr}}`;
  });
}

function isFlatSecondaryStat(statText?: string): boolean {
  return statText === "Elemental Mastery";
}

function formatSecondaryStatValue(rawSpecialized: number | undefined, statText?: string): number {
  if (rawSpecialized === undefined || Number.isNaN(rawSpecialized)) return 0;
  if (isFlatSecondaryStat(statText)) {
    return Math.round(rawSpecialized);
  }
  return Number((rawSpecialized * 100).toFixed(1));
}

function buildWeaponCatalog() {
  const names = genshindb.weapons("names", { matchCategories: true }) as string[];
  const seenIds = new Set<string>();
  const weapons: Record<string, unknown>[] = [];

  const BREAKPOINT_LEVELS: Array<{ level: number; ascension: number }> = [
    { level: 1, ascension: 0 },
    { level: 20, ascension: 0 },
    { level: 40, ascension: 1 },
    { level: 50, ascension: 2 },
    { level: 60, ascension: 3 },
    { level: 70, ascension: 4 },
    { level: 80, ascension: 5 },
    { level: 90, ascension: 6 },
  ];

  for (const name of names) {
    const w = genshindb.weapons(name);
    if (!w || !w.name || !w.weaponText) continue;

    const id = slugify(w.name);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const rarity = Math.min(5, Math.max(1, Number(w.rarity) || 3));
    const maxLevel = rarity <= 2 ? 70 : 90;
    const secondaryStatType = w.mainStatText ?? "";

    const breakpoints = BREAKPOINT_LEVELS.filter((b) => b.level <= maxLevel)
      .map((bp) => {
        const st = w.stats?.(bp.level, bp.ascension);
        if (!st) return null;
        return {
          level: bp.level,
          ascensionPhase: bp.ascension,
          baseAtk: Math.round(st.attack),
          secondaryStatValue: formatSecondaryStatValue(st.specialized, secondaryStatType),
        };
      })
      .filter((b): b is NonNullable<typeof b> => b !== null);

    const refinementValues: Record<number, string> = {};
    const ranks = [w.r1, w.r2, w.r3, w.r4, w.r5];
    ranks.forEach((r, idx) => {
      if (r?.description) {
        refinementValues[idx + 1] = r.description;
      } else if (w.effectTemplateRaw && r?.values) {
        refinementValues[idx + 1] = formatTemplate(w.effectTemplateRaw, r.values);
      }
    });

    const passiveDescription =
      w.r1?.description ||
      (w.effectTemplateRaw ? formatTemplate(w.effectTemplateRaw, w.r1?.values) : "");

    const maxBp = breakpoints[breakpoints.length - 1];
    const baseAtk = maxBp?.baseAtk ?? Math.round(w.baseAtkValue ?? 0);
    const secondaryStatValue = maxBp
      ? isFlatSecondaryStat(secondaryStatType)
        ? String(maxBp.secondaryStatValue)
        : `${maxBp.secondaryStatValue}%`
      : w.baseStatText || undefined;

    weapons.push({
      id,
      name: w.name,
      weaponType: normalizeWeaponType(w.weaponText),
      rarity,
      baseAtk,
      secondaryStatType: secondaryStatType || undefined,
      secondaryStatValue: secondaryStatType ? secondaryStatValue : undefined,
      description: w.description || undefined,
      passiveName: w.effectName || undefined,
      passiveDescription: passiveDescription || undefined,
      refinementValues: Object.keys(refinementValues).length > 0 ? refinementValues : undefined,
      breakpoints: breakpoints.length > 0 ? breakpoints : undefined,
      iconUrl: w.images?.mihoyo_icon || w.images?.icon || undefined,
      gameVersion: w.version || undefined,
      source: "genshin-db (theBowja/genshin-db)",
    });
  }

  return weapons;
}

function buildCharacterCatalog() {
  const names = genshindb.characters("names", { matchCategories: true }) as string[];
  const seenIds = new Set<string>();
  const characters: Record<string, unknown>[] = [];

  for (const name of names) {
    const c = genshindb.characters(name);
    if (!c || !c.name) continue;

    const id = slugify(c.name);
    if (seenIds.has(id)) continue;
    seenIds.add(id);

    const fallbackKey = c.name.replace(/[^A-Za-z0-9]/g, "");
    const resolvedPortraitUrl =
      c.images?.mihoyo_icon ||
      c.images?.icon ||
      (c.images?.filename_icon ? `https://gi.yatta.moe/assets/UI/${c.images.filename_icon}.png` : undefined) ||
      (fallbackKey ? `https://gi.yatta.moe/assets/UI/UI_AvatarIcon_${fallbackKey}.png` : undefined);

    characters.push({
      id,
      name: c.name,
      title: c.title || "",
      element: normalizeElement(c.elementText),
      weaponType: normalizeWeaponType(c.weaponText),
      rarity: Number(c.rarity) === 5 ? 5 : 4,
      region: c.region || "Unknown",
      affiliation: c.affiliation || undefined,
      description: c.description || undefined,
      substat: c.substatText || undefined,
      portraitUrl: resolvedPortraitUrl,
      releaseVersion: c.version || "1.0",
      source: "genshin-db (theBowja/genshin-db)",
    });
  }

  return characters;
}

interface GeneratedResource {
  id: string;
  itemIdNum?: number;
  name: string;
  category:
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
  subcategory: string;
  rarity: number;
  description: string;
  iconUrl: string;
  icon: string;
  color: string;
  domainName?: string;
  bossName?: string;
  farmingDays?: string[];
  sources?: string[];
  associatedCharacters?: string[];
  associatedWeapons?: string[];
  gameVersion: string;
  source: string;
}

interface MaterialCostEntry {
  resourceId: string;
  name: string;
  count: number;
}

function classifyMaterial(m: any): {
  category: GeneratedResource["category"];
  subcategory: string;
  icon: string;
  color: string;
} | null {
  const id = slugifyResource(m.name);
  const typeText = String(m.typeText || "");
  const rarity = Number(m.rarity) || 1;

  if (id === "crown-of-insight") {
    return { category: "crown", subcategory: "Crown", icon: "Crown", color: "gold" };
  }
  if (id === "mora") {
    return { category: "currency", subcategory: "Currency", icon: "Coins", color: "amber" };
  }
  if (id === "primogem" || id === "primogems") {
    return { category: "currency", subcategory: "Currency", icon: "Gem", color: "blue" };
  }
  if (id === "intertwined-fate") {
    return { category: "currency", subcategory: "Wish Fate", icon: "Sparkles", color: "purple" };
  }
  if (id === "acquaint-fate") {
    return { category: "currency", subcategory: "Wish Fate", icon: "Sparkles", color: "sky" };
  }
  if (typeText === "Character EXP Material") {
    const color = rarity >= 4 ? "orange" : rarity === 3 ? "blue" : "teal";
    return { category: "exp", subcategory: "Character EXP", icon: "BookOpen", color };
  }
  if (typeText === "Weapon Enhancement Material") {
    const color = rarity >= 3 ? "blue" : "sky";
    return { category: "weapon_exp", subcategory: "Weapon EXP", icon: "Sparkles", color };
  }
  if (typeText === "Character Talent Material") {
    let subcategory = "Talent Book";
    if (m.name.startsWith("Teachings of")) subcategory = "Teachings";
    else if (m.name.startsWith("Guide to")) subcategory = "Guide";
    else if (m.name.startsWith("Philosophies of")) subcategory = "Philosophies";
    const color = rarity >= 4 ? "purple" : rarity === 3 ? "blue" : "teal";
    return { category: "talent_book", subcategory, icon: "BookOpen", color };
  }
  if (typeText === "Character Level-Up Material") {
    if (rarity >= 5) {
      return { category: "talent_boss", subcategory: "Weekly Boss", icon: "Crown", color: "purple" };
    }
    return { category: "boss_material", subcategory: "Normal Boss", icon: "Package", color: "amber" };
  }
  if (typeText === "Character Ascension Material") {
    const n = m.name.toLowerCase();
    let color = "gold";
    if (n.includes("agnidus")) color = "red";
    else if (n.includes("varunada")) color = "blue";
    else if (n.includes("vayuda")) color = "teal";
    else if (n.includes("vajrada")) color = "purple";
    else if (n.includes("nagadus")) color = "green";
    else if (n.includes("shivada")) color = "sky";
    else if (n.includes("prithiva")) color = "yellow";
    return { category: "ascension_gem", subcategory: "Ascension Gem", icon: "Gem", color };
  }
  if (typeText.startsWith("Local Specialty")) {
    return { category: "local_specialty", subcategory: typeText, icon: "Sparkles", color: "emerald" };
  }
  if (typeText === "Character and Weapon Enhancement Material") {
    const subcategory = rarity >= 4 ? "Elite / High-Tier Drop" : "Common Enemy Drop";
    return { category: "common_material", subcategory, icon: "Package", color: rarity >= 4 ? "purple" : "sky" };
  }
  if (typeText === "Weapon Ascension Material") {
    const color = rarity >= 5 ? "gold" : rarity === 4 ? "purple" : rarity === 3 ? "blue" : "teal";
    return { category: "weapon_material", subcategory: "Weapon Ascension", icon: "Package", color };
  }
  return null;
}

function buildResourceAndMaterialMaps() {
  const matNames = genshindb.materials("names", { matchCategories: true }) as string[];
  const resourcesById = new Map<string, GeneratedResource>();

  for (const name of matNames) {
    const m = genshindb.materials(name);
    if (!m || !m.name) continue;
    const classified = classifyMaterial(m);
    if (!classified) continue;

    // Normalize "Primogem" -> "primogems" to match existing Dexie key
    const rawSlug = slugifyResource(m.name);
    const id = rawSlug === "primogem" ? "primogems" : rawSlug;
    if (resourcesById.has(id)) continue;

    const filenameIcon = m.images?.filename_icon;
    const iconUrl = filenameIcon ? `https://gi.yatta.moe/assets/UI/${filenameIcon}.png` : "";

    const rawSources: string[] = Array.isArray(m.sources)
      ? m.sources.filter((s: string) => s && !s.startsWith("Placeholder"))
      : [];

    let bossName: string | undefined;
    if (classified.category === "boss_material" || classified.category === "talent_boss") {
      const bossLine = rawSources.find((s) => /dropped by|challenge reward/i.test(s));
      if (bossLine) {
        bossName = bossLine
          .replace(/^Dropped by\s+Lv\.\s*\d+\+\s*/i, "")
          .replace(/^Lv\.\s*\d+\+\s*/i, "")
          .replace(/\s*Challenge Reward$/i, "")
          .trim();
      }
    }

    resourcesById.set(id, {
      id,
      itemIdNum: typeof m.id === "number" ? m.id : undefined,
      name: id === "primogems" ? "Primogems" : m.name,
      category: classified.category,
      subcategory: classified.subcategory,
      rarity: Math.min(5, Math.max(1, Number(m.rarity) || 1)),
      description: String(m.description || "").replace(/\s+/g, " ").trim(),
      iconUrl,
      icon: classified.icon,
      color: classified.color,
      domainName: m.dropDomainName || undefined,
      bossName,
      farmingDays: Array.isArray(m.daysOfWeek) && m.daysOfWeek.length > 0 ? m.daysOfWeek : undefined,
      sources: rawSources.length > 0 ? rawSources : undefined,
      associatedCharacters: [],
      associatedWeapons: [],
      gameVersion: m.version || "1.0",
      source: "genshin-db (theBowja/genshin-db) · Enka.Network UI",
    });
  }

  // Ensure core currencies are always present even if genshin-db names vary
  const coreFallbacks: Array<GeneratedResource> = [
    {
      id: "mora",
      itemIdNum: 202,
      name: "Mora",
      category: "currency",
      subcategory: "Currency",
      rarity: 3,
      description: "Primary in-game currency used for virtually all upgrades.",
      iconUrl: "https://gi.yatta.moe/assets/UI/UI_ItemIcon_202.png",
      icon: "Coins",
      color: "amber",
      gameVersion: "1.0",
      source: "genshin-db (theBowja/genshin-db) · Project Amber UI",
    },
    {
      id: "primogems",
      itemIdNum: 201,
      name: "Primogems",
      category: "currency",
      subcategory: "Currency",
      rarity: 5,
      description: "Premium currency used to obtain Intertwined and Acquaint Fates.",
      iconUrl: "https://gi.yatta.moe/assets/UI/UI_ItemIcon_201.png",
      icon: "Gem",
      color: "blue",
      gameVersion: "1.0",
      source: "genshin-db (theBowja/genshin-db) · Project Amber UI",
    },
    {
      id: "intertwined-fate",
      itemIdNum: 223,
      name: "Intertwined Fate",
      category: "currency",
      subcategory: "Wish Fate",
      rarity: 5,
      description: "Used on Character Event and Weapon Event Wishes.",
      iconUrl: "https://gi.yatta.moe/assets/UI/UI_ItemIcon_223.png",
      icon: "Sparkles",
      color: "purple",
      gameVersion: "1.0",
      source: "genshin-db (theBowja/genshin-db) · Project Amber UI",
    },
    {
      id: "acquaint-fate",
      itemIdNum: 224,
      name: "Acquaint Fate",
      category: "currency",
      subcategory: "Wish Fate",
      rarity: 5,
      description: "Used on Standard and Novice Wishes.",
      iconUrl: "https://gi.yatta.moe/assets/UI/UI_ItemIcon_224.png",
      icon: "Sparkles",
      color: "sky",
      gameVersion: "1.0",
      source: "genshin-db (theBowja/genshin-db) · Project Amber UI",
    },
  ];
  for (const fb of coreFallbacks) {
    if (!resourcesById.has(fb.id)) {
      resourcesById.set(fb.id, fb);
    }
  }

  // Build character-to-materials map
  const charNames = genshindb.characters("names", { matchCategories: true }) as string[];
  const characterMaterials: Record<
    string,
    {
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
    }
  > = {};

  const mapCostList = (list: any[] | undefined): MaterialCostEntry[] => {
    if (!Array.isArray(list)) return [];
    return list
      .filter((item) => item?.name && item?.count)
      .map((item) => {
        const raw = slugifyResource(item.name);
        const resourceId = raw === "primogem" ? "primogems" : raw;
        return { resourceId, name: item.name, count: Number(item.count) || 0 };
      });
  };

  for (const name of charNames) {
    const c = genshindb.characters(name);
    if (!c || !c.name) continue;
    const charId = slugify(c.name);
    const t = genshindb.talents(c.name);

    const ascensionCosts: Record<string, MaterialCostEntry[]> = {};
    if (c.costs) {
      for (const [phaseKey, items] of Object.entries(c.costs)) {
        ascensionCosts[phaseKey] = mapCostList(items as any[]);
      }
    }

    const talentCosts: Record<string, MaterialCostEntry[]> = {};
    if (t?.costs) {
      for (const [lvlKey, items] of Object.entries(t.costs)) {
        talentCosts[lvlKey] = mapCostList(items as any[]);
      }
    }

    const talentBookIds = new Set<string>();
    let normalBossMaterialId: string | undefined;
    let weeklyBossMaterialId: string | undefined;
    let localSpecialtyId: string | undefined;
    let farmingDays: string[] | undefined;
    let domainName: string | undefined;

    const allMatIds = new Set<string>();
    for (const items of [...Object.values(ascensionCosts), ...Object.values(talentCosts)]) {
      for (const item of items) {
        allMatIds.add(item.resourceId);
        const res = resourcesById.get(item.resourceId);
        if (!res) continue;
        if (res.category === "talent_book") {
          talentBookIds.add(res.id);
          if (!farmingDays && res.farmingDays) farmingDays = res.farmingDays;
          if (!domainName && res.domainName) domainName = res.domainName;
        } else if (res.category === "boss_material" && !normalBossMaterialId) {
          normalBossMaterialId = res.id;
        } else if (res.category === "talent_boss" && !weeklyBossMaterialId) {
          weeklyBossMaterialId = res.id;
        } else if (res.category === "local_specialty" && !localSpecialtyId) {
          localSpecialtyId = res.id;
        }
      }
    }

    for (const rid of allMatIds) {
      if (rid === "mora" || rid === "crown-of-insight") continue;
      const res = resourcesById.get(rid);
      if (res) {
        if (!res.associatedCharacters) res.associatedCharacters = [];
        if (!res.associatedCharacters.includes(charId)) {
          res.associatedCharacters.push(charId);
        }
      }
    }

    characterMaterials[charId] = {
      characterId: charId,
      characterName: c.name,
      ascensionCosts,
      talentCosts,
      talentBookIds: Array.from(talentBookIds),
      normalBossMaterialId,
      weeklyBossMaterialId,
      localSpecialtyId,
      farmingDays,
      domainName,
    };
  }

  // Build weapon-to-materials map
  const weaponNames = genshindb.weapons("names", { matchCategories: true }) as string[];
  const weaponMaterials: Record<
    string,
    {
      weaponId: string;
      weaponName: string;
      ascensionCosts: Record<string, MaterialCostEntry[]>;
      domainMaterialIds: string[];
      farmingDays?: string[];
      domainName?: string;
    }
  > = {};

  for (const name of weaponNames) {
    const w = genshindb.weapons(name);
    if (!w || !w.name) continue;
    const weaponId = slugify(w.name);

    const ascensionCosts: Record<string, MaterialCostEntry[]> = {};
    if (w.costs) {
      for (const [phaseKey, items] of Object.entries(w.costs)) {
        ascensionCosts[phaseKey] = mapCostList(items as any[]);
      }
    }

    const domainMaterialIds = new Set<string>();
    let farmingDays: string[] | undefined;
    let domainName: string | undefined;

    for (const items of Object.values(ascensionCosts)) {
      for (const item of items) {
        if (item.resourceId === "mora") continue;
        const res = resourcesById.get(item.resourceId);
        if (!res) continue;
        if (res.category === "weapon_material") {
          domainMaterialIds.add(res.id);
          if (!farmingDays && res.farmingDays) farmingDays = res.farmingDays;
          if (!domainName && res.domainName) domainName = res.domainName;
        }
        if (!res.associatedWeapons) res.associatedWeapons = [];
        if (!res.associatedWeapons.includes(weaponId)) {
          res.associatedWeapons.push(weaponId);
        }
      }
    }

    weaponMaterials[weaponId] = {
      weaponId,
      weaponName: w.name,
      ascensionCosts,
      domainMaterialIds: Array.from(domainMaterialIds),
      farmingDays,
      domainName,
    };
  }

  // Clean empty association arrays for compact JSON
  const resources = Array.from(resourcesById.values()).map((r) => {
    const cleaned: GeneratedResource = { ...r };
    if (!cleaned.associatedCharacters?.length) delete cleaned.associatedCharacters;
    if (!cleaned.associatedWeapons?.length) delete cleaned.associatedWeapons;
    return cleaned;
  });

  return { resources, characterMaterials, weaponMaterials };
}

function main() {
  const outDir = path.resolve(process.cwd(), "src/lib/data/generated");
  fs.mkdirSync(outDir, { recursive: true });

  const weapons = buildWeaponCatalog();
  const characters = buildCharacterCatalog();
  const { resources, characterMaterials, weaponMaterials } = buildResourceAndMaterialMaps();

  const weaponsPath = path.join(outDir, "genshin-db-weapons.json");
  const charactersPath = path.join(outDir, "genshin-db-characters.json");
  const resourcesPath = path.join(outDir, "genshin-db-resources.json");
  const charMatsPath = path.join(outDir, "genshin-db-character-materials.json");
  const weaponMatsPath = path.join(outDir, "genshin-db-weapon-materials.json");

  fs.writeFileSync(weaponsPath, JSON.stringify(weapons, null, 2), "utf8");
  fs.writeFileSync(charactersPath, JSON.stringify(characters, null, 2), "utf8");
  fs.writeFileSync(resourcesPath, JSON.stringify(resources, null, 2), "utf8");
  fs.writeFileSync(charMatsPath, JSON.stringify(characterMaterials, null, 2), "utf8");
  fs.writeFileSync(weaponMatsPath, JSON.stringify(weaponMaterials, null, 2), "utf8");

  const catCounts: Record<string, number> = {};
  for (const r of resources) {
    catCounts[r.category] = (catCounts[r.category] || 0) + 1;
  }

  console.log(
    `[sync-genshin-db] Wrote ${weapons.length} weapons -> ${path.relative(process.cwd(), weaponsPath)}`
  );
  console.log(
    `[sync-genshin-db] Wrote ${characters.length} characters -> ${path.relative(process.cwd(), charactersPath)}`
  );
  console.log(
    `[sync-genshin-db] Wrote ${resources.length} resources -> ${path.relative(process.cwd(), resourcesPath)}`
  );
  console.log("[sync-genshin-db] Resource breakdown:", catCounts);
  console.log(
    `[sync-genshin-db] Wrote ${Object.keys(characterMaterials).length} character material maps & ${Object.keys(weaponMaterials).length} weapon material maps.`
  );
}

main();
