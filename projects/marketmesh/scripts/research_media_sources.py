#!/usr/bin/env python3
"""Bounded public article-image audit. No credentials, image files or generated media.

Run: python3 scripts/research_media_sources.py --output /tmp/media-image-audit.json
Candidates require review before copying to the discovery pack. An og:image alone
does not qualify: it must also occur in a page image tag. Mediahub additionally
supports full-width article-body images, excluding its small related-story images.
curl uses system TLS trust. Failures remain explicit audit results.
"""
import argparse
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html.parser import HTMLParser
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import quote, urljoin, urlsplit
from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
FILES = ['market-archive', 'seoul-social-posts', 'seoul-media-en',
         'seoul-media-ko', 'seoul-media-world', 'media-expansion-national']
SOCIAL = {'instagram.com', 'www.instagram.com', 'pf.kakao.com', 'blog.naver.com'}
DECORATION = re.compile(r'logo|favicon|sprite|banner|default[_-]|no[_-]?image|icon|sns[_-]|og[_-]?default', re.I)


class Page(HTMLParser):
    def __init__(self, body, url):
        super().__init__(convert_charrefs=True)
        self.url, self.meta, self.images, self.text = url, {}, [], []
        self.script = None
        self.style = False
        self.feed(body)

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.meta[attrs.get('property', attrs.get('name', '')).lower()] = attrs.get('content', '')
        if tag == 'img':
            src = attrs.get('data-src') or attrs.get('data-original') or attrs.get('src')
            if src:
                self.images.append({'url': urljoin(self.url, src), 'alt': attrs.get('alt', ''),
                                    'width': attrs.get('width', '')})
        if tag == 'script':
            self.script = True
        if tag == 'style':
            self.style = True

    def handle_endtag(self, tag):
        if tag == 'script':
            self.script = None
        if tag == 'style':
            self.style = False

    def handle_data(self, data):
        if self.script is None and not self.style and data.strip():
            self.text.append(' '.join(data.split()))

    def candidate(self):
        image = urljoin(self.url, self.meta.get('og:image', self.meta.get('twitter:image', '')))
        if image != self.url and not DECORATION.search(urlsplit(image).path) and urlsplit(image).scheme in {'https', 'http'}:
            for img in self.images:
                if img['url'] == image:
                    return {**img, 'basis': 'og:image+page-image'}
        # Mediahub marks article-body photographs at full width; its related-story
        # thumbnails use small pixel widths and must never stand in for the article.
        if urlsplit(self.url).hostname == 'mediahub.seoul.go.kr':
            for img in self.images:
                if img['width'] == '100%' and '/uploads/mediahub/' in img['url'] and not DECORATION.search(img['url']):
                    return {**img, 'basis': 'article-body-image'}
        return None


def fetch(url):
    result = subprocess.run(['curl', '--silent', '--show-error', '--location',
                             '--max-time', '18', '--connect-timeout', '7',
                             '--max-filesize', '3000000', '--proto', '=http,https',
                             '--proto-redir', '=http,https',
                             '--user-agent', 'MarketMesh-PublicSourceAudit/1.0',
                             '--write-out', '\n%{json}', url], capture_output=True)
    body, _, footer = result.stdout.rpartition(b'\n')
    try:
        meta = json.loads(footer)
    except ValueError:
        meta = {}
    if result.returncode or meta.get('http_code') != 200:
        return None, meta, result.stderr.decode(errors='replace').strip()[:250]
    return body, meta, ''


def links():
    return [dict(item, pack=name) for name in FILES
            for item in json.loads((ROOT / f'assets/data/{name}.json').read_text()).get('links', [])]


def audit(item):
    url = item['url']
    record = {key: item[key] for key in ['id', 'marketId', 'pack'] if key in item}
    record.update(sourceURL=url, checkedAt=datetime.now(timezone.utc).isoformat(timespec='seconds'))
    if urlsplit(url).hostname in SOCIAL and not item.get('thumbnail'):
        return dict(record, status='not-article', reason='Social post/channel; no article thumbnail inferred.')
    body, response, error = fetch(url)
    record.update(httpStatus=response.get('http_code', 0), finalURL=response.get('url_effective', url))
    if body is None:
        return dict(record, status='unavailable', reason=error or 'Non-200 public response.')
    if 'html' not in response.get('content_type', ''):
        return dict(record, status='no-image', reason='Source did not return HTML.')
    page = Page(body.decode('utf-8', errors='replace'), record['finalURL'])
    candidate = page.candidate()
    if not candidate:
        return dict(record, status='no-confirmed-image', reason='No non-logo og:image also present as a page image.')
    image_body, image_response, error = fetch(candidate['url'])
    mime = image_response.get('content_type', '').split(';')[0]
    mime = {'image/jpg': 'image/jpeg', 'image/x-ms-bmp': 'image/bmp'}.get(mime, mime)
    if image_body is None or mime not in {'image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif', 'image/bmp'}:
        return dict(record, status='image-unavailable', reason=error or 'Image did not return a supported image MIME type.', candidate=candidate)
    try:
        with Image.open(BytesIO(image_body)) as original:
            width, height = original.size
    except (OSError, ValueError):
        return dict(record, status='image-unavailable', reason='Image response could not be decoded.', candidate=candidate)
    record.update(status='candidate-review', candidate={**candidate, 'contentType': mime,
                  'width': width, 'height': height,
                  'byteLength': len(image_body), 'credit': item.get('publisher', ''),
                  'creditBasis': 'source-publisher; photographer not inferred'},
                  pageTitle=page.meta.get('og:title', ''),
                  context=' '.join(page.text)[:2200])
    return record


def audit_poster(item):
    endpoint = 'https://www.instagram.com/api/v1/oembed/?url=' + quote(item['url'], safe='')
    record = {'id': item['id'], 'marketId': item['marketId'], 'sourceURL': item['url'],
              'evidenceURL': endpoint, 'checkedAt': datetime.now(timezone.utc).isoformat(timespec='seconds')}
    body, _, error = fetch(endpoint)
    try:
        metadata = json.loads(body) if body else {}
    except ValueError:
        metadata = {}
    thumbnail = metadata.get('thumbnail_url', '')
    if urlsplit(thumbnail).scheme != 'https':
        return dict(record, status='unavailable', reason=error or 'No public oEmbed thumbnail returned.')
    image_body, response, error = fetch(thumbnail)
    try:
        with Image.open(BytesIO(image_body or b'')) as image:
            image.load()
            width, height = image.size
    except (OSError, ValueError):
        return dict(record, status='image-unavailable', reason=error or 'Image could not be decoded.')
    return dict(record, status='candidate-review', thumbnail=thumbnail, width=width, height=height,
                contentType=response.get('content_type'), credit=metadata.get('author_name') or item.get('publisher'),
                basis='official-oembed-thumbnail', temporaryURL=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output', type=Path, required=True)
    parser.add_argument('--workers', type=int, default=8, choices=range(1, 13))
    parser.add_argument('--social-posters', action='store_true', help='Check original Instagram oEmbed posters instead of article images.')
    args = parser.parse_args()
    with ThreadPoolExecutor(max_workers=args.workers) as pool:
        items = links()
        if args.social_posters:
            items = [item for item in items if item.get('platform') == 'instagram']
        results = list(pool.map(audit_poster if args.social_posters else audit, items))
    args.output.write_text(json.dumps(results, ensure_ascii=False, indent=2) + '\n')
    from collections import Counter
    print(json.dumps({'records': len(results), 'statuses': dict(Counter(x['status'] for x in results)),
                      'output': str(args.output)}, ensure_ascii=False))


if __name__ == '__main__':
    main()
