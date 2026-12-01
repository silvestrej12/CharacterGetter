# 3D Weapon Model Pipeline (GIAssetLib → Three.js / React Three Fiber)

CharacterGetter includes an interactive **Three.js + React Three Fiber** 3D Weapon Viewer inside every weapon's details modal (toggle between **2D Art** and **3D Model**).

Because *Genshin Impact* 3D meshes and textures are copyrighted assets of COGNOSPHERE PTE. LTD. (HoYoverse), raw models are **not bundled** in this repository. Instead, you can extract models locally using **GIAssetLib** and preview or register them directly in CharacterGetter.

---

## 1. Automated Zero-Blender Pipeline (`GIAssetLib` + `AnimeStudio.CLI`)

CharacterGetter includes two zero-dependency Python scripts (`scripts/extract_from_gial.py` and `scripts/pack_weapon_glb.py`) that work directly with [Escartem/AnimeStudio](https://github.com/Escartem/AnimeStudio) (`AnimeStudio.CLI.exe`) and [Escartem/GIAssetLib](https://github.com/Escartem/GIAssetLib) — **no full Genshin installation and no Blender required**.

1. Install prerequisites: **.NET 9/10 SDK or Desktop Runtime** and **Python 3.10+**.
2. Clone `Escartem/AnimeStudio` and build the CLI (`dotnet build AnimeStudio.CLI/AnimeStudio.CLI.csproj -c Release -f net10.0-windows`), plus clone `Escartem/GIAssetLib` and grab an index (e.g., `hk4e55.index`) from [Escartem/GIAssetLibIndexes](https://github.com/Escartem/GIAssetLibIndexes).
3. Search for a weapon's internal `Equip_*` name in the index:
   ```bash
   python scripts/extract_from_gial.py --gial-dir ../GIAssetLib --index hk4e55.index --search narukami
   ```
4. Extract one weapon (or pass `--batch weapons.json` to extract many in one pass per block), split Genshin's Diffuse Alpha emissive glow & Lightmap PBR maps, pack into a self-contained `.glb`, and auto-register it in `public/models/weapons/manifest.json`:
   ```bash
   python scripts/extract_from_gial.py \
     --gial-dir ../GIAssetLib --index hk4e55.index \
     --studio-cli ../AnimeStudio/AnimeStudio.CLI/bin/Release/net10.0-windows/AnimeStudio.CLI.exe \
     --asset Equip_Sword_Narukami --slug mistsplitter-reforged --name "Mistsplitter Reforged"
   ```
5. Open that weapon in **Weapons** → switch to **3D Model** to orbit, zoom, inspect wireframe, and toggle lighting presets!

---

## 2. Downloading Ready-Made Genshin 3D Models Online (`.glb` / `.gltf` / `.fbx`)

CharacterGetter's 3D viewer supports **`.glb`, `.gltf`, and `.fbx`** directly (via drag-and-drop or **Load `.glb / .fbx`**):
- **Sketchfab** (`sketchfab.com`): Filter by **Downloadable** and search for weapon names (e.g., *"Mistsplitter Reforged"*, *"Wolf's Gravestone"*, *"Staff of Homa"*). Download in **glTF (`.glb`)** or **FBX** format — check each creator's CC license before use.
- **The Models Resource** (`models-resource.com`): Direct game rips under *Genshin Impact* in `.obj`/`.fbx` + textures (you can pack any `.obj` + `.png` via `scripts/pack_weapon_glb.py`).
- **DeviantArt / BowlRoll (MMD Packs)**: Community weapon ports (usually `.pmx`/`.fbx`); `.fbx` models with embedded textures can be dropped straight into the viewer.

---

## 2. Manual Packing (If You Already Extracted `.obj` + `.png` via GIAssetLib GUI)

If you extracted a weapon's `.obj` mesh and `_Tex_Diffuse.png` / `_Tex_Lightmap.png` manually using `python app.py` in GIAssetLib:

```bash
python scripts/pack_weapon_glb.py \
  --obj path/to/Equip_Pole_Homa_Model.obj \
  --diffuse path/to/Equip_Pole_Homa_02_Tex_Diffuse.png \
  --lightmap path/to/Equip_Pole_Homa_01_Tex_Lightmap.png \
  --out public/models/weapons/staff-of-homa.glb \
  --name "Staff of Homa"
npm run sync:weapon-models
```

*(You can also convert to `.glb` in Blender if you want custom cel-shading or animations.)*

---

## 3. View in CharacterGetter (Two Options)

### Option A — Instant Local Preview (Zero Setup)
1. Open any weapon in **Weapons** → click **3D Model**.
2. Drag and drop your exported `.glb` (or `.gltf`) file onto the 3D viewport—or click **Load Local `.glb`**—to inspect it immediately with orbit, zoom, auto-rotate, lighting presets, and wireframe mode.

### Option B — Register Permanently for Your Local Workspace
1. Copy your `.glb` file into `public/models/weapons/` named after the weapon slug (for example: `public/models/weapons/staff-of-homa.glb` or `public/models/weapons/mistsplitter-reforged.glb`).
2. Run:
   ```bash
   npm run sync:weapon-models
   ```
3. This updates `public/models/weapons/manifest.json` automatically. Re-open that weapon's modal and switch to **3D Model** to load it automatically.

> **Copyright Reminder:** Keep extracted HoYoverse `.glb`/`.gltf` files local and out of public Git repositories. All *Genshin Impact* assets remain the property of COGNOSPHERE PTE. LTD. (HoYoverse).
