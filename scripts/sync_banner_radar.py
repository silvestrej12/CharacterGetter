import json
import math
import os
import re
import sys
import urllib.parse
import urllib.request
from datetime import datetime, timezone

PAIMON_MOE_BANNERS_URLS = [
    "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/src/data/banners.js",
    "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/src/data/banners.ts",
]
PAIMON_MOE_IMAGE_BASE = (
    "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/static/images/banners/"
)
PAIMON_MOE_IMAGE_BACKUP_BASE = "https://paimon.moe/images/banners/"
REDDIT_LEAKS_FEED_URL = (
    "https://www.reddit.com/r/Genshin_Impact_Leaks/search.json"
    "?q=flair%3AReliable+banner&restrict_sr=1&sort=new&t=month&limit=25"
)
HOYOLAB_OFFICIAL_NEWS_URLS = [
    "https://bbs-api-os.hoyolab.com/community/post/wapi/getNewsList?gids=2&page_size=25&type=3",
    "https://bbs-api-os.hoyolab.com/community/post/wapi/getNewsList?gids=2&page_size=15&type=1",
]
HOYOLAB_OFFICIAL_UIDS = {"1015537"}  # Official Genshin Impact HoYoLAB account
HOYOLAB_ARTICLE_BASE = "https://www.hoyolab.com/article/"
YATTA_AVATAR_LIST_URL = "https://gi.yatta.moe/api/v2/en/avatar"
YATTA_MATERIAL_LIST_URL = "https://gi.yatta.moe/api/v2/en/material"
YATTA_ICON_BASE = "https://gi.yatta.moe/assets/UI/"
CHARACTER_CATALOG_PATH = os.path.join(
    "src", "lib", "data", "generated", "genshin-db-characters.json"
)
WEAPON_CATALOG_PATH = os.path.join(
    "src", "lib", "data", "generated", "genshin-db-weapons.json"
)
OUTPUT_PATH = os.path.join("public", "data", "banner-radar.json")

STANDARD_FIVE_STARS = {
    "diluc",
    "jean",
    "mona",
    "qiqi",
    "keqing",
    "tighnari",
    "dehya",
    "yumemizuki-mizuki",
    "mizuki",
}
STANDARD_FIVE_STAR_WEAPONS = {
    "amos-bow",
    "aquila-favonia",
    "lost-prayer-to-the-sacred-winds",
    "primordial-jade-winged-spear",
    "skyward-atlas",
    "skyward-blade",
    "skyward-harp",
    "skyward-pride",
    "skyward-spine",
    "wolfs-gravestone",
}
ARCHONS = {"venti", "zhongli", "raiden-shogun", "nahida", "furina", "mavuika"}
DAYS_PER_PATCH = 42
VERSION_RE = re.compile(r"\b(\d+\.\d+)\b")


def http_get_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "CharacterGetter-BannerRadar/2.0 (Zero-AI Automated Sync)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8")


def fetch_paimon_moe_source() -> tuple[str, str]:
    last_err: Exception | None = None
    for url in PAIMON_MOE_BANNERS_URLS:
        try:
            text = http_get_text(url, timeout=20)
            if text and "{" in text:
                return text, url
        except Exception as exc:
            last_err = exc
    raise RuntimeError(f"Failed to fetch paimon.moe banners source: {last_err}")


def normalize_slug(value: str) -> str:
    s = value.strip().lower().replace("'", "").replace("\u2019", "")
    s = re.sub(r"[_\s]+", "-", s)
    return re.sub(r"[^a-z0-9-]", "", s)


def format_slug_name(slug: str) -> str:
    lower_words = {"of", "the", "in", "to", "and", "for", "a", "an", "on", "at"}
    parts = [p for p in re.split(r"[_-]+", slug) if p]
    out = []
    for idx, word in enumerate(parts):
        lw = word.lower()
        out.append(lw if idx > 0 and lw in lower_words else lw.capitalize())
    return " ".join(out)


def version_tuple(ver: str) -> tuple[int, int]:
    parts = (ver or "").split(".")
    if len(parts) == 2 and parts[0].isdigit() and parts[1].isdigit():
        return (int(parts[0]), int(parts[1]))
    return (0, 0)


def advance_version(base: str, steps: int) -> str:
    parts = base.split(".")
    if len(parts) != 2 or not parts[0].isdigit() or not parts[1].isdigit():
        return base
    maj, mn = int(parts[0]), int(parts[1])
    for _ in range(steps):
        mn += 1
        if mn > 8:
            maj += 1
            mn = 0
    return f"{maj}.{mn}"


def score_drought_candidate(
    slug: str, run_count: int, patches_since: float, has_reddit_mention: bool
) -> tuple[int, str]:
    """
    Smooth, non-flatlining rerun likelihood scorer:
    - First rerun window (run_count == 1, 4–10 patches): 68–84%
    - Archon rotation (ARCHONS, >= 6 patches): 66–82%
    - Overdue veteran / Chronicled Wish: smooth logarithmic curve 48–77%
    """
    if run_count == 1 and 4 <= patches_since <= 10:
        dist_from_peak = abs(patches_since - 7.0)
        score = round(84 - dist_from_peak * 4.0)
        tier = "first-rerun"
    elif slug in ARCHONS and patches_since >= 6:
        score = min(82, round(66 + (patches_since - 6) * 2.4))
        tier = "archon-cycle"
    else:
        log_boost = math.log2(max(1.5, patches_since - 2.0)) * 7.8
        score = min(77, round(46 + log_boost))
        tier = "chronicled" if patches_since >= 13 else "overdue-rerun"

    if has_reddit_mention:
        score = min(88, score + 10)

    return max(35, min(88, score)), tier


def score_weapon_drought(run_count: int, patches_since: float) -> tuple[int, str]:
    """Deterministic tiered drought scorer for limited 5★ weapons."""
    if run_count == 1 and 4 <= patches_since <= 10:
        dist_from_peak = abs(patches_since - 7.0)
        score = round(82 - dist_from_peak * 4.0)
        return max(35, min(82, score)), "first-rerun"
    log_boost = math.log2(max(1.5, patches_since - 2.0)) * 7.8
    score = max(35, min(78, round(46 + log_boost)))
    return score, ("chronicled" if patches_since >= 13 else "overdue-rerun")


def js_object_to_json(source: str) -> str:
    start = source.find("{")
    end = source.rfind("}")
    if start == -1 or end == -1 or end <= start:
        raise ValueError("Invalid banners.js source")
    body = source[start : end + 1]
    out: list[str] = []
    i = 0
    n = len(body)

    while i < n:
        ch = body[i]
        if ch == "/" and i + 1 < n and body[i + 1] == "/":
            i += 2
            while i < n and body[i] != "\n":
                i += 1
            continue
        if ch == "/" and i + 1 < n and body[i + 1] == "*":
            i += 2
            while i + 1 < n and not (body[i] == "*" and body[i + 1] == "/"):
                i += 1
            i += 2
            continue
        if ch == '"':
            out.append('"')
            i += 1
            while i < n:
                c = body[i]
                if c == "\\" and i + 1 < n:
                    out.append(c + body[i + 1])
                    i += 2
                    continue
                out.append(c)
                i += 1
                if c == '"':
                    break
            continue
        if ch == "'":
            out.append('"')
            i += 1
            while i < n:
                c = body[i]
                if c == "\\" and i + 1 < n:
                    nxt = body[i + 1]
                    out.append("'" if nxt == "'" else "\\" + nxt)
                    i += 2
                    continue
                if c == "'":
                    out.append('"')
                    i += 1
                    break
                out.append('\\"' if c == '"' else c)
                i += 1
            continue
        if ch.isalpha() or ch in "_$":
            j = i
            while j < n and (body[j].isalnum() or body[j] in "_$"):
                j += 1
            word = body[i:j]
            k = j
            while k < n and body[k].isspace():
                k += 1
            if k < n and body[k] == ":":
                out.append(f'"{word}"')
            else:
                out.append(word)
            i = j
            continue
        out.append(ch)
        i += 1

    joined = "".join(out)
    return re.sub(r",\s*([}\]])", r"\1", joined)


def parse_dt(dt_str: str) -> datetime | None:
    if not dt_str:
        return None
    try:
        cleaned = dt_str.strip().replace(" ", "T")
        if not cleaned.endswith("Z") and "+" not in cleaned:
            cleaned += "+00:00"
        return datetime.fromisoformat(cleaned.replace("Z", "+00:00"))
    except Exception:
        return None


def load_catalog_by_slug(path: str) -> dict[str, dict]:
    catalog: dict[str, dict] = {}
    if not os.path.exists(path):
        return catalog
    try:
        with open(path, "r", encoding="utf-8") as f:
            items = json.load(f)
        for item in items:
            slug = normalize_slug(item.get("id") or item.get("name") or "")
            if slug:
                catalog[slug] = item
            name_slug = normalize_slug(item.get("name") or "")
            if name_slug and name_slug not in catalog:
                catalog[name_slug] = item
    except Exception:
        pass
    return catalog


def build_paimon_moe_image_urls(name: str, image: object) -> tuple[str | None, str | None]:
    if not name or image is None:
        return None, None
    encoded = urllib.parse.quote(f"{name} {image}.png")
    return f"{PAIMON_MOE_IMAGE_BASE}{encoded}", f"{PAIMON_MOE_IMAGE_BACKUP_BASE}{encoded}"


def serialize_banner_list(
    raw_entries: list[dict], uigf_type: int, name_lookup: dict[str, dict]
) -> list[dict]:
    """
    Normalizes paimon.moe banner entries into a deterministic, timestamp-only array.
    Never bakes a static `isActive` boolean so the client classifies live in server time.
    """
    records: list[dict] = []
    for idx, entry in enumerate(raw_entries or []):
        name = (entry.get("name") or "").strip()
        if not name:
            continue
        version = str(entry.get("version") or "Unknown")
        image_idx = entry.get("image")
        img_primary, img_backup = build_paimon_moe_image_urls(name, image_idx)

        def resolve_names(slugs: list[str] | None) -> list[str]:
            resolved = []
            for raw_slug in slugs or []:
                norm = normalize_slug(raw_slug)
                meta = name_lookup.get(norm)
                resolved.append(meta["name"] if meta and meta.get("name") else format_slug_name(raw_slug))
            return resolved

        rec: dict = {
            "id": f"pm-{uigf_type}-{version}-{image_idx if image_idx is not None else idx}-{idx}",
            "name": name,
            "version": version,
            "start": str(entry.get("start") or ""),
            "end": str(entry.get("end") or ""),
            "featured5Star": resolve_names(entry.get("featured")),
            "featured4Star": resolve_names(entry.get("featuredRare")),
        }
        if entry.get("shortName"):
            rec["shortName"] = str(entry["shortName"])
        if entry.get("timezoneDependent") is True:
            rec["timezoneDependent"] = True
        if entry.get("color"):
            rec["color"] = str(entry["color"])
        if img_primary:
            rec["bannerImage"] = img_primary
        if img_backup:
            rec["bannerImageBackup"] = img_backup
        records.append(rec)

    records.sort(key=lambda r: (r["start"], r["id"]), reverse=True)
    return records


def fetch_reddit_reliable_mentions(
    catalog: dict[str, dict], current_version: str, active_char_slugs: set[str] | None = None
) -> tuple[dict[str, list[dict]], list[dict], str]:
    mentions: dict[str, list[dict]] = {}
    leaked_new_chars: list[dict] = []
    seen_leaked_slugs: set[str] = set()
    active_slugs = active_char_slugs or set()
    try:
        raw = http_get_text(REDDIT_LEAKS_FEED_URL, timeout=10)
        payload = json.loads(raw)
        posts = payload.get("data", {}).get("children", [])
    except Exception as exc:
        return mentions, leaked_new_chars, f"skipped ({type(exc).__name__})"

    name_to_slug: list[tuple[str, str]] = []
    seen_slugs: set[str] = set()
    for slug, meta in catalog.items():
        if slug in seen_slugs or meta.get("rarity") != 5 or slug in STANDARD_FIVE_STARS:
            continue
        seen_slugs.add(slug)
        name = (meta.get("name") or "").strip()
        if len(name) >= 4:
            name_to_slug.append((name.lower(), slug))

    curr_ver_tuple = version_tuple(current_version)
    leak_new_char_re = re.compile(
        r"\b([A-Z][a-z]{2,20}(?:\s+[A-Z][a-z]{2,20})?)\b[^.\n]{0,40}?\b(Pyro|Hydro|Anemo|Electro|Dendro|Cryo|Geo)\b[^.\n]{0,25}?\b(Sword|Claymore|Polearm|Bow|Catalyst)\b"
    )
    ignored_lead_words = {
        "Banner", "Banners", "Version", "Patch", "Phase", "Upcoming", "New", "Leaked",
        "Leak", "Reliable", "Questionable", "Speculation", "Genshin", "Impact", "Event",
        "Wish", "Rerun", "Reruns", "Weapon", "Weapons", "Character", "Characters", "Beta",
    }

    for child in posts:
        post = child.get("data", {})
        title = post.get("title") or ""
        title_lower = title.lower()
        ver_match = VERSION_RE.search(title)
        est_ver = ver_match.group(1) if ver_match else advance_version(current_version, 1)
        if version_tuple(est_ver) <= curr_ver_tuple:
            continue

        permalink = post.get("permalink") or ""
        url = (
            f"https://www.reddit.com{permalink}"
            if permalink
            else "https://www.reddit.com/r/Genshin_Impact_Leaks/"
        )
        created_utc = post.get("created_utc")
        pub_iso = (
            datetime.fromtimestamp(created_utc, tz=timezone.utc)
            .isoformat()
            .replace("+00:00", "Z")
            if isinstance(created_utc, (int, float))
            else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        )

        matched_existing = False
        for name_lower, slug in name_to_slug:
            if re.search(rf"\b{re.escape(name_lower)}\b", title_lower):
                matched_existing = True
                mentions.setdefault(slug, []).append(
                    {
                        "title": title[:160],
                        "url": url,
                        "estimatedVersion": est_ver,
                        "publishedAt": pub_iso,
                    }
                )

        # Detect unreleased new characters mentioned with Element + Weapon Type in reliable leak posts
        if not matched_existing:
            for m in leak_new_char_re.finditer(title):
                raw_name = m.group(1).strip()
                if raw_name in ignored_lead_words or raw_name.split()[0] in ignored_lead_words:
                    continue
                slug = normalize_slug(raw_name)
                if (
                    not slug
                    or slug in catalog
                    or slug in STANDARD_FIVE_STARS
                    or slug in active_slugs
                    or slug in seen_leaked_slugs
                ):
                    continue
                seen_leaked_slugs.add(slug)
                element = m.group(2)
                weapon_type = m.group(3)
                rarity = 4 if re.search(r"\b4[\s-]*(?:star|\*|★)\b", title_lower) else 5
                region = extract_region_from_text(title, {})
                leaked_new_chars.append(
                    {
                        "id": f"leak-reddit-{slug}-{est_ver.replace('.', '-')}",
                        "characterId": slug,
                        "characterName": raw_name,
                        "title": f"Upcoming v{est_ver} Character (Leak)",
                        "rarity": rarity,
                        "element": element,
                        "weaponType": weapon_type,
                        "region": region,
                        "estimatedVersion": est_ver,
                        "estimatedPhase": 2 if "phase 2" in title_lower or "second half" in title_lower else 1,
                        "bannerType": "CHARACTER_EVENT",
                        "isRerun": False,
                        "isUpcoming": True,
                        "automationSource": "automated-feed",
                        "lastUpdated": pub_iso,
                        "probabilityOverride": 72,
                        "evidence": [
                            {
                                "id": f"ev-reddit-new-{slug}",
                                "sourceName": "r/Genshin_Impact_Leaks (Reliable)",
                                "platform": "Reddit",
                                "isOfficial": False,
                                "url": url,
                                "publishedAt": pub_iso,
                                "claimType": "Event Leak",
                                "credibilityScore": 0.78,
                            }
                        ],
                    }
                )

    return mentions, leaked_new_chars, f"ok ({len(posts)} posts scanned, {len(leaked_new_chars)} leaked debut(s))"


OFFICIAL_CHAR_BOOST_RE = re.compile(
    r'["\u201c]([^"\u201d]{2,48})["\u201d]\s+([A-Z][A-Za-z\-\'\u2019 ]{1,30}?)\s*\((Pyro|Hydro|Anemo|Electro|Dendro|Cryo|Geo)\)',
)
OFFICIAL_VERSION_RE = re.compile(r"\bVersion\s+(\d+\.\d+)\b", re.IGNORECASE)
OFFICIAL_WISH_TITLE_RE = re.compile(r'["\u201c]([^"\u201d]{3,60})["\u201d]\s+Event Wish', re.IGNORECASE)
WEAPON_TYPE_RE = re.compile(r"\b(Sword|Claymore|Polearm|Bow|Catalyst)\b", re.IGNORECASE)
KNOWN_UPCOMING_WEAPONS = {
    "anastasya": "Bow",
    "danica": "Claymore",
}
KNOWN_UPCOMING_REGIONS = {
    "anastasya": "Snezhnaya",
    "danica": "Snezhnaya",
}
REGION_KEYWORDS: list[tuple[str, str]] = [
    ("snezhnaya", "Snezhnaya"),
    ("nod-krai", "Snezhnaya"),
    ("fatui", "Snezhnaya"),
    ("tsaritsa", "Snezhnaya"),
    ("natlan", "Natlan"),
    ("fontaine", "Fontaine"),
    ("sumeru", "Sumeru"),
    ("inazuma", "Inazuma"),
    ("liyue", "Liyue"),
    ("mondstadt", "Mondstadt"),
]


def extract_weapon_type_from_text(text: str, slug: str, meta: dict) -> str:
    if meta.get("weaponType"):
        return str(meta["weaponType"])
    if slug in KNOWN_UPCOMING_WEAPONS:
        return KNOWN_UPCOMING_WEAPONS[slug]
    match = WEAPON_TYPE_RE.search(text or "")
    if match:
        return match.group(1).capitalize()
    return "Sword"


def extract_region_from_text(text: str, meta: dict, slug: str = "") -> str:
    if meta.get("region"):
        return str(meta["region"])
    if slug in KNOWN_UPCOMING_REGIONS:
        return KNOWN_UPCOMING_REGIONS[slug]
    low = (text or "").lower()
    for kw, region in REGION_KEYWORDS:
        if kw in low:
            return region
    return "Other"


def extract_hoyolab_portrait(entry: dict) -> str | None:
    for key in ("image_list", "cover_list"):
        items = entry.get(key)
        if isinstance(items, list):
            for img in items:
                url = img.get("url") if isinstance(img, dict) else (img if isinstance(img, str) else None)
                if isinstance(url, str) and url.startswith("https://"):
                    return url
    post = entry.get("post") or {}
    cover = post.get("cover")
    if isinstance(cover, str) and cover.startswith("https://"):
        return cover
    return None


def fetch_hoyolab_official_announcements(
    char_catalog: dict[str, dict],
    weapon_catalog: dict[str, dict],
    current_version: str,
    active_char_slugs: set[str],
    active_weapon_slugs: set[str],
) -> tuple[list[dict], list[dict], str]:
    """
    Fetches official Genshin Impact announcements from HoYoLAB's public news API (UID 1015537).
    Automatically detects upcoming official Event Wish / Character Introduction / Character Teaser /
    Skill Showcase / Epitome Invocation notices and marks those characters & weapons as
    100% Officially Confirmed (`isOfficial: true`) with enriched character metadata.
    """
    official_chars: list[dict] = []
    official_weapons: list[dict] = []
    seen_char_slugs: set[str] = set()
    seen_weapon_slugs: set[str] = set()
    posts_scanned = 0
    curr_ver_tuple = version_tuple(current_version)
    next_ver = advance_version(current_version, 1)

    weapon_names: list[tuple[str, str, dict]] = []
    seen_w: set[str] = set()
    for slug, meta in weapon_catalog.items():
        if slug in seen_w or meta.get("rarity") != 5 or slug in STANDARD_FIVE_STAR_WEAPONS:
            continue
        seen_w.add(slug)
        wname = (meta.get("name") or "").strip()
        if len(wname) >= 5:
            weapon_names.append((wname.lower(), slug, meta))

    try:
        all_items: list[dict] = []
        for url in HOYOLAB_OFFICIAL_NEWS_URLS:
            payload = json.loads(http_get_text(url, timeout=15))
            if payload.get("retcode") != 0:
                continue
            all_items.extend(payload.get("data", {}).get("list", []))
    except Exception as exc:
        return official_chars, official_weapons, f"skipped ({type(exc).__name__})"

    official_notice_keywords = (
        "event wish",
        "drop rate boost",
        "boosted drop rate",
        "character introduction",
        "character teaser",
        "character demo",
        "skill showcase",
        "collected miscellany",
    )

    for entry in all_items:
        post = entry.get("post") or {}
        if str(post.get("uid") or "") not in HOYOLAB_OFFICIAL_UIDS:
            continue
        posts_scanned += 1
        post_id = str(post.get("post_id") or "").strip()
        subject = (post.get("subject") or "").strip()
        content = (post.get("content") or "").strip()
        combined = f"{subject}\n{content}"
        low = combined.lower()

        if not any(kw in low for kw in official_notice_keywords):
            continue

        created_ts = post.get("created_at")
        # Ignore historical announcements older than 45 days (prevents old Update Details like "Luna VIII" matching next_ver)
        if isinstance(created_ts, (int, float)) and (datetime.now(timezone.utc).timestamp() - created_ts) > 45 * 86400:
            continue

        ver_match = OFFICIAL_VERSION_RE.search(combined)
        if not ver_match and "update details" in subject.lower():
            continue
        est_ver = ver_match.group(1) if ver_match else next_ver
        if version_tuple(est_ver) <= curr_ver_tuple:
            continue

        pub_iso = (
            datetime.fromtimestamp(created_ts, tz=timezone.utc).isoformat().replace("+00:00", "Z")
            if isinstance(created_ts, (int, float))
            else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        )
        article_url = f"{HOYOLAB_ARTICLE_BASE}{post_id}" if post_id else "https://www.hoyolab.com/accountCenter/postList?id=1015537"
        wish_title_match = OFFICIAL_WISH_TITLE_RE.search(combined)
        wish_title = wish_title_match.group(1) if wish_title_match else subject
        portrait_url = extract_hoyolab_portrait(entry)

        # 1. Detect official Character Event Wish / Drip Marketing / Skill Showcase announcements
        for match in OFFICIAL_CHAR_BOOST_RE.finditer(combined):
            char_title = match.group(1).strip()
            raw_name = match.group(2).strip()
            element = match.group(3).strip()
            slug = normalize_slug(raw_name)
            if not slug or slug in STANDARD_FIVE_STARS or slug in active_char_slugs or slug in seen_char_slugs:
                continue
            seen_char_slugs.add(slug)
            meta = char_catalog.get(slug, {})
            rarity = meta.get("rarity") or (4 if re.search(rf"4-star[^.\n]{{0,40}}{re.escape(raw_name)}", combined, re.IGNORECASE) else 5)
            weapon_type = extract_weapon_type_from_text(combined, slug, meta)
            region = extract_region_from_text(combined, meta, slug)
            item_payload: dict = {
                "id": f"official-hoyolab-{slug}-{est_ver.replace('.', '-')}",
                "characterId": meta.get("id") or slug,
                "characterName": meta.get("name") or raw_name,
                "title": meta.get("title") or char_title,
                "rarity": rarity,
                "element": meta.get("element") or element,
                "weaponType": weapon_type,
                "region": region,
                "estimatedVersion": est_ver,
                "estimatedPhase": 1,
                "bannerType": "CHARACTER_EVENT",
                "isRerun": slug in char_catalog,
                "isUpcoming": slug not in char_catalog,
                "automationSource": "hoyolab-official",
                "lastUpdated": pub_iso,
                "evidence": [
                    {
                        "id": f"ev-hoyolab-{post_id}-{slug}",
                        "sourceName": f"HoYoverse Official (HoYoLAB): {wish_title}",
                        "platform": "Official",
                        "isOfficial": True,
                        "url": article_url,
                        "publishedAt": pub_iso,
                        "claimType": "Official Teaser",
                        "credibilityScore": 1.0,
                    }
                ],
            }
            if portrait_url and not meta.get("portraitUrl"):
                item_payload["portraitUrl"] = portrait_url
            official_chars.append(item_payload)

        # 2. Detect official Weapon Event Wish ("Epitome Invocation") announcements
        if "epitome invocation" in low:
            for wname_low, wslug, wmeta in weapon_names:
                if wslug in active_weapon_slugs or wslug in seen_weapon_slugs:
                    continue
                if re.search(rf"\b{re.escape(wname_low)}\b", low):
                    seen_weapon_slugs.add(wslug)
                    official_weapons.append(
                        {
                            "id": f"official-hoyolab-weapon-{wslug}-{est_ver.replace('.', '-')}",
                            "weaponId": wmeta.get("id") or wslug,
                            "weaponName": wmeta.get("name") or format_slug_name(wslug),
                            "rarity": 5,
                            "weaponType": wmeta.get("weaponType", "Weapon"),
                            "secondaryStatType": wmeta.get("secondaryStatType"),
                            "estimatedVersion": est_ver,
                            "estimatedPhase": 1,
                            "bannerType": "WEAPON_EVENT",
                            "probabilityPercentage": 100,
                            "isOfficial": True,
                            "officialUrl": article_url,
                            "tier": "official",
                            "lastUpdated": pub_iso,
                            "droughtStats": {
                                "lastVersion": est_ver,
                                "lastEndDate": pub_iso[:10],
                                "daysSinceLastRun": 0,
                                "patchesSinceLastRun": 0,
                                "runCount": 1,
                            },
                        }
                    )

    total_found = len(official_chars) + len(official_weapons)
    return (
        official_chars,
        official_weapons,
        f"ok ({posts_scanned} posts scanned, {total_found} official banner notice(s))",
    )


def sync_banner_radar() -> None:
    now = datetime.now(timezone.utc)
    generated_at_iso = now.replace(microsecond=0).isoformat().replace("+00:00", "Z")
    today_iso = f"{now.strftime('%Y-%m-%d')}T00:00:00Z"

    char_catalog = load_catalog_by_slug(CHARACTER_CATALOG_PATH)
    weapon_catalog = load_catalog_by_slug(WEAPON_CATALOG_PATH)
    combined_catalog = {**weapon_catalog, **char_catalog}

    raw_js, source_url = fetch_paimon_moe_source()
    data = json.loads(js_object_to_json(raw_js))

    char_banners = data.get("characters", [])
    weapon_banners = data.get("weapons", [])
    chronicled_banners = data.get("chronicled", [])
    if not char_banners or not weapon_banners:
        raise ValueError(
            f"Parsed empty banner arrays (characters={len(char_banners)}, weapons={len(weapon_banners)})"
        )

    serialized_chars = serialize_banner_list(char_banners, 301, char_catalog)
    serialized_weapons = serialize_banner_list(weapon_banners, 302, weapon_catalog)
    serialized_chronicled = serialize_banner_list(chronicled_banners, 500, combined_catalog)

    # 1. Identify currently active characters & weapons (excluded from rerun radar)
    active_char_slugs: set[str] = set()
    active_weapon_slugs: set[str] = set()
    current_version = ""
    tz_pad_seconds = 18 * 3600

    for b in char_banners + chronicled_banners:
        start_dt = parse_dt(b.get("start", ""))
        end_dt = parse_dt(b.get("end", ""))
        if not start_dt or not end_dt:
            continue
        if (start_dt.timestamp() - tz_pad_seconds) <= now.timestamp() <= (end_dt.timestamp() + tz_pad_seconds):
            if b.get("version") and version_tuple(b["version"]) >= version_tuple(current_version):
                current_version = b["version"]
            for feat in b.get("featured", []):
                slug = normalize_slug(feat)
                if b in char_banners or slug in char_catalog:
                    active_char_slugs.add(slug)
                if slug in weapon_catalog:
                    active_weapon_slugs.add(slug)
            if b.get("shortName") and b in char_banners:
                active_char_slugs.add(normalize_slug(b["shortName"]))

    for b in weapon_banners:
        start_dt = parse_dt(b.get("start", ""))
        end_dt = parse_dt(b.get("end", ""))
        if not start_dt or not end_dt:
            continue
        if (start_dt.timestamp() - tz_pad_seconds) <= now.timestamp() <= (end_dt.timestamp() + tz_pad_seconds):
            if b.get("version") and version_tuple(b["version"]) >= version_tuple(current_version):
                current_version = b["version"]
            for feat in b.get("featured", []):
                active_weapon_slugs.add(normalize_slug(feat))

    if not current_version:
        all_versions = [b.get("version", "") for b in char_banners + weapon_banners if b.get("version")]
        current_version = max(all_versions, key=version_tuple) if all_versions else "1.0"

    next_version = advance_version(current_version, 1)
    next_next_version = advance_version(current_version, 2)

    # 2. Scan official HoYoLAB Genshin announcements (100% official markings) + optional Reddit Reliable leaks
    official_char_items, official_weapon_items, hoyolab_status = fetch_hoyolab_official_announcements(
        char_catalog, weapon_catalog, current_version, active_char_slugs, active_weapon_slugs
    )
    official_char_slugs = {normalize_slug(item["characterId"]) for item in official_char_items}
    official_weapon_slugs = {normalize_slug(item["weaponId"]) for item in official_weapon_items}
    reddit_mentions, leaked_new_chars, reddit_status = fetch_reddit_reliable_mentions(
        char_catalog, current_version, active_char_slugs
    )
    leaked_new_chars = [
        item for item in leaked_new_chars if normalize_slug(item["characterId"]) not in official_char_slugs
    ]

    # 3. Collect completed run history & future-scheduled Character banners
    scheduled_items: list[dict] = []
    scheduled_slugs: set[str] = set()
    run_history: dict[str, dict] = {}

    for b in char_banners:
        start_dt = parse_dt(b.get("start", ""))
        end_dt = parse_dt(b.get("end", ""))
        feats = b.get("featured", []) or ([b["shortName"]] if b.get("shortName") else [])

        if start_dt and start_dt.timestamp() > now.timestamp() + tz_pad_seconds:
            for feat in feats:
                slug = normalize_slug(feat)
                if not slug or slug in active_char_slugs or slug in scheduled_slugs:
                    continue
                scheduled_slugs.add(slug)
                meta = char_catalog.get(slug, {})
                scheduled_items.append(
                    {
                        "id": f"feed-sched-{slug}-{(b.get('version') or next_version).replace('.', '-')}",
                        "characterId": meta.get("id") or slug,
                        "characterName": meta.get("name") or format_slug_name(feat),
                        "rarity": meta.get("rarity", 5),
                        "element": meta.get("element", "Anemo"),
                        "weaponType": meta.get("weaponType", "Sword"),
                        "estimatedVersion": b.get("version") or next_version,
                        "estimatedPhase": 1,
                        "bannerType": "CHARACTER_EVENT",
                        "isRerun": slug in run_history,
                        "automationSource": "paimon-moe-scheduled",
                        "lastUpdated": today_iso,
                        "evidence": [
                            {
                                "id": f"ev-sched-{slug}",
                                "sourceName": "HoYoverse / paimon.moe Schedule",
                                "platform": "Official",
                                "isOfficial": True,
                                "url": "https://paimon.moe/wish/tally",
                                "publishedAt": today_iso,
                                "claimType": "Official Teaser",
                                "credibilityScore": 1.0,
                            }
                        ],
                    }
                )
            continue

        if not end_dt or end_dt.timestamp() > now.timestamp():
            continue

        for feat in feats:
            slug = normalize_slug(feat)
            if not slug or slug in STANDARD_FIVE_STARS:
                continue
            prev = run_history.get(slug)
            if not prev:
                run_history[slug] = {
                    "displayName": format_slug_name(feat),
                    "runCount": 1,
                    "lastEndTs": end_dt.timestamp(),
                    "lastEndDate": b.get("end", "")[:10],
                    "lastVersion": b.get("version") or "?",
                    "lastBannerTitle": b.get("name") or "",
                }
            else:
                prev["runCount"] += 1
                if end_dt.timestamp() > prev["lastEndTs"]:
                    prev["lastEndTs"] = end_dt.timestamp()
                    prev["lastEndDate"] = b.get("end", "")[:10]
                    prev["lastVersion"] = b.get("version") or prev["lastVersion"]
                    prev["lastBannerTitle"] = b.get("name") or prev["lastBannerTitle"]

    for b in chronicled_banners:
        end_dt = parse_dt(b.get("end", ""))
        if not end_dt or end_dt.timestamp() > now.timestamp():
            continue
        for feat in b.get("featured", []):
            slug = normalize_slug(feat)
            if slug in run_history and end_dt.timestamp() > run_history[slug]["lastEndTs"]:
                run_history[slug]["runCount"] += 1
                run_history[slug]["lastEndTs"] = end_dt.timestamp()
                run_history[slug]["lastEndDate"] = b.get("end", "")[:10]
                run_history[slug]["lastVersion"] = b.get("version") or run_history[slug]["lastVersion"]
                run_history[slug]["lastBannerTitle"] = b.get("name") or run_history[slug]["lastBannerTitle"]

    # 4. Score Character rerun candidates
    scored = []
    for slug, stats in run_history.items():
        if slug in active_char_slugs or slug in scheduled_slugs or slug in official_char_slugs:
            continue
        days_since = max(0, int((now.timestamp() - stats["lastEndTs"]) // 86400))
        patches_since = round(days_since / DAYS_PER_PATCH, 1)
        if patches_since < 4 and slug not in reddit_mentions:
            continue

        urgency, tier = score_drought_candidate(
            slug, stats["runCount"], patches_since, slug in reddit_mentions
        )
        scored.append((urgency, days_since, patches_since, tier, slug, stats))

    scored.sort(key=lambda row: (row[0], row[1], row[4]), reverse=True)

    priority_reruns = [r for r in scored if r[3] != "chronicled"][:5]
    chronicled_due = [r for r in scored if r[3] == "chronicled"][:3]
    selected = priority_reruns + chronicled_due
    if len(selected) < 8:
        selected_slugs = {r[4] for r in selected}
        for r in scored:
            if r[4] not in selected_slugs:
                selected.append(r)
                selected_slugs.add(r[4])
            if len(selected) >= 8:
                break
    selected.sort(key=lambda row: (row[0], row[1], row[4]), reverse=True)

    drought_items: list[dict] = []
    for idx, (urgency, days_since, patches_since, tier, slug, stats) in enumerate(selected):
        meta = char_catalog.get(slug, {})
        mentions = reddit_mentions.get(slug, [])
        est_ver = mentions[0]["estimatedVersion"] if mentions else (next_version if idx < 4 else next_next_version)
        est_phase = 1 if idx % 2 == 0 else 2

        tier_label = (
            "First Rerun Window"
            if tier == "first-rerun"
            else "Archon Cycle"
            if tier == "archon-cycle"
            else "Chronicled Drought"
            if tier == "chronicled"
            else "Rerun Drought Model"
        )
        evidence = [
            {
                "id": f"ev-drought-{slug}",
                "sourceName": f"{tier_label} (v{stats['lastVersion']} · {round(patches_since)} patches ago)",
                "platform": "Community",
                "isOfficial": False,
                "url": "https://paimon.moe/wish/tally",
                "publishedAt": today_iso,
                "claimType": "Event Leak" if tier in ("first-rerun", "archon-cycle") else "Speculation",
                "credibilityScore": round(max(0.45, min(0.86, urgency / 100.0)), 2),
            }
        ]
        for m_idx, m in enumerate(mentions[:2]):
            evidence.append(
                {
                    "id": f"ev-reddit-{slug}-{m_idx}",
                    "sourceName": "r/Genshin_Impact_Leaks (Reliable)",
                    "platform": "Reddit",
                    "isOfficial": False,
                    "url": m["url"],
                    "publishedAt": m["publishedAt"],
                    "claimType": "Event Leak",
                    "credibilityScore": 0.78,
                }
            )

        drought_items.append(
            {
                "id": f"feed-drought-{slug}-{est_ver.replace('.', '-')}",
                "characterId": meta.get("id") or slug,
                "characterName": meta.get("name") or stats["displayName"],
                "rarity": meta.get("rarity", 5),
                "element": meta.get("element", "Anemo"),
                "weaponType": meta.get("weaponType", "Sword"),
                "estimatedVersion": est_ver,
                "estimatedPhase": est_phase,
                "bannerType": "CHRONICLED_WISH" if tier == "chronicled" else "CHARACTER_EVENT",
                "isRerun": True,
                "automationSource": "automated-feed" if mentions else "drought-engine",
                "lastUpdated": today_iso,
                "droughtStats": {
                    "lastVersion": stats["lastVersion"],
                    "lastEndDate": stats["lastEndDate"],
                    "daysSinceLastRun": days_since,
                    "patchesSinceLastRun": patches_since,
                    "runCount": stats["runCount"],
                },
                "probabilityOverride": urgency,
                "evidence": evidence,
            }
        )

    # 5. Collect completed Weapon Event run history (excluding standard 5★ weapons)
    weapon_history: dict[str, dict] = {}
    for b in weapon_banners:
        end_dt = parse_dt(b.get("end", ""))
        if not end_dt or end_dt.timestamp() > now.timestamp():
            continue
        for feat in b.get("featured", []):
            slug = normalize_slug(feat)
            if not slug or slug in STANDARD_FIVE_STAR_WEAPONS:
                continue
            prev = weapon_history.get(slug)
            if not prev:
                weapon_history[slug] = {
                    "displayName": format_slug_name(feat),
                    "runCount": 1,
                    "lastEndTs": end_dt.timestamp(),
                    "lastEndDate": b.get("end", "")[:10],
                    "lastVersion": b.get("version") or "?",
                }
            else:
                prev["runCount"] += 1
                if end_dt.timestamp() > prev["lastEndTs"]:
                    prev["lastEndTs"] = end_dt.timestamp()
                    prev["lastEndDate"] = b.get("end", "")[:10]
                    prev["lastVersion"] = b.get("version") or prev["lastVersion"]

    for b in chronicled_banners:
        end_dt = parse_dt(b.get("end", ""))
        if not end_dt or end_dt.timestamp() > now.timestamp():
            continue
        for feat in b.get("featured", []):
            slug = normalize_slug(feat)
            if slug in weapon_history and end_dt.timestamp() > weapon_history[slug]["lastEndTs"]:
                weapon_history[slug]["runCount"] += 1
                weapon_history[slug]["lastEndTs"] = end_dt.timestamp()
                weapon_history[slug]["lastEndDate"] = b.get("end", "")[:10]
                weapon_history[slug]["lastVersion"] = b.get("version") or weapon_history[slug]["lastVersion"]

    scored_weapons = []
    for slug, stats in weapon_history.items():
        if slug in active_weapon_slugs or slug in official_weapon_slugs:
            continue
        days_since = max(0, int((now.timestamp() - stats["lastEndTs"]) // 86400))
        patches_since = round(days_since / DAYS_PER_PATCH, 1)
        if patches_since < 4:
            continue
        score, tier = score_weapon_drought(stats["runCount"], patches_since)
        scored_weapons.append((score, days_since, patches_since, tier, slug, stats))

    scored_weapons.sort(key=lambda row: (row[0], row[1], row[4]), reverse=True)
    weapon_priority = [r for r in scored_weapons if r[3] != "chronicled"][:6]
    weapon_chronicled = [r for r in scored_weapons if r[3] == "chronicled"][:4]
    selected_weapons = sorted(
        weapon_priority + weapon_chronicled, key=lambda row: (row[0], row[1], row[4]), reverse=True
    )

    weapon_predictions: list[dict] = []
    for idx, (score, days_since, patches_since, tier, slug, stats) in enumerate(selected_weapons):
        meta = weapon_catalog.get(slug, {})
        est_ver = next_version if idx < 5 else next_next_version
        est_phase = 1 if idx % 2 == 0 else 2
        weapon_predictions.append(
            {
                "id": f"feed-weapon-{slug}-{est_ver.replace('.', '-')}",
                "weaponId": meta.get("id") or slug,
                "weaponName": meta.get("name") or stats["displayName"],
                "rarity": meta.get("rarity", 5),
                "weaponType": meta.get("weaponType", "Sword"),
                "secondaryStatType": meta.get("secondaryStatType"),
                "estimatedVersion": est_ver,
                "estimatedPhase": est_phase,
                "bannerType": "CHRONICLED_WISH" if tier == "chronicled" else "WEAPON_EVENT",
                "probabilityPercentage": score,
                "tier": tier,
                "lastUpdated": today_iso,
                "droughtStats": {
                    "lastVersion": stats["lastVersion"],
                    "lastEndDate": stats["lastEndDate"],
                    "daysSinceLastRun": days_since,
                    "patchesSinceLastRun": patches_since,
                    "runCount": stats["runCount"],
                },
            }
        )

    # 6. Build upcomingCharacters catalog entries for unreleased characters discovered via official / leak sources
    upcoming_characters: list[dict] = []
    seen_upcoming_ids: set[str] = set()
    for item in official_char_items + scheduled_items + leaked_new_chars:
        char_id = normalize_slug(item.get("characterId") or item.get("characterName") or "")
        if not char_id or char_id in seen_upcoming_ids or char_id in active_char_slugs:
            continue
        if char_id in char_catalog and item.get("isRerun", False):
            continue
        seen_upcoming_ids.add(char_id)
        ev_list = item.get("evidence") or []
        first_ev = ev_list[0] if ev_list else {}
        is_official = bool(first_ev.get("isOfficial"))
        upcoming_entry: dict = {
            "id": item.get("characterId") or char_id,
            "name": item.get("characterName") or format_slug_name(char_id),
            "title": item.get("title") or (f"Upcoming v{item.get('estimatedVersion')} Character"),
            "rarity": item.get("rarity", 5),
            "element": item.get("element", "Anemo"),
            "weaponType": item.get("weaponType", "Sword"),
            "region": item.get("region") or extract_region_from_text("", char_catalog.get(char_id, {}), char_id),
            "releaseVersion": item.get("estimatedVersion") or next_version,
            "estimatedVersion": item.get("estimatedVersion") or next_version,
            "estimatedPhase": item.get("estimatedPhase", 1),
            "isUpcoming": True,
            "upcomingSource": "official" if is_official else "leak",
            "probabilityPercentage": 100 if is_official else int(item.get("probabilityOverride") or 72),
            "radarSourceUrl": first_ev.get("url") or "https://genshin.hoyoverse.com/en/news",
            "lastUpdated": item.get("lastUpdated") or today_iso,
        }
        if item.get("portraitUrl"):
            upcoming_entry["portraitUrl"] = item["portraitUrl"]
        upcoming_characters.append(upcoming_entry)

    all_char_predictions = (
        official_char_items + scheduled_items + leaked_new_chars + drought_items
    )

    # 7. Sync leaked/upcoming character ascension & talent materials alongside banner leaks
    upcoming_char_materials, materials_status = fetch_upcoming_character_materials(
        upcoming_characters, all_char_predictions
    )

    output = {
        "generatedAt": generated_at_iso,
        "source": {
            "repo": "MadeBaruna/paimon-moe",
            "url": source_url,
        },
        "currentVersion": current_version,
        "activeCharacters": sorted(active_char_slugs),
        "activeWeapons": sorted(active_weapon_slugs),
        "sourcesChecked": [
            {
                "name": "HoYoLAB Official Announcements",
                "status": hoyolab_status,
            },
            {
                "name": "paimon.moe banners.js",
                "status": f"ok ({len(serialized_chars)} character, {len(serialized_weapons)} weapon, {len(serialized_chronicled)} chronicled)",
            },
            {"name": "r/Genshin_Impact_Leaks (Reliable)", "status": reddit_status},
            {"name": "Project Amber (gi.yatta.moe) Materials", "status": materials_status},
        ],
        "characterBanners": serialized_chars,
        "weaponBanners": serialized_weapons,
        "chronicledBanners": serialized_chronicled,
        "upcomingCharacters": upcoming_characters,
        "upcomingCharacterMaterials": upcoming_char_materials,
        "predictions": all_char_predictions,
        "weaponPredictions": official_weapon_items + weapon_predictions,
    }

    # Skip writing if substantive content hasn't changed (prevents noisy timestamp-only commits)
    if os.path.exists(OUTPUT_PATH):
        try:
            with open(OUTPUT_PATH, "r", encoding="utf-8") as prev_f:
                prev_data = json.load(prev_f)
            prev_cmp = {k: v for k, v in prev_data.items() if k != "generatedAt"}
            curr_cmp = {k: v for k, v in output.items() if k != "generatedAt"}
            if prev_cmp == curr_cmp:
                print(f"No substantive radar changes since {prev_data.get('generatedAt')} — skipping write.")
                return
        except Exception:
            pass

    os.makedirs(os.path.dirname(OUTPUT_PATH), exist_ok=True)
    with open(OUTPUT_PATH, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2, ensure_ascii=False)
        f.write("\n")
    print(
        f"Updated {OUTPUT_PATH}: v{current_version} live, "
        f"{len(serialized_chars)} char banners, {len(serialized_weapons)} weapon banners, "
        f"{len(official_char_items)} official + {len(scheduled_items)} scheduled + {len(drought_items)} drought char predictions, "
        f"{len(official_weapon_items) + len(weapon_predictions)} weapon predictions"
    )


def _yatta_fetch_json(url: str, timeout: int = 15) -> dict | None:
    try:
        req = urllib.request.Request(
            url,
            headers={
                "User-Agent": "CharacterGetter-BannerRadar/1.0 (+https://github.com/silvestrej12/CharacterGetter)"
            },
        )
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            if resp.status != 200:
                return None
            return json.loads(resp.read().decode("utf-8"))
    except Exception:
        return None


def _yatta_norm_slug(val: str) -> str:
    cleaned = re.sub(r"\([^)]*\)", "", val or "")
    return re.sub(r"[^a-z0-9]", "", cleaned.lower())


def _yatta_kebab(val: str) -> str:
    cleaned = (val or "").strip().lower().replace("’", "").replace("'", "")
    return re.sub(r"[^a-z0-9]+", "-", cleaned).strip("-")


def _yatta_map_category(mat_type: str, rank: int) -> str:
    t = (mat_type or "").lower()
    if "localspecialty" in t:
        return "local_specialty"
    if "talentmaterial" in t:
        return "talent_boss" if rank >= 5 else "talent_book"
    if "levelupmaterial" in t:
        return "talent_boss" if rank >= 5 else "boss_material"
    if "ascensionmaterial" in t or "jewel" in t:
        return "ascension_gem"
    if "crown" in t:
        return "crown"
    return "common_material"


def _yatta_color_for_rank(rank: int) -> str:
    if rank >= 5:
        return "amber"
    if rank == 4:
        return "purple"
    if rank == 3:
        return "blue"
    if rank == 2:
        return "emerald"
    return "slate"


def fetch_upcoming_character_materials(
    upcoming_characters: list[dict],
    predictions: list[dict],
) -> tuple[dict, str]:
    """
    Checks Project Amber (gi.yatta.moe) for ascension & talent materials of all
    upcoming/leaked characters during the same automated Banner Radar sync run.
    """
    targets: dict[str, str] = {}
    for u in upcoming_characters:
        cid = (u.get("id") or "").strip().lower()
        cname = u.get("name") or cid
        if cid:
            targets[cid] = cname
    for p in predictions:
        cid = (p.get("characterId") or "").strip().lower()
        cname = p.get("characterName") or cid
        if cid and cid not in targets:
            targets[cid] = cname

    if not targets:
        return {}, "skipped (no targets)"

    av_json = _yatta_fetch_json(YATTA_AVATAR_LIST_URL)
    mat_json = _yatta_fetch_json(YATTA_MATERIAL_LIST_URL)
    if not av_json or not mat_json:
        return {}, "unavailable (Project Amber unreachable)"

    avatars = list((av_json.get("data", {}).get("items") or {}).values())
    mat_index = mat_json.get("data", {}).get("items") or {}
    avatar_by_slug = {_yatta_norm_slug(a.get("name", "")): a for a in avatars if a.get("name")}

    results: dict = {}
    for cid, cname in targets.items():
        matched = avatar_by_slug.get(_yatta_norm_slug(cid)) or avatar_by_slug.get(
            _yatta_norm_slug(cname)
        )
        if not matched:
            continue
        detail_json = _yatta_fetch_json(f"{YATTA_AVATAR_LIST_URL}/{matched['id']}")
        detail = (detail_json or {}).get("data")
        if not detail:
            continue

        discovered_defs: dict[str, dict] = {}
        talent_book_ids: list[str] = []
        normal_boss_id: str | None = None
        weekly_boss_id: str | None = None
        local_specialty_id: str | None = None

        def resolve_entry(raw_item_id: str, count: int) -> dict:
            nonlocal normal_boss_id, weekly_boss_id, local_specialty_id
            mat = mat_index.get(str(raw_item_id)) or {}
            mname = mat.get("name") or f"Item #{raw_item_id}"
            rid = _yatta_kebab(mname)
            rank = int(mat.get("rank") or 3)
            cat = _yatta_map_category(mat.get("type", ""), rank)
            if cat == "talent_book" and rid not in talent_book_ids:
                talent_book_ids.append(rid)
            elif cat == "boss_material":
                normal_boss_id = rid
            elif cat == "talent_boss":
                weekly_boss_id = rid
            elif cat == "local_specialty":
                local_specialty_id = rid

            if rid not in discovered_defs:
                icon_name = mat.get("icon")
                discovered_defs[rid] = {
                    "id": rid,
                    "itemIdNum": mat.get("id") or int(raw_item_id),
                    "name": mname,
                    "category": cat,
                    "rarity": rank,
                    "description": f"Character progression material sourced from Project Amber ({detail.get('name', cname)}).",
                    "iconUrl": f"{YATTA_ICON_BASE}{icon_name}.png" if icon_name else None,
                    "icon": "BookOpen" if cat == "talent_book" else "Sparkles",
                    "color": _yatta_color_for_rank(rank),
                    "source": "Project Amber (gi.yatta.moe)",
                }
            return {"resourceId": rid, "name": mname, "count": count}

        ascension_costs: dict[str, list[dict]] = {}
        for p in detail.get("upgrade", {}).get("promote") or []:
            lvl = int(p.get("promoteLevel") or 0)
            if lvl < 1 or lvl > 6:
                continue
            entries: list[dict] = []
            coin = int(p.get("coinCost") or 0)
            if coin > 0:
                entries.append({"resourceId": "mora", "name": "Mora", "count": coin})
            for item_id, cnt in (p.get("costItems") or {}).items():
                if int(cnt) > 0:
                    entries.append(resolve_entry(str(item_id), int(cnt)))
            ascension_costs[f"ascend{lvl}"] = entries

        talent_costs: dict[str, list[dict]] = {}
        talents_dict = detail.get("talent") or {}
        first_talent = talents_dict.get("0") or (
            next(iter(talents_dict.values())) if talents_dict else {}
        )
        for lvl_key, p in (first_talent.get("promote") or {}).items():
            try:
                lvl = int(lvl_key)
            except Exception:
                continue
            if lvl < 2 or lvl > 10:
                continue
            entries = []
            coin = int(p.get("coinCost") or 0)
            if coin > 0:
                entries.append({"resourceId": "mora", "name": "Mora", "count": coin})
            for item_id, cnt in (p.get("costItems") or {}).items():
                if int(cnt) > 0:
                    entries.append(resolve_entry(str(item_id), int(cnt)))
            talent_costs[f"lvl{lvl}"] = entries

        is_beta = bool(detail.get("beta"))
        results[cid] = {
            "map": {
                "characterId": cid,
                "characterName": cname,
                "ascensionCosts": ascension_costs,
                "talentCosts": talent_costs,
                "talentBookIds": talent_book_ids,
                "normalBossMaterialId": normal_boss_id,
                "weeklyBossMaterialId": weekly_boss_id,
                "localSpecialtyId": local_specialty_id,
                "dataSource": "beta-datamine" if is_beta else "project-amber",
                "dataSourceLabel": (
                    "Project Amber Beta Datamine (gi.yatta.moe · Subject to Change)"
                    if is_beta
                    else "Project Amber Live DB (gi.yatta.moe)"
                ),
            },
            "resources": list(discovered_defs.values()),
        }

    return results, f"ok ({len(results)} character material maps synced)"


if __name__ == "__main__":
    try:
        sync_banner_radar()
    except Exception as exc:
        print(f"ERROR: Banner radar sync failed: {exc}", file=sys.stderr)
        sys.exit(1)
