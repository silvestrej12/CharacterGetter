import { describe, it, expect } from "vitest";
import {
  getSavingsResetSchedule,
  isCollectedInCurrentCycle,
  formatServerDate,
  formatCountdown,
  SERVER_REGIONS,
} from "./reset-schedule";

describe("Genshin Impact Reset Schedule utilities", () => {
  it("computes upcoming resets accurately on Nov 29, 2026 (Asia UTC+8)", () => {
    const now = new Date("2026-11-29T17:45:00+08:00");
    const schedule = getSavingsResetSchedule(now, "ASIA");

    expect(formatServerDate(schedule.paimonsBargains.nextResetMs, 8, true)).toBe("Dec 1, 2026 (04:00 ST)");
    expect(formatServerDate(schedule.imaginariumTheater.nextResetMs, 8, true)).toBe("Dec 1, 2026 (04:00 ST)");
    expect(formatServerDate(schedule.battlePass.nextResetMs, 8, true)).toBe("Dec 14, 2026 (03:59 ST)");
    expect(formatServerDate(schedule.spiralAbyss.nextResetMs, 8, true)).toBe("Dec 16, 2026 (04:00 ST)");
    expect(schedule.abyssOrTheater.nextResetMs).toBe(schedule.imaginariumTheater.nextResetMs);
  });

  it("auto-resets Paimon's Bargains collected state after Dec 1 04:00 AM Server Time", () => {
    const collectedAt = "2026-11-29T17:45:00+08:00";

    // Just before Dec 1 04:00 AM Asia ST -> still collected
    const beforeReset = getSavingsResetSchedule(new Date("2026-12-01T03:59:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedAt, beforeReset.paimonsBargains.lastResetMs)).toBe(true);

    // At Dec 1 04:00 AM Asia ST -> automatically reset
    const atReset = getSavingsResetSchedule(new Date("2026-12-01T04:00:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedAt, atReset.paimonsBargains.lastResetMs)).toBe(false);
    expect(formatServerDate(atReset.paimonsBargains.nextResetMs, 8, true)).toBe("Jan 1, 2027 (04:00 ST)");
  });

  it("auto-resets Abyss/Theater collected state on both 1st (Theater) and 16th (Abyss)", () => {
    const collectedInNov = "2026-11-25T12:00:00+08:00";
    const dec1AfterReset = getSavingsResetSchedule(new Date("2026-12-01T04:05:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedInNov, dec1AfterReset.abyssOrTheater.lastResetMs)).toBe(false);
    expect(formatServerDate(dec1AfterReset.abyssOrTheater.nextResetMs, 8, true)).toBe("Dec 16, 2026 (04:00 ST)");

    const collectedInEarlyDec = "2026-12-05T12:00:00+08:00";
    const dec16BeforeReset = getSavingsResetSchedule(new Date("2026-12-16T03:55:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedInEarlyDec, dec16BeforeReset.abyssOrTheater.lastResetMs)).toBe(true);

    const dec16AfterReset = getSavingsResetSchedule(new Date("2026-12-16T04:00:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedInEarlyDec, dec16AfterReset.abyssOrTheater.lastResetMs)).toBe(false);
  });

  it("auto-resets patch/BP cycle after Dec 14 03:59 AM Server Time and advances 42 days", () => {
    const collectedAt = "2026-12-10T10:00:00+08:00";
    const beforeBpEnd = getSavingsResetSchedule(new Date("2026-12-14T03:58:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedAt, beforeBpEnd.battlePass.lastResetMs)).toBe(true);

    const afterBpEnd = getSavingsResetSchedule(new Date("2026-12-14T03:59:00+08:00"), "ASIA");
    expect(isCollectedInCurrentCycle(collectedAt, afterBpEnd.battlePass.lastResetMs)).toBe(false);
    expect(formatServerDate(afterBpEnd.battlePass.nextResetMs, 8, true)).toBe("Jan 25, 2027 (03:59 ST)");
  });

  it("respects Server Region UTC offsets (America UTC-5 vs Asia UTC+8)", () => {
    // 2026-12-01 05:00 UTC+8 is 2026-11-30 16:00 UTC-5 (America has not reset yet!)
    const instant = new Date("2026-12-01T05:00:00+08:00");
    const asia = getSavingsResetSchedule(instant, "ASIA");
    const america = getSavingsResetSchedule(instant, "AMERICA");

    expect(formatServerDate(asia.paimonsBargains.nextResetMs, SERVER_REGIONS.ASIA.utcOffsetHours, true)).toBe(
      "Jan 1, 2027 (04:00 ST)"
    );
    expect(formatServerDate(america.paimonsBargains.nextResetMs, SERVER_REGIONS.AMERICA.utcOffsetHours, true)).toBe(
      "Dec 1, 2026 (04:00 ST)"
    );
  });

  it("formats countdown durations cleanly", () => {
    expect(formatCountdown(14 * 86400_000 + 10 * 3600_000)).toBe("14d 10h");
    expect(formatCountdown(5 * 3600_000 + 25 * 60_000)).toBe("5h 25m");
    expect(formatCountdown(12 * 60_000)).toBe("12m");
  });
});
