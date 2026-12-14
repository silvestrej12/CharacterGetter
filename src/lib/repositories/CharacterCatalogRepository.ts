import { collection, getDocs } from "firebase/firestore";
import { firestoreDb, isFirebaseConfigured } from "@/lib/firebase/client";
import { GENSHIN_DB_CHARACTERS } from "@/lib/data/genshin-db-catalog";
import type { GameCharacterType } from "@/lib/data/schemas";

const CACHE_KEY = "cg_shared_character_catalog_v2";

export interface CatalogFetchResult {
  characters: GameCharacterType[];
  source: "firestore" | "cache" | "builtin";
  cachedAt?: string;
}

export class CharacterCatalogRepository {
  private memoryCache: CatalogFetchResult | null = null;
  private inflight: Promise<CatalogFetchResult> | null = null;

  async getCharacters(forceRefresh = false): Promise<CatalogFetchResult> {
    if (!forceRefresh && this.memoryCache) {
      return this.memoryCache;
    }
    if (!forceRefresh && this.inflight) {
      return this.inflight;
    }

    this.inflight = this.fetchCharacters().finally(() => {
      this.inflight = null;
    });
    return this.inflight;
  }

  private async fetchCharacters(): Promise<CatalogFetchResult> {
    if (isFirebaseConfigured && firestoreDb) {
      try {
        const snap = await getDocs(collection(firestoreDb, "characters"));
        if (!snap.empty) {
          const characters = snap.docs.map((d) => ({
            id: d.id,
            ...(d.data() as Omit<GameCharacterType, "id">),
          })) as GameCharacterType[];

          const now = new Date().toISOString();
          try {
            localStorage.setItem(CACHE_KEY, JSON.stringify({ cachedAt: now, characters }));
          } catch {
            // ignore storage quota errors
          }
          const result: CatalogFetchResult = { characters, source: "firestore", cachedAt: now };
          this.memoryCache = result;
          return result;
        }
      } catch {
        // Fall back to local cache when offline or Firestore unavailable
      }
    }

    try {
      const raw = localStorage.getItem(CACHE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as { cachedAt?: string; characters?: GameCharacterType[] };
        if (Array.isArray(parsed.characters) && parsed.characters.length > 0) {
          const result: CatalogFetchResult = {
            characters: parsed.characters,
            source: "cache",
            cachedAt: parsed.cachedAt,
          };
          this.memoryCache = result;
          return result;
        }
      }
    } catch {
      // ignore malformed cache
    }

    const result: CatalogFetchResult = {
      characters: GENSHIN_DB_CHARACTERS,
      source: "builtin",
    };
    this.memoryCache = result;
    return result;
  }
}

export function mergeUpcomingRadarCharacters(
  baseCatalog: GameCharacterType[],
  upcomingCharacters: GameCharacterType[]
): GameCharacterType[] {
  if (!upcomingCharacters || upcomingCharacters.length === 0) return baseCatalog;
  const existingIds = new Set(baseCatalog.map((c) => c.id.toLowerCase()));
  const additions = upcomingCharacters.filter((u) => !existingIds.has(u.id.toLowerCase()));
  if (additions.length === 0) return baseCatalog;
  return [...additions, ...baseCatalog];
}

export const CHARACTER_CATALOG_QUERY_KEY = ["character-catalog-shared"] as const;

export const characterCatalogRepo = new CharacterCatalogRepository();
