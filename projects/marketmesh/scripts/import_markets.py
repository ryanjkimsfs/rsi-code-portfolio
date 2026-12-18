import argparse
import hashlib
import json
import subprocess
from datetime import date
from pathlib import Path
from urllib.parse import urlencode, urlsplit

ROOT = Path(__file__).resolve().parents[1]
SOURCE = "https://www.data.go.kr/data/15012894/standard.do"
ALIASES = {
    ("가좌시장", "인천광역시"): "gajwa",
    ("강화풍물시장", "인천광역시"): "ganghwa",
    ("남대문시장", "서울특별시"): "namdaemun",
    ("광장시장", "서울특별시"): "gwangjang",
    ("마포농수산물시장", "서울특별시"): "mapo",
    ("인천모래내전통시장", "인천광역시"): "moraenae",
    ("부평깡시장", "인천광역시"): "bupyeong",
}


def fetch(url):
    return json.loads(subprocess.check_output(["curl", "--fail", "--silent", "--show-error", "--location", "--max-time", "60", url]))


def safe_url(value):
    value = value.strip()
    if not value:
        return None
    if "://" not in value:
        value = "https://" + value
    parsed = urlsplit(value)
    return value if parsed.scheme in {"https", "http"} and parsed.hostname and not parsed.username else None


def transform(rows):
    markets = []
    seen = set()
    for row in rows:
        name = row["MRKT_NM"].strip()
        address = (row.get("RDNMADR") or row.get("LNMADR") or "").strip()
        if not name or not address:
            raise ValueError("A record is missing its name or address; review rather than silently dropping it")
        parts = address.split()
        province = parts[0].replace("전북특별차치도", "전북특별자치도")
        identity = name + "|" + (row.get("LNMADR") or address).strip()
        market_id = "kr-" + hashlib.sha256(identity.encode()).hexdigest()[:16]
        if market_id in seen:
            raise ValueError("Duplicate market identity: " + identity)
        seen.add(market_id)
        def number(key):
            try:
                return float(row.get(key, ""))
            except (ValueError, TypeError):
                return None
        latitude, longitude = number("LATITUDE"), number("LONGITUDE")
        if latitude is None or longitude is None or not (33 <= latitude <= 39 and 124 <= longitude <= 132):
            latitude, longitude = None, None
        markets.append({
            "id": market_id, "name": name, "province": province,
            "district": parts[1] if province != "세종특별자치시" else "세종시",
            "address": address, "landAddress": row.get("LNMADR") or None,
            "type": row.get("MRKT_TYPE") or None, "schedule": row.get("MRKT_ESTBL_CYCLE") or None,
            "lat": latitude, "lng": longitude,
            "stallCount": int(number("STOR_NUMBER")) if number("STOR_NUMBER") is not None else None,
            "products": [item for item in row.get("TRTMNT_PRDLST", "").split("+") if item],
            "vouchers": row.get("USE_GCCT") or None, "website": safe_url(row.get("HOMEPAGE_URL", "")),
            "toilets": {"Y": True, "N": False}.get(row.get("PBLIC_TOILET_YN")),
            "parking": {"Y": True, "N": False}.get(row.get("PRKPLCE_YN")),
            "since": row.get("ESTBL_YEAR") or None, "phone": row.get("PHONE_NUMBER") or None,
            "asOf": row["REFERENCE_DATE"], "source": SOURCE,
            "provider": row.get("INSTT_NM") or "소상공인시장진흥공단",
            "legacyId": ALIASES.get((name, province)),
        })
    return sorted(markets, key=lambda market: (market["province"], market["district"], market["name"]))


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--raw", type=Path)
    parser.add_argument("--expected", type=int)
    args = parser.parse_args()
    if args.raw:
        rows = json.loads(args.raw.read_text())
        expected = args.expected
    else:
        header = fetch("https://www.data.go.kr/download/columList.json?pk=15012894&ext=JSON")
        expected = int(header["totalCount"])
        params = {"publicDataPk": "15012894", "colNmList": header["tableVO"]["colNmList"], "totalCount": expected,
                  "svcTableNm": header["tableVO"]["svcTableNm"], "perPage": 10000, "page": 1}
        rows = fetch("https://www.data.go.kr/download/standard.json?" + urlencode(params, doseq=True))
    if expected is None or len(rows) != expected:
        raise ValueError("Record count must match the official total before publishing")
    markets = transform(rows)
    directory = ROOT / "assets" / "data"
    directory.mkdir(parents=True, exist_ok=True)
    payload = {"source": SOURCE, "retrievedAt": date.today().isoformat(), "sourceCount": expected,
               "coverage": "All records returned by dataset 15012894; not a guarantee of every operating or unregistered market.",
               "rawSha256": hashlib.sha256(json.dumps(rows, ensure_ascii=False, sort_keys=True).encode()).hexdigest(),
               "normalizations": ["Province filter: 전북특별차치도 → 전북특별자치도. Source address retained verbatim."],
               "markets": markets}
    target = directory / "markets.json"
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(payload, ensure_ascii=False, indent=2) + "\n")
    temporary.replace(target)
    print(f"Imported {len(markets)} markets across {len({item['province'] for item in markets})} provinces")


if __name__ == "__main__":
    main()
