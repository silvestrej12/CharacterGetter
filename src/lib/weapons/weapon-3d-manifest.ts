import * as React from "react";

export interface WeaponModelEntry {
  url: string;
  fileName?: string;
  scale?: number;
  rotation?: [number, number, number];
  yOffset?: number;
}

export interface WeaponModelManifest {
  generatedAt?: string;
  models: Record<string, WeaponModelEntry>;
}

let cachedManifest: WeaponModelManifest | null = null;
let inflightManifest: Promise<WeaponModelManifest> | null = null;

export function slugifyWeaponKey(value: string): string {
  return value
    .trim()
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export async function loadWeaponModelManifest(): Promise<WeaponModelManifest> {
  if (cachedManifest) return cachedManifest;
  if (!inflightManifest) {
    inflightManifest = fetch("/models/weapons/manifest.json")
      .then(async (res) => {
        if (!res.ok) return { models: {} };
        const json = (await res.json()) as Partial<WeaponModelManifest>;
        return {
          generatedAt: json.generatedAt,
          models: json.models && typeof json.models === "object" ? json.models : {},
        };
      })
      .catch(() => ({ models: {} }))
      .then((manifest) => {
        cachedManifest = manifest;
        return manifest;
      });
  }
  return inflightManifest;
}

export function resolveWeaponModelEntry(
  manifest: WeaponModelManifest | null,
  weaponId: string,
  weaponName: string
): WeaponModelEntry | null {
  if (!manifest?.models) return null;
  const candidates = [
    weaponId,
    slugifyWeaponKey(weaponId),
    slugifyWeaponKey(weaponName),
    weaponName.trim().toLowerCase().replace(/\s+/g, "_"),
  ];
  for (const key of candidates) {
    if (key && manifest.models[key]) {
      return manifest.models[key];
    }
  }
  return null;
}

export function useWeaponModelManifest() {
  const [manifest, setManifest] = React.useState<WeaponModelManifest | null>(cachedManifest);
  const [loading, setLoading] = React.useState(!cachedManifest);

  React.useEffect(() => {
    let cancelled = false;
    if (cachedManifest) {
      setManifest(cachedManifest);
      setLoading(false);
      return;
    }
    loadWeaponModelManifest().then((m) => {
      if (cancelled) return;
      setManifest(m);
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const has3DModel = React.useCallback(
    (weaponId: string, weaponName: string) =>
      Boolean(resolveWeaponModelEntry(manifest, weaponId, weaponName)),
    [manifest]
  );

  return { manifest, loading, has3DModel };
}

export function useWeaponModelEntry(weaponId: string, weaponName: string) {
  const { manifest, loading } = useWeaponModelManifest();

  const entry = React.useMemo(
    () => resolveWeaponModelEntry(manifest, weaponId, weaponName),
    [manifest, weaponId, weaponName]
  );

  return { entry, loading };
}
