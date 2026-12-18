#!/usr/bin/env python3
"""Rebuild the bounded Seoul official-shop supplement from preserved public rows.

Offline, standard library only. Reads existing packs; writes ONLY the three
derived Seoul files below with --write. --check performs a deterministic audit.
The source snapshot preserves worksheet/CSV row numbers and download evidence.
"""
import argparse
from collections import Counter, defaultdict
from datetime import datetime, timedelta
from difflib import SequenceMatcher
import gzip
import hashlib
import json
from pathlib import Path
import re
import sys

sys.dont_write_bytecode = True
from import_onnuri import normalized_name

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "assets/data"
STAMP = "2026-10-28"
PACK = "vendor-seoul-official-20261028"
SOURCE = "seoul-shop-source-20261028.json.gz"
AUDIT = "seoul-shop-audit-20261028.json"

# Explicit source market labels, resolved within Gwangjin, preserving the
# separate building/alley markets. These are reviewed aliases, never proximity.
# Third column is the separately downloaded 2026 Seoul registry label.
MARKETS = {
    "광성(건물형,중곡제일 내)시장": ("kr-68f60b6eeca59368", "광성시장"),
    "노룬산(골목형)": ("kr-78ddca9d05b249da", "노룬산골목시장"),
    "능동로(골목형)": ("kr-864e4ab1bef77e18", "자양한강전통시장"),
    "영동교(골목형)": ("kr-45fffc46533218cc", "영동교골목시장"),
    "자양(전통)시장": ("kr-d31ae99564c9363b", "자양전통시장"),
    "중곡제일(골목)시장": ("kr-0556d0fbb4eb9863", "중곡제일골목시장"),
    "화양제일시장": ("kr-fd428e5c4971e163", "화양제일골목시장"),
    "노룬산(건물형)": ("kr-a619ad8382e45ecf", "노룬산시장"),
    "신성시장(건물형)": ("kr-cb1eefb68c5ff624", "신성시장"),
    "조양시장(건물형)": ("kr-0662b9cf76ac3180", "조양시장"),
    "중곡제일(건물)시장": ("kr-487fc0b8625d1d13", "중곡제일시장"),
    "한아름(건물형)시장": ("kr-fb9f5081399f359a", "한아름시장"),
    "신성골목시장": ("kr-a8e50e67b53558f1", "신성전통시장"),
}
ALIAS_EVIDENCE = [
    "https://www.gwangjin.go.kr/portal/main/contents.do?menuNo=200736",
    "https://youth.seoul.go.kr/infoData/sprtInfo/view.do?key=2309130006&sprtInfoId=52567",
    "https://data.seoul.go.kr/dataList/OA-1176/S/1/datasetView.do",
]


def sha(raw):
    return hashlib.sha256(raw).hexdigest()


def encoded(value):
    return (json.dumps(value, ensure_ascii=False, indent=2) + "\n").encode()


def variants(name):
    """Conservative collision candidates, not automatic identity merges."""
    values = [name, re.sub(r"\([^)]*\)", "", name)]
    values.extend(re.findall(r"\(([^)]*)\)", name))
    return {normalized_name(v) for v in values if len(normalized_name(v)) >= 2}


def possible_name_match(a, b):
    av, bv = variants(a), variants(b)
    if av & bv:
        return True
    a, b = normalized_name(a), normalized_name(b)
    if min(len(a), len(b)) >= 3 and (a in b or b in a):
        return True
    return min(len(a), len(b)) >= 4 and SequenceMatcher(None, a, b).ratio() >= .84


def category(row):
    # Industry labels remain separate from actual products/menus, which are absent.
    top, middle, leaf = row[13:16]
    if leaf == "정육점":
        return "meat"
    if leaf == "생선가게":
        return "seafood"
    if leaf in {"반찬집", "떡집", "지역슈퍼/마켓", "건강보조식품점"}:
        return "grocery"
    if middle == "의류/신발매장":
        return "clothing"
    if leaf == "주방용품":
        return "home"
    if leaf == "꽃집":
        return "flowers"
    if leaf in {"전문수리/수선", "세탁소/빨래방", "열쇠"}:
        return "services"
    if top == "음식점/유흥시설" and middle not in {"유흥주점", "유흥시설"} and leaf not in {"가요/영상주점"}:
        return "food"
    return "other"


def address(row):
    # Shop-specific component fields; never substitute the market address.
    if not all(row[i] for i in (17, 18, 21, 22)):
        return None
    return " ".join(str(row[i]).strip() for i in (17, 18, 21, 22))


def phone_number(row):
    return row[26] if re.fullmatch(r"(?:02|0\d{2})-\d{3,4}-\d{4}", str(row[26])) else None


def build():
    preserved = {}

    def read(name):
        raw = (DATA / name).read_bytes()
        preserved[name] = sha(raw)
        return json.loads(gzip.decompress(raw) if name.endswith(".gz") else raw)

    snapshot = read(SOURCE)
    sources = snapshot["sources"]
    gw = sources["gwangjin"]
    assert gw["headers"][2] == "소속 시장명(market_nm)"
    assert gw["headers"][11] == "시설명(poi_nm)"
    assert len(gw["rows"]) == 653
    assert len(sources["dongdaemun"]["rows"]) == 3335
    assert len(sources["seoulRegistry"]["rows"]) == 575
    ms = read("markets.json")["markets"] + read("market-extras.json")["markets"]
    markets = {m["id"]: m for m in ms}
    seoul = {k: m for k, m in markets.items() if m["province"] == "서울특별시"}
    curated = []
    files = sorted(DATA.glob("vendor-*.json")) + [DATA / "seoul-market-profiles.json"]
    for path in files:
        if path.stem != PACK:
            curated.extend(read(path.name).get("vendors", []))
    assert len({v["id"] for v in curated}) == len(curated)
    catalog = read("onnuri-catalog.json")
    onnuri = [dict(zip(catalog["columns"], r)) for r in catalog["rows"]]
    index = read("onnuri-shop-index.json")
    summary = read("onnuri-summary.json")
    assert len(onnuri) == summary["totals"]["uniqueListingCount"]
    assert index["schemaVersion"] == 1
    raw_onnuri = read("onnuri-raw.json")
    raw_seoul = [r for r in raw_onnuri["rows"] if r[2] == "서울"]
    existing = curated + onnuri
    by_market = defaultdict(list)
    for item in existing:
        by_market[item["marketId"]].append(item)

    registry = sources["seoulRegistry"]["rows"]
    for label, (mid, registry_name) in MARKETS.items():
        assert mid in seoul and seoul[mid]["district"] == "광진구"
        assert sum(r["values"][1:3] == ["광진구", registry_name] for r in registry) == 1

    incoming, contact_rows = defaultdict(list), defaultdict(list)
    for record in gw["rows"]:
        row = record["values"]
        mid = MARKETS.get(row[2], (None,))[0]
        incoming[(mid, normalized_name(row[11]))].append(record["sheetRow"])
        if phone_number(row) and address(row):
            contact_rows[(phone_number(row), address(row))].append(record["sheetRow"])
    accepted, decisions = [], []
    for record in gw["rows"]:
        row = record["values"]
        mid = MARKETS.get(row[2], (None,))[0]
        name = row[11].strip()
        item = {"sheetRow": record["sheetRow"], "sourceNo": row[0], "name": name,
                "sourceMarketName": row[2], "marketId": mid}
        matches = []
        if mid is None:
            decision = "missing-canonical-market"
        elif "365" in name and ("은행" in name or "신한" in name):
            decision = "non-shop-atm"
        elif len(incoming[(mid, normalized_name(name))]) > 1:
            decision = "ambiguous-source-name"
        elif phone_number(row) and len(contact_rows[(phone_number(row), address(row))]) > 1:
            decision = "ambiguous-source-contact"
            item["conflictingSourceRows"] = contact_rows[(phone_number(row), address(row))]
        else:
            exact = [v for v in by_market[mid] if normalized_name(v["name"]) == normalized_name(name)]
            matches = exact or [v for v in by_market[mid] if possible_name_match(name, v["name"])]
            decision = "existing-name" if exact else "possible-existing-name" if matches else "accepted"
        item["decision"] = decision
        if matches:
            item["existingMatches"] = [{"id": v["id"], "name": v["name"]} for v in matches]
        decisions.append(item)
        if decision != "accepted":
            continue
        serial = row[61]
        assert serial in (44833, 44834)
        source_date = (datetime(1899, 12, 30) + timedelta(days=serial)).date().isoformat()
        source = {"title": gw["title"], "url": gw["url"]}
        ident = sha(json.dumps([mid, name, address(row), row[1]], ensure_ascii=False).encode())[:20]
        phone = phone_number(row)
        accepted.append({
            "id": f"seoul-gwangjin-2022-{ident}", "marketId": mid, "name": name,
            "category": category(row), "products": [], "menu": [],
            "industryPath": [x for x in row[13:16] if x and x != "N"],
            "address": address(row), "phone": phone, "stall": None, "lat": None, "lng": None,
            "source": source, "checkedAt": STAMP, "sourceDate": source_date,
            "sourceDateBasis": "worksheet-final_end_dt-excel-serial", "sourceYear": 2022,
            "sourceMarketName": row[2], "sourceSheet": gw["sheet"], "sourceSheetRow": record["sheetRow"],
            "sourceRecordId": row[1], "sourceSnapshot": SOURCE,
            "evidence": f"Official Gwangjin worksheet row {record['sheetRow']} explicitly assigns {name} to {row[2]}. Reviewed district/market-type alias resolves to {seoul[mid]['name']}. Historical record last written {source_date}; current operation, products, payment acceptance and shop GPS are not verified.",
        })

    # Independent invariants: no exact existing names, IDs, or source row reuse.
    assert len({v["id"] for v in accepted}) == len(accepted)
    assert len({v["sourceSheetRow"] for v in accepted}) == len(accepted)
    assert not ({v["id"] for v in accepted} & {v["id"] for v in existing})
    assert all(not any(possible_name_match(v["name"], e["name"]) for e in by_market[v["marketId"]]) for v in accepted)
    assert all(v["lat"] is None and v["lng"] is None and v["products"] == [] for v in accepted)
    additions = Counter(v["marketId"] for v in accepted)
    decision_counts = Counter(d["decision"] for d in decisions)
    coverage = []
    for mid in sorted(additions):
        total = sum(d["marketId"] == mid for d in decisions)
        note = f"2022년 광진구 공식 자료 {total}행 중 기존 목록과 대조해 {additions[mid]}개를 추가했습니다. 현재 영업 점포의 전수조사가 아닙니다."
        coverage.append({"marketId": mid, "status": "partial", "source": source,
                         "checkedAt": STAMP, "note": note,
                         "translations": {"en": {"note": f"Added {additions[mid]} entries from {total} historical 2022 district rows after duplicate screening. Not a census of shops operating today."}}})
    pack = {"checkedAt": STAMP, "vendors": accepted, "markets": coverage,
            "coverage": {"status": "partial", "candidateRows": 653, "acceptedCount": len(accepted),
                         "marketCount": len(additions), "decisions": dict(decision_counts),
                         "auditFile": AUDIT, "sourceSnapshot": SOURCE}}

    # Registry audit uses exact district+normalized name ONLY. Unresolved names
    # are not automatically missing markets and never create canonical IDs.
    registry_audit = []
    for record in registry:
        r = record["values"]
        matches = [m["id"] for m in seoul.values() if m["district"] == r[1] and normalized_name(m["name"]) == normalized_name(r[2])]
        registry_audit.append({"sourceSheetRow": record["sheetRow"], "district": r[1], "name": r[2],
                               "type": r[5], "reportedStallCount": r[8], "exactCanonicalMatches": matches,
                               "status": "exact-name" if len(matches) == 1 else "needs-crosswalk-review"})
    sc = [v for v in curated if v["marketId"] in seoul]
    so = [v for v in onnuri if v["marketId"] in seoul]
    covered_before = {v["marketId"] for v in sc + so}
    per_market = []
    for mid, m in sorted(seoul.items(), key=lambda x: (x[1]["district"], x[1]["name"])):
        cr = [v for v in sc if v["marketId"] == mid]
        on = [v for v in so if v["marketId"] == mid]
        linked = sum(bool(v["curatedId"]) for v in on)
        per_market.append({"marketId": mid, "name": m["name"], "district": m["district"],
                           "existingCurated": len(cr), "existingOnnuriListings": len(on),
                           "onnuriAttachedToCurated": linked,
                           "existingCombinedListings": len(cr) + len(on) - linked,
                           "newOfficialShops": additions[mid],
                           "combinedAfterIntegration": len(cr) + len(on) - linked + additions[mid],
                           "status": "partial" if cr or on or additions[mid] else "no-shop-records"})
    audit = {
        "checkedAt": STAMP, "sourceSnapshot": SOURCE, "inputSha256": preserved,
        "method": "Explicit source market field; reviewed named aliases; same-market exact, parenthetical, containment and >=0.84 similarity collision hold; repeated source names or identical phone/address held. No spatial matching. No current-completeness claim.",
        "baseline": {"canonicalSeoulMarkets": len(seoul), "seoulRawOnnuriRows": len(raw_seoul),
                     "seoulLinkedOnnuriListings": len(so), "seoulCuratedVendors": len(sc),
                     "seoulCombinedListings": sum(m["existingCombinedListings"] for m in per_market),
                     "seoulMarketsWithAnyShopRecords": len(covered_before)},
        "result": {"acceptedCount": len(accepted), "marketsWithAdditions": len(additions),
                   "newlyCoveredMarkets": len(set(additions) - covered_before),
                   "seoulMarketsWithAnyShopRecordsAfterIntegration": len(set(additions) | covered_before),
                   "seoulCombinedListingsAfterIntegration": sum(m["combinedAfterIntegration"] for m in per_market),
                   "decisions": dict(decision_counts)},
        "marketAliases": [{"sourceMarketName": label, "marketId": mid, "canonicalName": seoul[mid]["name"],
                           "seoulRegistryName": registry_name, "evidenceURLs": ALIAS_EVIDENCE}
                          for label, (mid, registry_name) in MARKETS.items()],
        "gwangjinDecisions": decisions,
        "dongdaemun": {"candidateRows": 3335, "accepted": 0,
                       "groupCounts": dict(Counter(r["values"][1] for r in sources["dongdaemun"]["rows"])),
                       "reason": "No official M01-M20/U01-U04 code-to-market crosswalk obtained. None inferred from addresses or coordinates."},
        "seoulRegistry": {"rows": len(registry), "types": dict(Counter(r["values"][5] for r in registry)),
                          "exactCanonicalMatches": sum(r["status"] == "exact-name" for r in registry_audit),
                          "records": registry_audit},
        "seoulMarketCoverage": per_market,
    }
    assert sum(decision_counts.values()) == len(gw["rows"])
    payload = encoded(pack)
    outputs = {PACK + ".json": payload, PACK + ".json.gz": gzip.compress(payload, mtime=0), AUDIT: encoded(audit)}
    return outputs, audit["result"]


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group(required=True)
    mode.add_argument("--write", action="store_true")
    mode.add_argument("--check", action="store_true")
    args = parser.parse_args()
    outputs, result = build()
    for name, raw in outputs.items():
        path = DATA / name
        if args.write:
            path.write_bytes(raw)
        elif not path.exists() or path.read_bytes() != raw:
            raise SystemExit(f"Rebuild needed: {path}")
    print(json.dumps({"mode": "write" if args.write else "check", **result}, ensure_ascii=False))


if __name__ == "__main__":
    main()
