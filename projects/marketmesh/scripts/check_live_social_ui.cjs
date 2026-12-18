const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const requests = [];
const app = { i18n: { lang: 'en' }, dom: { esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') } };
const host = { hidden: true, innerHTML: '', attributes: {}, setAttribute(key, value) { this.attributes[key] = value; }, addEventListener() {} };
const context = vm.createContext({ window: { MM: app }, URL, URLSearchParams, AbortController, setTimeout, clearTimeout,
  fetch(url, options) { return new Promise(resolve => requests.push({ url, options, resolve })); }
});
vm.runInContext(fs.readFileSync(path.join(__dirname, '../assets/js/social-search.js'), 'utf8'), context);
const api = app.socialSearch;
const post = { id: 'x-1', platform: 'x', language: 'en', languageEvidence: 'API language=en', author: '<script>creator</script>', title: 'A market visit', text: 'A caption', url: 'https://x.com/test/status/1', thumbnail: 'https://example.com/image.jpg', publishedAt: '2026-10-28T00:00:00Z' };
function answer(index, data, ok = true, status = 200) { requests[index].resolve({ ok, status, json: async () => data }); }
(async () => {
  assert.equal(api.validTag('#traditionalmarket'), 'traditionalmarket');
  assert.equal(api.validTag('#전통시장'), '전통시장');
  assert.equal(api.validTag('travelkorea🇰🇷'), 'travelkorea🇰🇷');
  for (const value of ['two words', '<script>', 'x&platform=x', 'x/y', 'a'.repeat(101)]) assert.equal(api.validTag(value), '');
  assert(!api.resultCard({ ...post, language: 'ja' }, 'en'), 'Exclude mismatched language');
  assert(!api.resultCard({ ...post, url: 'javascript:alert(1)' }, 'en'), 'Reject executable links');
  assert(!api.resultCard({ ...post, languageEvidence: '' }, 'en'), 'Never infer language');
  const card = api.resultCard(post, 'en');
  assert(card.includes('&lt;script>creator&lt;/script>') && !card.includes('<script>'));
  assert(!card.includes('data-content-market') && !card.includes('iframe'), 'Unresearched live results get no invented market or player');
  const first = api.search({ tag: 'traditionalmarket', platform: 'all' }, host);
  assert.equal(host.attributes['aria-busy'], 'true');
  assert(host.innerHTML.includes('https://www.tiktok.com/tag/traditionalmarket'));
  const second = api.search({ tag: '전통시장', platform: 'x' }, host);
  assert(requests[0].options.signal.aborted, 'New query cancels old fetch');
  answer(1, { results: [post], providers: [{ platform: 'x', status: 'ok' }] });
  await second;
  assert(host.innerHTML.includes('1 search results'));
  answer(0, { results: [{ ...post, title: 'Stale result' }], providers: [] });
  await first;
  assert(!host.innerHTML.includes('Stale result'), 'Late response cannot overwrite current query');
  assert.equal(host.attributes['aria-busy'], 'false');
  assert(!requests[1].url.includes('lat=') && !requests[1].url.includes('lng='));
  const third = api.search({ tag: 'traditionalmarket' }, host);
  answer(2, { results: [], providers: [{ platform: 'x', status: 'not_configured' }] });
  await third;
  assert(host.innerHTML.includes('No results can be fetched') && !host.innerHTML.includes('0 search results'), 'Unavailable service is not an empty successful search');
  const fourth = api.search({ tag: 'traditionalmarket' }, host);
  answer(3, {}, false, 429);
  await fourth;
  assert(host.innerHTML.includes('temporarily limited'));
  for (const language of ['ko', 'en', 'zh', 'ja']) {
    app.i18n.lang = language;
    const count = requests.length;
    await api.search({ tag: 'two words' }, host);
    assert.equal(requests.length, count, 'Invalid search never reaches a provider');
    assert(host.innerHTML.length > 20);
  }
  api.clear(host);
  assert(host.hidden && !host.innerHTML);
  console.log('PASS: real search submission, Unicode tags, stale-response cancellation, source links, escaped captions, language isolation, no invented location, missing API/rate-limit states and four-language feedback.');
})().catch(error => { console.error(error); process.exitCode = 1; });
