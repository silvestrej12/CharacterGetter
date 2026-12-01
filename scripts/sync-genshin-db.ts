import * as fs from "node:fs";
import * as path from "node:path";
import * as genshindb from "genshin-db";

function slugify(name: string): string {
  return name
    .toLowerCase()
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
      portraitUrl: c.images?.mihoyo_icon || c.images?.icon || undefined,
      releaseVersion: c.version || "1.0",
      source: "genshin-db (theBowja/genshin-db)",
    });
  }

  return characters;
}

function main() {
  const outDir = path.resolve(process.cwd(), "src/lib/data/generated");
  fs.mkdirSync(outDir, { recursive: true });

  const weapons = buildWeaponCatalog();
  const characters = buildCharacterCatalog();

  const weaponsPath = path.join(outDir, "genshin-db-weapons.json");
  const charactersPath = path.join(outDir, "genshin-db-characters.json");

  fs.writeFileSync(weaponsPath, JSON.stringify(weapons, null, 2), "utf8");
  fs.writeFileSync(charactersPath, JSON.stringify(characters, null, 2), "utf8");

  console.log(
    `[sync-genshin-db] Wrote ${weapons.length} weapons -> ${path.relative(process.cwd(), weaponsPath)}`
  );
  console.log(
    `[sync-genshin-db] Wrote ${characters.length} characters -> ${path.relative(process.cwd(), charactersPath)}`
  );
}

main();
