// Offline contract tests: no network, API writes, or production data.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const test = require('node:test');

const root = path.resolve(__dirname, '..');
const NOW = Date.parse('2026-11-18T12:00:00Z');
const DAY = 86400000;
const iso = value => new Date(value).toISOString();
const copy = value => JSON.parse(JSON.stringify(value));
const marketA = { id: 'kr-fixture-a', legacyId: 'old-a', name: '중앙시장', province: '서울', district: 'A', address: 'A', lat: 37, lng: 127 };
const marketB = { ...marketA, id: 'kr-fixture-b', legacyId: 'old-b', district: 'B', address: 'B' };
const curatedVideo = {
  id: 'curated-video', marketId: marketA.id, platform: 'youtube', videoId: 'static00001',
  source: 'https://www.youtube.com/watch?v=static00001', title: 'Curated video', author: 'Curated creator',
  language: 'ko', languageBasis: 'transcript', languageEvidence: 'Reviewed transcript', publishedAt: '2020-01-02',
  featuredVisit: { evidenceURL: 'https://www.youtube.com/watch?v=static00001', basis: 'source', evidence: 'Reviewed visit', people: [{ name: 'Curated visitor' }] }
};
const curatedArticle = {
  id: 'curated-article', marketId: marketA.id, kind: 'article', language: 'ko', languageBasis: 'article-text',
  languageEvidence: 'Reviewed original', title: 'Curated article', url: 'https://news.example/curated', publishedAt: '2020-01-02'
};
function video(overrides = {}) {
  return {
    id: 'automated-video', marketId: marketA.id, provider: 'youtube', platform: 'youtube', videoId: 'auto0000001',
    source: 'https://www.youtube.com/watch?v=auto0000001', title: 'Source title', author: 'Original creator',
    language: 'ko', languageBasis: 'creator-audio-metadata', languageEvidence: 'YouTube snippet.defaultAudioLanguage=ko',
    matchEvidence: 'Exact market and district named in the source', publishedAt: '2025-02-28T09:00:00Z',
    fetchedAt: iso(NOW - DAY), expiresAt: iso(NOW + 29 * DAY), ...overrides
  };
}
function article(overrides = {}) {
  const { videoId, source, author, platform, ...common } = video();
  return {
    ...common, id: 'automated-article', provider: 'naver', kind: 'article',
    url: 'https://news.example/automated', publisher: 'Original publisher', languageBasis: 'article-text',
    languageEvidence: 'Korean Naver API title and description', ...overrides
  };
}
function payload(posts = [], links = []) { return { schemaVersion: 1, posts, links, updatedAt: iso(NOW - DAY) }; }
function response(data) { return { ok: true, json: async () => data }; }
function environment(data = payload(), options = {}) {
  const requests = [], timers = new Map();
  let nextTimer = 0;
  const app = {
    i18n: { lang: 'ko' }, storage: { get: (key, fallback) => fallback },
    dom: { esc: value => String(value ?? '').replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;').replaceAll("'", '&#39;') }
  };
  const globals = {
    window: { MM: app }, URL, AbortController,
    Date: class extends Date { static now() { return NOW; } },
    fetch(url, init) {
      requests.push({ url, init });
      if (url.split('?')[0] === '/api/market-media') return options.api ? options.api(init, url) : Promise.resolve(response(copy(data)));
      const name = url.split('/').pop().split('.json')[0];
      let asset = { markets: [], posts: [], links: [], layouts: [], profiles: [], vendors: [], overrides: [], stalls: [] };
      if (name === 'markets') asset.markets = [marketA, marketB];
      if (name === 'market-extras') asset.posts = [curatedVideo];
      if (name === 'market-archive') asset.links = [curatedArticle];
      if (options.asset) asset = options.asset(name, asset);
      return Promise.resolve(response(copy(asset)));
    }
  };
  if (!options.noTimers) Object.assign(globals, {
    setTimeout(callback, delay) { timers.set(++nextTimer, { callback, delay }); return nextTimer; },
    clearTimeout(id) { timers.delete(id); }
  });
  if (options.noAbort) delete globals.AbortController;
  const context = vm.createContext(globals);
  for (const name of ['national-data', 'media-locale', 'market-media', 'market-archive']) {
    vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', name + '.js'), 'utf8'), context);
  }
  return { app, requests, timers };
}
function assertStatic(records) {
  assert.deepEqual(copy(records.posts), [curatedVideo]);
  assert.deepEqual(copy(records.archive.links), [curatedArticle]);
  assert.equal(records.content.length, 2);
  assert.equal(records.mediaUnavailable, false);
}
const flush = () => new Promise(resolve => setImmediate(resolve));

test('loads once, preserves curated records and featured order, and adds content for existing renderers', async () => {
  const incoming = video({ featuredVisit: curatedVideo.featuredVisit, languageNeutral: true, languageMode: 'audio-option', thumbnail: 'javascript:bad()', translations: { ko: { title: '<script>bad()</script>' } } });
  const env = environment(payload([incoming], [article()]));
  const first = env.app.national.load();
  assert.equal(first, env.app.national.load());
  const records = await first;
  assert.deepEqual(copy(records.posts[0]), curatedVideo);
  assert.deepEqual(copy(records.archive.links[0]), curatedArticle);
  assert.equal(records.posts.length, 2);
  assert.equal(records.archive.links.length, 2);
  assert.equal(records.content.length, 4);
  const added = records.posts[1];
  assert.equal(added.publishedAt, '2025-02-28');
  for (const field of ['featuredVisit', 'languageNeutral', 'languageMode', 'thumbnail', 'translations']) assert.equal(added[field], undefined);
  for (const field of ['provider', 'languageBasis', 'languageEvidence', 'matchEvidence', 'fetchedAt', 'expiresAt']) assert.equal(added[field], incoming[field]);
  assert.equal(records.content.find(item => item.id === added.id).contentType, 'video');
  assert.equal(records.content.find(item => item.id === 'automated-article').contentType, 'article');
  assert.deepEqual(copy(records.content.find(item => item.id === added.id).location.coordinates), [127, 37]);
  const before = env.app.marketMedia.videoSelection([curatedVideo], records, true);
  const after = env.app.marketMedia.videoSelection(records.posts, records, true);
  assert.equal(after.featuredCount, before.featuredCount);
  assert.deepEqual(copy(after.posts.filter(env.app.marketMedia.featuredVisit)), copy(before.posts));
  assert.match(env.app.marketMedia.card(added, records), /datetime="2025-02-28"/);
  assert.equal(env.requests.filter(request => request.url === '/api/market-media').length, 1);
  assert.equal(env.timers.size, 0);
});

test('deduplicates against curated and incoming tuples without collapsing markets or languages', async () => {
  const duplicate = video({ videoId: curatedVideo.videoId, source: 'https://youtu.be/' + curatedVideo.videoId });
  const duplicateArticle = article({ url: curatedArticle.url });
  const env = environment(payload([
    duplicate, video(), video({ source: 'https://m.youtube.com/shorts/auto0000001' }),
    { ...duplicate, marketId: marketB.id }, { ...duplicate, language: 'en', languageEvidence: 'YouTube snippet.defaultAudioLanguage=en' }
  ], [duplicateArticle, article(), article(), { ...duplicateArticle, marketId: marketB.id }]));
  const records = await env.app.national.load();
  assert.deepEqual(copy(records.posts[0]), curatedVideo);
  assert.deepEqual(copy(records.archive.links[0]), curatedArticle);
  assert.equal(records.posts.length, 4);
  assert.equal(records.archive.links.length, 3);
  assert.equal(records.posts.filter(item => item.marketId === marketA.id && item.language === 'ko' && item.videoId === curatedVideo.videoId).length, 1);
  const differentLanguage = environment(payload([], [duplicateArticle]), {
    asset(name, asset) {
      if (name === 'market-archive') asset.links = [{ ...curatedArticle, language: 'en' }];
      return asset;
    }
  });
  assert.equal((await differentLanguage.app.national.load()).archive.links.length, 2, 'Same article URL in another curated language is a distinct tuple');
});

test('accepts supported HTTPS YouTube URL forms and actual leap-day publication dates', async () => {
  for (const source of [
    'https://youtu.be/auto0000001/', 'https://www.youtube.com/watch?v=auto0000001&t=30',
    'https://youtube.com/shorts/auto0000001', 'https://m.youtube.com/live/auto0000001/',
    'https://www.youtube.com/embed/auto0000001'
  ]) {
    const env = environment(payload([video({ source, publishedAt: '2024-02-29' })]));
    assert.equal((await env.app.national.load()).posts.length, 2, source);
  }
  const env = environment(payload([video({ fetchedAt: '2026-11-17T21:00:00+09:00' })]));
  assert.equal((await env.app.national.load()).posts.length, 2);
});

test('rejects invalid records independently while valid neighbors still load', async () => {
  const common = [
    { id: '' }, { id: 1 }, { title: null }, { title: ' ' }, { marketId: 'unknown' }, { marketId: 'old-a' }, { marketId: '__proto__' },
    { language: 'fr' }, { language: 'und' }, { language: 'ko-KR' }, { languageEvidence: '' }, { languageEvidence: {} }, { languageEvidence: ' ' },
    { matchEvidence: null }, { matchEvidence: ' ' }, { provider: 'unknown' }, { platform: 'instagram' },
    { publishedAt: null }, { publishedAt: '' }, { publishedAt: 20250101 }, { publishedAt: '2025-02-29' },
    { publishedAt: '2025-04-31T00:00:00Z' }, { publishedAt: 'not-a-date' }, { publishedAt: '2025-02-28T24:00:00Z' },
    { publishedAt: iso(NOW + DAY) }, { publishedAt: iso(NOW - 1) },
    { fetchedAt: '2026-02-30T12:00:00Z' }, { fetchedAt: '2026-11-17' }, { fetchedAt: '2026-11-17T12:00:00' },
    { fetchedAt: iso(NOW + 1) }, { fetchedAt: null }, { expiresAt: 'bad' }, { expiresAt: '2026-11-20' }
  ];
  const badVideo = [
    { provider: 'naver' }, { kind: 'article' }, { languageBasis: 'on-screen' }, { languageBasis: 'creator-description' },
    { languageBasis: 'article-text' }, { videoId: 'short' }, { videoId: 'auto0000002' }, { videoId: 12345678901 },
    ...[
      'javascript:alert(1)', 'http://www.youtube.com/watch?v=auto0000001', '//www.youtube.com/watch?v=auto0000001',
      'https://youtube.com.evil.example/watch?v=auto0000001', 'https://youtube.com@evil.example/watch?v=auto0000001',
      'https://user:pass@youtube.com/watch?v=auto0000001', 'https://youtube.com:8080/watch?v=auto0000001',
      'https://www.youtube.com/watch?v=auto0000001&v=auto0000002', 'https://www.youtube.com/watch?list=auto0000001',
      'https://youtu.be/auto0000001/extra', 'https://www.youtube.com/results?v=auto0000001',
      'https://www.youtube.com/watch?v=auto0000001" onclick="bad()', 'https://www.you\ntube.com/watch?v=auto0000001'
    ].map(source => ({ source }))
  ];
  const badArticle = [
    { provider: 'youtube' }, { kind: 'guide' }, { kind: 'social-post' }, { languageBasis: 'creator-audio-metadata' },
    { language: 'en' }, { language: 'ja' }, { language: 'zh' },
    ...['javascript:bad()', 'data:text/html,<script>bad()</script>', 'http://news.example/article', '//news.example/article',
      'https://user@news.example/article', 'https://news.example/<img>', 'https://news.example/" onmouseover="bad()',
      'https:\\news.example/article', null].map(url => ({ url }))
  ];
  for (const [factory, patches, videoType] of [[video, common.concat(badVideo), true], [article, common.concat(badArticle), false]]) {
    for (const patch of patches) {
      const bad = factory(patch);
      const isolated = environment(payload(videoType ? [bad] : [], videoType ? [] : [bad]));
      assertStatic(await isolated.app.national.load());
      const env = environment(payload(videoType ? [bad, video()] : [video()], videoType ? [article()] : [bad, article()]));
      const records = await env.app.national.load();
      assert.equal(records.posts.length, 2, JSON.stringify(patch));
      assert.equal(records.archive.links.length, 2, JSON.stringify(patch));
      assert.equal(records.posts[1].source, video().source);
      assert.equal(records.archive.links[1].url, article().url);
    }
  }
  const env = environment(payload([null, [], 1, 'bad', video()], [null, [], {}, article()]));
  const records = await env.app.national.load();
  assert.equal(records.posts.length, 2);
  assert.equal(records.archive.links.length, 2);
});

test('requires unexpired records with a retrieval age and lifetime of at most thirty days', async () => {
  for (const patch of [
    { expiresAt: iso(NOW) }, { expiresAt: iso(NOW - 1) }, { expiresAt: iso(NOW - 2 * DAY) },
    { expiresAt: iso(NOW + 29 * DAY + 1) },
    { fetchedAt: iso(NOW - 30 * DAY - 1), expiresAt: iso(NOW + 1) }
  ]) {
    const env = environment(payload([video(patch)], [article(patch)]));
    assertStatic(await env.app.national.load());
  }
  const env = environment(payload([video({ fetchedAt: iso(NOW), expiresAt: iso(NOW + 30 * DAY) })]));
  assert.equal((await env.app.national.load()).posts.length, 2, 'Exactly thirty days is permitted');
});

test('invalid envelopes fall back to the complete static catalog', async () => {
  for (const data of [null, [], {}, { ...payload([video()]), schemaVersion: 2 }, { ...payload(), posts: {} }, { ...payload(), links: null },
    { ...payload([video()]), updatedAt: 'invalid' }, { ...payload([video()]), updatedAt: '2026-02-30T00:00:00Z' }]) {
    const env = environment(data);
    assertStatic(await env.app.national.load());
  }
  const env = environment({ ...payload([video()]), updatedAt: null });
  assert.equal((await env.app.national.load()).posts.length, 2);
});

test('network, HTTP, JSON and synchronous asset-only mock failures preserve static data', async () => {
  for (const api of [
    () => Promise.reject(new Error('offline')),
    () => ({ ok: false, json() { assert.fail('Do not parse an error response'); } }),
    () => ({ ok: true, json: async () => { throw new SyntaxError('invalid JSON'); } }),
    () => { throw new Error('Unexpected non-asset fetch'); },
    () => undefined
  ]) {
    const env = environment(null, { api });
    assertStatic(await env.app.national.load());
    assert.equal(env.timers.size, 0);
  }
  const noTimers = environment(null, { noTimers: true });
  assertStatic(await noTimers.app.national.load());
  assert(!noTimers.requests.some(request => request.url === '/api/market-media'));
});

test('two-second deadline bounds both fetch and body reads; late results never mutate resolved records', async () => {
  for (const bodyPending of [false, true]) {
    for (const noAbort of [false, true]) {
      let release, signal;
      const pending = new Promise(resolve => { release = resolve; });
      const env = environment(null, { noAbort, api(init) {
        signal = init.signal;
        return bodyPending ? { ok: true, json: () => pending } : pending;
      } });
      let resolved = false;
      const loading = env.app.national.load().then(records => { resolved = true; return records; });
      await flush();
      assert.equal(resolved, false);
      assert(env.requests.some(request => request.url.startsWith('assets/data/')), 'Assets load concurrently');
      assert.equal(env.timers.size, 1);
      const timer = [...env.timers.values()][0];
      assert.equal(timer.delay, 2000);
      timer.callback();
      const records = await loading;
      assertStatic(records);
      if (!noAbort) assert.equal(signal.aborted, true);
      release(bodyPending ? payload([video()], [article()]) : response(payload([video()], [article()])));
      await flush();
      assertStatic(records);
      assert.equal(await env.app.national.load(), records);
      assert.equal(env.timers.size, 0);
    }
  }
});

test('exact market and audio language selection with localized, distinct metadata badges', async () => {
  const languages = ['ko', 'en', 'ja', 'zh'];
  const badges = { ko: '제작자 표기 음성 · 청취 검증 아님', en: 'creator-reported audio · not listening-verified', ja: '投稿者申告の音声 · 聴取検証なし', zh: '创作者标注的音频 · 未经试听验证' };
  const posts = [marketA, marketB].flatMap(market => languages.map(language => video({
    id: market.id + '-' + language, marketId: market.id, language, languageEvidence: 'YouTube snippet.defaultAudioLanguage=' + language
  })));
  const env = environment(payload(posts, [article(), article({ id: 'b-article', marketId: marketB.id })]));
  const records = await env.app.national.load();
  for (const language of languages) {
    env.app.i18n.lang = language;
    for (const market of [marketA, marketB]) {
      const selection = env.app.marketMedia.videoSelection(records.posts.filter(item => item.marketId === market.id), records, false);
      const automated = selection.posts.filter(item => item.provider === 'youtube');
      assert.equal(automated.length, 1);
      assert.equal(automated[0].marketId, market.id);
      assert.equal(automated[0].language, language);
      assert(env.app.mediaLocale.badge(automated[0]).includes(badges[language]));
      assert.notEqual(env.app.mediaLocale.badge(automated[0]), env.app.mediaLocale.badge({ ...automated[0], languageBasis: 'on-screen' }));
      assert(!env.app.mediaLocale.matches({ ...automated[0], languageEvidence: '' }));
      assert(!env.app.mediaLocale.matches({ ...automated[0], platform: 'instagram' }));
      assert(!env.app.mediaLocale.matches({ ...automated[0], language: language === 'en' ? 'ko' : 'en' }));
      const written = records.archive.links.filter(item => item.provider === 'naver' && item.marketId === market.id && env.app.mediaLocale.matchesWritten(item));
      assert.equal(written.length, language === 'ko' ? 1 : 0);
      if (written.length) assert(!env.app.mediaLocale.matches(written[0]));
    }
  }
});

test('existing cards escape source text and never render injected HTML or unvalidated URLs', async () => {
  const attack = '<img src=x onerror="alert(1)">';
  const env = environment(payload([video({ title: attack, author: attack })], [article({ title: attack, publisher: attack, summary: attack, summaryLanguage: 'ko', thumbnail: 'javascript:bad()' })]));
  const records = await env.app.national.load();
  for (const html of [env.app.marketMedia.card(records.posts[1], records), env.app.marketArchive.card(records.archive.links[1], marketA)]) {
    assert(!html.includes(attack));
    assert(html.includes('&lt;img'));
    assert(!html.includes('javascript:'));
  }
});

test('global feed is capped at 500 per provider while exact-market detail adds its own bounded coverage', async () => {
  const posts = Array.from({ length: 501 }, (_, index) => {
    const videoId = 'auto' + String(index).padStart(7, '0');
    return video({ id: 'bulk-video-' + index, videoId, source: 'https://www.youtube.com/watch?v=' + videoId });
  });
  const links = Array.from({ length: 501 }, (_, index) => article({ id: 'bulk-article-' + index, url: 'https://news.example/bulk/' + index }));
  const env = environment(null, { api(_init, url) {
    return response(url.includes('?') ? payload(posts.slice(0, 61).map(item => ({ ...item, marketId: marketB.id })), links.slice(0, 61).map(item => ({ ...item, marketId: marketB.id }))) : payload(posts, links));
  } });
  const records = await env.app.national.load();
  assert.equal(records.posts.length, 501);
  assert.equal(records.archive.links.length, 501);
  assert(!records.posts.some(item => item.id === 'bulk-video-500'));
  const homePosts = records.posts.slice(), homeLinks = records.archive.links.slice();
  const pending = env.app.national.loadMarketMedia(records, marketB.id);
  assert.equal(pending, env.app.national.loadMarketMedia(records, marketB.id));
  assert.equal(await pending, records);
  assert.equal(records.posts.filter(item => item.marketId === marketB.id).length, 60);
  assert.equal(records.archive.links.filter(item => item.marketId === marketB.id).length, 60);
  assert.equal(records.content.length, 1122);
  assert.deepEqual(records.posts.slice(0, homePosts.length), homePosts);
  assert.deepEqual(records.archive.links.slice(0, homeLinks.length), homeLinks);
  await env.app.national.loadMarketMedia(records, marketB.id);
  assert.equal(env.requests.filter(request => request.url === '/api/market-media?marketId=' + marketB.id).length, 1);
});

test('detail requests reject aliases and cross-market results, and deduplicate global records', async () => {
  const env = environment(null, { api(_init, url) {
    return response(url.includes('?') ? payload([video(), video({ marketId: marketB.id })], [article(), article({ marketId: marketB.id })]) : payload([video()]));
  } });
  const records = await env.app.national.load();
  await Promise.all(['unknown', 'old-a', '__proto__', null].map(id => env.app.national.loadMarketMedia(records, id)));
  assert.equal(env.requests.filter(request => request.url.startsWith('/api/')).length, 1);
  await env.app.national.loadMarketMedia(records, marketA.id);
  assert.equal(records.posts.length, 2);
  assert.equal(records.archive.links.length, 2);
  assert.equal(records.content.length, 4);
  assert(!records.content.some(item => item.marketId === marketB.id));
  assert.deepEqual(copy(records.posts[0]), curatedVideo);
  assert.deepEqual(copy(records.archive.links[0]), curatedArticle);
});

test('detail timeouts and failures preserve static data, permit activation retries and ignore late results', async () => {
  let release, state = 'timeout';
  const env = environment(null, { api(_init, url) {
    if (!url.includes('?')) return response(payload());
    if (state === 'timeout') return new Promise(resolve => { release = resolve; });
    if (state === 'failure') throw new Error('offline');
    return response(payload([video()], [article()]));
  } });
  const records = await env.app.national.load();
  const pending = env.app.national.loadMarketMedia(records, marketA.id);
  await flush();
  const timer = [...env.timers.values()][0];
  assert.equal(timer.delay, 2000);
  timer.callback();
  await pending;
  assertStatic(records);
  release(response(payload([video()], [article()])));
  await flush();
  assertStatic(records);
  state = 'failure';
  await env.app.national.loadMarketMedia(records, marketA.id);
  assertStatic(records);
  state = 'success';
  await env.app.national.loadMarketMedia(records, marketA.id);
  assert.equal(records.posts.length, 2);
  assert.equal(records.archive.links.length, 2);
  assert.equal(env.requests.filter(request => request.url.includes('?marketId=')).length, 3);
});
