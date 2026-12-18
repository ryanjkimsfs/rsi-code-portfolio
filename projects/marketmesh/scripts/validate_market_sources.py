import json
import math
import re
import unicodedata
from datetime import date, datetime
from pathlib import Path
from urllib.parse import parse_qs, urlsplit

ROOT = Path(__file__).resolve().parents[1] / "assets" / "data"


def require(condition, message):
    if not condition:
        raise ValueError(message)


def safe_url(value):
    parsed = urlsplit(value)
    require(parsed.scheme == "https" and parsed.hostname and not parsed.username and not parsed.password, "Unsafe source URL: " + value)
    return parsed


def source_date(value):
    return datetime.fromisoformat(value.replace('Z', '+00:00')).date()


def valid_tag(value):
    if not isinstance(value, str) or not value or len(value) > 100:
        return False
    # Preserve source-confirmed Unicode hashtags, including TikTok flag emoji.
    return all(character == '_' or character == '\u200d'
               or unicodedata.category(character)[0] in 'LNM'
               or unicodedata.category(character) in {'So', 'Sk'}
               for character in unicodedata.normalize('NFKC', value))


def main():
    official = json.loads((ROOT / "markets.json").read_text())
    extras = json.loads((ROOT / "market-extras.json").read_text())
    archive = json.loads((ROOT / "market-archive.json").read_text())
    profiles = json.loads((ROOT / "seoul-market-profiles.json").read_text())
    social = json.loads((ROOT / "seoul-social-posts.json").read_text())
    packs = [json.loads((ROOT / (name + ".json")).read_text()) for name in ["seoul-media-en", "seoul-media-ko", "seoul-media-world", "media-expansion-national", "media-discovery-20261026", "market-visits-youtube-ko", "market-visits-youtube-en", "market-visits-social", "social-expansion-x", "social-expansion-tiktok", "social-expansion-asia", "media-ja-zh-20261028"]]
    vendor_packs = [json.loads((ROOT / (name + ".json")).read_text()) for name in ["vendor-research-seoul", "vendor-research-wonju", "vendor-research-national", "vendor-research-yeongdeungpo", "vendor-expansion-wonju", "vendor-expansion-seoul", "vendor-expansion-metro", "vendor-expansion-regions", "vendor-seoul-official-20261028"]]
    context = json.loads((ROOT / "market-context-expansion.json").read_text())
    require(len(official["markets"]) == official["sourceCount"], "Official snapshot count mismatch")
    markets = official["markets"] + extras["markets"]
    by_id = {market["id"]: market for market in markets}
    require(len(by_id) == len(markets), "Duplicate market IDs")
    positioned = 0
    for market in markets:
        latitude, longitude = market["lat"], market["lng"]
        if latitude is None or longitude is None:
            require(latitude is None and longitude is None, "Partial coordinate pair: " + market["id"])
        else:
            require(math.isfinite(latitude) and math.isfinite(longitude) and 33 <= latitude <= 39 and 124 <= longitude <= 132, "Invalid Korean market coordinates: " + market["id"])
            positioned += 1
    seen = set()
    explicit_ids = set()
    additions = [item for pack in packs for item in pack["posts"] + pack["links"]]
    content = extras["posts"] + archive["links"] + social["links"] + additions
    override_targets = {}
    for entry in [entry for pack in packs for entry in pack["overrides"]]:
        matches = [item for item in content if item["marketId"] == entry["marketId"] and ((entry.get("id") and entry["id"] == item.get("id")) or (entry.get("source", entry.get("url")) and entry.get("source", entry.get("url")) == item.get("source", item.get("url"))))]
        require(len(matches) == 1, "Language override must resolve exactly one source")
        identity = (matches[0]["marketId"], matches[0].get("source", matches[0].get("url")))
        applied = override_targets.setdefault(identity, {})
        for field in ["language", "languageBasis", "languageEvidence", "languageNeutral", "languageMode", "translations", "thumbnail", "thumbnailMetadata", "articleImageAudit", "featuredVisit"]:
            if field in entry:
                require(field not in applied or applied[field] == entry[field], "Conflicting source metadata overrides")
                applied[field] = entry[field]
                matches[0][field] = entry[field]
    for item in additions:
        require(item["marketId"] in by_id, "Research must match a canonical market")
        require(item.get("matchEvidence"), "Missing exact-market evidence")
        require(re.fullmatch(r"[a-z]{2,3}", item.get("language", "")), "Missing source language")
        for locale in ["ko", "en"]:
            translated = item.get("translations", {}).get(locale, {})
            require(translated.get("title") and translated.get("summary"), "New sources need Korean/English summaries")
    for item in content:
        if item.get("sourceAccess") == "search-index-only":
            require(item.get("coverageNote"), "Limited source access must be explained")
        elif item.get("sourceAccess"):
            require(item["sourceAccess"] in ["original-page-metadata", "official-oembed"] and item.get("matchEvidence"), "Unsupported source access evidence")
        if "languageBasis" in item:
            require(item["languageBasis"] in ["transcript", "creator-description", "on-screen", "subtitles", "caption-only", "unknown", "silent-walkthrough", "article-text", "post-text"], "Invalid language basis")
            if item["languageBasis"] in ["article-text", "post-text"]:
                require(item.get("platform") not in ["youtube", "instagram", "tiktok"] and item.get("mediaType") != "video", "Written language does not verify video language")
            require(item.get("languageEvidence"), "Missing language evidence")
            if item.get("languageNeutral"):
                require(item["languageBasis"] == "silent-walkthrough", "Neutral videos require explicit no-narration evidence")
    for item in content + archive["layouts"]:
        require(item["marketId"] in by_id, "Unknown canonical market: " + item["marketId"])
        require(item.get("title") and (item.get("author") or item.get("publisher")), "Missing attribution")
        checked = source_date(item["checkedAt"])
        if item.get("publishedAt"):
            require(source_date(item["publishedAt"]) <= checked, "Publication after verification: " + item["title"])
        require(not any(key in item for key in ["lat", "lng", "views", "likes", "coordinates"]), "Do not invent capture GPS or platform activity")
        url = item.get("url") or item["source"]
        parsed = safe_url(url)
        identity = (item["marketId"], item.get("image") or url)
        require(identity not in seen, "Duplicate market-source association: " + str(identity))
        seen.add(identity)
        for field in ["image", "thumbnail"]:
            if item.get(field):
                safe_url(item[field])
        if item.get("thumbnailMetadata"):
            image = item["thumbnailMetadata"]
            require(image.get("status") == "verified" and image.get("sourceURL") == url and image.get("url") == item.get("thumbnail"), "Article image must match its original article")
            require(image.get("credit") and image.get("evidence") and image.get("alt"), "Article image attribution and evidence required")
            source_date(image["checkedAt"])
        if item.get("platform") == "tiktok":
            require(parsed.hostname == "www.tiktok.com" and re.fullmatch(r"/@[^/]+/video/\d+", parsed.path), "Invalid TikTok post URL")
        if item.get("platform") in ["x", "twitter"]:
            require(parsed.hostname in ["x.com", "www.x.com", "twitter.com", "www.twitter.com"] and re.fullmatch(r"/[^/]+/status/\d+", parsed.path), "Invalid X post URL")
        if item.get("id"):
            require(item["id"] not in explicit_ids, "Duplicate source ID: " + item["id"])
            explicit_ids.add(item["id"])
            require(item.get("matchEvidence"), "New sources require exact-market match evidence")
        if item.get("platform") == "youtube":
            require(bool(re.fullmatch(r"[A-Za-z0-9_-]{11}", item["videoId"])), "Invalid video ID")
            require(parsed.hostname == "www.youtube.com" and parse_qs(parsed.query).get("v") == [item["videoId"]], "Video source mismatch")
        if item.get("platform") == "instagram":
            require(parsed.hostname == "www.instagram.com" and bool(re.fullmatch(r"/(?:p|reel)/[A-Za-z0-9_-]+/", parsed.path)), "Invalid Instagram permalink")
            require(item.get("kind") == "social-post", "Instagram embeds must be individual posts")
        if "shops" in item:
            require(isinstance(item["shops"], list) and all(isinstance(shop, str) and shop.strip() for shop in item["shops"]), "Invalid documented shop names")
        if "tags" in item:
            require(isinstance(item["tags"], list) and all(valid_tag(tag) for tag in item["tags"]), "Invalid documented hashtags")
    profile_ids = set()
    for plan in archive["layouts"]:
        require(plan["kind"] in ["stall-plan", "market-area-map", "area-map", "indoor-map-preview"], "Unknown plan coverage type")
        require(plan.get("scope"), "A plan must state its actual coverage")
        require(plan.get("display") in ["inline", "embedded", "external"], "Missing plan display policy")
        require(plan["display"] == "external" or plan.get("image"), "Inline plans need an original image URL")
        if plan.get("asOf"):
            require(date.fromisoformat(plan["asOf"]) <= date.fromisoformat(plan["checkedAt"]), "Plan date is after verification")
        if plan.get("interactiveUrl"):
            safe_url(plan["interactiveUrl"])
            require(plan.get("interactiveInstructions"), "Indoor map service needs navigation instructions")
        if by_id[plan["marketId"]]["province"] == "서울특별시":
            require(plan.get("matchEvidence"), "New Seoul layouts require exact-market evidence")
            require(plan.get("translations", {}).get("en", {}).get("scope"), "Translate new layout coverage accurately")
    for profile in profiles["profiles"] + context["profiles"]:
        market_id = profile["marketId"]
        require(market_id in by_id, "Profile must match a canonical market")
        require(market_id not in profile_ids, "Duplicate market profile")
        profile_ids.add(market_id)
        require(profile.get("summary") and isinstance(profile.get("history"), str) and profile.get("sources"), "Incomplete sourced profile")
        require(isinstance(profile.get("highlights"), list), "Profile highlights must be a list")
        if profile in context["profiles"]:
            date.fromisoformat(profile["checkedAt"])
            translated = profile.get("translations", {}).get("en", {})
            require(translated.get("name") and translated.get("summary") and isinstance(translated.get("history"), str), "New profiles need English summaries")
        for source in profile["sources"]:
            require(source.get("title"), "Missing profile attribution")
            safe_url(source["url"])
    vendor_ids = set()
    vendors = profiles["vendors"] + [vendor for pack in vendor_packs for vendor in pack["vendors"]]
    vendor_names = set()
    for pack in vendor_packs:
        date.fromisoformat(pack["checkedAt"])
        covered = {entry["marketId"] for entry in pack["markets"]}
        require(all(vendor["marketId"] in covered and vendor.get("evidence") for vendor in pack["vendors"]), "Shop research needs market coverage and identity evidence")
        for entry in pack["markets"]:
            require(entry["marketId"] in by_id and entry["status"] == "partial" and entry.get("note"), "Coverage must state the partial research scope")
            safe_url(entry["source"]["url"])
            date.fromisoformat(entry["checkedAt"])
    for vendor in vendors:
        require(vendor["marketId"] in by_id, "Vendor must match a canonical market")
        require(vendor["id"] not in vendor_ids, "Duplicate vendor ID")
        vendor_ids.add(vendor["id"])
        identity = (vendor["marketId"], re.sub(r"\s+", "", unicodedata.normalize("NFKC", vendor["name"])), vendor.get("address") or vendor.get("stall") or "")
        require(identity not in vendor_names, "Duplicate shop identity: " + vendor["name"])
        vendor_names.add(identity)
        require(vendor.get("name") and isinstance(vendor.get("products"), list), "Incomplete vendor information")
        require(vendor["category"] in ["produce", "seafood", "meat", "grocery", "food", "clothing", "home", "flowers", "services", "other"], "Invalid shop category")
        for field in ["products", "menu"]:
            require(all(isinstance(value, str) and value.strip() for value in vendor.get(field, [])), "Invalid shop goods/menu")
        translated = vendor.get("translations", {}).get("en", {})
        if translated:
            require(translated.get("name") and isinstance(translated.get("products"), list), "Provided shop translation needs a name and goods list")
            require(bool(translated["products"]) == bool(vendor["products"]), "Translation must preserve missing goods")
        for field in ["products", "menu"]:
            require(all(isinstance(value, str) and value.strip() for value in translated.get(field, [])), "Invalid translated shop goods/menu")
        require(vendor.get("address") is None or isinstance(vendor["address"], str), "Invalid shop address")
        require(vendor["source"].get("title"), "Missing shop attribution")
        if vendor.get("sourceYear"):
            require(re.fullmatch(r"\d{4}", str(vendor["sourceYear"])) and int(vendor["sourceYear"]) <= date.fromisoformat(vendor["checkedAt"]).year, "Invalid shop source year")
        if vendor.get("sourceAccess"):
            require(vendor["sourceAccess"] == "search-index-only", "Unknown shop source access state")
        safe_url(vendor["source"]["url"])
        date.fromisoformat(vendor["checkedAt"])
        require(vendor.get("lat") is None and vendor.get("lng") is None, "Shop coordinates need their own verified source before use")
        require(not any(key in vendor for key in ["views", "likes", "rating", "price", "isOpen"]), "Do not invent shop activity, prices or current opening")
    seoul = [market for market in markets if market["province"] == "서울특별시"]
    print(json.dumps({"shops": len(vendors), "marketsWithShops": len({vendor["marketId"] for vendor in vendors}), "marketsWithoutShopListings": len(markets) - len({vendor["marketId"] for vendor in vendors}), "shopsWithNamedGoods": sum(bool(vendor["products"]) for vendor in vendors), "shopsWithMenus": sum(bool(vendor.get("menu")) for vendor in vendors)}, indent=2))
    print(json.dumps({"markets": len(markets), "mapPins": positioned, "withoutCoordinates": len(markets) - positioned, "seoulMarkets": len(seoul), "seoulPins": sum(market["lat"] is not None for market in seoul), "sourcedProfiles": len(profile_ids), "verifiedVendors": len(vendor_ids), "instagramPosts": sum(item.get("platform") == "instagram" for item in content), "videos": sum(item.get("platform") == "youtube" for item in content), "links": sum(item.get("platform") != "youtube" for item in content), "newSources": len(additions), "sourceLanguages": sorted({item["language"] for item in content if item.get("language") not in [None, "und", "zxx"]}), "verifiedVideoLanguages": sorted({item["language"] for item in content if item.get("platform") in ["youtube", "instagram"] and item.get("languageBasis") in ["transcript", "creator-description", "on-screen", "subtitles"]}), "marketsWithContent": len({item["marketId"] for item in content}), "originalPlans": len(archive["layouts"])}, indent=2))


if __name__ == "__main__":
    main()
