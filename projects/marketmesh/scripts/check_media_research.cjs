// Offline checks for the bounded discovery pack and its original-source audits.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const read = name => JSON.parse(fs.readFileSync(path.join(root, 'assets/data', name + '.json'), 'utf8'));
const pack = read('media-discovery-20261026');
const markets = new Set(read('markets').markets.concat(read('market-extras').markets).map(m => m.id));
const originals = ['market-archive', 'seoul-social-posts', 'seoul-media-en', 'seoul-media-ko', 'seoul-media-world', 'media-expansion-national'].flatMap(name => read(name).links || []);
const identity = item => item.marketId + ':' + (item.url || item.source);
const audited = new Map(pack.overrides.map(item => [identity(item), item]));
assert.deepEqual(pack.posts, [], 'No newly researched video has a verified playback language');
assert.equal(pack.coverage.status, 'completed-bounded-batch');
assert.equal(pack.links.length, 6);
assert.equal(new Set(pack.links.map(identity)).size, pack.links.length);
for (const item of pack.links.concat(pack.overrides)) {
  assert(markets.has(item.marketId), item.marketId);
  assert.equal(item.sourceURL, item.url);
  assert.equal(new URL(item.sourceURL).protocol, 'https:');
  assert(Number.isFinite(Date.parse(item.checkedAt)));
  assert(item.matchEvidence.length > 35);
  for (const field of ['views', 'likes', 'popularity', 'rank', 'score']) assert.equal(item[field], undefined);
}
for (const item of pack.links) {
  assert(['tiktok', 'x'].includes(item.platform));
  assert(item.languageEvidence);
  assert(['caption-only', 'post-text'].includes(item.languageBasis));
  assert.equal(item.languageNeutral, false);
  if (item.platform === 'tiktok') {
    assert.match(item.url, /^https:\/\/www\.tiktok\.com\/@[A-Za-z0-9._-]+\/video\/\d+$/);
    assert.equal(item.verificationMethod, 'original-page-metadata');
    assert.equal(item.mediaType, 'video');
  }
}
assert.equal(originals.length, 106);
assert.equal(audited.size, originals.length);
for (const original of originals) {
  const item = audited.get(identity(original));
  assert(item, 'Missing audit: ' + original.url);
  assert.equal(item.articleImageAudit.sourceURL, original.url);
  if (item.thumbnail) {
    const meta = item.thumbnailMetadata;
    assert.equal(meta.status, 'verified');
    assert.equal(meta.url, item.thumbnail);
    assert.equal(meta.sourceURL, original.url);
    assert(meta.checkedAt && meta.credit && meta.creditBasis && meta.evidence);
    assert(Number.isInteger(meta.width) && meta.width > 0);
    assert(Number.isInteger(meta.height) && meta.height > 0);
    if (meta.kind === 'social-post-poster') {
      assert.equal(original.platform, 'instagram');
      assert.equal(meta.basis, 'official-oembed-thumbnail');
      assert(meta.width > 100 && meta.height > 100);
      assert.equal(new URL(meta.evidenceURL).hostname, 'www.instagram.com');
      assert.equal(new URL(meta.evidenceURL).searchParams.get('url'), original.url);
      assert.equal(meta.temporaryURL, true);
      continue;
    }
    assert(['og:image+page-image', 'article-body-image'].includes(meta.basis));
    assert.match(meta.contentType, /^image\//);
    assert(meta.byteLength > 1000);
    assert(!/logo|favicon|sprite|no[_-]?image/i.test(new URL(meta.url).pathname));
    assert.equal(item.articleImageAudit.status, 'verified-image');
  } else assert.notEqual(item.articleImageAudit.status, 'verified-image');
}
assert.equal(pack.overrides.filter(item => item.thumbnail && item.thumbnailMetadata.kind !== 'social-post-poster').length, pack.coverage.articleAudit.verifiedImages);
assert.equal(pack.overrides.filter(item => item.thumbnailMetadata?.kind === 'social-post-poster').length, pack.coverage.socialPosters.verified);
assert.equal(pack.coverage.articleAudit.records, originals.length);
assert(pack.coverage.limitations.some(note => note.includes('Facebook')));
assert(pack.coverage.rejected.some(item => item.sourceURL.includes('7650453482146794772')));
console.log('PASS: 6 exact-market social sources, strict written-only language evidence, 106 original-link audits, ' + pack.coverage.articleAudit.verifiedImages + ' credited original article images and ' + pack.coverage.socialPosters.verified + ' original social posters.');
