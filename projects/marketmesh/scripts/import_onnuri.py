#!/usr/bin/env python3
"""Recover the supplied ZIP's CRC-checked local entries; never execute its code.

Only writes onnuri-* assets. Existing markets and curated shop packs are inputs.
Fingerprints identify exact source listings, not verified unique businesses.
"""
import argparse
from collections import Counter, defaultdict
import csv
from datetime import date
import gzip
import hashlib
import io
import json
from pathlib import Path
import re
import struct
import unicodedata
import zlib

ROOT = Path(__file__).resolve().parents[1]
DATA = ROOT / "assets/data"
OFFICIAL_URL = "https://www.data.go.kr/data/3060079/fileData.do"
SOURCE_DATE = "2026-07-31"
VENDOR_FILES = ["seoul-market-profiles", "vendor-research-seoul", "vendor-research-wonju",
                "vendor-research-national", "vendor-research-yeongdeungpo", "vendor-expansion-wonju",
                "vendor-expansion-seoul", "vendor-expansion-metro", "vendor-expansion-regions"]
SOURCE_FIELDS = ["name", "source_market_name", "region", "products", "paper_voucher",
                 "digital_voucher", "registration_year"]
COLUMNS = ["id", "marketId", "name", "productsRaw", "paperVoucher", "digitalVoucher",
           "registrationYear", "sourceMarketName", "region", "sourceRows", "matchStatus",
           "curatedId", "matchReview", "category"]
MARKET_COLUMNS = ["marketId", "rawRowCount", "uniqueListingCount", "curatedMatchCount",
                  "newListingCount", "ambiguousListingCount", "exactDuplicateExcess",
                  "curatedVendorCount", "combinedListingCount"]


def read_local_headers(data):
    """Adapted from /private/tmp/audit_marketmesh_dataset.py; no extraction paths.

    A truncated trailing market shard is reported, not used. Required root files
    must all survive CRC/length verification before the caller can publish.
    """
    entries, errors, offset = {}, [], 0
    while data[offset:offset + 4] == b"PK\x03\x04":
        if offset + 30 > len(data):
            errors.append({"file": None, "reason": "incomplete local header"})
            break
        _, version, flags, method, mt, md, checksum, compressed, size, ns, es = struct.unpack_from("<IHHHHHIIIHH", data, offset)
        start = offset + 30 + ns + es
        try:
            name = data[offset + 30:offset + 30 + ns].decode("utf-8")
        except UnicodeDecodeError:
            errors.append({"file": None, "reason": "invalid UTF-8 filename"})
            break
        end = start + compressed
        if start > len(data) or end > len(data) or flags & 9 or size > 200_000_000 or method not in (0, 8):
            errors.append({"file": name, "reason": "incomplete or unsupported entry"})
            break
        try:
            if method == 8:
                decoder = zlib.decompressobj(-15)
                raw = decoder.decompress(data[start:end], size + 1)
                if not decoder.eof or decoder.unused_data or decoder.unconsumed_tail:
                    raise ValueError("invalid deflate stream or size")
            else:
                raw = data[start:end]
            if len(raw) != size or zlib.crc32(raw) & 0xffffffff != checksum:
                raise ValueError("size or CRC mismatch")
            if name in entries:
                raise ValueError("duplicate archive filename")
        except (zlib.error, ValueError) as error:
            errors.append({"file": name, "reason": str(error)})
            break
        entries[name] = raw
        offset = end
    return entries, {"verifiedEntryCount": len(entries), "parsedBytes": offset,
                     "archiveBytes": len(data), "parsedToEOF": offset == len(data),
                     "hasCentralDirectory": b"PK\x05\x06" in data, "errors": errors}


def normalized_name(value):
    value = unicodedata.normalize("NFKC", str(value or "")).casefold().strip()
    marker = r"(?:\(\s*[주유]\s*\)|주식회사|유한회사)"
    value = re.sub(r"^(?:" + marker + r"\s*)+", "", value)
    value = re.sub(r"(?:\s*" + marker + r")+$", "", value)
    return "".join(char for char in value if char.isalnum())


# Literal goods only. Shop names and missing goods never imply a category.
CATEGORIES = {
    "produce": "농산물 농산 야채 채소 과일 청과 채소류 과일류",
    "seafood": "수산물 수산 생선 해산물 활어 선어 건어물 젓갈 어패류",
    "meat": "축산물 식육 정육 육류 소고기 돼지고기 닭고기 계란",
    "grocery": "식품 식료품 가공식품 반찬 떡 곡물 쌀 잡곡 두부 김치 참기름 방앗간",
    "food": "한식 중식 일식 양식 분식 음식 음식점 식당 커피 치킨 국밥 칼국수 족발 제과 빵",
    "clothing": "의류 신발 한복 가방 옷 의복",
    "home": "침구 이불 주방용품 생활용품 가정용품 가구 그릇 주방기구",
    "flowers": "꽃 화훼 화분 식물",
    "services": "미용 미용실 세탁 세탁소 이발 이용원 수선 의류수선 열쇠",
}


def category_for(goods):
    return next((cat for cat, values in CATEGORIES.items() if goods and goods.strip() in values.split()), "other")


def reconcile(stores, market_map, curated):
    groups = {}
    curated_names = defaultdict(list)
    for vendor in curated:
        curated_names[(vendor["marketId"], normalized_name(vendor["name"]))].append(vendor["id"])
    for row in stores:
        market_id = market_map[row["market_id"]]
        identity = (market_id,) + tuple(row.get(field) for field in SOURCE_FIELDS)
        if identity not in groups:
            fingerprint = hashlib.sha256(json.dumps(identity, ensure_ascii=False, separators=(",", ":")).encode()).hexdigest()[:24]
            groups[identity] = dict(id=market_id + "-onnuri-" + fingerprint, marketId=market_id,
                name=row["name"], productsRaw=row["products"], paperVoucher=row["paper_voucher"],
                digitalVoucher=row["digital_voucher"], registrationYear=row["registration_year"],
                sourceMarketName=row["source_market_name"], region=row["region"], sourceRows=[],
                matchStatus=row["match_status"], curatedId=None, matchReview="source-only",
                category=category_for(row["products"]))
        groups[identity]["sourceRows"].append(row["source_row"])
    incoming_names = Counter((row["marketId"], normalized_name(row["name"])) for row in groups.values())
    for listing in groups.values():
        listing["sourceRows"].sort()
        key = (listing["marketId"], normalized_name(listing["name"]))
        candidates = curated_names[key]
        if incoming_names[key] == 1 and len(candidates) == 1:
            listing["curatedId"] = candidates[0]
            listing["matchReview"] = "unambiguous-curated-name"
        elif incoming_names[key] > 1 or len(candidates) > 1:
            listing["matchReview"] = "ambiguous-name"
    return sorted(groups.values(), key=lambda row: row["id"])


def write_json(path, value, sidecar=False):
    raw = (json.dumps(value, ensure_ascii=False, separators=(",", ":")) + "\n").encode()
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_bytes(raw)
    if sidecar:
        path.with_suffix(path.suffix + ".gz").write_bytes(gzip.compress(raw, mtime=0))
    return len(raw)


def import_dataset(archive, output=DATA, imported_at=None):
    imported_at = imported_at or date.today().isoformat()
    archive_bytes = archive.read_bytes()
    entries, archive_report = read_local_headers(archive_bytes)
    required = {"markets.json", "stores.json", "stores_review.json", "market_raw.json", "onnuri.csv", "quality_report.json"}
    if required - entries.keys():
        raise ValueError("Missing CRC-verified roots: " + str(sorted(required - entries.keys())))
    incoming = json.loads(entries["markets.json"])
    stores = json.loads(entries["stores.json"])
    review = json.loads(entries["stores_review.json"])
    baseline = json.loads((DATA / "markets.json").read_text())
    extras = json.loads((DATA / "market-extras.json").read_text())
    raw_market_hash = hashlib.sha256(json.dumps(json.loads(entries["market_raw.json"]), ensure_ascii=False, sort_keys=True).encode()).hexdigest()
    if raw_market_hash != baseline["rawSha256"] or len(incoming) != 1393:
        raise ValueError("Incoming market snapshot differs from canonical baseline; manual reconciliation required")
    def market_key(row):
        return row["name"], row.get("lot_address") or row.get("landAddress") or row["address"]
    existing = {market_key(row): row["id"] for row in baseline["markets"]}
    if len(existing) != 1393 or len({market_key(row) for row in incoming}) != 1393:
        raise ValueError("Non-unique canonical market name/address")
    market_map = {row["market_id"]: existing[market_key(row)] for row in incoming}
    if len(market_map) != 1393 or len(set(market_map.values())) != 1393:
        raise ValueError("Market mapping must be one-to-one")
    curated = [vendor for name in VENDOR_FILES for vendor in json.loads((DATA / (name + ".json")).read_text())["vendors"]]
    if len(curated) != 1700 or len({row["id"] for row in curated}) != 1700:
        raise ValueError("Unexpected curated catalogue; review reconciliation before import")
    reader = csv.reader(io.StringIO(entries["onnuri.csv"].decode("utf-8-sig")))
    raw_columns, *raw_rows = reader
    if len(raw_columns) != 7 or len(raw_rows) != 225803 or len(stores) != 71477 or len(review) != 154326:
        raise ValueError("Unexpected source counts/schema")
    row_numbers = set()
    for row in stores + review:
        number = row["source_row"]
        if number in row_numbers or not 1 <= number <= len(raw_rows):
            raise ValueError("Repeated/out-of-range source row")
        row_numbers.add(number)
        if raw_rows[number - 1] != [row.get(field) or "" for field in SOURCE_FIELDS]:
            raise ValueError("Linked/review record differs from raw CSV row " + str(number))
        if any(row.get(field) is not None for field in ("address", "latitude", "longitude")):
            raise ValueError("Unexpected stall coordinates/address; never copy market points")
        if row["store_id"] != f"s_{number:07d}":
            raise ValueError("Unexpected source ID scheme; preserve explicitly before importing")
    linked_counts = Counter(row["market_id"] for row in stores)
    if len(linked_counts) != 926 or any(row["linked_store_rows"] != linked_counts[row["market_id"]] for row in incoming):
        raise ValueError("Per-market linked source counts do not reconcile")
    listings = reconcile(stores, market_map, curated)
    if len(listings) != 70915:
        raise ValueError("Exact listing count differs (expected 562 excess source rows)")
    by_market = defaultdict(list)
    for row in listings:
        by_market[row["marketId"]].append(row)
    market_counts = []
    curated_counts = Counter(row["marketId"] for row in curated)
    for market_id, rows in sorted(by_market.items()):
        raw_count = sum(len(row["sourceRows"]) for row in rows)
        matches = sum(row["curatedId"] is not None for row in rows)
        ambiguous = sum(row["matchReview"] == "ambiguous-name" for row in rows)
        curated_count = curated_counts[market_id]
        market_counts.append([market_id, raw_count, len(rows), matches, len(rows) - matches,
                              ambiguous, raw_count - len(rows), curated_count, curated_count + len(rows) - matches])
    totals = {field: sum(row[index] for row in market_counts) for index, field in enumerate(MARKET_COLUMNS) if index}
    totals.update(sourceRowCount=len(raw_rows), reviewRowCount=len(review), linkedMarketCount=len(by_market),
                  curatedVendorCount=len(curated), combinedListingCount=len(curated) + totals["newListingCount"])
    source = {"title": "소상공인시장진흥공단 — 전국 온누리상품권 가맹점 현황", "url": OFFICIAL_URL}
    caveat = "페이지 표시 125,589행과 다운로드 225,803행이 다릅니다. 2026-07-31은 페이지 기준일이며 개별 행 기준일·현재 영업은 미확인입니다."
    common = dict(schemaVersion=1, importedAt=imported_at, source=source, sourceDate=SOURCE_DATE,
                  sourceDateBasis="dataset-page-only", pageDateMismatch=True,
                  pageReportedRowCount=125589, downloadedRowCount=len(raw_rows), caveat=caveat,
                  sourceRowBasis="onnuri.csv data rows, 1-based; header excluded",
                  sourceStoreIdPattern="s_{sourceRow:07d}; provenance only, not a stable shop ID")
    summary = dict(common, totals=totals, marketColumns=MARKET_COLUMNS, markets=market_counts,
                   marketBase={"sourceCount": 1393, "canonicalCount": 1393 + len(extras["markets"]),
                               "rawSha256": raw_market_hash, "unchanged": True, "zipImportedAt": imported_at})
    catalog = dict(schemaVersion=1, columns=COLUMNS, rows=[[row[field] for field in COLUMNS] for row in listings])
    # Keep every original string (including blank goods) and the unlinked review set.
    raw_catalog = dict(common, columns=raw_columns, rows=raw_rows,
        reviewColumns=["sourceRow", "matchStatus"],
        review=[[row["source_row"], row["match_status"]] for row in review])
    input_hashes = {name + ".json": hashlib.sha256((DATA / (name + ".json")).read_bytes()).hexdigest()
                    for name in ["markets", "market-extras"] + VENDOR_FILES}
    report = dict(common, archive=archive_report, archiveSha256=hashlib.sha256(archive_bytes).hexdigest(),
                  rootSha256={name: hashlib.sha256(entries[name]).hexdigest() for name in sorted(required)},
                  marketRawSha256=raw_market_hash, canonicalMarketCount=1393 + len(extras["markets"]),
                  curatedVendorCount=len(curated), preservedInputSha256=input_hashes, totals=totals,
                  marketIdMap=market_map, matchStatusCounts=dict(Counter(row["match_status"] for row in stores + review)),
                  ambiguousListingIds=[row["id"] for row in listings if row["matchReview"] == "ambiguous-name"],
                  curatedMatches=[[row["id"], row["curatedId"]] for row in listings if row["curatedId"]],
                  identityPolicy="Exact seven-field rows grouped; stable IDs hash canonical market plus the seven source fields, excluding row numbers. Name/corporate-marker normalization only for one-to-one curated matches. Distinct same-name evidence remains separate; listing count is not verified unique businesses.",
                  incomingQualityReport=json.loads(entries["quality_report.json"]))
    # All validation above precedes output. Never touch canonical input files.
    write_json(output / "onnuri-summary.json", summary)
    catalog_bytes = write_json(output / "onnuri-catalog.json", catalog, True)
    write_json(output / "onnuri-raw.json", raw_catalog, True)
    write_json(output / "onnuri-shop-index.json", {"schemaVersion": 1, "index": {row["id"]: row["marketId"] for row in listings}}, True)
    for market_id, rows in by_market.items():
        pack = dict(schemaVersion=1, columns=COLUMNS, marketId=market_id,
                    rows=[[row[field] for field in COLUMNS] for row in rows])
        write_json(output / "onnuri-markets" / (market_id + ".json"), pack, len(rows) > 100)
    report["catalogBytes"] = catalog_bytes
    write_json(output / "onnuri-reconciliation.json", report)
    print(json.dumps(dict(totals, catalogBytes=catalog_bytes, output=str(output)), ensure_ascii=False, indent=2))
    return report


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--zip", type=Path, required=True)
    parser.add_argument("--import-date", default=None, help="ISO import date; defaults to today")
    args = parser.parse_args()
    if args.import_date:
        date.fromisoformat(args.import_date)
    import_dataset(args.zip, imported_at=args.import_date)


if __name__ == "__main__":
    main()
