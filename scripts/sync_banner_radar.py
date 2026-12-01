import json
import math
import os
import re
import urllib.request
from datetime import datetime, timezone

PAIMON_MOE_BANNERS_URL = (
    "https://raw.githubusercontent.com/MadeBaruna/paimon-moe/main/src/data/banners.js"
)
REDDIT_LEAKS_FEED_URL = (
    "https://www.reddit.com/r/Genshin_Impact_Leaks/search.json"
    "?q=flair%3AReliable+banner&restrict_sr=1&sort=new&t=month&limit=25"
)
CHARACTER_CATALOG_PATH = os.path.join(
    "src", "lib", "data", "generated", "genshin-db-characters.json"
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
ARCHONS = {"venti", "zhongli", "raiden-shogun", "nahida", "furina", "mavuika"}
DAYS_PER_PATCH = 42
VERSION_RE = re.compile(r"\b([6-9]\.\d)\b")


def http_get_text(url: str, timeout: int = 15) -> str:
    req = urllib.request.Request(
        url,
        headers={"User-Agent": "CharacterGetter-BannerRadar/1.1 (Zero-AI Automated Sync)"},
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        return resp.read().decode("utf-8")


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
        # Peak around 6–8 patches after debut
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


def load_character_catalog() -> dict[str, dict]:
    catalog: dict[str, dict] = {}
    if not os.path.exists(CHARACTER_CATALOG_PATH):
        return catalog
    try:
        with open(CHARACTER_CATALOG_PATH, "r", encoding="utf-8") as f:
            items = json.load(f)
        for c in items:
            cid = normalize_slug(c.get("id") or c.get("name") or "")
            if cid:
                catalog[cid] = c
    except Exception:
        pass
    return catalog


def fetch_reddit_reliable_mentions(
    catalog: dict[str, dict], current_version: str
) -> tuple[dict[str, list[dict]], str]:
    mentions: dict[str, list[dict]] = {}
    try:
        raw = http_get_text(REDDIT_LEAKS_FEED_URL, timeout=10)
        payload = json.loads(raw)
        posts = payload.get("data", {}).get("children", [])
    except Exception as exc:
        return mentions, f"skipped ({type(exc).__name__})"

    name_to_slug: list[tuple[str, str]] = []
    for slug, meta in catalog.items():
        if meta.get("rarity") != 5 or slug in STANDARD_FIVE_STARS:
            continue
        name = (meta.get("name") or "").strip()
        if len(name) >= 4:
            name_to_slug.append((name.lower(), slug))

    for child in posts:
        post = child.get("data", {})
        title = post.get("title") or ""
        title_lower = title.lower()
        ver_match = VERSION_RE.search(title)
        est_ver = ver_match.group(1) if ver_match else advance_version(current_version, 1)
        if est_ver <= current_version:
            continue

        permalink = post.get("permalink") or ""
        url = f"https://www.reddit.com{permalink}" if permalink else "https://www.reddit.com/r/Genshin_Impact_Leaks/"
        created_utc = post.get("created_utc")
        pub_iso = (
            datetime.fromtimestamp(created_utc, tz=timezone.utc).isoformat().replace("+00:00", "Z")
            if isinstance(created_utc, (int, float))
            else datetime.now(timezone.utc).isoformat().replace("+00:00", "Z")
        )

        for name_lower, slug in name_to_slug:
            if re.search(rf"\b{re.escape(name_lower)}\b", title_lower):
                mentions.setdefault(slug, []).append(
                    {
                        "title": title[:160],
                        "url": url,
                        "estimatedVersion": est_ver,
                        "publishedAt": pub_iso,
                    }
                )

    return mentions, f"ok ({len(posts)} posts scanned)"


def sync_banner_radar() -> None:
    now = datetime.now(timezone.utc)
    today_date = now.strftime("%Y-%m-%d")
    today_iso = f"{today_date}T00:00:00Z"
    catalog = load_character_catalog()

    raw_js = http_get_text(PAIMON_MOE_BANNERS_URL, timeout=20)
    data = json.loads(js_object_to_json(raw_js))

    char_banners = data.get("characters", [])
    chronicled_banners = data.get("chronicled", [])

    # 1. Identify currently active characters (excluded from Banner Radar)
    active_slugs: set[str] = set()
    current_version = "7.2"
    tz_pad_seconds = 18 * 3600

    for b in char_banners + chronicled_banners:
        start_dt = parse_dt(b.get("start", ""))
        end_dt = parse_dt(b.get("end", ""))
        if not start_dt or not end_dt:
            continue
        if (start_dt.timestamp() - tz_pad_seconds) <= now.timestamp() <= (end_dt.timestamp() + tz_pad_seconds):
            if b.get("version"):
                current_version = b["version"]
            for feat in b.get("featured", []):
                active_slugs.add(normalize_slug(feat))
            if b.get("shortName") and b in char_banners:
                active_slugs.add(normalize_slug(b["shortName"]))

    if not active_slugs and char_banners:
        current_version = char_banners[-1].get("version") or current_version

    next_version = advance_version(current_version, 1)
    next_next_version = advance_version(current_version, 2)

    # 2. Scan optional Reddit Reliable banner feed (zero AI, pure regex)
    reddit_mentions, reddit_status = fetch_reddit_reliable_mentions(catalog, current_version)

    # 3. Collect completed run history & future-scheduled banners from paimon.moe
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
                if not slug or slug in active_slugs or slug in scheduled_slugs:
                    continue
                scheduled_slugs.add(slug)
                meta = catalog.get(slug, {})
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

    # 4. Score candidates with balanced selection: top first-reruns/Archons + top overdue Chronicled veterans
    scored = []
    for slug, stats in run_history.items():
        if slug in active_slugs or slug in scheduled_slugs:
            continue
        days_since = max(0, int((now.timestamp() - stats["lastEndTs"]) // 86400))
        patches_since = round(days_since / DAYS_PER_PATCH, 1)
        if patches_since < 4 and slug not in reddit_mentions:
            continue

        urgency, tier = score_drought_candidate(
            slug, stats["runCount"], patches_since, slug in reddit_mentions
        )
        scored.append((urgency, days_since, patches_since, tier, slug, stats))

    scored.sort(key=lambda row: (row[0], row[1]), reverse=True)

    # Pick balanced top 8: up to 5 standard rerun/first-rerun/Archon candidates + up to 3 Chronicled Wish veterans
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
    selected.sort(key=lambda row: (row[0], row[1]), reverse=True)

    drought_items: list[dict] = []
    for idx, (urgency, days_since, patches_since, tier, slug, stats) in enumerate(selected):
        meta = catalog.get(slug, {})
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

    output = {
        "generatedAt": today_iso,
        "currentVersion": current_version,
        "activeCharacters": sorted(active_slugs),
        "sourcesChecked": [
            {"name": "paimon.moe banners.js", "status": f"ok ({len(char_banners)} character banners)"},
            {"name": "r/Genshin_Impact_Leaks (Reliable)", "status": reddit_status},
        ],
        "predictions": scheduled_items + drought_items,
    }

    # Skip writing if substantive content hasn't changed (prevents noisy daily timestamp-only commits)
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
        json.dump(output, f, indent=2)
    print(
        f"Updated {OUTPUT_PATH}: v{current_version} live, "
        f"{len(scheduled_items)} scheduled + {len(drought_items)} rerun candidates "
        f"(excluded {len(active_slugs)} active chars)"
    )


if __name__ == "__main__":
    sync_banner_radar()
