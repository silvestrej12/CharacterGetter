#!/usr/bin/env python3
"""
Zero-dependency Genshin Impact OBJ + PNG -> glTF 2.0 Binary (.glb) packer.

Designed for weapon meshes & textures extracted via GIAssetLib / AssetStudio.CLI:
  - Parses Unity-exported .obj meshes (positions, normals, UVs, triangles/polygons)
  - Decodes Genshin _Tex_Diffuse.png (RGBA) where Alpha is an EMISSIVE mask (not transparency!)
    and splits it into:
      1) Opaque RGB Base Color texture (colorType=2)
      2) Emissive texture (RGB * Alpha/255) so ascended runes/flames glow in Three.js
  - Optionally decodes Genshin _Tex_Lightmap.png into a glTF MetallicRoughness texture
    (G = Roughness, B = Metallic)
  - Automatically orients the weapon upright along +Y and centers its bounding box
  - Outputs a single self-contained .glb file ready for Three.js / React Three Fiber
"""

from __future__ import annotations

import argparse
import json
import math
import os
import struct
import zlib
from pathlib import Path
from typing import List, Optional, Tuple


# ---------------------------------------------------------------------------
# Minimal Pure-Python PNG Decoder & Encoder (RGB / RGBA, 8-bit)
# ---------------------------------------------------------------------------

def _paeth(a: int, b: int, c: int) -> int:
    p = a + b - c
    pa = abs(p - a)
    pb = abs(p - b)
    pc = abs(p - c)
    if pa <= pb and pa <= pc:
        return a
    if pb <= pc:
        return b
    return c


def read_png_rgba(path: Path) -> Tuple[int, int, bytearray]:
    """Reads an 8-bit RGB or RGBA PNG into (width, height, flat RGBA bytearray)."""
    data = path.read_bytes()
    if data[:8] != b"\x89PNG\r\n\x1a\n":
        raise ValueError(f"Not a valid PNG file: {path}")

    pos = 8
    width = height = bit_depth = color_type = 0
    idat_chunks: List[bytes] = []

    while pos < len(data):
        length = struct.unpack(">I", data[pos : pos + 4])[0]
        ctype = data[pos + 4 : pos + 8]
        cdata = data[pos + 8 : pos + 8 + length]
        pos += 12 + length
        if ctype == b"IHDR":
            width, height, bit_depth, color_type, comp, filt, interlace = struct.unpack(">IIBBBBB", cdata)
            if bit_depth != 8 or interlace != 0:
                raise ValueError(f"Unsupported PNG format (bit_depth={bit_depth}, interlace={interlace}): {path}")
        elif ctype == b"IDAT":
            idat_chunks.append(cdata)
        elif ctype == b"IEND":
            break

    bpp = {0: 1, 2: 3, 4: 2, 6: 4}.get(color_type)
    if bpp is None:
        raise ValueError(f"Unsupported PNG color_type={color_type}: {path}")

    raw = zlib.decompress(b"".join(idat_chunks))
    stride = width * bpp
    recon = bytearray(height * stride)

    in_idx = 0
    for y in range(height):
        ftype = raw[in_idx]
        in_idx += 1
        row_start = y * stride
        prev_start = (y - 1) * stride
        for x in range(stride):
            val = raw[in_idx]
            in_idx += 1
            a = recon[row_start + x - bpp] if x >= bpp else 0
            b = recon[prev_start + x] if y > 0 else 0
            c = recon[prev_start + x - bpp] if (y > 0 and x >= bpp) else 0
            if ftype == 0:
                out = val
            elif ftype == 1:
                out = (val + a) & 0xFF
            elif ftype == 2:
                out = (val + b) & 0xFF
            elif ftype == 3:
                out = (val + ((a + b) >> 1)) & 0xFF
            elif ftype == 4:
                out = (val + _paeth(a, b, c)) & 0xFF
            else:
                raise ValueError(f"Unknown PNG filter type {ftype}")
            recon[row_start + x] = out

    if color_type == 6:
        return width, height, recon

    rgba = bytearray(width * height * 4)
    for i in range(width * height):
        if color_type == 2:
            rgba[i * 4 : i * 4 + 3] = recon[i * 3 : i * 3 + 3]
            rgba[i * 4 + 3] = 255
        elif color_type == 0:
            v = recon[i]
            rgba[i * 4 : i * 4 + 4] = bytes((v, v, v, 255))
        elif color_type == 4:
            v = recon[i * 2]
            a = recon[i * 2 + 1]
            rgba[i * 4 : i * 4 + 4] = bytes((v, v, v, a))
    return width, height, rgba


def write_png_rgb(width: int, height: int, rgb: bytes) -> bytes:
    """Encodes a flat RGB bytearray into a compact PNG byte stream."""
    def chunk(ctype: bytes, payload: bytes) -> bytes:
        crc = zlib.crc32(ctype + payload) & 0xFFFFFFFF
        return struct.pack(">I", len(payload)) + ctype + payload + struct.pack(">I", crc)

    stride = width * 3
    scanlines = bytearray(height * (stride + 1))
    for y in range(height):
        dst = y * (stride + 1)
        src = y * stride
        scanlines[dst] = 0  # Filter None
        scanlines[dst + 1 : dst + 1 + stride] = rgb[src : src + stride]

    ihdr = struct.pack(">IIBBBBB", width, height, 8, 2, 0, 0, 0)
    idat = zlib.compress(bytes(scanlines), level=6)
    return b"\x89PNG\r\n\x1a\n" + chunk(b"IHDR", ihdr) + chunk(b"IDAT", idat) + chunk(b"IEND", b"")


def split_genshin_diffuse(path: Path) -> Tuple[bytes, Optional[bytes]]:
    """
    Splits a Genshin _Tex_Diffuse.png into:
      - opaque RGB PNG (baseColorTexture)
      - emissive RGB PNG (RGB * alpha/255) if any meaningful glow exists
    """
    w, h, rgba = read_png_rgba(path)
    n = w * h
    rgb = bytearray(n * 3)
    emissive = bytearray(n * 3)
    emissive_pixels = 0

    for i in range(n):
        r = rgba[i * 4]
        g = rgba[i * 4 + 1]
        b = rgba[i * 4 + 2]
        a = rgba[i * 4 + 3]
        rgb[i * 3] = r
        rgb[i * 3 + 1] = g
        rgb[i * 3 + 2] = b
        # In Genshin weapon diffuse textures, alpha > 12 marks glowing runes/edges
        if a > 12 and a < 250:
            emissive_pixels += 1
        if a > 12:
            emissive[i * 3] = (r * a) // 255
            emissive[i * 3 + 1] = (g * a) // 255
            emissive[i * 3 + 2] = (b * a) // 255

    base_png = write_png_rgb(w, h, bytes(rgb))
    # Only attach an emissive map if alpha isn't uniformly 255 (meaning it carries a real mask)
    non_opaque = sum(1 for i in range(n) if rgba[i * 4 + 3] < 245)
    has_mask = non_opaque > n * 0.05 and (emissive_pixels > 0 or non_opaque < n * 0.995)
    emissive_png = write_png_rgb(w, h, bytes(emissive)) if has_mask else None
    return base_png, emissive_png


def build_pbr_from_lightmap(path: Path) -> bytes:
    """
    Converts a Genshin _Tex_Lightmap.png into a glTF metallicRoughnessTexture:
      - R channel: unused (255)
      - G channel: Roughness (derived from lightmap B glossiness; clamped for metallic sheen)
      - B channel: Metallic  (derived from lightmap R specular/metal mask)
    """
    w, h, rgba = read_png_rgba(path)
    n = w * h
    mr = bytearray(n * 3)
    for i in range(n):
        lm_r = rgba[i * 4]      # specular / metallic
        lm_b = rgba[i * 4 + 2]  # gloss / smoothness
        metallic = min(255, int(lm_r * 0.85))
        roughness = max(45, min(230, 255 - int(lm_b * 0.8)))
        mr[i * 3] = 255
        mr[i * 3 + 1] = roughness
        mr[i * 3 + 2] = metallic
    return write_png_rgb(w, h, bytes(mr))


# ---------------------------------------------------------------------------
# OBJ Parser & Geometry Normalizer
# ---------------------------------------------------------------------------

def _safe_float(token: str) -> float:
    try:
        v = float(token)
        return v if math.isfinite(v) else 0.0
    except ValueError:
        return 0.0


def parse_obj(path: Path):
    positions: List[Tuple[float, float, float]] = []
    normals: List[Tuple[float, float, float]] = []
    uvs: List[Tuple[float, float]] = []

    out_pos: List[float] = []
    out_norm: List[float] = []
    out_uv: List[float] = []
    out_indices: List[int] = []
    vert_cache: dict[Tuple[int, int, int], int] = {}

    def resolve_idx(raw: str, count: int) -> int:
        if not raw:
            return -1
        val = int(raw)
        return val - 1 if val > 0 else count + val

    with path.open("r", encoding="utf-8", errors="ignore") as f:
        for line in f:
            line = line.strip()
            if not line or line.startswith("#"):
                continue
            parts = line.split()
            tag = parts[0]
            if tag == "v" and len(parts) >= 4:
                positions.append((_safe_float(parts[1]), _safe_float(parts[2]), _safe_float(parts[3])))
            elif tag == "vn" and len(parts) >= 4:
                normals.append((_safe_float(parts[1]), _safe_float(parts[2]), _safe_float(parts[3])))
            elif tag == "vt" and len(parts) >= 3:
                # glTF uses top-left UV origin; AssetStudio OBJ exports bottom-left
                uvs.append((_safe_float(parts[1]), 1.0 - _safe_float(parts[2])))
            elif tag == "f" and len(parts) >= 4:
                face_verts: List[int] = []
                for token in parts[1:]:
                    toks = token.split("/")
                    vi = resolve_idx(toks[0], len(positions))
                    ti = resolve_idx(toks[1], len(uvs)) if len(toks) > 1 else -1
                    ni = resolve_idx(toks[2], len(normals)) if len(toks) > 2 else -1
                    key = (vi, ti, ni)
                    idx = vert_cache.get(key)
                    if idx is None:
                        idx = len(vert_cache)
                        vert_cache[key] = idx
                        p = positions[vi]
                        n = normals[ni] if 0 <= ni < len(normals) else (0.0, 1.0, 0.0)
                        t = uvs[ti] if 0 <= ti < len(uvs) else (0.0, 0.0)
                        out_pos.extend(p)
                        out_norm.extend(n)
                        out_uv.extend(t)
                    face_verts.append(idx)
                # Fan triangulate polygons (supports tris & quads)
                for k in range(1, len(face_verts) - 1):
                    out_indices.extend((face_verts[0], face_verts[k], face_verts[k + 1]))

    if not out_indices:
        raise ValueError(f"No faces found in OBJ file: {path}")

    # Auto-orient longest dimension upright along +Y (Genshin weapons often lie on Z)
    vcount = len(out_pos) // 3
    xs = out_pos[0::3]
    ys = out_pos[1::3]
    zs = out_pos[2::3]
    span_x = max(xs) - min(xs)
    span_y = max(ys) - min(ys)
    span_z = max(zs) - min(zs)

    if span_z > span_y * 1.15 and span_z >= span_x:
        # Rotate +90 deg around X: (x, y, z) -> (x, z, -y)
        for i in range(vcount):
            b = i * 3
            x, y, z = out_pos[b], out_pos[b + 1], out_pos[b + 2]
            out_pos[b], out_pos[b + 1], out_pos[b + 2] = x, z, -y
            nx, ny, nz = out_norm[b], out_norm[b + 1], out_norm[b + 2]
            out_norm[b], out_norm[b + 1], out_norm[b + 2] = nx, nz, -ny
    elif span_x > span_y * 1.15 and span_x > span_z:
        # Rotate +90 deg around Z: (x, y, z) -> (-y, x, z)
        for i in range(vcount):
            b = i * 3
            x, y, z = out_pos[b], out_pos[b + 1], out_pos[b + 2]
            out_pos[b], out_pos[b + 1], out_pos[b + 2] = -y, x, z
            nx, ny, nz = out_norm[b], out_norm[b + 1], out_norm[b + 2]
            out_norm[b], out_norm[b + 1], out_norm[b + 2] = -ny, nx, nz

    # Re-normalize normals safely
    for i in range(vcount):
        b = i * 3
        nx, ny, nz = out_norm[b], out_norm[b + 1], out_norm[b + 2]
        mag = math.sqrt(nx * nx + ny * ny + nz * nz)
        if mag > 1e-6:
            out_norm[b], out_norm[b + 1], out_norm[b + 2] = nx / mag, ny / mag, nz / mag
        else:
            out_norm[b], out_norm[b + 1], out_norm[b + 2] = 0.0, 1.0, 0.0

    # Center bounding box at origin
    xs = out_pos[0::3]
    ys = out_pos[1::3]
    zs = out_pos[2::3]
    cx = (min(xs) + max(xs)) * 0.5
    cy = (min(ys) + max(ys)) * 0.5
    cz = (min(zs) + max(zs)) * 0.5
    for i in range(vcount):
        b = i * 3
        out_pos[b] -= cx
        out_pos[b + 1] -= cy
        out_pos[b + 2] -= cz

    return out_pos, out_norm, out_uv, out_indices


# ---------------------------------------------------------------------------
# glTF 2.0 Binary (.glb) Writer
# ---------------------------------------------------------------------------

def _pad4(buf: bytearray, pad_byte: bytes = b"\x00") -> None:
    rem = len(buf) % 4
    if rem:
        buf.extend(pad_byte * (4 - rem))


def build_glb(
    obj_path: Path,
    diffuse_path: Optional[Path],
    lightmap_path: Optional[Path],
    out_path: Path,
    name: str,
) -> None:
    positions, normals, uvs, indices = parse_obj(obj_path)
    vcount = len(positions) // 3
    icount = len(indices)

    pos_bytes = struct.pack(f"<{len(positions)}f", *positions)
    norm_bytes = struct.pack(f"<{len(normals)}f", *normals)
    uv_bytes = struct.pack(f"<{len(uvs)}f", *uvs)
    use_u32 = vcount > 65535
    idx_bytes = struct.pack(f"<{icount}{'I' if use_u32 else 'H'}", *indices)

    bin_buf = bytearray()
    buffer_views = []

    def add_view(raw: bytes, target: Optional[int] = None) -> int:
        _pad4(bin_buf)
        offset = len(bin_buf)
        bin_buf.extend(raw)
        view = {"buffer": 0, "byteOffset": offset, "byteLength": len(raw)}
        if target is not None:
            view["target"] = target
        buffer_views.append(view)
        return len(buffer_views) - 1

    pos_view = add_view(pos_bytes, 34962)
    norm_view = add_view(norm_bytes, 34962)
    uv_view = add_view(uv_bytes, 34962)
    idx_view = add_view(idx_bytes, 34963)

    min_p = [min(positions[0::3]), min(positions[1::3]), min(positions[2::3])]
    max_p = [max(positions[0::3]), max(positions[1::3]), max(positions[2::3])]

    accessors = [
        {"bufferView": pos_view, "componentType": 5126, "count": vcount, "type": "VEC3", "min": min_p, "max": max_p},
        {"bufferView": norm_view, "componentType": 5126, "count": vcount, "type": "VEC3"},
        {"bufferView": uv_view, "componentType": 5126, "count": vcount, "type": "VEC2"},
        {"bufferView": idx_view, "componentType": 5125 if use_u32 else 5123, "count": icount, "type": "SCALAR"},
    ]

    images = []
    textures = []
    samplers = [{"magFilter": 9729, "minFilter": 9987, "wrapS": 10497, "wrapT": 10497}]
    pbr: dict = {"metallicFactor": 0.45, "roughnessFactor": 0.42}
    material: dict = {"name": f"{name}_Mat", "pbrMetallicRoughness": pbr, "doubleSided": True}

    def add_png_texture(png_bytes: bytes) -> int:
        view_idx = add_view(png_bytes)
        img_idx = len(images)
        images.append({"bufferView": view_idx, "mimeType": "image/png"})
        tex_idx = len(textures)
        textures.append({"sampler": 0, "source": img_idx})
        return tex_idx

    if diffuse_path and diffuse_path.exists():
        base_png, emissive_png = split_genshin_diffuse(diffuse_path)
        pbr["baseColorTexture"] = {"index": add_png_texture(base_png)}
        if emissive_png:
            material["emissiveTexture"] = {"index": add_png_texture(emissive_png)}
            material["emissiveFactor"] = [0.85, 0.85, 0.85]

    if lightmap_path and lightmap_path.exists():
        mr_png = build_pbr_from_lightmap(lightmap_path)
        pbr["metallicRoughnessTexture"] = {"index": add_png_texture(mr_png)}
        pbr["metallicFactor"] = 1.0
        pbr["roughnessFactor"] = 1.0

    _pad4(bin_buf)

    gltf = {
        "asset": {"version": "2.0", "generator": "CharacterGetter GIAssetLib GLB Packer"},
        "scene": 0,
        "scenes": [{"nodes": [0]}],
        "nodes": [{"name": name, "mesh": 0}],
        "meshes": [
            {
                "name": name,
                "primitives": [
                    {
                        "attributes": {"POSITION": 0, "NORMAL": 1, "TEXCOORD_0": 2},
                        "indices": 3,
                        "material": 0,
                    }
                ],
            }
        ],
        "materials": [material],
        "accessors": accessors,
        "bufferViews": buffer_views,
        "buffers": [{"byteLength": len(bin_buf)}],
    }
    if images:
        gltf["images"] = images
        gltf["textures"] = textures
        gltf["samplers"] = samplers

    json_bytes = bytearray(json.dumps(gltf, separators=(",", ":")).encode("utf-8"))
    _pad4(json_bytes, b" ")

    total_len = 12 + 8 + len(json_bytes) + 8 + len(bin_buf)
    header = struct.pack("<III", 0x46546C67, 2, total_len)
    json_chunk = struct.pack("<II", len(json_bytes), 0x4E4F534A) + bytes(json_bytes)
    bin_chunk = struct.pack("<II", len(bin_buf), 0x004E4942) + bytes(bin_buf)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_bytes(header + json_chunk + bin_chunk)
    print(f"Packed {out_path} ({os.path.getsize(out_path):,} bytes | {vcount} verts, {icount // 3} tris)")


def main() -> None:
    parser = argparse.ArgumentParser(description="Pack GIAssetLib OBJ + PNG weapon textures into a glTF 2.0 .glb")
    parser.add_argument("--obj", required=True, help="Path to extracted weapon .obj mesh")
    parser.add_argument("--diffuse", help="Path to weapon _Tex_Diffuse.png (prefer _02_ for ascended look)")
    parser.add_argument("--lightmap", help="Optional path to weapon _Tex_Lightmap.png")
    parser.add_argument("--out", required=True, help="Output .glb path (e.g., public/models/weapons/staff-of-homa.glb)")
    parser.add_argument("--name", default="Weapon", help="Mesh/node name inside the GLB")
    args = parser.parse_args()

    build_glb(
        obj_path=Path(args.obj),
        diffuse_path=Path(args.diffuse) if args.diffuse else None,
        lightmap_path=Path(args.lightmap) if args.lightmap else None,
        out_path=Path(args.out),
        name=args.name,
    )


if __name__ == "__main__":
    main()
