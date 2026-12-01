import type { WeaponLevelBreakpoint } from "@/lib/data/weapon-catalog";

export const ASCENSION_MIN_LEVEL = [1, 20, 40, 50, 60, 70, 80] as const;
export const ASCENSION_MAX_LEVEL = [20, 40, 50, 60, 70, 80, 90] as const;

export function clamp(value: number, min: number, max: number): number {
  if (Number.isNaN(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

export function getAscension(level: number): number {
  if (level > 80) return 6;
  if (level > 70) return 5;
  if (level > 60) return 4;
  if (level > 50) return 3;
  if (level > 40) return 2;
  if (level > 20) return 1;
  return 0;
}

export function getValidAscensionsForLevel(level: number): number[] {
  const clamped = clamp(Math.floor(level), 1, 90);
  const valid: number[] = [];
  for (let asc = 0; asc <= 6; asc++) {
    if (clamped >= ASCENSION_MIN_LEVEL[asc] && clamped <= ASCENSION_MAX_LEVEL[asc]) {
      valid.push(asc);
    }
  }
  return valid.length ? valid : [getAscension(clamped)];
}

export function isValidLevelAscension(level: number, ascension: number): boolean {
  if (level < 1 || level > 90 || ascension < 0 || ascension > 6) return false;
  return level >= ASCENSION_MIN_LEVEL[ascension] && level <= ASCENSION_MAX_LEVEL[ascension];
}

export function normalizeLevelAndAscension(
  level: number,
  ascension?: number
): { level: number; ascension: number } {
  const safeLevel = clamp(Math.floor(level), 1, 90);
  const validAscs = getValidAscensionsForLevel(safeLevel);
  const safeAsc =
    ascension !== undefined && validAscs.includes(Math.floor(ascension))
      ? Math.floor(ascension)
      : validAscs[0];
  return { level: safeLevel, ascension: safeAsc };
}

export interface ComputedWeaponStats {
  baseAtk: number | null;
  secondaryStatValue: string | null;
}

/**
 * Computes weapon Base ATK and Secondary Stat at a given level & ascension
 * using catalog breakpoints (interpolating when between breakpoints), or falls
 * back to static catalog summary values.
 */
export function computeWeaponStatsAtLevel(
  input: {
    baseAtk?: number;
    secondaryStatValue?: string;
    secondaryStatType?: string;
    breakpoints?: WeaponLevelBreakpoint[];
  },
  level: number,
  ascension?: number
): ComputedWeaponStats {
  const bps = input.breakpoints;
  if (bps && bps.length > 0) {
    const sorted = [...bps].sort((a, b) => a.level - b.level || a.ascensionPhase - b.ascensionPhase);
    const exact =
      sorted.find(
        (b) => b.level === level && (ascension === undefined || b.ascensionPhase === ascension)
      ) ?? sorted.find((b) => b.level === level);

    const isFlatSecondary = input.secondaryStatType === "Elemental Mastery";
    const formatSecondary = (val: number) =>
      isFlatSecondary ? String(Math.round(val)) : `${Number(val.toFixed(1))}%`;

    if (exact) {
      return {
        baseAtk: Math.round(exact.baseAtk),
        secondaryStatValue: formatSecondary(exact.secondaryStatValue),
      };
    }

    if (level <= sorted[0].level) {
      return {
        baseAtk: Math.round(sorted[0].baseAtk),
        secondaryStatValue: formatSecondary(sorted[0].secondaryStatValue),
      };
    }
    const last = sorted[sorted.length - 1];
    if (level >= last.level) {
      return {
        baseAtk: Math.round(last.baseAtk),
        secondaryStatValue: formatSecondary(last.secondaryStatValue),
      };
    }

    let lower = sorted[0];
    let upper = last;
    for (let i = 0; i < sorted.length - 1; i++) {
      if (sorted[i].level <= level && sorted[i + 1].level >= level) {
        lower = sorted[i];
        upper = sorted[i + 1];
        break;
      }
    }

    const span = upper.level - lower.level;
    const t = span > 0 ? (level - lower.level) / span : 0;
    const interpAtk = lower.baseAtk + (upper.baseAtk - lower.baseAtk) * t;
    const interpSec =
      lower.secondaryStatValue + (upper.secondaryStatValue - lower.secondaryStatValue) * t;

    return {
      baseAtk: Math.round(interpAtk),
      secondaryStatValue: formatSecondary(interpSec),
    };
  }

  return {
    baseAtk: input.baseAtk ?? null,
    secondaryStatValue: input.secondaryStatValue ?? null,
  };
}
