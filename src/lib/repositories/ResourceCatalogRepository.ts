import { collection, getDocs } from "firebase/firestore";
import { firestoreDb } from "@/lib/firebase/client";
import {
  RESOURCE_CATALOGUE,
  RESOURCE_CATALOG_VERSION,
  ResourceDefinition,
} from "@/lib/data/resources";

const CACHE_KEY = "cg_shared_resource_catalog_v2";
const CACHE_TTL_MS = 1000 * 60 * 60 * 6; // 6 hours

interface CachedResourceCatalog {
  version: string;
  cachedAt: number;
  resources: ResourceDefinition[];
}

export interface ResourceCatalogLoadResult {
  resources: ResourceDefinition[];
  source: "firestore" | "cache" | "builtin";
}

let memoryCache: ResourceCatalogLoadResult | null = null;
let inflightLoad: Promise<ResourceCatalogLoadResult> | null = null;

function readLocalCache(): ResourceDefinition[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as CachedResourceCatalog;
    if (
      parsed.version !== RESOURCE_CATALOG_VERSION ||
      Date.now() - parsed.cachedAt > CACHE_TTL_MS ||
      !Array.isArray(parsed.resources) ||
      parsed.resources.length === 0
    ) {
      return null;
    }
    return parsed.resources;
  } catch {
    return null;
  }
}

function writeLocalCache(resources: ResourceDefinition[]) {
  if (typeof window === "undefined") return;
  try {
    const payload: CachedResourceCatalog = {
      version: RESOURCE_CATALOG_VERSION,
      cachedAt: Date.now(),
      resources,
    };
    window.localStorage.setItem(CACHE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota errors
  }
}

/**
 * Read-only repository for the shared Resource Catalog.
 * Never writes player quantities or inventory records to Firebase.
 */
export class ResourceCatalogRepository {
  async listAll(options?: { forceRefresh?: boolean }): Promise<ResourceCatalogLoadResult> {
    if (!options?.forceRefresh && memoryCache) {
      return memoryCache;
    }

    if (!options?.forceRefresh) {
      const cached = readLocalCache();
      if (cached) {
        memoryCache = { resources: cached, source: "cache" };
        return memoryCache;
      }
    }

    if (inflightLoad && !options?.forceRefresh) {
      return inflightLoad;
    }

    inflightLoad = (async (): Promise<ResourceCatalogLoadResult> => {
      try {
        if (firestoreDb && typeof navigator !== "undefined" && navigator.onLine !== false) {
          const snap = await getDocs(collection(firestoreDb, "resources"));
          if (!snap.empty) {
            const byId = new Map<string, ResourceDefinition>(
              RESOURCE_CATALOGUE.map((r) => [r.id, r])
            );
            snap.forEach((docSnap) => {
              const data = docSnap.data() as Partial<ResourceDefinition>;
              const id = data.id || docSnap.id;
              const base = byId.get(id);
              byId.set(id, {
                ...(base ?? {
                  id,
                  name: data.name ?? id,
                  category: (data.category as ResourceDefinition["category"]) ?? "common_material",
                  rarity: Number(data.rarity) || 1,
                  description: data.description ?? "",
                  icon: data.icon ?? "Package",
                  color: data.color ?? "sky",
                }),
                ...data,
                id,
              });
            });
            const merged = Array.from(byId.values());
            writeLocalCache(merged);
            memoryCache = { resources: merged, source: "firestore" };
            return memoryCache;
          }
        }
      } catch {
        // Offline or Firestore rules/network unavailable — fall back cleanly
      }

      const staleOrBuiltin = readLocalCache();
      if (staleOrBuiltin) {
        memoryCache = { resources: staleOrBuiltin, source: "cache" };
        return memoryCache;
      }

      memoryCache = { resources: RESOURCE_CATALOGUE, source: "builtin" };
      return memoryCache;
    })().finally(() => {
      inflightLoad = null;
    });

    return inflightLoad;
  }

  clearCache() {
    memoryCache = null;
    if (typeof window !== "undefined") {
      try {
        window.localStorage.removeItem(CACHE_KEY);
      } catch {
        // ignore
      }
    }
  }
}

export const resourceCatalogRepo = new ResourceCatalogRepository();
