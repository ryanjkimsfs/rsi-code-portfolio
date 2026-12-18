const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const read = name => fs.readFileSync(path.join(root, name), 'utf8');
function environment(language, blocked = false) {
  const saved = new Map([['mm.v1.lang', JSON.stringify(language)], ['mm.v1.media-language', '"fr"']]);
  let reloads = 0;
  const document = { documentElement: {}, addEventListener() {}, querySelectorAll() { return []; } };
  const context = vm.createContext({ document, console, URL, URLSearchParams, Set, Map, Date, Math, setTimeout, clearTimeout,
    localStorage: { getItem(key) { if (blocked) throw Error('blocked'); return saved.get(key) ?? null; }, setItem(key, value) { if (blocked) throw Error('blocked'); saved.set(key, value); }, removeItem(key) { saved.delete(key); } },
    location: { reload() { reloads++; }, search: '', href: 'http://localhost/index.html' },
    CustomEvent: class { constructor(type, options) { this.type = type; this.detail = options?.detail; } }
  });
  context.window = context;
  context.dispatchEvent = () => {};
  for (const file of ['data', 'core', 'media-locale']) vm.runInContext(read('assets/js/' + file + '.js'), context);
  return { app: context.MM, saved, document, context, reloads: () => reloads };
}
for (const language of ['ko', 'en', 'zh', 'ja']) {
  const { app, saved, document, reloads } = environment(language);
  assert.equal(app.i18n.lang, language);
  assert.equal(document.documentElement.lang, language);
  assert.deepEqual(Object.keys(app.i18n.languages), ['ko', 'en', 'zh', 'ja']);
  assert.equal(app.mediaLocale.language(), language, 'A stale media preference cannot override site language');
  assert.equal(app.i18n.text('닫기', 'Close'), { ko: '닫기', en: 'Close', ja: '閉じる', zh: '关闭' }[language]);
  const social = { kind: 'social-post', language, languageBasis: 'caption-only', languageEvidence: 'Exact public caption.' };
  assert(app.mediaLocale.matchesWritten(social));
  assert(!app.mediaLocale.matches(social), 'Caption evidence must not enable audiovisual playback');
  for (const basis of ['transcript', 'creator-description', 'on-screen', 'subtitles']) {
    assert(app.mediaLocale.matches({ ...social, languageBasis: basis }));
    assert(app.mediaLocale.matchesWritten({ ...social, languageBasis: basis }), 'Verified playable social posts remain visible');
  }
  for (const item of [{ ...social, language: 'und' }, { ...social, language: 'fr' }, { ...social, languageEvidence: '' }, { ...social, languageEvidence: ' ' }, { ...social, languageBasis: 'guessed' }, { ...social, language: language === 'ko' ? 'en' : 'ko' }]) {
    assert(!app.mediaLocale.matchesWritten(item));
    assert(!app.mediaLocale.matches(item));
  }
  assert(!app.mediaLocale.matchesWritten({ ...social, languageEvidence: '', matchEvidence: 'Names market' }), 'Social posts still need languageEvidence');
  const guide = { kind: 'guide', language, matchEvidence: 'Exact original guide names this market.' };
  assert(app.mediaLocale.matchesWritten(guide), 'Existing source-defined article languages remain usable');
  assert(app.mediaLocale.matchesWritten({ kind: 'article', language, sourceAccess: 'original-page' }));
  assert(!app.mediaLocale.matchesWritten({ kind: 'guide', language }));
  assert(!app.mediaLocale.matchesWritten({ ...guide, language: 'und' }));
  assert(!app.mediaLocale.matches(guide));
  const walk = { language: 'zxx', languageNeutral: true, languageBasis: 'silent-walkthrough', languageEvidence: 'No dialogue.' };
  assert(!app.mediaLocale.matches(walk), 'Silent walkthroughs remain opt-in');
  assert(!app.mediaLocale.matchesWritten(walk));
  assert.equal(app.i18n.present({ translations: { [language]: { summary: 'Exact supplied summary' } } }, 'summary'), 'Exact supplied summary');
  assert.equal(app.i18n.present({ summary: 'Unlabelled summary', translations: { fr: { summary: 'French' } } }, 'summary'), '');
  assert.equal(app.i18n.present({ summary: 'Labelled', summaryLanguage: language }, 'summary'), 'Labelled');
  assert.equal(app.i18n.pick({ ko: '고유 가게 이름', en: 'Supplied name' }), language === 'en' ? 'Supplied name' : '고유 가게 이름');
  assert.equal(app.i18n.present({ language, title: '편집 제목', originalTitle: '原文标题 @creator' }, 'title'), '原文标题 @creator');
  if (['ja', 'zh'].includes(language)) {
    assert.equal(app.i18n.present({ language, title: '편집 제목', captionEvidence: { excerpt: 'Original caption #実際のタグ' } }, 'title'), 'Original caption #実際のタグ');
    assert(!app.i18n.present({ language: 'fr', caption: 'French caption' }, 'title').includes('French caption'));
  }
  if (['ja', 'zh'].includes(language)) assert(!/[가-힣]/.test(app.i18n.present({ title: '편집 제목', publisher: '@creator' }, 'title')));
  assert.equal(app.i18n.set('fr'), false);
  assert.equal(app.i18n.set(language), false);
  assert.equal(reloads(), 0);
  const next = language === 'ja' ? 'zh' : 'ja';
  app.i18n.set(next);
  assert.equal(app.i18n.lang, next);
  assert.equal(JSON.parse(saved.get('mm.v1.lang')), next);
  assert.equal(saved.has('mm.v1.media-language'), false);
  assert.equal(document.documentElement.lang, next);
  assert.equal(reloads(), 1);
}
assert.equal(environment('fr').app.i18n.lang, 'ko');
assert.equal(environment('ja', true).app.i18n.lang, 'ko', 'Unavailable storage does not break boot');
const blocked = environment('ko', true); blocked.app.i18n.set('ja'); assert.equal(blocked.app.i18n.lang, 'ja');

// Static UI-only coverage. Never harvest strings from source records as UI copy.
const literal = String.raw`(?:'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*")`;
const files = ['core','discovery-preview','national-directory','market-media','market-archive','national-data','national-map','national-market','market-profiles','shop-discovery','shop-detail','market-map','market-photos','market-pins','media-locale','media-rail','public-engagement'];
const pairPattern = new RegExp(String.raw`\btext\(\s*(${literal})\s*,\s*(${literal})\s*\)`, 'g');
const pairs = [];
for (const file of files) {
  for (const match of read('assets/js/' + file + '.js').matchAll(pairPattern)) pairs.push([vm.runInNewContext(match[1]), vm.runInNewContext(match[2]), file]);
}
for (const file of ['index','map','market','shops','shop']) {
  for (const match of read(file + '.html').matchAll(/data-ko="([^"]*)"\s+data-en="([^"]*)"/g)) pairs.push([match[1].replaceAll('&amp;', '&'), match[2].replaceAll('&amp;', '&'), file + '.html']);
}
for (const language of ['ja', 'zh']) {
  const { app, context } = environment(language);
  for (const [ko, en, file] of pairs) {
    const translated = app.i18n.text(ko, en);
    assert(!app.i18n.missing().includes(en.trim()), `${language}: missing UI phrase in ${file}: ${en}`);
    assert.equal(typeof translated, 'string');
  }
  const tableSource = read('assets/js/core.js').split('  var STRINGS = ')[1].split('\n\n  // UI phrases')[0].trim().replace(/;$/, '');
  const table = vm.runInNewContext('(' + tableSource + ')');
  for (const key of Object.keys(table.en)) app.t(key);
  for (const category of app.data.categories) assert(!/[가-힣]/.test(app.pick(category)));
  assert.equal(app.i18n.missing().length, 0, app.i18n.missing().join("\n"));
  // Real existing Japanese/Chinese article records must survive the evidence gate.
  const world = JSON.parse(read('assets/data/seoul-media-world.json'));
  assert(world.links.some(item => item.language === language && app.mediaLocale.matchesWritten(item)));
  const nativeTitle = language === 'ja' ? 'ソウル市場の食べ歩き' : '首尔市场美食';
  assert.equal(app.i18n.present({ title: nativeTitle, language, matchEvidence: 'Original source' }, 'title'), nativeTitle);
  assert.notEqual(app.i18n.present({ title: nativeTitle, language, matchEvidence: 'Original source', titleBasis: 'Editorial summary' }, 'title'), nativeTitle);
  for (const label of ['Agricultural products','Livestock products','Seafood','Processed foods','Restaurants','Clothing','Household goods','Manufactured goods','Other','Groceries','Fruit','Vegetables']) {
    assert.notEqual(app.i18n.text('', label), label, 'Generic goods: ' + label);
  }
  vm.runInContext(read('assets/js/market-profiles.js'), context);
  app.national = { href: () => 'market.html', safeLink: value => value };
  const card = app.marketProfiles.vendorCard({ id: 'test', name: '원래 가게 이름', products: [], sourceYear: 2019, checkedAt: '2026-10-28', source: { title: 'Original source', url: 'https://example.org' } }, { name: '원래 시장 이름' });
  assert(!card.includes('2026-10-28'));
  assert(card.includes('2019'));
  assert(card.includes('Original source'));
  assert(card.includes('원래 가게 이름'));
}
console.log('PASS: four locales, persistent selector state, UI dictionary coverage, source title preservation, strict media evidence, written-source compatibility and historical dates.');
