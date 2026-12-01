export type ServerRegion = "ASIA" | "EUROPE" | "AMERICA" | "TW_HK_MO";

export interface ServerRegionConfig {
  id: ServerRegion;
  label: string;
  shortLabel: string;
  utcOffsetHours: number;
}

export const SERVER_REGIONS: Record<ServerRegion, ServerRegionConfig> = {
  ASIA: { id: "ASIA", label: "Asia (UTC+8)", shortLabel: "Asia", utcOffsetHours: 8 },
  EUROPE: { id: "EUROPE", label: "Europe (UTC+1)", shortLabel: "EU", utcOffsetHours: 1 },
  AMERICA: { id: "AMERICA", label: "America (UTC-5)", shortLabel: "NA", utcOffsetHours: -5 },
  TW_HK_MO: { id: "TW_HK_MO", label: "TW, HK, MO (UTC+8)", shortLabel: "SAR", utcOffsetHours: 8 },
};

const HOUR_MS = 60 * 60 * 1000;
const MINUTE_MS = 60 * 1000;
const DAY_MS = 24 * HOUR_MS;
const PATCH_CYCLE_DAYS = 42;
const PATCH_CYCLE_MS = PATCH_CYCLE_DAYS * DAY_MS;

const SHORT_MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

export interface ResetWindow {
  lastResetMs: number;
  nextResetMs: number;
  msUntilReset: number;
  nextResetLabel: string;
  countdownLabel: string;
}

export interface SavingsResetSchedule {
  region: ServerRegionConfig;
  battlePass: ResetWindow;
  weeklyBattlePass: ResetWindow;
  events: ResetWindow;
  spiralAbyss: ResetWindow;
  imaginariumTheater: ResetWindow;
  abyssOrTheater: ResetWindow;
  paimonsBargains: ResetWindow;
}

/** Converts a wall-clock date/time in the given server UTC offset into a UTC epoch timestamp (ms). */
function fromServerWall(
  year: number,
  monthIndex: number,
  day: number,
  hour: number,
  minute: number,
  utcOffsetHours: number
): number {
  return Date.UTC(year, monthIndex, day, hour, minute, 0, 0) - utcOffsetHours * HOUR_MS;
}

/** Returns UTC date parts corresponding to the server's wall-clock time. */
function toServerWallDate(epochMs: number, utcOffsetHours: number): Date {
  return new Date(epochMs + utcOffsetHours * HOUR_MS);
}

/** Formats a UTC epoch timestamp in Server Time, e.g. "Dec 1, 04:00 ST". */
export function formatServerDate(epochMs: number, utcOffsetHours: number, includeYear = false): string {
  const wall = toServerWallDate(epochMs, utcOffsetHours);
  const month = SHORT_MONTHS[wall.getUTCMonth()];
  const day = wall.getUTCDate();
  const year = wall.getUTCFullYear();
  const hh = String(wall.getUTCHours()).padStart(2, "0");
  const mm = String(wall.getUTCMinutes()).padStart(2, "0");
  return includeYear ? `${month} ${day}, ${year} (${hh}:${mm} ST)` : `${month} ${day}, ${hh}:${mm} ST`;
}

/** Formats a duration in ms into a compact countdown string, e.g. "14d 10h", "6h 20m", or "45m". */
export function formatCountdown(msRemaining: number): string {
  const clamped = Math.max(0, msRemaining);
  const totalMinutes = Math.floor(clamped / MINUTE_MS);
  const days = Math.floor(totalMinutes / (24 * 60));
  const hours = Math.floor((totalMinutes % (24 * 60)) / 60);
  const minutes = totalMinutes % 60;

  if (days > 0) return `${days}d ${hours}h`;
  if (hours > 0) return `${hours}h ${minutes}m`;
  return `${Math.max(1, minutes)}m`;
}

function buildWindow(lastResetMs: number, nextResetMs: number, nowMs: number, utcOffsetHours: number): ResetWindow {
  const msUntilReset = Math.max(0, nextResetMs - nowMs);
  return {
    lastResetMs,
    nextResetMs,
    msUntilReset,
    nextResetLabel: formatServerDate(nextResetMs, utcOffsetHours),
    countdownLabel: formatCountdown(msUntilReset),
  };
}

/** Monthly reset on `dayOfMonth` at `hour:minute` Server Time (e.g., 1st or 16th at 04:00 AM ST). */
function getMonthlyResetWindow(
  nowMs: number,
  dayOfMonth: number,
  hour: number,
  minute: number,
  utcOffsetHours: number
): ResetWindow {
  const wall = toServerWallDate(nowMs, utcOffsetHours);
  const year = wall.getUTCFullYear();
  const month = wall.getUTCMonth();

  const thisMonthReset = fromServerWall(year, month, dayOfMonth, hour, minute, utcOffsetHours);
  if (nowMs >= thisMonthReset) {
    const nextMonthReset = fromServerWall(year, month + 1, dayOfMonth, hour, minute, utcOffsetHours);
    return buildWindow(thisMonthReset, nextMonthReset, nowMs, utcOffsetHours);
  }
  const prevMonthReset = fromServerWall(year, month - 1, dayOfMonth, hour, minute, utcOffsetHours);
  return buildWindow(prevMonthReset, thisMonthReset, nowMs, utcOffsetHours);
}

/** Weekly reset on Monday at 04:00 AM Server Time. */
function getWeeklyMondayResetWindow(nowMs: number, utcOffsetHours: number): ResetWindow {
  const wall = toServerWallDate(nowMs, utcOffsetHours);
  const dayOfWeek = wall.getUTCDay(); // 0 = Sun, 1 = Mon, ...
  const daysSinceMonday = (dayOfWeek + 6) % 7;
  const mondayThisWeek = fromServerWall(
    wall.getUTCFullYear(),
    wall.getUTCMonth(),
    wall.getUTCDate() - daysSinceMonday,
    4,
    0,
    utcOffsetHours
  );
  const WEEK_MS = 7 * DAY_MS;
  if (nowMs >= mondayThisWeek) {
    return buildWindow(mondayThisWeek, mondayThisWeek + WEEK_MS, nowMs, utcOffsetHours);
  }
  return buildWindow(mondayThisWeek - WEEK_MS, mondayThisWeek, nowMs, utcOffsetHours);
}

/**
 * Patch / Gnostic Hymn Battle Pass cycle (~6 weeks / 42 days).
 * Ends at 03:59 AM Server Time on the Monday before a new version update.
 * Anchored to Dec 14, 2026 at 03:59 AM Server Time.
 */
function getBattlePassResetWindow(nowMs: number, utcOffsetHours: number): ResetWindow {
  const anchorMs = fromServerWall(2026, 11, 14, 3, 59, utcOffsetHours); // Dec 14, 2026 03:59 ST
  const periods = Math.floor((nowMs - anchorMs) / PATCH_CYCLE_MS);
  const lastResetMs = anchorMs + periods * PATCH_CYCLE_MS;
  const nextResetMs = lastResetMs + PATCH_CYCLE_MS;
  return buildWindow(lastResetMs, nextResetMs, nowMs, utcOffsetHours);
}

/**
 * Computes all Genshin Impact savings-related reset windows in the selected server's timezone.
 */
export function getSavingsResetSchedule(now: Date = new Date(), regionId: ServerRegion = "ASIA"): SavingsResetSchedule {
  const region = SERVER_REGIONS[regionId] ?? SERVER_REGIONS.ASIA;
  const nowMs = now.getTime();
  const offset = region.utcOffsetHours;

  const battlePass = getBattlePassResetWindow(nowMs, offset);
  const weeklyBattlePass = getWeeklyMondayResetWindow(nowMs, offset);
  const paimonsBargains = getMonthlyResetWindow(nowMs, 1, 4, 0, offset);
  const imaginariumTheater = getMonthlyResetWindow(nowMs, 1, 4, 0, offset);
  const spiralAbyss = getMonthlyResetWindow(nowMs, 16, 4, 0, offset);

  const lastAbyssOrTheater = Math.max(spiralAbyss.lastResetMs, imaginariumTheater.lastResetMs);
  const nextAbyssOrTheater = Math.min(spiralAbyss.nextResetMs, imaginariumTheater.nextResetMs);
  const abyssOrTheater = buildWindow(lastAbyssOrTheater, nextAbyssOrTheater, nowMs, offset);

  // Per-patch event rewards follow the patch cycle boundary (ends 03:59 AM ST before update).
  const events = battlePass;

  return {
    region,
    battlePass,
    weeklyBattlePass,
    events,
    spiralAbyss,
    imaginariumTheater,
    abyssOrTheater,
    paimonsBargains,
  };
}

/**
 * Returns true if `collectedAt` falls within the current cycle (i.e. at or after `lastResetMs`).
 * Once Server Time crosses `nextResetMs`, `lastResetMs` advances past `collectedAt` and this
 * returns false so the "Collected" checkbox automatically resets.
 */
export function isCollectedInCurrentCycle(collectedAt: string | null | undefined, lastResetMs: number): boolean {
  if (!collectedAt) return false;
  const parsed = Date.parse(collectedAt);
  if (Number.isNaN(parsed)) return false;
  return parsed >= lastResetMs;
}
