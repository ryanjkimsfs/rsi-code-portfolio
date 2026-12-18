const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const zlib = require('node:zlib');
const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', name + '.json'), 'utf8'));
const names = ['market-visits-youtube-ko', 'market-visits-youtube-en', 'market-visits-social', 'media-ja-zh-20261028'];
const packs = names.map(read);
const markets = read('markets').markets.concat(read('market-extras').markets);
const byId = Object.fromEntries(markets.map(market => [market.id, market]));
const newPosts = packs.flatMap(pack => pack.posts);
const newLinks = packs.flatMap(pack => pack.links);
const originalNames = ['seoul-media-en', 'seoul-media-ko', 'seoul-media-world', 'media-expansion-national', 'media-discovery-20261026'];
const originals = read('market-extras').posts.concat(read('market-archive').links, read('seoul-social-posts').links, originalNames.flatMap(name => read(name).posts.concat(read(name).links)));
const all = originals.concat(newPosts, newLinks).map(item => ({ ...item }));
const identities = new Set();
for (const item of all) {
  const source = item.source || item.url;
  const identity = item.marketId + ':' + source;
  assert(!identities.has(identity), 'Duplicate market reference: ' + identity);
  identities.add(identity);
}
for (const pack of originalNames.map(read).concat(packs)) for (const override of pack.overrides) {
  const item = all.find(item => item.marketId === override.marketId && (item.source || item.url) === (override.source || override.url));
  const target = item || all.find(item => item.marketId === override.marketId && override.id && item.id === override.id);
  assert(target, 'Metadata override must resolve an existing market and source');
  for (const field of ['language', 'languageBasis', 'languageEvidence', 'languageNeutral', 'languageMode', 'translations']) {
    if (override[field] !== undefined) target[field] = override[field];
  }
  if (override.featuredVisit) assert(item, 'Featured metadata needs an exact source URL');
  if (override.featuredVisit) item.featuredVisit = override.featuredVisit;
}
for (const item of newPosts.concat(newLinks)) {
  assert(byId[item.marketId], item.marketId);
  assert(item.matchEvidence && item.checkedAt && (item.author || item.publisher));
  assert(item.languageEvidence && item.languageBasis && item.language);
  assert.equal(new URL(item.source || item.url).protocol, 'https:');
  for (const locale of ['ko', 'en']) assert(item.translations?.[locale]?.title && item.translations[locale].summary);
  for (const field of ['views', 'likes', 'rating', 'rank', 'score']) assert.equal(item[field], undefined);
  if (item.startSeconds) assert(Number.isInteger(item.startSeconds) && item.startSeconds > 0 && item.startEvidence, 'A market chapter needs publisher evidence');
}
for (const item of all.filter(item => item.featuredVisit)) {
  const visit = item.featuredVisit;
  assert.equal(visit.evidenceURL, item.source || item.url);
  assert(visit.evidence && visit.basis && visit.people.length);
  for (const person of visit.people) assert(person.name && person.nameEn);
}
const totals = {};
for (const language of ['ko', 'en']) {
  const app = { i18n: { lang: language }, dom: { esc: String }, storage: { get: (_key, fallback) => fallback } };
  const context = vm.createContext({ window: { MM: app }, URL, URLSearchParams });
  for (const script of ['media-locale', 'market-media']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);
  const videos = all.filter(item => item.platform === 'youtube');
  const selected = app.marketMedia.videoSelection(videos, { byId }, true);
  assert(selected.featuredCount >= 10, language + ' homepage needs at least 10 verified featured visits');
  assert.equal(selected.initialCount, 10);
  assert(selected.posts.slice(0, 10).every(app.marketMedia.featuredVisit));
  assert(selected.posts.every(app.mediaLocale.matches));
  totals[language] = { featured: selected.featuredCount, totalPlayable: selected.posts.length };
}
for (const [language, count] of [['ja', 2], ['zh', 3]]) {
  const app = { i18n: { lang: language }, dom: { esc: String }, storage: { get: (_key, fallback) => fallback } };
  const context = vm.createContext({ window: { MM: app }, URL, URLSearchParams });
  for (const script of ['media-locale', 'market-media']) vm.runInContext(fs.readFileSync(path.join(root, 'assets/js', script + '.js'), 'utf8'), context);
  const selected = app.marketMedia.videoSelection(all.filter(item => item.platform === 'youtube'), { byId }, true);
  assert.equal(selected.posts.length, count);
  assert(selected.posts.every(item => item.language === language && item.languageBasis === 'on-screen'));
  assert.equal(selected.initialCount, 0, 'Unclassified visits belong under See more, not the featured row');
  assert(selected.posts.every(item => item.languageVerification.audioVerified === false));
}
names.forEach(name => {
  const file = path.join(root, 'assets/data', name + '.json');
  assert.deepEqual(zlib.gunzipSync(fs.readFileSync(file + '.gz')), fs.readFileSync(file));
});
console.log('PASS: ' + newPosts.length + ' new YouTube visits, ' + newLinks.length + ' new social posts; exact-market evidence, deduplication, no invented activity, ten featured videos in each homepage language: ' + JSON.stringify(totals));
