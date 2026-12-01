import json
import os
import re
from collections import Counter
from datetime import datetime, timezone
from urllib.parse import urlparse

try:
    import requests
except ImportError:
    requests = None
    import urllib.request

API_URL = (
    "https://sg-hyp-api.hoyoverse.com/hyp/hyp-connect/api/getAllGameBasicInfo"
    "?launcher_id=VYTpXlbWo8&language=en-us"
)
OUTPUT_DIR = os.path.join("public", "assets", "backgrounds")
MANIFEST_PATH = os.path.join(OUTPUT_DIR, "manifest.json")
UIGF_ARCHIVE_URL = "https://github.com/UIGF-org/HoYoPlay-Launcher-Background"
DATE_PATTERN = re.compile(r"/(\d{4})/(\d{2})/(\d{2})/")


def http_get_bytes(url: str, timeout: int = 30) -> bytes:
    if requests is not None:
        response = requests.get(url, timeout=timeout)
        response.raise_for_status()
        return response.content

    req = urllib.request.Request(
        url,
        headers={"User-Agent": "CharacterGetter-BannerRadar/1.0"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read()


def extract_cdn_date(url: str) -> str:
    match = DATE_PATTERN.search(url or "")
    return f"{match.group(1)}-{match.group(2)}-{match.group(3)}" if match else ""


def extract_icon_hash_prefix(url: str) -> str:
    if not url:
        return ""
    filename = os.path.basename(urlparse(url).path)
    return filename.split("_")[0] if "_" in filename else filename


def select_wish_backgrounds(backgrounds: list[dict]) -> list[dict]:
    """
    HoYoPlay's `getAllGameBasicInfo` returns both the active phase Wish Banner
    (e.g. "New Limited-Time Wishes Available") and general patch-launch promo slides
    (Archon Quest, New Area, Cosmetics). The patch-launch slides typically share an
    earlier CDN publish date and a repeated icon hash prefix.

    Keep only the newest-dated Wish Banner slide(s) so non-wish event/quest promos
    are excluded from Banner Radar.
    """
    valid = [bg for bg in backgrounds if bg.get("background", {}).get("url")]
    if len(valid) <= 1:
        return valid

    dates = [extract_cdn_date(bg["background"]["url"]) for bg in valid]
    dated = [d for d in dates if d]
    latest_date = max(dated) if dated else ""

    # 1. Prefer slides matching the newest CDN publish date (active phase wish banner)
    if latest_date:
        newest = [bg for bg, d in zip(valid, dates) if d == latest_date]
        if newest and len(newest) < len(valid):
            return newest

    # 2. Fallback: exclude slides sharing a repeated patch-launch icon hash prefix
    icon_hashes = [extract_icon_hash_prefix(bg.get("icon", {}).get("url", "")) for bg in valid]
    counts = Counter(h for h in icon_hashes if h)
    unique_icon_slides = [
        bg for bg, h in zip(valid, icon_hashes) if not h or counts[h] == 1
    ]
    if unique_icon_slides:
        return unique_icon_slides

    # 3. Final fallback: primary lead slide
    return [valid[0]]


def download_asset(url: str) -> tuple[str, str]:
    filename = os.path.basename(urlparse(url).path)
    filepath = os.path.join(OUTPUT_DIR, filename)

    if os.path.exists(filepath):
        print(f"File exists: {filepath}")
    else:
        content = http_get_bytes(url, timeout=30)
        with open(filepath, "wb") as f:
            f.write(content)
        print(f"Downloaded: {filepath}")

    return filename, f"/assets/backgrounds/{filename}"


def fetch_backgrounds() -> None:
    os.makedirs(OUTPUT_DIR, exist_ok=True)
    raw = http_get_bytes(API_URL, timeout=15)
    data = json.loads(raw.decode("utf-8"))

    # Preserve previously cataloged wish-banner backgrounds so past wish phases remain browsable
    existing_by_filename: dict[str, dict] = {}
    if os.path.exists(MANIFEST_PATH):
        try:
            with open(MANIFEST_PATH, "r", encoding="utf-8") as mf:
                prev = json.load(mf)
            for item in prev.get("backgrounds", []):
                fname = item.get("filename")
                if fname and item.get("isWishBanner", True) and os.path.exists(os.path.join(OUTPUT_DIR, fname)):
                    existing_by_filename[fname] = item
        except Exception:
            pass

    now_iso = datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")
    current_items: list[dict] = []
    seen_filenames: set[str] = set()

    game_infos = data.get("data", {}).get("game_info_list", [])
    for game in game_infos:
        # Filter for Genshin Impact (hk4e_global)
        if game.get("game", {}).get("biz") != "hk4e_global":
            continue

        wish_bgs = select_wish_backgrounds(game.get("backgrounds", []))
        for bg in wish_bgs:
            img_url = bg.get("background", {}).get("url")
            if not img_url:
                continue

            filename, local_path = download_asset(img_url)
            seen_filenames.add(filename)

            icon_url = bg.get("icon", {}).get("url") or None
            icon_local_path = None
            if icon_url:
                try:
                    _, icon_local_path = download_asset(icon_url)
                except Exception as exc:
                    print(f"Skipped icon download ({icon_url}): {exc}")

            prev_entry = existing_by_filename.get(filename, {})
            current_items.append(
                {
                    "id": str(bg.get("id") or filename),
                    "biz": "hk4e_global",
                    "type": bg.get("type") or "BACKGROUND_TYPE_UNSPECIFIED",
                    "filename": filename,
                    "localPath": local_path,
                    "remoteUrl": img_url,
                    "iconLocalPath": icon_local_path or prev_entry.get("iconLocalPath"),
                    "iconRemoteUrl": icon_url,
                    "videoUrl": bg.get("video", {}).get("url") or None,
                    "themeUrl": bg.get("theme", {}).get("url") or None,
                    "isWishBanner": True,
                    "isCurrent": True,
                    "publishedDate": extract_cdn_date(img_url) or None,
                    "firstSeenAt": prev_entry.get("firstSeenAt", now_iso),
                    "lastSeenAt": now_iso,
                }
            )

    archived_items: list[dict] = []
    for fname, entry in existing_by_filename.items():
        if fname in seen_filenames:
            continue
        archived_items.append({**entry, "isCurrent": False})

    archived_items.sort(key=lambda x: x.get("lastSeenAt", ""), reverse=True)

    manifest = {
        "game": "hk4e_global",
        "source": "HoYoPlay Launcher API (Wish Banners)",
        "apiUrl": API_URL,
        "uigfArchiveUrl": UIGF_ARCHIVE_URL,
        "updatedAt": now_iso,
        "backgrounds": current_items + archived_items,
    }

    with open(MANIFEST_PATH, "w", encoding="utf-8") as mf:
        json.dump(manifest, mf, indent=2)
    print(f"Updated manifest: {MANIFEST_PATH} ({len(current_items)} current wish banner(s), {len(archived_items)} archived)")


if __name__ == "__main__":
    fetch_backgrounds()
