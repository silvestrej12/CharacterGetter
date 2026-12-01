import { LocalWishHistoryRecord, WishResultType } from "@/lib/db/indexed-db";

export const STANDARD_FIVE_STAR_CHARACTERS = new Set([
  "diluc",
  "jean",
  "mona",
  "qiqi",
  "keqing",
  "tighnari",
  "dehya",
  "yumemizuki mizuki",
  "mizuki",
]);

export const STANDARD_FIVE_STAR_WEAPONS = new Set([
  "amos' bow",
  "amos bow",
  "aquila favonia",
  "lost prayer to the sacred winds",
  "primordial jade winged-spear",
  "skyward atlas",
  "skyward blade",
  "skyward harp",
  "skyward pride",
  "skyward spine",
  "wolf's gravestone",
  "wolfs gravestone",
]);

function normalizeName(name: string): string {
  return name.trim().toLowerCase().replace(/[’']/g, "'").replace(/\s+/g, " ");
}

export function isStandardFiveStarCharacter(name: string): boolean {
  return STANDARD_FIVE_STAR_CHARACTERS.has(normalizeName(name));
}

export function isStandardFiveStarWeapon(name: string): boolean {
  return STANDARD_FIVE_STAR_WEAPONS.has(normalizeName(name));
}

export function mapGachaTypeToBanner(
  rawType?: string | number | null
): LocalWishHistoryRecord["bannerType"] {
  const s = String(rawType ?? "").trim().toUpperCase();
  if (s === "302" || s.includes("WEAPON") || s === "WEAPON_EVENT") return "WEAPON_EVENT";
  if (s === "500" || s.includes("CHRONICLED")) return "CHRONICLED";
  if (s === "200" || s === "100" || s.includes("STANDARD") || s.includes("BEGINNER")) {
    return "STANDARD";
  }
  return "CHARACTER_EVENT";
}

function normalizeDate(raw?: string | null): string {
  if (!raw) return new Date().toISOString().slice(0, 10);
  const trimmed = raw.trim();
  const match = trimmed.match(/(\d{4}-\d{2}-\d{2})/);
  if (match) return match[1];
  const parsed = Date.parse(trimmed);
  if (!Number.isNaN(parsed)) return new Date(parsed).toISOString().slice(0, 10);
  return new Date().toISOString().slice(0, 10);
}

function normalizeResultType(
  rawResult: unknown,
  won5050: unknown,
  bannerType: LocalWishHistoryRecord["bannerType"],
  rarity: number,
  itemName: string
): { resultType?: WishResultType; isFeatured?: boolean } {
  if (rarity !== 5 || bannerType === "STANDARD") {
    return {};
  }

  const rs = String(rawResult ?? "").trim().toLowerCase();
  if (rs === "capturing_radiance" || rs.includes("radiance")) {
    return { resultType: "capturing_radiance", isFeatured: true };
  }
  if (rs === "guaranteed" || rs === "guarantee") {
    return { resultType: "guaranteed", isFeatured: undefined };
  }
  if (rs === "fate_point" || rs.includes("fate")) {
    return { resultType: "fate_point", isFeatured: undefined };
  }
  if (rs === "won_75_25" || rs === "charted") {
    return { resultType: "won_75_25", isFeatured: true };
  }
  if (rs === "other_featured") {
    return { resultType: "other_featured", isFeatured: true };
  }
  if (rs === "lost_75_25") {
    return { resultType: "lost_75_25", isFeatured: false };
  }
  if (rs === "won" || rs === "win" || rs === "won 50/50" || won5050 === true || String(won5050).toLowerCase() === "true") {
    return {
      resultType: bannerType === "WEAPON_EVENT" ? "won_75_25" : "won",
      isFeatured: true,
    };
  }
  if (rs === "lost" || rs === "lose" || rs === "lost 50/50" || won5050 === false || String(won5050).toLowerCase() === "false") {
    return {
      resultType: bannerType === "WEAPON_EVENT" ? "lost_75_25" : "lost",
      isFeatured: false,
    };
  }

  // Auto-infer standard loss if item is a standard 5★ on event banner
  if (bannerType === "CHARACTER_EVENT" && isStandardFiveStarCharacter(itemName)) {
    return { resultType: "lost", isFeatured: false };
  }
  if (bannerType === "WEAPON_EVENT" && isStandardFiveStarWeapon(itemName)) {
    return { resultType: "lost_75_25", isFeatured: false };
  }

  return {};
}

export interface ParsedWishImport {
  format: "uigf" | "paimon-moe" | "backup-json" | "csv";
  records: Array<Omit<LocalWishHistoryRecord, "id">>;
  skippedThreeStars: number;
}

/**
 * Computes exact per-banner pity & 50/50 guarantee inference from raw chronological UIGF pull lists.
 * Filters out 3★ clutter after computing 4★/5★ pity counts so the wish log stays crisp and fast.
 */
function processUigfList(rawList: Array<Record<string, unknown>>): ParsedWishImport {
  // Sort oldest-first by time (then id ascending) to calculate true pity counters
  const sorted = [...rawList].sort((a, b) => {
    const tCmp = String(a.time ?? "").localeCompare(String(b.time ?? ""));
    if (tCmp !== 0) return tCmp;
    return String(a.id ?? "").localeCompare(String(b.id ?? ""));
  });

  const pity5ByBanner: Record<string, number> = {};
  const pity4ByBanner: Record<string, number> = {};
  const nextGuaranteedChar = { value: false };
  const records: Array<Omit<LocalWishHistoryRecord, "id">> = [];
  let skippedThreeStars = 0;

  for (const row of sorted) {
    const bannerType = mapGachaTypeToBanner(
      (row.uigf_gacha_type as string) ?? (row.gacha_type as string) ?? (row.bannerType as string)
    );
    const rarityNum = Number(row.rank_type ?? row.rarity ?? 3);
    const rarity: 3 | 4 | 5 = rarityNum === 5 ? 5 : rarityNum === 4 ? 4 : 3;
    const itemName = String(row.name ?? row.itemName ?? "").trim();
    const itemTypeRaw = String(row.item_type ?? row.itemType ?? "").toLowerCase();
    const itemType: "character" | "weapon" =
      itemTypeRaw.includes("weapon") || bannerType === "WEAPON_EVENT" ? "weapon" : "character";

    pity5ByBanner[bannerType] = (pity5ByBanner[bannerType] ?? 0) + 1;
    pity4ByBanner[bannerType] = (pity4ByBanner[bannerType] ?? 0) + 1;

    const explicitPity = Number(row.pity ?? row.pityAtPull ?? row.pityCount);

    if (rarity === 3) {
      skippedThreeStars++;
      continue;
    }

    const pityAtPull =
      !Number.isNaN(explicitPity) && explicitPity > 0
        ? explicitPity
        : rarity === 5
          ? pity5ByBanner[bannerType]
          : pity4ByBanner[bannerType];

    if (rarity === 5) {
      pity5ByBanner[bannerType] = 0;
    } else if (rarity === 4) {
      pity4ByBanner[bannerType] = 0;
    }

    if (!itemName) continue;

    let resultMeta = normalizeResultType(
      row.resultType ?? row.result,
      row.won5050 ?? row.isFeatured,
      bannerType,
      rarity,
      itemName
    );

    // Infer 50/50 & Guaranteed chain for Character Event 5★ pulls in UIGF logs
    if (rarity === 5 && bannerType === "CHARACTER_EVENT") {
      if (isStandardFiveStarCharacter(itemName)) {
        resultMeta = { resultType: "lost", isFeatured: false };
        nextGuaranteedChar.value = true;
      } else if (nextGuaranteedChar.value) {
        resultMeta = { resultType: "guaranteed", isFeatured: undefined };
        nextGuaranteedChar.value = false;
      } else if (!resultMeta.resultType) {
        resultMeta = { resultType: "won", isFeatured: true };
      }
    }

    records.push({
      bannerType,
      itemName,
      itemType,
      rarity,
      pityAtPull,
      isFeatured: resultMeta.isFeatured,
      resultType: resultMeta.resultType,
      timestamp: normalizeDate(String(row.time ?? row.timestamp ?? row.date ?? "")),
    });
  }

  return { format: "uigf", records, skippedThreeStars };
}

function parseCsvLine(line: string): string[] {
  const cells: string[] = [];
  let cur = "";
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        cur += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === "," && !inQuotes) {
      cells.push(cur.trim());
      cur = "";
    } else {
      cur += ch;
    }
  }
  cells.push(cur.trim());
  return cells;
}

function parseCsvWishes(csvText: string): ParsedWishImport {
  const lines = csvText
    .replace(/^\uFEFF/, "")
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);

  if (lines.length < 2) {
    throw new Error("CSV file must include a header row and at least one wish row.");
  }

  const headers = parseCsvLine(lines[0]).map((h) => h.toLowerCase().replace(/[\s_-]+/g, ""));
  const idx = (...aliases: string[]) => headers.findIndex((h) => aliases.includes(h));

  const nameIdx = idx("name", "itemname", "character", "item");
  const bannerIdx = idx("banner", "bannertype", "gachatype", "uigfgachatype", "type");
  const rarityIdx = idx("rarity", "ranktype", "stars");
  const pityIdx = idx("pity", "pityatpull", "pitycount");
  const dateIdx = idx("date", "time", "timestamp");
  const resultIdx = idx("result", "resulttype", "won5050", "isfeatured", "status");

  if (nameIdx === -1) {
    throw new Error("CSV header must contain a Name / itemName column.");
  }

  const records: Array<Omit<LocalWishHistoryRecord, "id">> = [];
  let skippedThreeStars = 0;

  for (let i = 1; i < lines.length; i++) {
    const cols = parseCsvLine(lines[i]);
    const itemName = cols[nameIdx]?.trim();
    if (!itemName) continue;

    const bannerType = mapGachaTypeToBanner(bannerIdx >= 0 ? cols[bannerIdx] : "CHARACTER_EVENT");
    const rarityRaw = rarityIdx >= 0 ? parseInt(cols[rarityIdx], 10) : 5;
    const rarity: 3 | 4 | 5 = rarityRaw === 4 ? 4 : rarityRaw === 3 ? 3 : 5;
    if (rarity === 3) {
      skippedThreeStars++;
      continue;
    }

    const pityVal = pityIdx >= 0 ? parseInt(cols[pityIdx], 10) : 1;
    const pityAtPull = !Number.isNaN(pityVal) && pityVal > 0 ? pityVal : 1;
    const timestamp = normalizeDate(dateIdx >= 0 ? cols[dateIdx] : undefined);
    const rawResult = resultIdx >= 0 ? cols[resultIdx] : undefined;
    const resultMeta = normalizeResultType(rawResult, rawResult, bannerType, rarity, itemName);

    records.push({
      bannerType,
      itemName,
      itemType: bannerType === "WEAPON_EVENT" ? "weapon" : "character",
      rarity,
      pityAtPull,
      isFeatured: resultMeta.isFeatured,
      resultType: resultMeta.resultType,
      timestamp,
    });
  }

  return { format: "csv", records, skippedThreeStars };
}

/**
 * Parses UIGF v2/v3/v4 JSON, Paimon.moe JSON, CharacterGetter Backup JSON, or CSV wish exports.
 */
export function parseImportedWishFile(content: string, filename = ""): ParsedWishImport {
  const trimmed = content.replace(/^\uFEFF/, "").trim();
  if (!trimmed) {
    throw new Error("File is empty.");
  }

  const looksJson = trimmed.startsWith("{") || trimmed.startsWith("[") || filename.toLowerCase().endsWith(".json");
  if (!looksJson) {
    return parseCsvWishes(trimmed);
  }

  let json: unknown;
  try {
    json = JSON.parse(trimmed);
  } catch {
    // Fall back to CSV if JSON parsing fails on a non-.json file
    if (!filename.toLowerCase().endsWith(".json")) {
      return parseCsvWishes(trimmed);
    }
    throw new Error("Invalid JSON file format.");
  }

  // 1. CharacterGetter Backup JSON: { format: "character-getter-wish-log", records: [...] }
  if (
    json &&
    typeof json === "object" &&
    !Array.isArray(json) &&
    Array.isArray((json as Record<string, unknown>).records)
  ) {
    const rawRecords = (json as { records: Array<Record<string, unknown>> }).records;
    const records: Array<Omit<LocalWishHistoryRecord, "id">> = [];
    let skippedThreeStars = 0;
    for (const r of rawRecords) {
      const itemName = String(r.itemName ?? r.name ?? "").trim();
      if (!itemName) continue;
      const bannerType = mapGachaTypeToBanner((r.bannerType as string) ?? (r.gacha_type as string));
      const rarityRaw = Number(r.rarity ?? 5);
      const rarity: 3 | 4 | 5 = rarityRaw === 4 ? 4 : rarityRaw === 3 ? 3 : 5;
      if (rarity === 3) {
        skippedThreeStars++;
        continue;
      }
      const resultMeta = normalizeResultType(
        r.resultType ?? r.result,
        r.isFeatured ?? r.won5050,
        bannerType,
        rarity,
        itemName
      );
      records.push({
        bannerType,
        itemName,
        itemType: (r.itemType as "character" | "weapon") ?? (bannerType === "WEAPON_EVENT" ? "weapon" : "character"),
        rarity,
        pityAtPull: Math.max(1, Number(r.pityAtPull ?? r.pityCount ?? 1) || 1),
        isFeatured: resultMeta.isFeatured,
        resultType: resultMeta.resultType,
        timestamp: normalizeDate(String(r.timestamp ?? r.date ?? "")),
      });
    }
    return { format: "backup-json", records, skippedThreeStars };
  }

  // 2. UIGF v4: { info, hk4e: [{ uid, list: [...] }] }
  if (
    json &&
    typeof json === "object" &&
    !Array.isArray(json) &&
    Array.isArray((json as Record<string, unknown>).hk4e)
  ) {
    const hk4e = (json as { hk4e: Array<{ list?: Array<Record<string, unknown>> }> }).hk4e;
    const combined = hk4e.flatMap((acct) => (Array.isArray(acct.list) ? acct.list : []));
    return processUigfList(combined);
  }

  // 3. UIGF v2 / v3: { info, list: [...] }
  if (
    json &&
    typeof json === "object" &&
    !Array.isArray(json) &&
    Array.isArray((json as Record<string, unknown>).list)
  ) {
    return processUigfList((json as { list: Array<Record<string, unknown>> }).list);
  }

  // 4. Paimon.moe export: { "wish-counter-character-event": { pulls: [...] }, ... }
  if (json && typeof json === "object" && !Array.isArray(json)) {
    const obj = json as Record<string, unknown>;
    const paimonKeys: Array<[string, LocalWishHistoryRecord["bannerType"]]> = [
      ["wish-counter-character-event", "CHARACTER_EVENT"],
      ["wish-counter-weapon-event", "WEAPON_EVENT"],
      ["wish-counter-standard", "STANDARD"],
      ["wish-counter-chronicled", "CHRONICLED"],
    ];
    const paimonRows: Array<Record<string, unknown>> = [];
    for (const [key, bannerType] of paimonKeys) {
      const section = obj[key] as { pulls?: Array<Record<string, unknown>> } | undefined;
      if (section && Array.isArray(section.pulls)) {
        for (const pull of section.pulls) {
          paimonRows.push({
            ...pull,
            bannerType,
            name: pull.name ?? pull.id,
            rarity: pull.rarity ?? (pull.type === "character" ? 5 : 4),
          });
        }
      }
    }
    if (paimonRows.length > 0) {
      const processed = processUigfList(paimonRows);
      return { ...processed, format: "paimon-moe" };
    }
  }

  // 5. Flat JSON array of wish entries
  if (Array.isArray(json)) {
    return processUigfList(json as Array<Record<string, unknown>>);
  }

  throw new Error(
    "Unrecognized wish file format. Supported: UIGF (v2–v4) JSON, Paimon.moe JSON, CharacterGetter Backup JSON, or CSV."
  );
}

/** Serializes local wish records into a portable JSON backup string. */
export function buildWishLogExportJson(records: LocalWishHistoryRecord[]): string {
  return JSON.stringify(
    {
      format: "character-getter-wish-log",
      version: 1,
      exportedAt: new Date().toISOString(),
      count: records.length,
      records: records.map(({ id: _omit, ...rest }) => rest),
    },
    null,
    2
  );
}

/** Triggers a browser download of the user's IndexedDB wish log backup JSON. */
export function downloadWishLogBackup(records: LocalWishHistoryRecord[]): void {
  const json = buildWishLogExportJson(records);
  const blob = new Blob([json], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `character-getter-wish-log-${new Date().toISOString().slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

/** Builds a pre-formatted CSV template compatible with parseWishImportText. */
export function buildWishCsvTemplate(): string {
  return [
    "Banner,Name,Rarity,Pity,Date,Result",
    "CHARACTER_EVENT,Furina,5,76,2026-03-10,won",
    "CHARACTER_EVENT,Diluc,5,74,2026-02-14,lost",
    "CHARACTER_EVENT,Neuvillette,5,78,2026-02-28,guaranteed",
    "WEAPON_EVENT,Splendor of Tranquil Waters,5,65,2026-03-10,won_75_25",
    "STANDARD,Mona,5,79,2026-01-20,",
  ].join("\n");
}

/** Triggers a browser download of the pre-formatted CSV template. */
export function downloadWishCsvTemplate(): void {
  const csv = buildWishCsvTemplate();
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "character-getter-wish-template.csv";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}
