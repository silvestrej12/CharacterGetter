import * as fs from "node:fs";
import * as path from "node:path";
import { initializeApp, getApps, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const isDryRun = process.argv.includes("--dry-run");
const isVerify = process.argv.includes("--verify");

const MANIFEST_PATH = path.resolve("public/models/weapons/manifest.json");

async function main() {
  if (!fs.existsSync(MANIFEST_PATH)) {
    throw new Error(`Weapon model manifest not found at ${MANIFEST_PATH}. Run npm run sync:weapon-models first.`);
  }

  const parsed = JSON.parse(fs.readFileSync(MANIFEST_PATH, "utf-8"));
  const models: Record<string, Record<string, unknown>> = parsed.models ?? {};
  const entries = Object.entries(models);

  const available = entries.filter(([, m]) => m.availability === "available").length;
  const missing = entries.length - available;

  console.log(
    `[Weapon Model Registry Importer] Loaded ${entries.length} entries (${available} available, ${missing} missing local binary).`
  );

  if (isDryRun) {
    console.log("[Weapon Model Registry Importer] Dry-run sample:", JSON.stringify(entries[0]?.[1] ?? null, null, 2));
    return;
  }

  if (getApps().length === 0) {
    initializeApp({
      credential: applicationDefault(),
      projectId: process.env.VITE_FIREBASE_PROJECT_ID || "genshincharactergetter",
    });
  }

  const db = getFirestore();

  if (isVerify) {
    const snap = await db.collection("weapon_models").get();
    console.log(`[Weapon Model Registry Importer] Verified ${snap.size} metadata docs in Firestore 'weapon_models'.`);
    return;
  }

  const now = new Date().toISOString();
  let batch = db.batch();
  let ops = 0;

  for (const [id, entry] of entries) {
    batch.set(
      db.collection("weapon_models").doc(id),
      {
        weaponId: entry.weaponId ?? id,
        weaponName: entry.weaponName ?? id,
        url: entry.url,
        format: entry.format ?? "glb",
        sourceRepo: entry.sourceRepo ?? "",
        sourceType: entry.sourceType ?? "extracted_game_asset",
        licenseNotes: entry.licenseNotes ?? "",
        availability: entry.availability ?? "local_file_missing",
        assetVersion: entry.assetVersion ?? parsed.assetVersion ?? "1.1.0",
        updatedAt: now,
      },
      { merge: true }
    );
    ops++;
    if (ops >= 400) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  }

  if (ops > 0) {
    await batch.commit();
  }

  console.log(`[Weapon Model Registry Importer] Successfully published ${entries.length} weapon model metadata records to Firestore.`);
}

main().catch((err) => {
  console.error("[Weapon Model Registry Importer] Fatal error:", err);
  process.exit(1);
});
