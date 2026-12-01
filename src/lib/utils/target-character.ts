import { getBannerPredictions } from "@/lib/data/banner-radar-data";
import { CANONICAL_CHARACTERS } from "@/lib/data/canonical-characters";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import { getCharacterPortrait } from "@/lib/data/character-portraits";

export interface ResolvedTargetCharacter {
  id: string;
  characterId: string;
  name: string;
  title: string;
  element: string;
  weaponType: string;
  rarity: number;
  region: string;
  portraitUrl?: string;
  estimatedVersion?: string;
  estimatedPhase?: 1 | 2;
  isRerun?: boolean;
}

/**
 * Resolves a saved Pull Planner target ID (which may be a BannerPrediction ID like
 * "pred-mavuika-5-3" or a canonical character ID like "mavuika") into full character metadata.
 * Returns null if no target ID is configured — never falls back to a hardcoded placeholder.
 */
export function resolveTargetCharacter(targetId?: string | null): ResolvedTargetCharacter | null {
  const normalized = targetId?.trim();
  if (!normalized) return null;

  const predictions = getBannerPredictions();
  const prediction = predictions.find(
    (p) => p.id === normalized || p.characterId === normalized
  );

  // Support legacy saved prediction IDs like "pred-mavuika-5-3" -> "mavuika"
  const fallbackSlug = normalized.startsWith("pred-")
    ? normalized.replace(/^pred-/, "").replace(/-\d+-\d+$/, "")
    : normalized;
  const charId = prediction?.characterId ?? fallbackSlug;
  const canonical = CANONICAL_CHARACTERS.find((c) => c.id === charId);
  const gdb = GENSHIN_DB_CHARACTERS.find((c) => c.id === charId) as
    | (typeof GENSHIN_DB_CHARACTERS[number] & { portraitUrl?: string })
    | undefined;

  if (!prediction && !canonical && !gdb) {
    return null;
  }

  const name = prediction?.characterName ?? canonical?.name ?? gdb?.name ?? charId;
  const portrait = getCharacterPortrait(charId, name);
  const portraitUrl = portrait?.src ?? gdb?.portraitUrl ?? canonical?.iconUrl;

  return {
    id: prediction?.id ?? charId,
    characterId: charId,
    name,
    title: canonical?.title || gdb?.title || "",
    element: prediction?.element ?? canonical?.element ?? gdb?.element ?? "Pyro",
    weaponType: prediction?.weaponType ?? canonical?.weaponType ?? gdb?.weaponType ?? "Sword",
    rarity: prediction?.rarity ?? canonical?.rarity ?? gdb?.rarity ?? 5,
    region: canonical?.region ?? gdb?.region ?? "Other",
    portraitUrl,
    estimatedVersion: prediction?.estimatedVersion,
    estimatedPhase: prediction?.estimatedPhase,
    isRerun: prediction?.isRerun,
  };
}
