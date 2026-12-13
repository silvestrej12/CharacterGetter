import { SERVER_REGIONS, ServerRegion } from "../utils/reset-schedule";

export interface WishEventBanner {
  id: string;
  version: string;
  startTime: string;
  endTime: string;
  uigfType: number;
  bannerCategory: "Character Event" | "Weapon Event" | "Chronicled Wish" | "Standard";
  order: number;
  title: string;
  shortName?: string;
  color?: string;
  bannerImage?: string;
  bannerImageBackup?: string;
  featuredFiveStars: number[];
  featuredFourStars: number[];
  featuredNames?: string[];
  featuredFourStarNames?: string[];
  timezoneDependent?: boolean;
}

export interface SerializedFeedBanner {
  id: string;
  name: string;
  shortName?: string;
  version: string;
  start: string;
  end: string;
  featured5Star: string[];
  featured4Star: string[];
  timezoneDependent?: boolean;
  color?: string;
  bannerImage?: string;
  bannerImageBackup?: string;
}

export type BannerLiveStatus = "active" | "upcoming" | "ended";

interface PaimonMoeBannerEntry {
  name: string;
  shortName?: string;
  image?: number;
  start: string;
  end: string;
  color?: string;
  featured?: string[];
  featuredRare?: string[];
  version?: string;
  timezoneDependent?: boolean;
}

interface PaimonMoeBannersObject {
  beginners?: PaimonMoeBannerEntry[];
  standard?: PaimonMoeBannerEntry[];
  characters?: PaimonMoeBannerEntry[];
  weapons?: PaimonMoeBannerEntry[];
  chronicled?: PaimonMoeBannerEntry[];
}

interface RawPoolEntry {
  version: string;
  start_time: string;
  end_time: string;
  timezone?: number;
  uigf_type: number;
  order: number;
  up_orange1_item?: number;
  up_orange2_item?: number;
  up_purple1_item?: number;
  up_purple2_item?: number;
  up_purple3_item?: number;
  up_purple4_item?: number;
  up_purple5_item?: number;
  localization?: Record<
    string,
    {
      locale?: string;
      pool_title?: string;
      banner_image?: string;
      banner_image_backup?: string;
    }
  >;
}

const PAIMON_MOE_BANNERS_URL =
  "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/src/data/banners.js";
const PAIMON_MOE_IMAGE_BASE =
  "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/static/images/banners/";
const PAIMON_MOE_IMAGE_BACKUP_BASE = "https://paimon.moe/images/banners/";
const MASTERAIN_POOL_JSON_URL =
  "https://raw.githubusercontent.com/Masterain98/Genshin-Wish-Event-History-Data/main/pool.json";

const CACHE_KEY = "cg_wish_event_history_v2";
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

const LOWERCASE_WORDS = new Set(["of", "the", "in", "to", "and", "for", "a", "an", "on", "at"]);

/** Converts paimon.moe slugs like "staff_of_homa" or "hu_tao" into readable display names. */
export function formatBannerSlugName(slug: string): string {
  return slug
    .split(/[_-]+/)
    .filter(Boolean)
    .map((word, idx) => {
      const lower = word.toLowerCase();
      if (idx > 0 && LOWERCASE_WORDS.has(lower)) return lower;
      return lower.charAt(0).toUpperCase() + lower.slice(1);
    })
    .join(" ");
}

/**
 * Safely converts a JS object literal export (like paimon-moe's `banners.js`) into valid JSON
 * without `eval` or `Function`. Handles `//` & `/*` comments, single-quoted strings, unquoted keys,
 * and trailing commas.
 */
export function jsExportObjectToJson(source: string): string {
  const startIdx = source.indexOf("{");
  const endIdx = source.lastIndexOf("}");
  if (startIdx === -1 || endIdx === -1 || endIdx <= startIdx) {
    throw new Error("Could not locate object literal in banners source.");
  }

  const body = source.slice(startIdx, endIdx + 1);
  let out = "";
  let i = 0;
  const len = body.length;

  while (i < len) {
    const ch = body[i];

    // Skip single-line comments
    if (ch === "/" && body[i + 1] === "/") {
      i += 2;
      while (i < len && body[i] !== "\n") i++;
      continue;
    }

    // Skip block comments
    if (ch === "/" && body[i + 1] === "*") {
      i += 2;
      while (i < len && !(body[i] === "*" && body[i + 1] === "/")) i++;
      i += 2;
      continue;
    }

    // Double-quoted string: copy verbatim
    if (ch === '"') {
      out += '"';
      i++;
      while (i < len) {
        const c = body[i];
        if (c === "\\" && i + 1 < len) {
          out += c + body[i + 1];
          i += 2;
          continue;
        }
        out += c;
        i++;
        if (c === '"') break;
      }
      continue;
    }

    // Single-quoted string: convert to valid JSON double-quoted string
    if (ch === "'") {
      out += '"';
      i++;
      while (i < len) {
        const c = body[i];
        if (c === "\\" && i + 1 < len) {
          const next = body[i + 1];
          if (next === "'") {
            out += "'";
          } else {
            out += "\\" + next;
          }
          i += 2;
          continue;
        }
        if (c === "'") {
          out += '"';
          i++;
          break;
        }
        if (c === '"') {
          out += '\\"';
        } else {
          out += c;
        }
        i++;
      }
      continue;
    }

    // Unquoted identifier: quote it if followed by ':'
    if (/[A-Za-z_$]/.test(ch)) {
      let j = i;
      while (j < len && /[A-Za-z0-9_$]/.test(body[j])) j++;
      const word = body.slice(i, j);
      let k = j;
      while (k < len && /\s/.test(body[k])) k++;
      if (body[k] === ":") {
        out += `"${word}"`;
      } else {
        out += word;
      }
      i = j;
      continue;
    }

    out += ch;
    i++;
  }

  // Strip trailing commas before '}' or ']'
  return out.replace(/,\s*([}\]])/g, "$1");
}

function buildPaimonMoeImageUrls(name: string, image?: number): { primary?: string; backup?: string } {
  if (!name || image === undefined || image === null) return {};
  const file = encodeURIComponent(`${name} ${image}.png`);
  return {
    primary: `${PAIMON_MOE_IMAGE_BASE}${file}`,
    backup: `${PAIMON_MOE_IMAGE_BACKUP_BASE}${file}`,
  };
}

/**
 * Parses `MadeBaruna/paimon-moe`'s `src/data/banners.js` into normalized `WishEventBanner[]`
 * covering Version 1.0 through the latest live patch (e.g. 7.1 / 7.2+).
 */
export function parsePaimonMoeBannersJs(source: string): WishEventBanner[] {
  const jsonText = jsExportObjectToJson(source);
  const parsed = JSON.parse(jsonText) as PaimonMoeBannersObject;

  const results: WishEventBanner[] = [];

  const pushGroup = (
    entries: PaimonMoeBannerEntry[] | undefined,
    category: WishEventBanner["bannerCategory"],
    uigfType: number
  ) => {
    if (!Array.isArray(entries)) return;
    entries.forEach((entry, idx) => {
      if (!entry?.name) return;
      const imgs = buildPaimonMoeImageUrls(entry.name, entry.image);
      const featuredNames = (entry.featured ?? []).map(formatBannerSlugName);
      const featuredFourStarNames = (entry.featuredRare ?? []).map(formatBannerSlugName);
      results.push({
        id: `pm-${uigfType}-${entry.version || "perm"}-${entry.image ?? idx}-${idx}`,
        version: entry.version || (category === "Standard" ? "1.0+" : "Unknown"),
        startTime: entry.start || "",
        endTime: entry.end || "",
        uigfType,
        bannerCategory: category,
        order: idx + 1,
        title: entry.name,
        shortName: entry.shortName,
        color: entry.color,
        bannerImage: imgs.primary,
        bannerImageBackup: imgs.backup,
        featuredFiveStars: featuredNames.map((_, i) => i + 1),
        featuredFourStars: featuredFourStarNames.map((_, i) => i + 1),
        featuredNames,
        featuredFourStarNames,
        timezoneDependent: entry.timezoneDependent === true ? true : undefined,
      });
    });
  };

  pushGroup(parsed.characters, "Character Event", 301);
  pushGroup(parsed.weapons, "Weapon Event", 302);
  pushGroup(parsed.chronicled, "Chronicled Wish", 500);
  pushGroup(parsed.standard, "Standard", 200);

  return results.sort((a, b) => {
    // Keep permanent Standard banner at the bottom when sorting newest-first
    if (a.bannerCategory === "Standard" && b.bannerCategory !== "Standard") return 1;
    if (b.bannerCategory === "Standard" && a.bannerCategory !== "Standard") return -1;
    return b.startTime.localeCompare(a.startTime);
  });
}

/**
 * Converts a Genshin banner timestamp (`YYYY-MM-DD HH:mm:ss` or ISO string) into UTC epoch ms.
 * - If `timezoneDependent` is true (Phase 2), interprets local time in `serverRegion`'s UTC offset.
 * - Otherwise (Phase 1 global patch launch), interprets in HoYoverse release time (UTC+8).
 */
export function parseBannerTimestampMs(
  dateStr: string,
  timezoneDependent = false,
  serverRegion: ServerRegion = "ASIA"
): number {
  if (!dateStr) return NaN;
  const trimmed = dateStr.trim();
  // Explicit timezone already provided (Z or ±HH:MM)
  if (/(?:Z|[+-]\d{2}:?\d{2})$/i.test(trimmed)) {
    return Date.parse(trimmed.replace(" ", "T"));
  }
  const offsetHours = timezoneDependent
    ? (SERVER_REGIONS[serverRegion]?.utcOffsetHours ?? 8)
    : 8;
  const sign = offsetHours >= 0 ? "+" : "-";
  const absH = String(Math.abs(offsetHours)).padStart(2, "0");
  const iso = `${trimmed.replace(" ", "T")}${sign}${absH}:00`;
  return Date.parse(iso);
}

/**
 * Classifies a Wish Event banner in real time against `now` and the user's `serverRegion`.
 */
export function classifyBannerStatus(
  banner: Pick<WishEventBanner, "bannerCategory" | "startTime" | "endTime" | "timezoneDependent">,
  now: Date = new Date(),
  serverRegion: ServerRegion = "ASIA"
): BannerLiveStatus {
  if (banner.bannerCategory === "Standard") return "active";
  if (!banner.startTime || !banner.endTime) return "ended";
  const startMs = parseBannerTimestampMs(banner.startTime, Boolean(banner.timezoneDependent), serverRegion);
  const endMs = parseBannerTimestampMs(banner.endTime, Boolean(banner.timezoneDependent), serverRegion);
  if (Number.isNaN(startMs) || Number.isNaN(endMs)) return "ended";
  const nowMs = now.getTime();
  if (nowMs < startMs) return "upcoming";
  if (nowMs <= endMs) return "active";
  return "ended";
}

/** Returns remaining time in ms until an active banner ends (or until an upcoming banner starts). */
export function getBannerRemainingMs(
  banner: Pick<WishEventBanner, "startTime" | "endTime" | "timezoneDependent">,
  now: Date = new Date(),
  serverRegion: ServerRegion = "ASIA"
): number {
  const endMs = parseBannerTimestampMs(banner.endTime, Boolean(banner.timezoneDependent), serverRegion);
  if (Number.isNaN(endMs)) return 0;
  return Math.max(0, endMs - now.getTime());
}

/** Formats a positive duration in milliseconds into compact countdown text (e.g., "8d 4h" or "3h 22m"). */
export function formatBannerCountdown(ms: number): string {
  if (ms <= 0) return "Ended";
  const totalMinutes = Math.floor(ms / 60_000);
  const days = Math.floor(totalMinutes / (60 * 24));
  const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

/** Hydrates serialized `banner-radar.json` character/weapon/chronicled arrays into `WishEventBanner[]`. */
export function mapFeedBannersToWishEventBanners(feed: {
  characterBanners?: SerializedFeedBanner[];
  weaponBanners?: SerializedFeedBanner[];
  chronicledBanners?: SerializedFeedBanner[];
}): WishEventBanner[] {
  const results: WishEventBanner[] = [];
  const push = (
    list: SerializedFeedBanner[] | undefined,
    category: WishEventBanner["bannerCategory"],
    uigfType: number
  ) => {
    if (!Array.isArray(list)) return;
    list.forEach((b, idx) => {
      if (!b?.name) return;
      results.push({
        id: b.id || `feed-${uigfType}-${b.version}-${idx}`,
        version: b.version || "Unknown",
        startTime: b.start || "",
        endTime: b.end || "",
        uigfType,
        bannerCategory: category,
        order: idx + 1,
        title: b.name,
        shortName: b.shortName,
        color: b.color,
        bannerImage: b.bannerImage,
        bannerImageBackup: b.bannerImageBackup,
        featuredFiveStars: (b.featured5Star ?? []).map((_, i) => i + 1),
        featuredFourStars: (b.featured4Star ?? []).map((_, i) => i + 1),
        featuredNames: b.featured5Star ?? [],
        featuredFourStarNames: b.featured4Star ?? [],
        timezoneDependent: b.timezoneDependent === true ? true : undefined,
      });
    });
  };

  push(feed.characterBanners, "Character Event", 301);
  push(feed.weaponBanners, "Weapon Event", 302);
  push(feed.chronicledBanners, "Chronicled Wish", 500);

  return results.sort((a, b) => b.startTime.localeCompare(a.startTime));
}

/**
 * Returns banners currently running at `now` (excluding permanent Standard Wish).
 * When `serverRegion` is provided, classifies precisely against that region's server time.
 */
export function getActiveWishBanners(
  banners: WishEventBanner[],
  now: Date = new Date(),
  serverRegion?: ServerRegion
): WishEventBanner[] {
  if (serverRegion) {
    return banners.filter(
      (b) => b.bannerCategory !== "Standard" && classifyBannerStatus(b, now, serverRegion) === "active"
    );
  }
  const nowMs = now.getTime();
  return banners.filter((b) => {
    if (b.bannerCategory === "Standard") return false;
    if (!b.startTime || !b.endTime) return false;
    const startMs = Date.parse(b.startTime.replace(" ", "T") + "Z");
    const endMs = Date.parse(b.endTime.replace(" ", "T") + "Z");
    if (Number.isNaN(startMs) || Number.isNaN(endMs)) return false;
    // Allow 18h timezone cushion across NA/EU/Asia servers when no region is specified
    const tzPadMs = 18 * 60 * 60 * 1000;
    return nowMs >= startMs - tzPadMs && nowMs <= endMs + tzPadMs;
  });
}

/**
 * Returns upcoming banners scheduled to start after `now`.
 */
export function getUpcomingWishBanners(
  banners: WishEventBanner[],
  now: Date = new Date(),
  serverRegion: ServerRegion = "ASIA"
): WishEventBanner[] {
  return banners.filter(
    (b) => b.bannerCategory !== "Standard" && classifyBannerStatus(b, now, serverRegion) === "upcoming"
  );
}

/**
 * Returns only completed historical banners whose duration has already ended (`endTime < now`).
 * Currently active banners stay out of History until their end time passes, then move here automatically.
 */
export function getPastWishBanners(
  banners: WishEventBanner[],
  now: Date = new Date(),
  serverRegion?: ServerRegion
): WishEventBanner[] {
  if (serverRegion) {
    return banners.filter(
      (b) => b.bannerCategory !== "Standard" && classifyBannerStatus(b, now, serverRegion) === "ended"
    );
  }
  const nowMs = now.getTime();
  const activeIds = new Set(getActiveWishBanners(banners, now).map((b) => b.id));
  return banners.filter((b) => {
    if (b.bannerCategory === "Standard") return false;
    if (activeIds.has(b.id)) return false;
    if (!b.endTime) return true;
    const endMs = Date.parse(b.endTime.replace(" ", "T") + "Z");
    if (Number.isNaN(endMs)) return true;
    return endMs < nowMs;
  });
}

function mapBannerCategory(uigfType: number): WishEventBanner["bannerCategory"] {
  if (uigfType === 302) return "Weapon Event";
  if (uigfType === 500) return "Chronicled Wish";
  if (uigfType === 200) return "Standard";
  return "Character Event";
}

function normalizeMasterainPool(raw: RawPoolEntry[]): WishEventBanner[] {
  return raw
    .map((entry, idx) => {
      const en =
        entry.localization?.EN ??
        entry.localization?.CHS ??
        Object.values(entry.localization ?? {})[0];
      const fiveStars = [entry.up_orange1_item, entry.up_orange2_item].filter(
        (id): id is number => typeof id === "number" && id > 0
      );
      const fourStars = [
        entry.up_purple1_item,
        entry.up_purple2_item,
        entry.up_purple3_item,
        entry.up_purple4_item,
        entry.up_purple5_item,
      ].filter((id): id is number => typeof id === "number" && id > 0);

      return {
        id: `${entry.version}-${entry.uigf_type}-${entry.order}-${idx}`,
        version: entry.version,
        startTime: entry.start_time,
        endTime: entry.end_time,
        uigfType: entry.uigf_type,
        bannerCategory: mapBannerCategory(entry.uigf_type),
        order: entry.order,
        title: en?.pool_title || `Version ${entry.version} Banner`,
        bannerImage: en?.banner_image,
        bannerImageBackup: en?.banner_image_backup,
        featuredFiveStars: fiveStars,
        featuredFourStars: fourStars,
      };
    })
    .sort((a, b) => b.startTime.localeCompare(a.startTime));
}

export type WishHistoryFetchResult = {
  banners: WishEventBanner[];
  source: "radar-feed" | "paimon-moe" | "github" | "cache" | "empty";
};

export class WishEventHistoryRepository {
  private memoryCache: WishHistoryFetchResult | null = null;
  private inflight: Promise<WishHistoryFetchResult> | null = null;

  async getBanners(forceRefresh = false): Promise<WishHistoryFetchResult> {
    if (!forceRefresh && this.memoryCache) {
      return this.memoryCache;
    }
    if (!forceRefresh && this.inflight) {
      return this.inflight;
    }

    this.inflight = this.fetchBanners(forceRefresh).finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchBanners(forceRefresh: boolean): Promise<WishHistoryFetchResult> {
    if (!forceRefresh) {
      try {
        const raw = localStorage.getItem(CACHE_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            cachedAt?: number;
            banners?: WishEventBanner[];
          };
          if (
            Array.isArray(parsed.banners) &&
            parsed.banners.length > 0 &&
            parsed.cachedAt &&
            Date.now() - parsed.cachedAt < CACHE_TTL_MS
          ) {
            const result: WishHistoryFetchResult = { banners: parsed.banners, source: "cache" };
            this.memoryCache = result;
            return result;
          }
        }
      } catch {
        // ignore cache read errors
      }
    }

    // 1. Primary: paimon.moe community banner archive (actively updated through 7.1 / 7.2+)
    try {
      const res = await fetch(PAIMON_MOE_BANNERS_URL, { cache: "no-store" });
      if (res.ok) {
        const text = await res.text();
        const banners = parsePaimonMoeBannersJs(text);
        if (banners.length > 0) {
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ cachedAt: Date.now(), banners }));
          } catch {
            // ignore storage quota errors
          }
          const result: WishHistoryFetchResult = { banners, source: "paimon-moe" };
          this.memoryCache = result;
          return result;
        }
      }
    } catch {
      // fall through to backup source
    }

    // 2. Fallback: Masterain98 pool.json
    try {
      const res = await fetch(MASTERAIN_POOL_JSON_URL, { cache: "no-store" });
      if (res.ok) {
        const data = (await res.json()) as RawPoolEntry[];
        const banners = normalizeMasterainPool(data);
        try {
          localStorage.setItem(CACHE_KEY, JSON.stringify({ cachedAt: Date.now(), banners }));
        } catch {
          // ignore storage quota errors
        }
        const result: WishHistoryFetchResult = { banners, source: "github" };
        this.memoryCache = result;
        return result;
      }
    } catch {
      // network error: fall back to stale cache if present
    }

    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { banners?: WishEventBanner[] };
        if (Array.isArray(parsed.banners) && parsed.banners.length > 0) {
          const result: WishHistoryFetchResult = { banners: parsed.banners, source: "cache" };
          this.memoryCache = result;
          return result;
        }
      }
    } catch {
      // ignore
    }

    return { banners: [], source: "empty" };
  }
}

export const wishEventHistoryRepo = new WishEventHistoryRepository();
