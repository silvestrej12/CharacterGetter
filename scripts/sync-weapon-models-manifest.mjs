import fs from "fs";
import path from "path";

const MODELS_DIR = path.resolve("public/models/weapons");
const MANIFEST_PATH = path.join(MODELS_DIR, "manifest.json");
const WEAPON_CATALOG_PATH = path.resolve("src/lib/data/generated/genshin-db-weapons.json");

const DEFAULT_ASSET_VERSION = "1.1.0";
const DEFAULT_SOURCE_REPO = "https://github.com/zhengskty/genshin-impact-Assets";
const DEFAULT_LICENSE_NOTES =
  "Proprietary game assets © COGNOSPHERE / HoYoverse. Non-commercial fan reference only; binary meshes are excluded from Git redistribution and require local extraction or manual licensing review.";

fs.mkdirSync(MODELS_DIR, { recursive: true });

let existingModels = {};
if (fs.existsSync(MANIFEST_PATH)) {
  try {
    const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
    if (parsed && typeof parsed.models === "object" && parsed.models !== null) {
      existingModels = parsed.models;
    }
  } catch {
    existingModels = {};
  }
}

const weaponNameById = new Map();
if (fs.existsSync(WEAPON_CATALOG_PATH)) {
  try {
    const catalog = JSON.parse(fs.readFileSync(WEAPON_CATALOG_PATH, "utf-8"));
    if (Array.isArray(catalog)) {
      for (const w of catalog) {
        if (w?.id && w?.name) weaponNameById.set(w.id, w.name);
      }
    }
  } catch {
    // ignore
  }
}

const filesOnDisk = fs
  .readdirSync(MODELS_DIR)
  .filter((f) => /\.(glb|gltf|fbx)$/i.test(f))
  .sort((a, b) => a.localeCompare(b));

const diskBySlug = new Map();
for (const file of filesOnDisk) {
  const stem = file.replace(/\.(glb|gltf|fbx)$/i, "");
  const slug = stem
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  diskBySlug.set(slug, file);
}

const allKeys = Array.from(
  new Set([...Object.keys(existingModels), ...diskBySlug.keys()])
).sort((a, b) => a.localeCompare(b));

const nextModels = {};
let availableCount = 0;
let missingLocalCount = 0;

for (const slug of allKeys) {
  const prev = existingModels[slug] ?? {};
  const diskFile = diskBySlug.get(slug);
  const fileName = diskFile ?? prev.fileName ?? `${slug}.glb`;
  const extMatch = fileName.match(/\.(glb|gltf|fbx)$/i);
  const format = extMatch ? extMatch[1].toLowerCase() : "glb";
  const hasRemoteUrl = typeof prev.url === "string" && /^https?:\/\//i.test(prev.url);
  const isAvailable = Boolean(diskFile) || hasRemoteUrl;

  if (isAvailable) availableCount++;
  else missingLocalCount++;

  nextModels[slug] = {
    weaponId: prev.weaponId ?? slug,
    weaponName: prev.weaponName ?? weaponNameById.get(slug) ?? slug,
    url: hasRemoteUrl ? prev.url : `/models/weapons/${fileName}`,
    fileName,
    format,
    sourceRepo: prev.sourceRepo ?? DEFAULT_SOURCE_REPO,
    sourceType: prev.sourceType ?? "extracted_game_asset",
    licenseNotes: prev.licenseNotes ?? DEFAULT_LICENSE_NOTES,
    availability: isAvailable ? "available" : "local_file_missing",
    assetVersion: prev.assetVersion ?? DEFAULT_ASSET_VERSION,
    ...(prev.scale !== undefined ? { scale: prev.scale } : {}),
    ...(prev.rotation !== undefined ? { rotation: prev.rotation } : {}),
    ...(prev.yOffset !== undefined ? { yOffset: prev.yOffset } : {}),
  };
}

const manifest = {
  $comment:
    "Centralized Weapon 3D Model Registry. Place verified .glb/.gltf/.fbx files in public/models/weapons/<weapon-id>.glb and run `npm run sync:weapon-models` to verify local availability.",
  generatedAt: new Date().toISOString(),
  assetVersion: DEFAULT_ASSET_VERSION,
  models: nextModels,
};

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
console.log(
  `Synced Weapon Model Registry -> ${MANIFEST_PATH} | Total registered: ${allKeys.length} | Available on disk/remote: ${availableCount} | Local binary missing: ${missingLocalCount}`
);
