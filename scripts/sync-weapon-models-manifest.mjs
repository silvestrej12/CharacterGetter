import fs from "fs";
import path from "path";

const MODELS_DIR = path.resolve("public/models/weapons");
const MANIFEST_PATH = path.join(MODELS_DIR, "manifest.json");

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

const files = fs
  .readdirSync(MODELS_DIR)
  .filter((f) => /\.(glb|gltf|fbx)$/i.test(f))
  .sort((a, b) => a.localeCompare(b));

const nextModels = {};
for (const file of files) {
  const stem = file.replace(/\.(glb|gltf|fbx)$/i, "");
  const slug = stem
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  const prev = existingModels[slug] ?? existingModels[stem] ?? {};
  nextModels[slug] = {
    ...prev,
    url: `/models/weapons/${file}`,
    fileName: file,
  };
}

const manifest = {
  $comment:
    "Drop GIAssetLib-extracted weapon .glb/.gltf files in public/models/weapons/<weapon-id>.glb and run `npm run sync:weapon-models` to register them here.",
  generatedAt: new Date().toISOString(),
  models: nextModels,
};

fs.writeFileSync(MANIFEST_PATH, `${JSON.stringify(manifest, null, 2)}\n`, "utf-8");
console.log(`Synced ${Object.keys(nextModels).length} weapon 3D model(s) -> ${MANIFEST_PATH}`);
