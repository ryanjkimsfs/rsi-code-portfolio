"""Build photo listings from explicitly reviewed visual evidence, never raw model output.

Inputs and originals stay outside the web root. Only approved, source-linked photos
and observed prices are exported. EXIF/GPS is omitted from every public image.
"""
import argparse
import hashlib
import json
import re
import unicodedata
from datetime import datetime
from pathlib import Path
from urllib.parse import urlsplit
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parents[1]
CURATED_FILES = ['seoul-market-profiles', 'vendor-research-seoul', 'vendor-research-wonju',
                 'vendor-research-national', 'vendor-research-yeongdeungpo',
                 'vendor-expansion-wonju', 'vendor-expansion-seoul',
                 'vendor-expansion-metro', 'vendor-expansion-regions',
                 'vendor-seoul-official-20261028']
LOCAL_PHOTO = re.compile(r'assets/img/stalls/observed/[a-z0-9-]+\.(?:jpg|webp)')
# Whole numeric expressions only: no substring of 15,000, a quantity, or 1.5만.
# These forms and cases are shared with the browser tests; this is agreement with
# a reviewed transcription, not OCR, sign interpretation, or price verification.
AMOUNTS = re.compile(
    r'(?<![0-9A-Za-z가-힣.,+\-])'
    r'((?:[0-9]+|[일이삼사오육칠팔구])?[만천백십]'
    r'(?:[ \t]*(?:[0-9]+|[일이삼사오육칠팔구])?[만천백십])*'
    r'(?:[ \t]*[0-9]+)?|[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)'
    r'([ \t]*원)?(?![0-9A-Za-z가-힣,]|\.[0-9])')
DIGITS = dict(zip('일이삼사오육칠팔구', range(1, 10)))
SCALES = {'만': 10000, '천': 1000, '백': 100, '십': 10}


def require(condition, message):
    if not condition:
        raise ValueError(message)


def text(value):
    return isinstance(value, str) and bool(value.strip())


def name_tokens(value):
    value = unicodedata.normalize('NFKC', value)
    return ''.join(' ' if unicodedata.category(c).startswith('P') else c for c in value).split()


def specific_name_valid(price):
    name, evidence = price.get('specificName'), price.get('nameEvidenceText')
    if name is None:
        return evidence is None
    def compact(value):
        return re.sub(r'\s+', '', unicodedata.normalize('NFKC', value))
    return (text(name) and len(name) <= 80
            and not re.search(r'[\[\]?？]|판독불가|판독 불|불명|가림', name)
            and text(evidence) and text(price.get('signText'))
            and compact(name) in compact(evidence)
            and compact(evidence) in compact(price['signText']))


def identity_matches(name, evidence):
    if not text(name) or not text(evidence):
        return False
    target, tokens = ''.join(name_tokens(name)), name_tokens(evidence)
    if not target:
        return False
    # A whole name may have sign descriptors around it, never a fuzzy substring
    # of another name (e.g. 시험가게 must not match 가짜시험가게 or 시험가게분점).
    for start in range(len(tokens)):
        joined = ''
        for token in tokens[start:]:
            joined += token
            if joined == target:
                return True
            if len(joined) >= len(target):
                break
    return False


def sign_amounts(value):
    amounts = set()
    if not isinstance(value, str):
        return amounts
    value = unicodedata.normalize('NFKC', value)
    for match in AMOUNTS.finditer(value):
        expression = re.sub(r'\s', '', match[1])
        if not any(c in SCALES for c in expression):
            amount = int(expression.replace(',', ''))
        else:
            amount, previous, consumed = 0, 10000000, 0
            for part in re.finditer(r'([0-9]+|[일이삼사오육칠팔구])?([만천백십])|([0-9]+)', expression):
                if part.start() != consumed:
                    break
                consumed = part.end()
                if part[2]:
                    scale = SCALES[part[2]]
                    coefficient = DIGITS.get(part[1], int(part[1]) if part[1] and part[1].isascii() else 1)
                    if scale >= previous or coefficient < 1:
                        consumed = -1
                        break
                    amount += coefficient * scale
                    previous = scale
                elif int(part[3]) < previous:
                    amount += int(part[3])
                else:
                    consumed = -1
                    break
            if consumed != len(expression):
                continue
        # Bare small counts (e.g. 5) are not monetary evidence. An explicit 원 is.
        if (amount >= 100 or match[2]) and not re.match(
            r'\s*(?:kg|g|개|팩|근|알|송이|박스|상자|바구니|접시|마리|망)', value[match.end():], re.I
        ):
            amounts.add(amount)
    return amounts


def safe_source(value, schemes=('https',)):
    if not isinstance(value, str):
        return False
    try:
        url = urlsplit(value)
        return url.scheme in schemes and bool(url.hostname) and not url.username and not url.password
    except ValueError:
        return False


def photo_source_valid(photo):
    if 'privacy' not in photo:
        return safe_source(photo.get('source'))
    privacy = photo['privacy']
    if not (isinstance(privacy, dict) and privacy.get('status') == 'reviewed'
            and privacy.get('method') == 'local-face-blur'
            and isinstance(privacy.get('reviewedAt'), str)
            and re.fullmatch(r'[0-9]{4}-[0-9]{2}-[0-9]{2}', privacy['reviewedAt'])
            and type(privacy.get('faceCount')) is int
            and 0 <= privacy['faceCount'] <= 9007199254740991):
        return False
    try:
        datetime.strptime(privacy['reviewedAt'], '%Y-%m-%d')
    except ValueError:
        return False
    return (all(isinstance(photo.get(key), str) and LOCAL_PHOTO.fullmatch(photo[key])
                and photo[key].endswith('.webp') for key in ('url', 'fullUrl'))
            and photo.get('source') == photo['fullUrl'])


def validate_claims(entry):
    label = str(entry.get('name', '?'))
    def check(condition, message):
        require(condition, label + ': ' + message)
    check(entry.get('status') == 'reviewed', 'Explicit visual review is required')
    check(text(entry.get('vendorId')) and text(entry.get('marketId')) and text(entry.get('name')), 'Missing identity')
    check(isinstance(entry.get('reviewedAt'), str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}', entry['reviewedAt']), 'Invalid review date')
    check(isinstance(entry.get('products'), list) and all(text(v) for v in entry['products']), 'Invalid explicit product list')
    check(isinstance(entry.get('photos'), list) and bool(entry['photos']), 'Included photos are required')
    ids = set()
    for photo in entry['photos']:
        check(isinstance(photo, dict) and text(photo.get('id')) and photo['id'] not in ids, 'Invalid or duplicate photo ID')
        check(isinstance(photo.get('url'), str) and LOCAL_PHOTO.fullmatch(photo['url']), 'Invalid local photo URL')
        check(not photo.get('fullUrl') or isinstance(photo['fullUrl'], str) and LOCAL_PHOTO.fullmatch(photo['fullUrl']), 'Invalid full photo URL')
        check(photo_source_valid(photo) and text(photo.get('alt')) and entry['name'] in photo['alt'] and text(photo.get('credit')), 'Invalid photo provenance or privacy review')
        check(all(type(photo.get(k)) is int and photo[k] > 0 for k in ('width', 'height')), 'Invalid photo dimensions')
        check(photo.get('capturedAt') is None or isinstance(photo['capturedAt'], str) and re.fullmatch(r'\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}', photo['capturedAt']), 'Invalid capture date')
        ids.add(photo['id'])
    evidence = entry.get('identityEvidence')
    check(isinstance(evidence, list) and bool(evidence), 'Identity evidence is required')
    for item in evidence:
        check(isinstance(item, dict) and item.get('photoId') in ids and identity_matches(entry['name'], item.get('text')), 'Identity transcription does not contain the whole shop name')
    if 'listingBasis' in entry:
        check(text(entry['listingBasis']), 'Invalid listing provenance')
    if 'marketMatchEvidence' in entry:
        evidence = entry['marketMatchEvidence']
        check(isinstance(evidence, dict), 'Invalid market-match provenance')
        photographs = evidence.get('photographs', [])
        check(isinstance(photographs, list) and all(isinstance(item, dict) and item.get('photoId') in ids for item in photographs), 'Market-match provenance must cite included photos')
    additional_phones = entry.get('additionalPhones', [])
    check(isinstance(additional_phones, list) and ('additionalPhones' not in entry or isinstance(entry.get('phone'), str)), 'Additional phones require a primary phone')
    phone_entries = ([entry] if entry.get('phone') is not None else []) + additional_phones
    phone_digits = set()
    for contact in phone_entries:
        check(isinstance(contact, dict), 'Invalid phone entry')
        check(contact is entry or 'additionalPhones' not in contact, 'Nested phone entries are invalid')
        phone = contact.get('phone')
        digits = re.sub(r'[^0-9]', '', phone) if isinstance(phone, str) else ''
        check(isinstance(phone, str) and re.fullmatch(r'[0-9()\s.+-]+', phone) and re.fullmatch(r'(?:02[0-9]{7,8}|0[13-9][0-9]{8,9})', digits), 'Phone must be one full national-format number')
        check(digits not in phone_digits, 'Duplicate phone number')
        phone_digits.add(digits)
        evidence = contact.get('phoneEvidence')
        check(isinstance(evidence, list) and bool(evidence), 'Phone evidence array is required')
        for item in evidence:
            check(isinstance(item, dict) and item.get('photoId') in ids and text(item.get('text')) and digits in re.sub(r'[^0-9]', '', item['text']) and text(item.get('reason')), 'Phone evidence must cite an included photo, literal digits and reason')
    check(isinstance(entry.get('prices'), list), 'Invalid price list')
    for price in entry['prices']:
        check(isinstance(price, dict) and price.get('status') == 'reviewed', 'Unreviewed inference cannot be published')
        check(price.get('photoId') in ids and price.get('product') in entry['products'], 'Price must cite an included photo and explicit product')
        check(specific_name_valid(price), 'Specific product name requires readable literal evidence from the same price sign')
        amount = price.get('amountWon')
        check(type(amount) is int and 0 < amount < 10000000, 'Invalid price amount')
        check(text(price.get('signText')) and text(price.get('associationEvidence')), 'Price transcription and association evidence are required')
        check(amount in sign_amounts(price['signText']), f"{price['photoId']}: amount {amount} disagrees with signText {price['signText']!r}")
        check(price.get('unitText') is None or text(price['unitText']) and price['unitText'] in price['signText'], 'Do not invent a selling unit')


def curated_vendors(markets):
    # Same source order and ID/name deduplication as national-data.js.
    vendors, identities = {}, set()
    for name in CURATED_FILES:
        path = ROOT / 'assets/data' / (name + '.json')
        if not path.exists():
            continue
        for vendor in json.loads(path.read_text()).get('vendors', []):
            if not (text(vendor.get('id')) and text(vendor.get('name')) and vendor.get('marketId') in markets
                    and isinstance(vendor.get('products'), list) and all(isinstance(v, str) for v in vendor['products'])
                    and safe_source(vendor.get('source', {}).get('url'), ('http', 'https'))):
                continue
            identity = (vendor['marketId'], re.sub(r'\s', '', unicodedata.normalize('NFKC', vendor['name'])), vendor.get('address') or vendor.get('stall') or '')
            if vendor['id'] not in vendors and identity not in identities:
                vendors[vendor['id']] = vendor
                identities.add(identity)
    return vendors


def resolve_vendor(stall, curated):
    canonical = curated.get(stall['vendorId'])
    if canonical is None:
        path = ROOT / 'assets/data/onnuri-markets' / (stall['marketId'] + '.json')
        require(path.exists(), stall['name'] + ': No source directory for this identity')
        source = json.loads(path.read_text())
        rows = [dict(zip(source['columns'], row)) for row in source['rows']]
        matches = [row for row in rows if row['id'] == stall['vendorId'] and row['marketId'] == stall['marketId'] and row['name'] == stall['name']]
        require(len(matches) == 1, stall['name'] + ': Existing identity must match exactly')
        row = matches[0]
        target = curated.get(row.get('curatedId'))
        canonical = target if target and target['marketId'] == row['marketId'] else row
    require(canonical['marketId'] == stall['marketId'] and ''.join(name_tokens(canonical['name'])) == ''.join(name_tokens(stall['name'])), stall['name'] + ': Canonical shop identity contradicts the reviewed name/market')
    return canonical


def build(review_path, source_dir, dry_run=False):
    review = json.loads(review_path.read_text())
    manifest = json.loads((source_dir / "drive-manifest.json").read_text())
    index = {row["number"]: row for row in json.loads((source_dir / "photo-index.json").read_text())}
    require(review.get("status") == "reviewed", "Explicit visual review is required")
    datetime.strptime(review["reviewedAt"], "%Y-%m-%d")
    markets = {m["id"] for m in json.loads((ROOT / "assets/data/markets.json").read_text())["markets"]}
    curated = curated_vendors(markets)
    destination = ROOT / "assets/img/stalls/observed"
    entries, asset_jobs, seen = [], [], set()
    for stall in review["stalls"]:
        require(stall["marketId"] in markets and text(stall.get('vendorId')) and text(stall.get('name')), 'Invalid stall identity')
        require(stall.get("status") == "reviewed", stall['name'] + ': Explicit visual review is required')
        require(type(stall.get('newVendor', False)) is bool, 'newVendor must be a boolean')
        canonical = stall if stall.get('newVendor') else resolve_vendor(stall, curated)
        vendor_id = stall['vendorId'] if stall.get('newVendor') else canonical['id']
        if stall.get('newVendor'):
            require(re.fullmatch(r"photo-stall-[a-z0-9-]+", vendor_id), 'Invalid new photo vendor ID')
        require(vendor_id not in seen, 'Duplicate canonical vendor: ' + vendor_id)
        seen.add(vendor_id)
        require(isinstance(stall['photos'], list) and bool(stall['photos']) and all(type(n) is int and n > 0 for n in stall['photos']) and len(set(stall['photos'])) == len(stall['photos']), 'Invalid photo numbers')
        entry = {key: stall[key] for key in ["vendorId", "marketId", "name", "products", "identityEvidence"]}
        entry.update(vendorId=vendor_id, name=canonical['name'])
        if vendor_id != stall['vendorId']:
            entry['sourceVendorId'] = stall['vendorId']
        # Preserve reviewed provenance as inert JSON, never as an identity override.
        for key in ('marketMatchEvidence', 'listingBasis'):
            if key in stall:
                entry[key] = json.loads(json.dumps(stall[key], ensure_ascii=False, allow_nan=False))
        entry.update(status="reviewed", reviewedAt=review["reviewedAt"], newVendor=bool(stall.get("newVendor")), category=stall.get("category", "produce"))
        if stall.get("phone") is not None:
            entry.update(phone=stall["phone"], phoneEvidence=stall.get("phoneEvidence"))
        if 'additionalPhones' in stall:
            entry['additionalPhones'] = stall['additionalPhones']
        entry["photos"] = []
        for number in stall["photos"]:
            meta, original = index[number], manifest[number - 1]
            source_file = source_dir / "originals" / original["title"]
            require(source_file.is_file() and original["id"] == meta["driveId"], 'Photo manifest identity mismatch')
            photo_id = f"photo-{number:03d}"
            basename = "cheongnyangni-20261102-" + str(number).zfill(3)
            photo_url = f"assets/img/stalls/observed/{basename}.jpg"
            full_url = f"assets/img/stalls/observed/{basename}-full.jpg"
            captured = datetime.strptime(meta["capturedAt"], "%Y:%m:%d %H:%M:%S").isoformat() if meta.get("capturedAt") else None
            with Image.open(source_file) as raw:
                image = ImageOps.exif_transpose(raw)
                width, height = image.size
            entry["photos"].append({"id": photo_id, "url": photo_url, "fullUrl": full_url,
                "source": original["url"], "alt": entry["name"] + " 진열대 · 제공받은 현장 사진",
                "credit": "MarketMesh 제공 사진", "capturedAt": captured,
                "captureDateBasis": "EXIF DateTimeOriginal; timezone not recorded" if captured else None,
                "width": width, "height": height, "sha256": hashlib.sha256(source_file.read_bytes()).hexdigest()})
            asset_jobs.append((source_file, ROOT / photo_url, ROOT / full_url))
        entry["prices"] = stall.get("prices", [])
        validate_claims(entry)
        entries.append(entry)
    pack = {"schemaVersion": 1, "reviewedAt": review["reviewedAt"], "priceBasis": "photographed-signs-not-live-prices", "stalls": entries}
    if not dry_run:
        published_path = ROOT / 'assets/data/stall-observations.json'
        if published_path.exists():
            published = json.loads(published_path.read_text())
            # Check the review marker even if other metadata is malformed. This
            # publisher always exports originals and must not undo face privacy.
            privacy_reviewed = any(
                isinstance(photo.get('privacy'), dict) and photo['privacy'].get('status') == 'reviewed'
                for stall in published.get('stalls', []) for photo in stall.get('photos', []))
            require(not privacy_reviewed,
                    'Cannot overwrite a privacy-reviewed published pack with unredacted assets. '
                    'Use the local face-blur workflow; --dry-run remains available.')
        destination.mkdir(parents=True, exist_ok=True)
        written = set()
        for original, thumb, full in asset_jobs:
            if full in written:
                continue
            with Image.open(original) as raw:
                image = ImageOps.exif_transpose(raw).convert("RGB")
                image.save(full, quality=92, optimize=True, exif=b"")
                image.thumbnail((1800, 1800))
                image.save(thumb, quality=86, optimize=True, exif=b"")
            written.add(full)
        published_path.write_text(json.dumps(pack, ensure_ascii=False, indent=2) + "\n")
    print(json.dumps({"stalls": len(entries), "photos": len({p[1] for p in asset_jobs}), "prices": sum(len(s["prices"]) for s in entries), "dry_run": dry_run}))
    return pack


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("review", type=Path)
    parser.add_argument("source_dir", type=Path)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()
    build(args.review, args.source_dir, args.dry_run)
