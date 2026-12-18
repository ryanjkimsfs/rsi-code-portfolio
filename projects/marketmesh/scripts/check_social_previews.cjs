const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const zlib = require('node:zlib');

const directory = path.resolve(__dirname, '../assets/data');
const read = name => JSON.parse(fs.readFileSync(path.join(directory, name + '.json'), 'utf8'));
const original = ['market-archive', 'seoul-social-posts', 'media-discovery-20261026', 'market-visits-social', 'social-expansion-x', 'social-expansion-tiktok'].filter(name => fs.existsSync(path.join(directory, name + '.json'))).flatMap(name => read(name).links);
const pack = read('social-previews');
assert.deepEqual(pack.posts, []);
assert.deepEqual(pack.links, []);
assert.equal(new Set(pack.overrides.map(item => item.id)).size, pack.overrides.length);
let posters = 0, creators = 0;
for (const item of pack.overrides) {
  const source = original.find(entry => entry.id === item.id);
  assert(source, 'Preview must belong to an existing post');
  assert.equal(item.marketId, source.marketId);
  assert.equal(item.url, source.url);
  assert.equal(item.sourceURL, source.url);
  assert(!('language' in item) && !('languageBasis' in item) && !('mediaType' in item), 'Preview refresh must not infer playback eligibility');
  assert(!('likes' in item) && !('views' in item), 'No snapshot or fabricated engagement');
  if (item.creatorMetadata) {
    creators++;
    const creator = item.creatorMetadata;
    assert.equal(creator.status, 'verified');
    assert.equal(creator.sourceURL, source.url);
    assert(creator.name && creator.handle && creator.checkedAt && creator.evidenceURL);
    const profile = new URL(creator.profileURL);
    assert.equal(profile.protocol, 'https:');
    assert.equal(profile.username + profile.password + profile.port, '');
    const hosts = { instagram: 'www.instagram.com', tiktok: 'www.tiktok.com', x: 'x.com' };
    assert.equal(profile.hostname, hosts[source.platform]);
    assert.equal(profile.pathname.replace(/\/$/, ''), (source.platform === 'tiktok' ? '/@' : '/') + creator.handle.replace(/^@/, ''));
  }
  if (item.thumbnail) {
    posters++;
    const image = item.thumbnailMetadata;
    assert.equal(image.status, 'verified');
    assert.equal(image.kind, 'social-post-poster');
    assert.equal(image.sourceURL, source.url);
    assert.equal(image.url, item.thumbnail);
    assert(image.credit && image.evidenceURL && image.checkedAt && image.basis);
    assert(Number.isInteger(image.width) && image.width > 0);
    assert(Number.isInteger(image.height) && image.height > 0);
    const url = new URL(image.url);
    assert.equal(url.protocol, 'https:');
    assert.equal(url.username + url.password + url.port, '');
  } else {
    assert.equal(item.thumbnail, null);
    assert.equal(item.thumbnailMetadata, null);
    assert(item.previewAudit.reason, 'Unavailable previews need an explicit source-only fallback reason');
  }
}
assert.equal(pack.coverage.verifiedPosters, posters);
assert.equal(pack.coverage.verifiedCreators, creators);
assert.deepEqual(zlib.gunzipSync(fs.readFileSync(path.join(directory, 'social-previews.json.gz'))), fs.readFileSync(path.join(directory, 'social-previews.json')));
console.log(`PASS: ${posters} exact-post preview images, ${creators} credited creators, source/market identity, language isolation and gzip equality.`);
