const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');
const names = ['social-expansion-x', 'social-expansion-tiktok', 'social-expansion-asia'];
const packs = names.map(name => {
  const file = path.join(root, 'assets/data', name + '.json');
  const bytes = fs.readFileSync(file);
  assert.deepEqual(zlib.gunzipSync(fs.readFileSync(file + '.gz')), bytes);
  const pack = JSON.parse(bytes);
  assert.deepEqual(pack.posts, []);
  assert.deepEqual(pack.overrides, []);
  assert(pack.coverage && pack.checkedAt);
  return pack;
});
const esc = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');
const app = { i18n: { lang: 'en' }, dom: { esc }, storage: { get: (_key, fallback) => fallback } };
const context = vm.createContext({ window: { MM: app }, URL, URLSearchParams, fetch: async url => ({ ok: true, json: async () => JSON.parse(fs.readFileSync(path.join(root, url.split('?')[0]), 'utf8')) }) });
for (const script of ['national-data', 'media-locale', 'market-media', 'market-archive']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);

(async () => {
  const records = await app.national.load();
  assert.equal(records.mediaUnavailable, false, 'All research packs must load successfully');
  const identities = new Set();
  for (const post of records.content.filter(app.marketMedia.isSocialPost)) {
    const source = app.marketMedia.socialURL(post.platform, post.url || post.source);
    const url = new URL(post.url || post.source);
    const id = source?.id || (post.platform === 'instagram' ? url.pathname.split('/')[2] : url.pathname.replace(/\/$/, ''));
    const identity = (post.platform === 'twitter' ? 'x' : post.platform) + ':' + id;
    assert(!identities.has(identity), 'Duplicate social post: ' + identity);
    identities.add(identity);
  }
  const counts = {}, languages = {}, markets = new Set();
  let posters = 0;
  for (const post of packs.flatMap(pack => pack.links)) {
    assert(records.byId[post.marketId], 'Known market: ' + post.marketId);
    assert(post.id && post.kind === 'social-post' && post.publisher && post.matchEvidence);
    assert(post.languageEvidence && post.language && post.languageBasis);
    assert(post.sourceAccess !== 'search-index-only', 'New social posts require original-source evidence');
    assert(app.marketMedia.isSocialPost(post), 'Recognized exact-post URL: ' + post.url);
    assert(records.archive.links.some(item => item.id === post.id && item.url === post.url), 'New source reached the actual loader');
    for (const language of ['ko', 'en']) assert(post.translations?.[language]?.title && post.translations[language].summary);
    for (const field of ['views', 'likes', 'rank', 'rating', 'lat', 'lng']) assert.equal(post[field], undefined);
    if (post.mediaType === 'video') assert(!['post-text', 'article-text'].includes(post.languageBasis), 'Written language cannot certify video language');
    const html = app.marketArchive.card(post, records.byId[post.marketId]);
    assert(html.includes('social-post-card') && html.includes(esc(post.url)) && html.includes(esc(app.marketMedia.platformName(post.platform))));
    if (!app.marketMedia.canEmbed(post)) assert(!/social-native-load|<iframe/.test(html));
    if (post.thumbnail) {
      const poster = app.marketMedia.postPoster(post);
      assert(poster && poster.evidence && poster.evidenceURL && poster.width > 0 && poster.height > 0);
      assert(html.includes(esc(post.thumbnail)) && html.includes(esc(poster.credit)));
      posters++;
    }
    counts[post.platform] = (counts[post.platform] || 0) + 1;
    languages[post.language] = (languages[post.language] || 0) + 1;
    markets.add(post.marketId);
  }
  console.log('PASS: source-bound social cards, actual loader, known markets, no duplicates/fabricated activity, language isolation and gzip equality. ' + JSON.stringify({ added: Object.values(counts).reduce((sum, count) => sum + count, 0), posters, markets: markets.size, platforms: counts, writtenLanguages: languages }));
})().catch(error => { console.error(error); process.exitCode = 1; });
