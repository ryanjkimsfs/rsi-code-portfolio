#!/usr/bin/env python3
"""Refresh curated social previews from unauthenticated originals.

Run: python3 scripts/refresh_social_previews.py
Requires curl (system TLS trust) and Pillow, as used by research_media_sources.py.
Writes only social-previews.json and its deterministic gzip sidecar. Images are
decoded in memory to verify availability/dimensions; never saved or rehosted.
No cookies, login, alternate proxies, generated media or playback-language claims.
Instagram prefers the exact public embed's main image, matched to the original
post link and oEmbed author. Restrictive CORP responses are never promoted.
"""
from collections import Counter
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from html import unescape
from html.parser import HTMLParser
from io import BytesIO
import gzip
import json
from pathlib import Path
import re
import subprocess
from urllib.parse import quote, urlsplit

from PIL import Image

ROOT = Path(__file__).resolve().parents[1]
PACKS = ('market-archive', 'seoul-social-posts', 'media-discovery-20261026')
IDS = {
    'instagram-mangwon-kto-india', 'instagram-gwangjang-baetrip',
    'instagram-mangwon-tteokgalbi-foodies', 'instagram-gyeongdong-kto-DG2v6v1hJGY',
    'instagram-mangwon-kto-Cy0NsjbonXs', 'instagram-tongin-intaco-DMwb3tSPp3L',
    'instagram-namdaemun-baetrip-DLcuxk9S5y5',
    'instagram-gwangjang-sessionrod-DUYUmIcj0bp',
    'tiktok-7188464280075881729', 'tiktok-7157252775460539650',
    'tiktok-7681275140189031688', 'tiktok-7241896447363353863',
    'tiktok-7425629979712458000', 'x-1039300341089484800',
}


class Page(HTMLParser):
    def __init__(self, body):
        super().__init__(convert_charrefs=True)
        self.meta, self.data, self.in_data = {}, '', False
        self.feed(body.decode('utf-8', errors='replace'))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'meta':
            self.meta[attrs.get('property', attrs.get('name', ''))] = attrs.get('content', '')
        if tag == 'script':
            self.in_data = attrs.get('id') == '__UNIVERSAL_DATA_FOR_REHYDRATION__'

    def handle_endtag(self, tag):
        if tag == 'script':
            self.in_data = False

    def handle_data(self, text):
        if self.in_data:
            self.data += text


def same_page(left, right):
    """Ignore only tracking query/fragment and trailing slash, never post identity."""
    a, b = urlsplit(left), urlsplit(right)
    return (a.scheme, a.netloc, a.path.rstrip('/')) == (b.scheme, b.netloc, b.path.rstrip('/'))


class InstagramEmbed(HTMLParser):
    def __init__(self, body, source, author):
        super().__init__(convert_charrefs=True)
        self.source, self.author = source, author
        self.anchor, self.author_matches, self.posters = None, False, []
        self.feed(body.decode('utf-8', errors='replace'))

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        classes = attrs.get('class', '').split()
        if tag == 'a':
            self.anchor = attrs
            if 'Username' in classes and same_page(attrs.get('href', ''), self.author['profileURL']):
                self.author_matches = True
        if tag == 'img' and 'EmbeddedMediaImage' in classes and self.anchor:
            if ('EmbeddedMedia' in self.anchor.get('class', '').split()
                    and same_page(self.anchor.get('href', ''), self.source)
                    and attrs.get('alt') == 'Instagram post shared by ' + self.author['handle']):
                self.posters.append(attrs.get('src', ''))

    def handle_endtag(self, tag):
        if tag == 'a':
            self.anchor = None

    def poster(self):
        candidates = set(filter(None, self.posters))
        return next(iter(candidates)) if self.author_matches and len(candidates) == 1 else ''


def fetch(url, attempts, purpose):
    """Use no curl config, cookies, credentials, retries or TLS exceptions."""
    result = subprocess.run([
        'curl', '-q', '--silent', '--show-error', '--location', '--max-redirs', '3',
        '--max-time', '20', '--connect-timeout', '7', '--max-filesize', '5000000',
        '--proto', '=https', '--proto-redir', '=https',
        '--user-agent', 'PTAS-SocialPreviewAudit/1.0',
        '--write-out', '\n__PTAS_RESPONSE__%{json}\n__PTAS_HEADERS__%{header_json}', url,
    ], capture_output=True, timeout=25)
    body, _, footer = result.stdout.rpartition(b'\n__PTAS_RESPONSE__')
    response_json, _, headers_json = footer.partition(b'\n__PTAS_HEADERS__')
    try:
        response = json.loads(response_json)
        headers = json.loads(headers_json)
    except ValueError:
        response, headers = {}, {}
    attempt = {
        'purpose': purpose, 'evidenceURL': url,
        'httpStatus': response.get('http_code', 0),
        'contentType': (response.get('content_type') or '').split(';')[0],
    }
    for header, field in [('cross-origin-resource-policy', 'crossOriginResourcePolicy'),
                          ('access-control-allow-origin', 'accessControlAllowOrigin')]:
        values = headers.get(header, [])
        if values:
            attempt[field] = ', '.join(values)
    attempts.append(attempt)
    if result.returncode or attempt['httpStatus'] != 200:
        attempt['status'] = 'unavailable'
        attempt['reason'] = result.stderr.decode(errors='replace').strip()[:200] or 'Non-200 response.'
        return b''
    if response.get('url_effective', url) != url:
        attempt['finalURL'] = response['url_effective']
    attempt['status'] = 'available'
    return body


def json_response(url, attempts):
    body = fetch(url, attempts, 'official-oembed')
    try:
        result = json.loads(body)
        return result if isinstance(result, dict) else {}
    except ValueError:
        attempts[-1].update(status='no-json-metadata', reason='No readable public JSON metadata.')
        return {}


def image_info(url, attempts, platform):
    host = urlsplit(url).hostname or ''
    allowed = {
        'instagram': host.endswith('.cdninstagram.com'),
        'tiktok': host.endswith('.tiktokcdn.com') or host.endswith('.tiktokcdn-us.com'),
        'x': host == 'pbs.twimg.com' and urlsplit(url).path.startswith('/media/'),
    }
    if urlsplit(url).scheme != 'https' or not allowed.get(platform):
        return None
    body = fetch(url, attempts, 'original-poster-image')
    if not body or not attempts[-1]['contentType'].startswith('image/'):
        attempts[-1].update(status='image-unavailable', reason='No HTTP 200 image response.')
        return None
    policy = attempts[-1].get('crossOriginResourcePolicy', '')
    if policy.lower() in {'same-origin', 'same-site'}:
        attempts[-1].update(status='browser-policy-blocked',
                            reason='The original CDN response restricts ordinary cross-origin image embedding via CORP: ' + policy)
        return None
    try:
        with Image.open(BytesIO(body)) as image:
            image.load()
            width, height = image.size
        if min(width, height) < 100:
            raise ValueError('Poster unexpectedly small.')
    except (OSError, ValueError, Image.DecompressionBombError) as error:
        attempts[-1].update(status='image-unavailable', reason=str(error)[:200])
        return None
    attempts[-1]['status'] = 'verified-image'
    return {'width': width, 'height': height, 'contentType': attempts[-1]['contentType'],
            'byteLength': len(body), 'crossOriginResourcePolicy': policy or 'not-present',
            'browserVerification': 'not-performed'}


def creator(source, checked, name, handle, profile, evidence, basis):
    return {'status': 'verified', 'sourceURL': source, 'checkedAt': checked,
            'name': name, 'handle': '@' + handle, 'profileURL': profile,
            'evidenceURL': evidence, 'basis': basis}


def refresh(item):
    source, platform = item['url'], item['platform']
    checked = datetime.now(timezone.utc).isoformat(timespec='seconds')
    record = {key: item[key] for key in ('id', 'marketId', 'platform', 'url')}
    # Explicit nulls clear a previously expired poster if this refresh cannot verify it.
    record.update(sourceURL=source, checkedAt=checked, thumbnail=None, thumbnailMetadata=None)
    attempts, author, poster, evidence, basis = [], None, '', source, ''
    try:
        if platform == 'instagram':
            evidence = 'https://www.instagram.com/api/v1/oembed/?url=' + quote(source, safe='')
            data = json_response(evidence, attempts)
            profile = data.get('author_url', '')
            handle = urlsplit(profile).path.strip('/')
            embed = unescape(data.get('html', ''))
            # Bind oEmbed to this exact post, not a recommendation or profile image.
            if source in embed and urlsplit(profile).hostname == 'www.instagram.com' and re.fullmatch(r'[A-Za-z0-9._]+', handle):
                name = data.get('author_name') or handle
                match = re.search(r'A post shared by (.*?) \(@' + re.escape(handle) + r'\)', embed)
                if match:
                    name = re.sub(r'<[^>]+>', '', match.group(1))
                author = creator(source, checked, name, handle, profile, evidence, 'official-oembed-author')
                record['creatorMetadata'] = author
                poster, basis = data.get('thumbnail_url', ''), 'official-oembed-thumbnail'
                embed_url = source.rstrip('/') + '/embed/'
                native = InstagramEmbed(fetch(embed_url, attempts, 'official-post-embed'), source, author)
                native_poster = native.poster()
                if native_poster:
                    poster, evidence, basis = native_poster, embed_url, 'official-embed-html-image'
                    attempts[-1]['note'] = 'Exact EmbeddedMedia post link, Username profile link and EmbeddedMediaImage author alt all match. Avatar and recommended images excluded.'
                else:
                    attempts[-1]['note'] = 'No uniquely identified exact-post/author embed image; oEmbed candidate still requires image and resource-policy checks.'
        elif platform == 'tiktok':
            endpoint = 'https://www.tiktok.com/oembed?url=' + quote(source, safe='')
            data = json_response(endpoint, attempts)
            if not data.get('thumbnail_url'):
                attempts[-1]['note'] = 'oEmbed supplies player markup but no thumbnail or author fields.'
            page = Page(fetch(source, attempts, 'original-post-page'))
            state = json.loads(page.data or '{}')
            post = state.get('__DEFAULT_SCOPE__', {}).get('webapp.video-detail', {}).get('itemInfo', {}).get('itemStruct', {})
            expected = re.fullmatch(r'/@([^/]+)/video/(\d+)', urlsplit(source).path)
            user = post.get('author', {})
            if expected and post.get('id') == expected[2] and user.get('uniqueId') == expected[1] and user.get('nickname'):
                handle = user['uniqueId']
                profile = 'https://www.tiktok.com/@' + handle
                author = creator(source, checked, user['nickname'], handle, profile, source, 'original-page-itemStruct.author')
                poster = post.get('video', {}).get('cover', '')
                basis = 'original-page-itemStruct.video.cover'
        elif platform == 'x':
            endpoint = 'https://publish.twitter.com/oembed?url=' + quote(source, safe='') + '&omit_script=true'
            data = json_response(endpoint, attempts)
            profile = data.get('author_url', '')
            handle = urlsplit(profile).path.strip('/')
            if data.get('url') == source and profile == source.split('/status/')[0] and data.get('author_name'):
                author = creator(source, checked, data['author_name'], handle, profile, endpoint, 'official-oembed-author')
            if not data.get('thumbnail_url'):
                attempts[-1]['note'] = 'oEmbed verifies the author but supplies no thumbnail.'
            page = Page(fetch(source, attempts, 'original-post-page'))
            if author and page.meta.get('og:url') == source and page.meta.get('twitter:creator') == author['handle']:
                poster = page.meta.get('og:image', '')
                basis = 'original-page-og:image'
        if author:
            record['creatorMetadata'] = author
        details = image_info(poster, attempts, platform) if poster and author else None
        if details:
            record['thumbnail'] = poster
            record['thumbnailMetadata'] = {
                'status': 'verified', 'kind': 'social-post-poster', 'url': poster,
                'sourceURL': source, 'checkedAt': checked, 'basis': basis,
                'evidenceURL': evidence, 'credit': author['name'] + ' · ' + author['handle'],
                'creditBasis': 'Exact post author verified from official public metadata; photographer not separately inferred.',
                'alt': 'Original post image · ' + author['name'], **details,
                'temporaryURL': platform in {'instagram', 'tiktok'},
                'evidence': 'The exact original post metadata supplies this unchanged image URL. '
                            'The unauthenticated image returned HTTP 200 and was decoded in memory to verify its actual dimensions. '
                            'The response did not restrict cross-origin embedding via same-origin or same-site CORP. Browser rendering was not tested by this script. '
                            'No image file was saved. A poster does not establish spoken, subtitle or on-screen language.',
            }
    except (ValueError, KeyError, TypeError, subprocess.TimeoutExpired, OSError) as error:
        attempts.append({'purpose': 'preview-refresh', 'status': 'unavailable', 'reason': str(error)[:200]})
    status = 'verified-poster-and-creator' if record['thumbnail'] else ('verified-creator-only' if record.get('creatorMetadata') else 'unavailable')
    record['previewAudit'] = {'sourceURL': source, 'checkedAt': checked, 'status': status, 'attempts': attempts}
    if not record['thumbnail']:
        record['previewAudit']['reason'] = 'No publicly accessible original poster was verified; retain the source link without a substitute image.'
    return record


def main():
    items = [item for name in PACKS
             for item in json.loads((ROOT / f'assets/data/{name}.json').read_text()).get('links', [])
             if item.get('id') in IDS]
    if len(items) != 14 or {item['id'] for item in items} != IDS:
        raise SystemExit('Expected exactly the existing 14 post IDs; source records changed. No output written.')
    counts = Counter(item['platform'] for item in items)
    if counts != {'instagram': 8, 'tiktok': 5, 'x': 1}:
        raise SystemExit('Unexpected platform counts. No output written.')
    for name in ('market-visits-social', 'social-expansion-x', 'social-expansion-tiktok'):
        additions = ROOT / f'assets/data/{name}.json'
        if additions.exists():
            items.extend(item for item in json.loads(additions.read_text()).get('links', [])
                         if item.get('platform') in {'instagram', 'tiktok', 'x'}
                         and item.get('kind') == 'social-post')
    if len({item['id'] for item in items}) != len(items) or len({item['url'] for item in items}) != len(items):
        raise SystemExit('Duplicate curated social identity. No output written.')
    counts = Counter(item['platform'] for item in items)
    for item in items:
        if item.get('sourceURL', item['url']) != item['url']:
            raise SystemExit('Conflicting exact source identity. No output written.')
    with ThreadPoolExecutor(max_workers=3) as pool:
        overrides = list(pool.map(refresh, items))
    per_platform = {}
    for platform in counts:
        group = [item for item in overrides if item['platform'] == platform]
        per_platform[platform] = {'records': len(group),
                                  'verifiedPosters': sum(bool(item['thumbnail']) for item in group),
                                  'verifiedCreators': sum('creatorMetadata' in item for item in group)}
    coverage = {
        'status': 'completed-bounded-refresh', 'records': len(overrides), 'byPlatform': per_platform,
        'verifiedPosters': sum(bool(item['thumbnail']) for item in overrides),
        'verifiedCreators': sum('creatorMetadata' in item for item in overrides),
        'verifiedAvatars': 0, 'playbackLanguageVerified': 0,
        'browserPolicyBlockedResponses': sum(attempt['status'] == 'browser-policy-blocked'
                                             for item in overrides for attempt in item['previewAudit']['attempts']),
        'failures': [{'id': item['id'], 'sourceURL': item['sourceURL'], 'status': item['previewAudit']['status'],
                      'reason': item['previewAudit'].get('reason', '')}
                     for item in overrides if item['previewAudit']['status'] != 'verified-poster-and-creator'],
        'limitations': [
            'Only curated Instagram, TikTok and X post IDs from the original and expansion packs are refreshed; no new posts or official channel records are discovered.',
            'Instagram and TikTok CDN URLs are temporary and can expire or reject browser hotlinks. Re-run this script to refresh them; keep the source-link fallback.',
            'HTTP/image decoding verifies server-side availability at checkedAt, not browser rendering or future availability.',
            'Instagram prefers the exact author-matched EmbeddedMediaImage from public /embed/ HTML. A same-origin or same-site CORP image is excluded even when HTTP 200; no referrer is forged to bypass that policy.',
            'Creator verification means exact-post authorship, not a platform verification badge. No avatars are inferred or added.',
            'Existing language, caption-only evidence, media type and playback eligibility are unchanged. No audio, subtitle or on-screen language is verified.',
            'Only public official pages/oEmbed and their original image URLs are used. No login, credentials, cookie jar, access bypass, media rehosting or substitute images.',
        ],
        'rerun': 'python3 scripts/refresh_social_previews.py',
    }
    pack = {'checkedAt': datetime.now(timezone.utc).isoformat(timespec='seconds'),
            'policy': 'Apply overrides only when id, marketId and sourceURL exactly match the existing record URL. Preview metadata does not change playback-language policy.',
            'posts': [], 'links': [], 'overrides': overrides, 'coverage': coverage}
    output = ROOT / 'assets/data/social-previews.json'
    payload = (json.dumps(pack, ensure_ascii=False, indent=2) + '\n').encode('utf-8')
    output.write_bytes(payload)
    output.with_suffix('.json.gz').write_bytes(gzip.compress(payload, compresslevel=9, mtime=0))
    print(json.dumps({'output': str(output), **coverage}, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    main()
