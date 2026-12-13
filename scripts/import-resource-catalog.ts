import * as fs from "node:fs";
import * as path from "node:path";
import { initializeApp, getApps, applicationDefault } from "firebase-admin/app";
import { getFirestore } from "firebase-admin/firestore";

const isDryRun = process.argv.includes("--dry-run");
const isVerify = process.argv.includes("--verify");

const DATA_DIR = path.resolve("src/lib/data/generated");
const RESOURCES_PATH = path.join(DATA_DIR, "genshin-db-resources.json");
const CHAR_MATS_PATH = path.join(DATA_DIR, "genshin-db-character-materials.json");
const WEAPON_MATS_PATH = path.join(DATA_DIR, "genshin-db-weapon-materials.json");

async function main() {
  if (!fs.existsSync(RESOURCES_PATH)) {
    throw new Error(`Missing ${RESOURCES_PATH}. Run 'npm run sync:genshin-db' first.`);
  }

  const resources = JSON.parse(fs.readFileSync(RESOURCES_PATH, "utf-8")) as Array<Record<string, unknown>>;
  const charMats = fs.existsSync(CHAR_MATS_PATH)
    ? (JSON.parse(fs.readFileSync(CHAR_MATS_PATH, "utf-8")) as Record<string, Record<string, unknown>>)
    : {};
  const weaponMats = fs.existsSync(WEAPON_MATS_PATH)
    ? (JSON.parse(fs.readFileSync(WEAPON_MATS_PATH, "utf-8")) as Record<string, Record<string, unknown>>)
    : {};

  // Deduplicate and validate stable IDs
  const seen = new Set<string>();
  const validResources: Array<Record<string, unknown>> = [];
  let missingIcons = 0;

  for (const r of resources) {
    const id = String(r.id || "").trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    if (!r.iconUrl) missingIcons++;
    validResources.push(r);
  }

  const byCategory: Record<string, number> = {};
  for (const r of validResources) {
    const cat = String(r.category || "unknown");
    byCategory[cat] = (byCategory[cat] || 0) + 1;
  }

  console.log(
    `[Resource Importer] Validated ${validResources.length} unique resources (${missingIcons} without iconUrl), ${Object.keys(charMats).length} character maps, ${Object.keys(weaponMats).length} weapon maps.`
  );
  console.log("[Resource Importer] Category breakdown:", byCategory);

  if (isDryRun) {
    console.log("[Resource Importer] Dry-run sample resource:", JSON.stringify(validResources[0], null, 2));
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
    const [resSnap, charSnap, weaponSnap] = await Promise.all([
      db.collection("resources").get(),
      db.collection("character_materials").get(),
      db.collection("weapon_materials").get(),
    ]);
    console.log(
      `[Resource Importer] Verified Firestore: ${resSnap.size} resources, ${charSnap.size} character_materials, ${weaponSnap.size} weapon_materials.`
    );
    return;
  }

  const now = new Date().toISOString();
  let batch = db.batch();
  let ops = 0;

  async function flushIfNeeded() {
    if (ops >= 400) {
      await batch.commit();
      batch = db.batch();
      ops = 0;
    }
  }

  for (const rec of validResources) {
    batch.set(
      db.collection("resources").doc(String(rec.id)),
      { ...rec, updatedAt: now },
      { merge: true }
    );
    ops++;
    await flushIfNeeded();
  }

  for (const [charId, map] of Object.entries(charMats)) {
    batch.set(
      db.collection("character_materials").doc(charId),
      { ...map, updatedAt: now },
      { merge: true }
    );
    ops++;
    await flushIfNeeded();
  }

  for (const [weaponId, map] of Object.entries(weaponMats)) {
    batch.set(
      db.collection("weapon_materials").doc(weaponId),
      { ...map, updatedAt: now },
      { merge: true }
    );
    ops++;
    await flushIfNeeded();
  }

  if (ops > 0) {
    await batch.commit();
  }

  console.log(
    `[Resource Importer] Successfully imported ${validResources.length} resources, ${Object.keys(charMats).length} character material maps, and ${Object.keys(weaponMats).length} weapon material maps.`
  );
}

main().catch((err) => {
  console.error("[Resource Importer] Fatal error:", err);
  process.exit(1);
});
