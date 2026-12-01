#!/usr/bin/env python3
"""
End-to-end GIAssetLib + AnimeStudio.CLI -> .glb Weapon Extractor for CharacterGetter (Zero Blender needed).

Supports both:
  - Escartem/AnimeStudio (`--studio-cli path/to/AnimeStudio.CLI.exe`) — Recommended for latest Genshin patches
  - Escartem/GIAssetLib bundled `studio/AssetStudio.CLI.exe` (default fallback)

Usage examples:
  1) Search for a weapon's internal Equip_* asset prefix in a GIAssetLib .index file:
       python scripts/extract_from_gial.py --gial-dir <GIAssetLib> --index hk4e55.index --search narukami

  2) Extract a single weapon into public/models/weapons/<slug>.glb:
       python scripts/extract_from_gial.py --gial-dir <GIAssetLib> --index hk4e55.index \
         --studio-cli <AnimeStudio.CLI.exe> --asset Equip_Sword_Narukami --slug mistsplitter-reforged --name "Mistsplitter Reforged"

  3) Batch-extract multiple weapons from a JSON list [{ "asset": "...", "slug": "...", "name": "..." }]:
       python scripts/extract_from_gial.py --gial-dir <GIAssetLib> --index hk4e55.index \
         --studio-cli <AnimeStudio.CLI.exe> --batch weapons-batch.json --cache-dir ./blk-cache
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import urllib.request
from pathlib import Path
from typing import Dict, List, Set

from pack_weapon_glb import build_glb


def download_block(version_hash: str, folder: str, block: str, dest_path: Path) -> Path:
    dest_path.parent.mkdir(parents=True, exist_ok=True)
    if dest_path.exists() and dest_path.stat().st_size > 0:
        print(f"Using cached block: {dest_path.name}")
        return dest_path
    url = (
        f"https://autopatchhk.yuanshen.com/client_app/download/pc_zip/"
        f"{version_hash}/ScatteredFiles/GenshinImpact_Data/StreamingAssets/AssetBundles/blocks/{folder}/{block}.blk"
    )
    print(f"Downloading block {folder}/{block}.blk ...")
    urllib.request.urlretrieve(url, dest_path)
    return dest_path


def resolve_studio_cli(gial_dir: Path, override: str | None) -> Path:
    if override:
        p = Path(override).resolve()
        if not p.exists():
            raise FileNotFoundError(f"Specified --studio-cli binary not found: {p}")
        return p
    bundled = gial_dir / "studio" / "AssetStudio.CLI.exe"
    if not bundled.exists():
        raise FileNotFoundError(
            f"No CLI binary found at {bundled}. Pass --studio-cli path/to/AnimeStudio.CLI.exe."
        )
    return bundled


def extract_and_pack_items(
    idx,
    version_hash: str,
    studio_cli: Path,
    items: List[Dict[str, str]],
    cache_dir: str | None,
    use_base_texture: bool,
    cached_only: bool = False,
) -> None:
    env = os.environ.copy()
    env.setdefault("DOTNET_ROLL_FORWARD", "Major")

    # Map each required block -> list of asset prefixes we want to extract from it
    block_to_folder: Dict[str, str] = {}
    block_to_prefixes: Dict[str, Set[str]] = {}
    item_entries: List[Dict[str, str]] = []

    for item in items:
        asset_prefix = item["asset"]
        prefix_lower = asset_prefix.lower()
        matched = [
            (k, v)
            for k, v in idx.assets.items()
            if k.lower().startswith(prefix_lower)
            and v["type"] in ("Mesh", "Texture2D")
            and "lod" not in k.lower()
            and "eff" not in k.lower()
        ]
        if not matched:
            print(f"SKIP: No Mesh/Texture2D assets found for '{asset_prefix}'")
            continue
        for _, v in matched:
            src = v["source"]
            blk = src["block"]
            block_to_folder[blk] = src["folder"]
            block_to_prefixes.setdefault(blk, set()).add(asset_prefix)
        item_entries.append(item)

    if not item_entries:
        raise RuntimeError("No matching weapon assets found to extract.")

    with tempfile.TemporaryDirectory(prefix="cg_animestudio_") as tmp_str:
        tmp_dir = Path(tmp_str)
        blk_dir = Path(cache_dir).resolve() if cache_dir else (tmp_dir / "blocks")
        raw_out = tmp_dir / "extracted"
        raw_out.mkdir(parents=True, exist_ok=True)

        # Single pass per block using combined regex filter -> fast batch extraction!
        for blk_id, prefixes in block_to_prefixes.items():
            folder = block_to_folder[blk_id]
            target_blk = blk_dir / f"{blk_id}.blk"
            if cached_only and not target_blk.exists():
                continue
            blk_path = download_block(version_hash, folder, blk_id, target_blk)
            regex_filter = "|".join(sorted(prefixes))
            print(f"Extracting {len(prefixes)} weapon(s) from {blk_id}.blk via {studio_cli.name}...")
            cmd = [
                str(studio_cli),
                str(blk_path),
                str(raw_out),
                "--game", "GI",
                "--types", "Mesh", "Texture2D",
                "--names", regex_filter,
                "--group_assets", "None",
                "--silent",
            ]
            subprocess.run(cmd, env=env, check=True)

        all_objs = sorted(raw_out.rglob("*.obj"))
        all_pngs = sorted(raw_out.rglob("*.png"))

        for item in item_entries:
            prefix_lower = item["asset"].lower()
            slug = item["slug"]
            name = item.get("name") or slug

            objs = [
                p for p in all_objs
                if p.stem.lower().startswith(prefix_lower)
                and "lod" not in p.stem.lower()
                and "eff" not in p.stem.lower()
            ]
            if not objs:
                objs = [p for p in all_objs if p.stem.lower().startswith(prefix_lower)]
            if not objs:
                print(f"WARN: No .obj mesh extracted for '{item['asset']}', skipping.")
                continue

            primary_obj = next((p for p in objs if p.stem.lower().endswith("_model")), objs[0])

            pngs = [p for p in all_pngs if p.stem.lower().startswith(prefix_lower)]
            diff_02 = next((p for p in pngs if "_02_" in p.stem.lower() and "diffuse" in p.stem.lower()), None)
            diff_01 = next((p for p in pngs if "_01_" in p.stem.lower() and "diffuse" in p.stem.lower()), None)
            diff_any = next((p for p in pngs if "diffuse" in p.stem.lower()), None)
            diffuse = (diff_01 if use_base_texture else diff_02) or diff_01 or diff_any

            lm_02 = next((p for p in pngs if "_02_" in p.stem.lower() and "lightmap" in p.stem.lower()), None)
            lm_01 = next((p for p in pngs if "_01_" in p.stem.lower() and "lightmap" in p.stem.lower()), None)
            lm_any = next((p for p in pngs if "lightmap" in p.stem.lower()), None)
            lightmap = (lm_01 if use_base_texture else lm_02) or lm_01 or lm_any

            out_glb = Path("public/models/weapons") / f"{slug}.glb"
            build_glb(primary_obj, diffuse, lightmap, out_glb, name)

    subprocess.run(["node", "scripts/sync-weapon-models-manifest.mjs"], check=True)


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Extract Genshin weapon 3D models via GIAssetLib + AnimeStudio.CLI into .glb"
    )
    parser.add_argument("--gial-dir", required=True, help="Path to cloned Escartem/GIAssetLib directory")
    parser.add_argument("--index", required=True, help="Path to GIAssetLib .index file (e.g., hk4e55.index)")
    parser.add_argument(
        "--studio-cli",
        help="Path to Escartem/AnimeStudio.CLI.exe (defaults to GIAssetLib's bundled AssetStudio.CLI.exe)",
    )
    parser.add_argument("--search", help="Search weapon Equip_* assets in the index and print matches")
    parser.add_argument("--asset", help="Weapon asset prefix to extract (e.g., Equip_Sword_Narukami)")
    parser.add_argument("--slug", help="Output filename slug (e.g., mistsplitter-reforged)")
    parser.add_argument("--name", default="Weapon", help="Display name embedded inside the GLB")
    parser.add_argument("--batch", help="Path to JSON file listing multiple weapons to batch-extract")
    parser.add_argument("--base-texture", action="store_true", help="Use _01_ pre-ascension diffuse texture instead of _02_")
    parser.add_argument("--cache-dir", help="Optional persistent folder to cache downloaded .blk blocks")
    parser.add_argument("--cached-only", action="store_true", help="Only process blocks already present in --cache-dir")
    args = parser.parse_args()

    gial_dir = Path(args.gial_dir).resolve()
    index_path = Path(args.index).resolve()
    if not index_path.exists():
        candidate = gial_dir / args.index
        if candidate.exists():
            index_path = candidate
        else:
            raise FileNotFoundError(f"Index file not found: {args.index}")

    sys.path.insert(0, str(gial_dir))
    from indexHelper import IndexHelper  # type: ignore

    idx = IndexHelper(str(index_path))
    print(f"Loaded index: {idx.game} v{idx.version} ({len(idx.assets):,} assets)")

    if args.search:
        q = args.search.lower()
        matches = [
            (k, v)
            for k, v in idx.assets.items()
            if q in k.lower() and v["type"] in ("Mesh", "Texture2D")
        ]
        print(f"Found {len(matches)} Mesh/Texture2D matches for '{args.search}':")
        for k, v in sorted(matches)[:40]:
            mb = v["source"]["size"] / (1024 * 1024)
            print(f"  [{v['type']:9s}] {k:45s} block={v['source']['folder']}/{v['source']['block']} ({mb:.1f} MB)")
        return

    hashes = json.loads((gial_dir / "hashes.json").read_text(encoding="utf-8"))
    version_hash = hashes.get(idx.version)
    if not version_hash:
        raise RuntimeError(f"Version {idx.version} not found in {gial_dir / 'hashes.json'}")

    studio_cli = resolve_studio_cli(gial_dir, args.studio_cli)

    if args.batch:
        items = json.loads(Path(args.batch).read_text(encoding="utf-8"))
        extract_and_pack_items(idx, version_hash, studio_cli, items, args.cache_dir, args.base_texture, args.cached_only)
        return

    if not args.asset or not args.slug:
        parser.error("Provide --asset <Equip_...> and --slug <weapon-slug>, or --batch <file.json>, or --search <term>.")

    extract_and_pack_items(
        idx,
        version_hash,
        studio_cli,
        [{"asset": args.asset, "slug": args.slug, "name": args.name}],
        args.cache_dir,
        args.base_texture,
        args.cached_only,
    )


if __name__ == "__main__":
    main()
