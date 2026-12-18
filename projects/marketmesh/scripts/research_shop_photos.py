#!/usr/bin/env python3
"""Read primary shop pages or recheck the curated photo pack. Never saves images.

Inspection is a research aid, not an automatic photo approval. A human/agent must
read the named shop's page and inspect its photograph before adding an entry.
Uses curl's system certificate trust; does not disable TLS verification.
"""
import argparse
from collections import defaultdict
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import parse_qs, urljoin, urlsplit

ROOT = Path(__file__).resolve().parents[1]
PACK = ROOT / 'assets/data/shop-photography.json'
VENDOR_FILES = ['seoul-market-profiles', 'vendor-research-seoul',
                'vendor-research-wonju', 'vendor-research-national',
                'vendor-research-yeongdeungpo', 'vendor-expansion-wonju',
                'vendor-expansion-seoul', 'vendor-expansion-metro',
                'vendor-expansion-regions']

# Exact URLs inspected visually in the browser on 2026-10-26. New candidates
# require a new visual review, even if they pass HTTP and page-identity checks.
VISUALLY_REVIEWED = {
    'https://www.namdaemunmarket.co.kr/upload_files/food/152600171617.jpg',
    'https://www.namdaemunmarket.co.kr/upload_files/food/152481375523.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/27a0b59d4c809.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/4c2980d566a46.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/0c8a97a6b976a.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/b0692231c964b.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/1f75b5859eb16.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/e1531d2d05d10.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/07677186c905f.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/f12979bd6c696.jpg',
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/0f76d9b7fb8f6.jpg',
    'https://api.cdn.visitjeju.net/photomng/imgpath/202201/04/78f143c0-51a5-426f-9061-b1bd132fb5c8.webp',
    'https://api.cdn.visitjeju.net/photomng/imgpath/202201/04/0c330fe3-5117-4418-9e34-89ee4e672018.webp',
    'https://api.cdn.visitjeju.net/photomng/imgpath/202203/10/14c83df0-e95d-4e83-8b50-92bc709f37e1.webp',
    'https://api.cdn.visitjeju.net/photomng/imgpath/202201/04/7e5d598d-7def-4928-97f5-1c957ca91235.webp',
    'https://msmarket.kr/data/shops/s21/68/mr_l.jpg?dmy=1793025222',
    'https://ymsijang.com/data/file/ym01_shop/982298749_yTMDg37U_0d629580f0adc720ebba3c6445f7b7a53cc05b4c.jpg',
    'https://ymsijang.com/data/file/ym01_shop/982298749_Ha8QnrJZ_f801ec2a51cc199cd4bd4dd46627bab0bc57300d.jpg',
    'https://ymsijang.com/data/file/ym01_shop/982298749_GncaIv5N_e7401658d26457a2014008dea4d8fd1ab91a04db.jpg',
}

# Additional URLs inspected individually in CUA screenshots on 2026-10-26.
# These are observations, not approvals inferred from file paths or HTTP 200.
VISUAL_REVIEW_NOTES = {
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/c574f3760f3b8.jpg': ('storefront', '민영활어공장 sign above a sushi display counter.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/b265fdad420fa.jpg': ('storefront', '석규네 수제한과 sign and packaged confectionery counter.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/9be47403d1c01.jpg': ('storefront', '엄마손 counter with its yellow sign and packed mini gimbap; neighboring upper fascia is not the shop identity.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/76f03292d5e74.jpg': ('storefront', '원당수제고로케 sign and glass croquette display with customers.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/32641c24dda75.jpg': ('storefront', '오공찬 sign and refrigerated side-dish counter.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/0aca64978b1f8.jpg': ('storefront', '망원고로케 sign, shop-name hanging sign and croquette counter.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/2a4d6305f8292.jpg': ('storefront', '서울축산 sign and refrigerated meat display cases.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/f1c51e4af118c.jpg': ('vendor-goods', 'Seafood tanks and packed seafood in the exact vendor page body; no readable shop sign in this frame.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/8e5fa314fa0fa.jpg': ('storefront', '마당쇠 sign over a counter with oil bottles, sacks and dry goods.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/ede01129b1e90.jpg': ('vendor-goods', 'Pears and peaches in a fruit display photographed for 진영청과; not a storefront view.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/7df8ccbb055fc.jpg': ('storefront', '풍년 고추·참기름 sign over oil bottles, grain sacks and dried peppers.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/03a548af3d090.jpg': ('storefront', '망원 떡갈비 signs above the cooking counter.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/f7c69a62e47f7.jpeg': ('storefront', '훈이네 빈대떡 banner above a counter with seated diners.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/6f4427d8ad1b2.jpg': ('storefront', '부산대원어묵 sign above the fish-cake and skewer counter.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/2dcf4d5773e3b.jpg': ('storefront', '엄마손반찬 sign above trays of prepared side dishes.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/99af33a9acd1d.jpeg': ('storefront', '모자나라 sign above racks of hats and a counter of socks.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/a0f366e28a40e.jpg': ('storefront', 'BYC 망원상회 sign and clothing displays at the entrance.'),
    'https://cdn.imweb.me/upload/S20250716cde2ed46b87b5/2fdbc85dfd936.jpg': ('storefront', 'TRY storefront with underwear, socks and other clothing displays.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/147636060623.jpg': ('vendor-goods', 'Steamed dumplings on trays at 가메골손왕만두, from its own official gallery.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/147635879431.jpg': ('vendor-goods', 'A bowl of meat soup with scallions and side dishes, from 진주집 official gallery.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/152472196110.png': ('storefront', '대도식당 entrance with its red shop sign and address plaque 12-15.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/149136016479.jpg': ('vendor-goods', 'A metal bowl of chicken soup with scallions and kimchi, from 닭진미 강원집 gallery.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/149135989923.jpg': ('vendor-goods', 'Hotteok pancakes cooking on a griddle in 김진호 호떡 official gallery.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/147636137887.jpg': ('vendor-goods', 'A shop counter with doughnuts, twisted doughnuts and dumplings in 왕산골 왕만두 gallery.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/147636102098.jpg': ('vendor-goods', 'Hotteok pancakes frying on a griddle in 야채호떡 official gallery.'),
    'https://www.namdaemunmarket.co.kr/upload_files/food/147636077734.jpg': ('vendor-goods', 'A bowl of cold noodles topped with cucumber and half an egg, from 부원면옥 official gallery.'),
    'https://api.cdn.visitjeju.net/photomng/imgpath/201910/28/320621e5-173e-43ce-aa02-5647a651e783.webp': ('vendor-goods', 'Fried chicken pieces and cylindrical rice cakes on serving paper, attributed to 한라통닭 by VisitJeju gallery and alt.'),
}
VISUALLY_REVIEWED.update(VISUAL_REVIEW_NOTES)


def vendors():
    return {v['id']: v for name in VENDOR_FILES
            for v in json.loads((ROOT / f'assets/data/{name}.json').read_text())['vendors']}


class Page(HTMLParser):
    def __init__(self, body, url):
        super().__init__(convert_charrefs=True)
        self.url, self.images, self.links, self.meta = url, [], [], {}
        self.text, self.headings, self.bold, self.stack = [], [], [], []
        self.feed(body)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.meta[attrs.get('property', attrs.get('name', ''))] = attrs.get('content', '')
        if tag == 'img' and attrs.get('src'):
            self.images.append({**attrs, 'url': urljoin(self.url, attrs['src'])})
        if tag == 'a' and attrs.get('href'):
            self.links.append(urljoin(self.url, attrs['href']))
        if tag not in {'img', 'meta', 'link', 'input', 'br', 'hr', 'source', 'area', 'wbr'}:
            self.stack.append(tag)

    def handle_endtag(self, tag):
        if tag in self.stack:
            self.stack = self.stack[:len(self.stack) - 1 - self.stack[::-1].index(tag)]

    def handle_data(self, data):
        if not any(tag in self.stack for tag in ['script', 'style', 'noscript']):
            data = ' '.join(data.split())
            if data:
                self.text.append(data)
                if any(tag in self.stack for tag in ['title', 'h1', 'h2', 'h3', 'h4']):
                    self.headings.append(data)
                if 'b' in self.stack:
                    self.bold.append(data)

    def candidates(self):
        # Only editorial/shop-content locations; exclude sitewide og:image logos.
        return [img for img in self.images if any([
            '/upload_files/food/' in img['url'],
            '/upload_files/company/' in img['url'],
            'fr-dii' in img.get('class', '').split(),
            '/data/shops/' in img['url'],
            '/data/file/ym01_shop/' in img['url'],
            'gallery-image' in img.get('class', '').split(),
        ])]


def read_url(url, image=False):
    if urlsplit(url).scheme != 'https':
        raise ValueError('HTTPS required')
    args = ['curl', '--silent', '--show-error', '--location', '--fail',
            '--proto', '=https', '--proto-redir', '=https', '--max-time', '25',
            '--max-filesize', '15000000', '--write-out', '\n%{json}', url]
    if image:
        args[1:1] = ['--output', '/dev/null']
    result = subprocess.run(args, capture_output=True, check=False)
    if result.returncode:
        raise RuntimeError(result.stderr.decode(errors='replace').strip())
    body, metadata = result.stdout.rsplit(b'\n', 1)
    meta = json.loads(metadata)
    response = {k: meta.get(k) for k in ['http_code', 'content_type', 'url_effective', 'size_download']}
    if response['http_code'] != 200 or urlsplit(response['url_effective']).scheme != 'https':
        raise ValueError(f'Unusable response: {response}')
    expected = 'image/' if image else 'text/html'
    if not (response['content_type'] or '').lower().startswith(expected):
        raise ValueError(f'Expected {expected}: {response}')
    return body.decode('utf-8', errors='replace'), response


def normalize(value):
    return re.sub(r'\s+', '', value)


def same_image(left, right):
    # Myeongseo supplies a fresh dmy cache-busting timestamp on every page GET.
    a, b = urlsplit(left), urlsplit(right)
    if a.hostname == b.hostname == 'msmarket.kr':
        return (a.scheme, a.netloc, a.path) == (b.scheme, b.netloc, b.path)
    return left == right


def discover(max_pages=400):
    """Inspect each existing source URL once; candidates still need visual review.

    Sequential per host, four hosts at a time. Two failed requests stop that
    host; no retries, guessed image paths, thumbnail approval or image downloads.
    """
    catalog = vendors()
    sources = defaultdict(list)
    for vendor in catalog.values():
        sources[vendor['source']['url']].append(vendor)
    hosts = defaultdict(list)
    for url, shops in list(sources.items())[:max_pages]:
        hosts[urlsplit(url).hostname].append((url, shops))

    def host_pages(items):
        results, failures = [], 0
        for url, shops in items:
            base = {'source': url, 'vendorIds': [shop['id'] for shop in shops]}
            if failures >= 2:
                results.append(dict(base, requested=False, reason='host stopped after two failures'))
                continue
            if urlsplit(url).scheme != 'https' or urlsplit(url).path.lower().endswith(('.pdf', '.csv')):
                results.append(dict(base, requested=False, reason='not an HTTPS HTML shop page'))
                continue
            try:
                body, response = read_url(url)
                page = Page(body, url)
                title = page.meta.get('og:title', '') + ' '.join(page.headings)
                detail_links = []
                # Follow only detail links actually in a named directory. No
                # association or photo is approved by this discovery step.
                for link in dict.fromkeys(page.links):
                    parsed = urlsplit(link)
                    if parsed.hostname == 'www.namdaemunmarket.co.kr' and parsed.path in ('/02_buy/view.php', '/03_eat/view.php'):
                        sid = parse_qs(parsed.query).get('sid', [''])[0]
                        matched = [shop['id'] for shop in shops if shop['id'].endswith('-' + sid)] if sid else []
                        if matched:
                            detail_links.append({'url': link, 'vendorIds': matched})
                results.append(dict(base, requested=True, response=response,
                    pageTitle=page.meta.get('og:title') or ' / '.join(page.headings[:8]),
                    exactNameInHeading=[shop['id'] for shop in shops if normalize(shop['name']) in normalize(title)],
                    candidates=page.candidates(), candidateCount=len(page.candidates()),
                    detailLinks=detail_links))
            except (RuntimeError, ValueError) as error:
                failures += 1
                results.append(dict(base, requested=True, error=str(error)))
        return results

    with ThreadPoolExecutor(max_workers=4) as pool:
        checks = [check for batch in pool.map(host_pages, hosts.values()) for check in batch]
    return {'checkedAt': datetime.now(timezone.utc).isoformat(), 'curatedVendors': len(catalog),
            'uniqueSourceURLs': len(sources), 'selectedURLs': len(checks),
            'requestedURLs': sum(check['requested'] for check in checks),
            'successfulHTMLPages': sum('response' in check for check in checks),
            'pagesWithCandidates': sum(bool(check.get('candidateCount')) for check in checks),
            'method': 'One request per existing unique source URL; four host queues, sequential per host; no retries, stop host after two failures. Candidate detection is selective, not an exhaustive image audit or approval.',
            'checks': checks}


def verify_entry(entry):
    try:
        body, response = read_url(entry['image']['source'])
        page = Page(body, entry['image']['source'])
        text = normalize(' '.join(page.text))
        matching = [img for img in page.candidates() if same_image(img['url'], entry['image']['url'])]
        identity = normalize(entry['name']) in text
        title_match = normalize(entry['name']) in normalize(page.meta.get('og:title', '') + ' '.join(page.headings))
        table_match = urlsplit(page.url).hostname == 'msmarket.kr' and any(normalize(entry['name']) == normalize(b) for b in page.bold)
        visually_reviewed = entry['image']['url'] in VISUALLY_REVIEWED
        _, image_response = read_url(entry['image']['url'], image=True)
        canonical = vendors().get(entry['vendorId'])
        valid_id = bool(canonical and canonical['marketId'] == entry['marketId'] and canonical['name'] == entry['name'])
        summary = not entry.get('summary') or normalize(entry['summary']) in text
        subject_type, subject = VISUAL_REVIEW_NOTES.get(entry['image']['url'], ('storefront', 'Named storefront or vendor-specific stall; not a market overview, mascot or logo.'))
        source_address = None
        if urlsplit(page.url).hostname == 'www.namdaemunmarket.co.kr' and '/view.php' in page.url:
            label = '위치' if '/03_eat/' in page.url else '주소'
            if label in page.text:
                source_address = page.text[page.text.index(label) + 1]
        return {'vendorId': entry['vendorId'], 'name': entry['name'],
                'source': entry['image']['source'], 'sourceResponse': response,
                'pageTitle': page.meta.get('og:title') or ' / '.join(page.headings[:5]),
                'nameInVisibleText': identity, 'canonicalIdentity': valid_id,
                'identityBasis': 'page-title-or-heading' if title_match else 'named-shop-table' if table_match else None,
                'imageInShopContent': bool(matching),
                'sourceImageAlt': matching[0].get('alt', '') if matching else '',
                'visualReview': {'reviewed': visually_reviewed, 'checkedAt': '2026-10-26' if visually_reviewed else None,
                                 'subjectType': subject_type, 'subject': subject,
                                 'method': 'CUA individual image screenshot plus exact named primary-page gallery matching',
                                 'browser': 'Chrome CUA; requested browser 3 unavailable in current inventory' if entry['image']['url'] in VISUAL_REVIEW_NOTES else 'Prior CUA browser review'},
                'curatedAddress': canonical.get('address') if canonical else None,
                'sourceAddress': source_address,
                'summaryInVisibleText': summary, 'image': image_response,
                'passed': identity and (title_match or table_match) and valid_id and bool(matching) and summary and visually_reviewed}
    except (RuntimeError, ValueError, KeyError) as error:
        return {'vendorId': entry['vendorId'], 'passed': False, 'error': str(error)}


def inspect(ids):
    catalog = vendors()
    for vendor_id in ids:
        v = catalog[vendor_id]
        body, _ = read_url(v['source']['url'])
        page = Page(body, v['source']['url'])
        # Follow only a link actually present in the official directory.
        if 'ymsijang.com' in page.url:
            for link in dict.fromkeys(page.links):
                if re.search(r'/ym01_shop/\d+$', link):
                    detail_body, _ = read_url(link)
                    detail = Page(detail_body, link)
                    if normalize(v['name']) in normalize(' '.join(detail.headings[:8])):
                        page = detail
                        break
        visible = ' | '.join(page.text)
        position = visible.find(v['name'])
        print(json.dumps({'vendorId': vendor_id, 'name': v['name'], 'url': page.url,
                          'title': page.meta.get('og:title'), 'headings': page.headings,
                          'textNearName': visible[max(0, position - 80):position + 1300],
                          'candidates': page.candidates()}, ensure_ascii=False))


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--inspect', nargs='+', metavar='VENDOR_ID')
    parser.add_argument('--verify', action='store_true')
    parser.add_argument('--discover', action='store_true', help='Scan existing unique vendor source URLs; never approve images')
    parser.add_argument('--max-pages', type=int, default=400)
    parser.add_argument('--report', type=Path, help='Write live checks to the allowed research report')
    args = parser.parse_args()
    if args.inspect:
        inspect(args.inspect)
    elif args.discover:
        discovery = discover(args.max_pages)
        if args.report:
            allowed = ROOT / 'assets/data/research/shop-photography-report.json'
            if args.report.resolve() != allowed.resolve():
                parser.error('--report must be assets/data/research/shop-photography-report.json')
            report = json.loads(allowed.read_text()) if allowed.exists() else {}
            report['discovery'] = discovery
            allowed.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
        print(json.dumps({key: value for key, value in discovery.items() if key != 'checks'}, ensure_ascii=False, indent=2))
    elif args.verify:
        pack = json.loads(PACK.read_text())
        with ThreadPoolExecutor(max_workers=4) as pool:
            checks = list(pool.map(verify_entry, pack['shops']))
        previous = json.loads(args.report.read_text()) if args.report and args.report.exists() else {}
        report = {'checkedAt': datetime.now(timezone.utc).isoformat(),
                  'method': 'Primary pages read; selected shop-content image matched to exact canonical name/market. Exact image URLs were visually inspected in browser on 2026-10-26; live recheck does not repeat visual review. HTTPS GET checks discard image bodies.',
                  'coverage': {'curatedVendors': len(vendors()), 'photographedShops': len(checks),
                               'markets': len({s['marketId'] for s in pack['shops']}),
                               'passed': sum(bool(s['passed']) for s in checks),
                               'shopsWithCuratedAddress': sum(bool(s.get('curatedAddress')) for s in checks),
                               'shopsWithAddressReadFromPhotoSource': sum(bool(s.get('sourceAddress')) for s in checks)},
                  'limits': ['Broad selective research, not an exhaustive audit of every vendor.',
                             'Publisher credit identifies the primary publisher; no reuse license was established.',
                             'CheckedAt is research time, not capture time or confirmation of current trading, stock, prices or hours.',
                             'Remote availability and browser hotlink behavior can change. No images are mirrored or downloaded to disk.',
                             'English summaries translate the cited Korean goods text; brand names are retained in Korean.',
                             'Address fields in this report are cited text or existing curated values, not new geocodes. Mangwon association-office footer addresses are never assigned to individual shops.',
                             'Wonju list exposes market floor-plan images, not shop photos; these were excluded.',
                             'Incheon Bupyeong direct source reset the connection; omitted. Yeongdeungpo source returned an app shell without attributable photos; omitted.',
                             'Mangwon og:image is shared branding and was excluded; article-body photographs were used.',
                             'Myeongseo duck-wings page had no shop image. Dubu Nara returned a generic market mascot at a seemingly shop-specific mr_l.jpg path; visual inspection caught it and it was excluded.',
                             'Actual vendor food photographs are included only from that exact named shop gallery and labelled vendor-goods; storefront and product views are distinguished in visualReview and image alt. Promotional product art is not approved.',
                             'Yongmun shop text supplies names and photos but no goods; summaries and English translations were omitted rather than inferred from brand names.'],
                  'checks': checks}
        for field in ['discovery', 'additionalBatch', 'visualRejections']:
            if field in previous:
                report[field] = previous[field]
        if 'additionalBatch' in report:
            added_ids = set(report['additionalBatch']['vendorIds'])
            report['additionalBatch']['shopsWithCuratedAddress'] = sum(bool(check.get('curatedAddress')) for check in checks if check['vendorId'] in added_ids)
            report['additionalBatch']['shopsWithAddressReadFromPhotoSource'] = sum(bool(check.get('sourceAddress')) for check in checks if check['vendorId'] in added_ids)
        if args.report:
            allowed = ROOT / 'assets/data/research/shop-photography-report.json'
            if args.report.resolve() != allowed.resolve():
                parser.error('--report must be assets/data/research/shop-photography-report.json')
            allowed.parent.mkdir(parents=True, exist_ok=True)
            allowed.write_text(json.dumps(report, ensure_ascii=False, indent=2) + '\n')
        print(json.dumps(report, ensure_ascii=False, indent=2))
        raise SystemExit(0 if all(c['passed'] for c in checks) else 1)
    else:
        parser.print_help()


if __name__ == '__main__':
    main()
