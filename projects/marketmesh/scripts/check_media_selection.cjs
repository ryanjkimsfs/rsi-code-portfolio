const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const root = path.resolve(__dirname, '..');
const source = name => fs.readFileSync(path.join(root, 'assets/js', name + '.js'), 'utf8');

function environment(language = 'en', includeWalks = false) {
  let document;
  class Element {
    constructor(tag) {
      this.tagName = tag;
      this.children = [];
      this.attributes = {};
      this.dataset = {};
      this.listeners = {};
      this.classList = { contains: name => this.className.split(' ').includes(name) };
    }
    set className(value) { this.attributes.class = value; }
    get className() { return this.attributes.class || ''; }
    set id(value) { this.attributes.id = value; }
    get id() { return this.attributes.id || ''; }
    get firstElementChild() { return this.children[0]; }
    get isConnected() { return document.body.contains(this); }
    setAttribute(name, value) {
      this.attributes[name] = String(value);
      if (name.startsWith('data-')) this.dataset[name.slice(5).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())] = String(value);
    }
    getAttribute(name) { return this.attributes[name]; }
    matches(selector) {
      return selector.split(',').some(part => {
        const pieces = part.trim().split(/\s+/);
        const own = pieces.pop();
        const tag = own.match(/^[a-z][a-z0-9]*/);
        return (!tag || this.tagName === tag[0]) &&
          [...own.matchAll(/\.([\w-]+)/g)].every(match => this.classList.contains(match[1])) &&
          [...own.matchAll(/\[([\w-]+)\]/g)].every(match => this.getAttribute(match[1]) !== undefined) &&
          (!pieces.length || Boolean(this.parentElement && this.parentElement.closest(pieces.join(' '))));
      });
    }
    closest(selector) { return this.matches(selector) ? this : this.parentElement && this.parentElement.closest(selector); }
    querySelectorAll(selector) { return this.children.flatMap(child => (child.matches(selector) ? [child] : []).concat(child.querySelectorAll(selector))); }
    querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
    contains(element) { return element === this || this.children.some(child => child.contains(element)); }
    remove() {
      if (this.parentElement) this.parentElement.children.splice(this.parentElement.children.indexOf(this), 1);
      this.parentElement = null;
    }
    appendChild(element) { element.remove(); element.parentElement = this; this.children.push(element); return element; }
    replaceChildren(...children) { this.children.slice().forEach(child => child.remove()); children.forEach(child => this.appendChild(child)); }
    before(element) { this.insertSibling(element, 0); }
    after(element) { this.insertSibling(element, 1); }
    insertSibling(element, offset) {
      element.remove();
      element.parentElement = this.parentElement;
      this.parentElement.children.splice(this.parentElement.children.indexOf(this) + offset, 0, element);
    }
    set innerHTML(html) { this.replaceChildren(); this.insertAdjacentHTML('beforeend', html); }
    insertAdjacentHTML(position, html) {
      assert.equal(position, 'beforeend');
      const stack = [this];
      for (const token of html.match(/<[^>]+>|[^<]+/g) || []) {
        if (token.startsWith('</')) stack.pop();
        else if (token.startsWith('<')) {
          const tag = token.match(/^<([\w-]+)/)[1];
          const element = new Element(tag);
          for (const attribute of token.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) {
            if (attribute.index > 1) element.setAttribute(attribute[1], attribute[2] || '');
          }
          stack[stack.length - 1].appendChild(element);
          if (!['img', 'input', 'br'].includes(tag)) stack.push(element);
        } else stack[stack.length - 1].textContent = (stack[stack.length - 1].textContent || '') + token;
      }
    }
    addEventListener(type, handler, options = {}) { (this.listeners[type] ||= []).push({ handler, signal: options.signal }); }
    click() {
      if (this.disabled) return;
      if (this.onclick) this.onclick();
      for (let element = this; element; element = element.parentElement) {
        for (const listener of element.listeners.click || []) if (!listener.signal?.aborted) listener.handler({ target: this });
      }
    }
    focus() { document.activeElement = this; }
    scrollIntoView() { this.scrolled = true; }
  }
  document = { body: new Element('body'), head: new Element('head'), createElement: tag => new Element(tag) };
  document.getElementById = id => document.body.querySelectorAll('[id]').find(element => element.id === id);
  const timers = new Map();
  let timerNumber = 0;
  const preferences = { 'media-language': language, 'media-walkthroughs': includeWalks };
  const app = {
    i18n: { lang: language },
    dom: { esc: value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;') },
    storage: { get: (key, fallback) => preferences[key] ?? fallback },
    national: {
      safeLink: value => /^https:\/\//.test(value || '') ? value : '',
      locationTag: market => '<span class="location-tag">' + market.id + '</span>'
    },
    mediaRail: { mount() {}, release() {} }
  };
  const windowListeners = {};
  const window = {
    MM: app, IntersectionObserver: class { constructor() { assert.fail('Social media must never auto-load'); } },
    addEventListener: (type, handler) => (windowListeners[type] ||= new Set()).add(handler),
    removeEventListener: (type, handler) => windowListeners[type]?.delete(handler)
  };
  const context = vm.createContext({
    window,
    document, URL, URLSearchParams, AbortController,
    setTimeout: callback => { timers.set(++timerNumber, callback); return timerNumber; },
    clearTimeout: timer => timers.delete(timer)
  });
  for (const script of ['media-locale', 'market-media', 'market-archive']) vm.runInContext(source(script), context);
  function host() { return document.body.appendChild(new Element('section')); }
  return { app, context, document, timers, host, window, windowListeners };
}

const market = { id: 'market-a' };
const records = { byId: { 'market-a': market, 'market-b': { id: 'market-b' } }, archive: { links: [] }, content: [] };
const videos = Array.from({ length: 6 }, (_, index) => ({
  marketId: market.id, platform: 'youtube', videoId: 'video00000' + index,
  source: 'https://www.youtube.com/watch?v=video00000' + index, title: 'Video ' + index,
  author: 'Original creator', checkedAt: '2026-10-01', language: 'en', languageBasis: 'transcript', languageEvidence: 'Verified transcript'
}));
const reels = videos.map((video, index) => ({
  ...video, platform: 'instagram', kind: 'social-post', title: 'Reel ' + index,
  url: 'https://www.instagram.com/reel/post' + index + '/', publisher: 'Original publisher', tags: ['food'], context: 'Source context'
}));
const articles = reels.map((reel, index) => ({ ...reel, platform: 'web', kind: 'article', languageBasis: 'article-text', title: 'Article ' + index, url: 'https://example.com/article/' + index }));
const { app, context, document, timers, host } = environment();
const videoHost = host();
const moreFor = element => element.parentElement.querySelectorAll('.media-show-more').find(button => button.getAttribute('aria-controls') === element.id);
const titles = element => element.querySelectorAll('h3').map(heading => heading.textContent || heading.querySelector('a')?.textContent.trim());

// Publication dates come only from the source, never from our review timestamp.
const datedVideo = app.marketMedia.card({ ...videos[0], publishedAt: '2026-02-18' }, records);
assert.match(datedVideo, /<time datetime="2026-02-18">/);
for (const publishedAt of [undefined, '', '2026-02-30', 'not-a-date']) {
  const markup = app.marketMedia.card({ ...videos[0], publishedAt }, records);
  assert(!markup.includes('<time'), 'Missing or invalid publication dates must not be invented');
  assert(markup.includes('Publication date unavailable'));
  assert(!markup.includes(videos[0].checkedAt), 'Review date is not a publication date');
}

app.marketMedia(videos, videoHost, records);
assert.equal(videoHost.querySelectorAll('article').length, 3);
const more = moreFor(videoHost);
assert.equal(more.type, 'button');
assert.equal(more.getAttribute('aria-expanded'), 'false');
assert.match(more.getAttribute('aria-label'), /Market videos.*Show more/);
videoHost.querySelector('.media-play').click();
const player = videoHost.querySelector('iframe');
assert.equal(timers.size, 1);
player.onload();
assert.equal(timers.size, 0);
assert(videoHost.querySelector('.media-return'), 'Recovery stays available after iframe load');
more.click();
assert.equal(videoHost.querySelectorAll('article').length, 6);
assert.equal(videoHost.querySelector('iframe'), player, 'Show more preserves an active player');
assert.equal(more.getAttribute('aria-expanded'), 'true');
assert.equal(document.activeElement, videoHost.children[3]);
assert(videoHost.children[3].scrolled);
more.click();
assert.equal(videoHost.querySelectorAll('article').length, 6);
videoHost.querySelector('.media-return').click();
assert.equal(videoHost.querySelector('iframe'), null);
assert.equal(document.activeElement, videoHost.querySelector('.media-play'));
videoHost.children[5].querySelector('.media-play').click();
assert(videoHost.children[5].querySelector('iframe'), 'Revealed players are interactive');
app.marketMedia(videos.slice(0, 2), videoHost, records);
assert.equal(timers.size, 0, 'Rerender cancels pending timeouts');
assert.equal(more.onclick, null);
assert.equal(more.isConnected, false);
assert.equal(moreFor(videoHost), undefined);

const rejected = [
  { language: 'ko' }, { language: 'und' }, { languageEvidence: '' }, { languageBasis: 'caption-only' },
  { language: 'zxx', languageNeutral: true, languageBasis: 'silent-walkthrough' },
  { source: 'https://example.com/watch?v=video000000' }, { marketId: 'unknown-market' }
].map(overrides => ({ ...videos[0], ...overrides, title: 'Rejected' }));
app.marketMedia(rejected.concat(videos), videoHost, records);
assert.deepEqual(titles(videoHost), ['Video 0', 'Video 1', 'Video 2']);
moreFor(videoHost).click();
assert.equal(videoHost.querySelectorAll('article').length, 6);
app.marketMedia(rejected, videoHost, records);
assert(videoHost.querySelector('p.national-note'));
assert.equal(videoHost.querySelector('.national-empty'), null);
assert.equal(moreFor(videoHost), undefined);
const subtitles = { ...videos[0], title: 'Subtitled', languageBasis: 'subtitles' };
app.marketMedia([subtitles, videos[0], { ...videos[1], title: 'On screen', languageBasis: 'on-screen' }], videoHost, records);
assert.deepEqual(titles(videoHost), ['Video 0', 'Subtitled', 'On screen']);
assert.equal(moreFor(videoHost), undefined, 'Exactly three cards need no expansion');
const subtitledButton = videoHost.children[1].querySelector('.media-play');
subtitledButton.click();
assert.match(videoHost.querySelector('iframe').src, /cc_lang_pref=en&cc_load_policy=1/);
app.marketMedia.release(videoHost);
assert.equal(timers.size, 0);
for (const expected of ['Original creator', videos[0].source]) assert(app.marketMedia.card(videos[0], records).includes(expected));
assert(!app.marketMedia.card(videos[0], records).includes('Embed metadata checked'), 'Internal verification date is not customer-facing');
const walks = environment('en', true);
assert.equal(walks.app.mediaLocale.matches({ ...videos[0], language: 'zxx', languageNeutral: true, languageBasis: 'silent-walkthrough' }), true);
assert.equal(walks.app.mediaLocale.matches({ ...videos[0], language: 'ko' }), false);

const socialHost = host();
socialHost.setAttribute('data-inline-social', '');
app.marketMedia.preview(socialHost, reels.map(reel => app.marketArchive.card(reel, market)), 'Reels', 'Empty');
assert.equal(socialHost.querySelectorAll('article').length, 3);
assert.equal(socialHost.querySelector('iframe'), null);
assert.equal(socialHost.querySelector('.instagram-placeholder'), null);
assert.equal(timers.size, 0);
moreFor(socialHost).click();
assert.equal(socialHost.querySelector('iframe'), null, 'Show more must not load Instagram');
const instagramButton = socialHost.children[5].querySelector('.instagram-load');
instagramButton.click();
const instagramFrame = socialHost.querySelector('iframe');
assert.equal(instagramFrame.src, reels[5].url + 'embed/');
assert.equal(timers.size, 1);
instagramFrame.onload();
assert.equal(timers.size, 0);
assert(socialHost.querySelector('.media-return'));
socialHost.querySelector('.media-return').click();
assert.equal(document.activeElement, instagramButton);
instagramButton.click();
socialHost.querySelector('iframe').onerror();
assert.equal(socialHost.querySelector('iframe'), null);
assert.equal(timers.size, 0);
instagramButton.click();
Array.from(timers.values())[0]();
assert.equal(socialHost.querySelector('iframe'), null);
assert.equal(timers.size, 0);
instagramButton.click();
const pendingFrame = socialHost.querySelector('iframe');
app.marketMedia.release(socialHost);
assert.equal(timers.size, 0);
assert.equal(pendingFrame.onload, null);
assert.equal(pendingFrame.onerror, null);
instagramButton.click();
assert.equal(socialHost.querySelector('iframe'), null, 'Released click handlers are inactive');

const archiveHost = host();
const foreignReel = { ...reels[0], title: 'Korean summary', language: 'ko' };
const captionReel = { ...reels[0], title: 'Caption summary', languageBasis: 'caption-only' };
records.archive.links = reels.concat(articles, foreignReel, captionReel, { ...reels[0], marketId: 'market-b', title: 'Other market' }, { ...articles[0], url: 'javascript:alert(1)', title: 'Unsafe' });
app.marketArchive.sourceList(market, records, archiveHost);
for (const selector of ['.archive-social', '.archive-links']) {
  const list = archiveHost.querySelector(selector);
  assert.equal(list.querySelectorAll('article').length, 3);
  moreFor(list).click();
  assert(list.querySelectorAll('article').every(article => article.dataset.contentMarket === market.id));
}
assert.equal(archiveHost.querySelector('.archive-social').querySelectorAll('article').length, 7, 'Selected-language captions remain, while another-language post is excluded');
assert.deepEqual(titles(archiveHost.querySelector('.archive-links')), articles.map(article => article.title));
assert.equal(archiveHost.querySelector('iframe'), null);
assert(archiveHost.querySelectorAll('p.national-note').some(note => /Only clicking/.test(note.textContent)));
archiveHost.querySelector('.instagram-load').click();
assert.equal(timers.size, 1);
app.marketArchive.sourceList(market, records, archiveHost);
assert.equal(timers.size, 0, 'Archive rerender cleans up even without mediaRail');
const attributed = app.marketArchive.card(foreignReel, market, true);
for (const expected of ['Original publisher', foreignReel.url, '한국어', 'Translate original']) assert(attributed.includes(expected));
assert(!attributed.includes('Source context'), 'Unlabelled context must not bypass selected-language presentation');
assert(app.marketMedia.instagramCard(reels[0], market).includes('Original publisher'));
assert.equal(app.marketMedia.instagramURL('https://instagram.com.evil.test/reel/post/'), null);

// The home controller has its own integration test. Exercise its public card
// contract directly here instead of slicing unrelated controller source text.
for (const platform of ['instagram', 'tiktok', 'twitter', 'x', 'facebook', 'threads']) {
  const unknown = { ...captionReel, platform, language: 'und', title: platform + ' written source' };
  const rendered = app.marketArchive.card(unknown, market, !app.mediaLocale.matches(unknown));
  assert(rendered.includes(unknown.title));
  assert(!/iframe|social-native-load|instagram-load/.test(rendered));
}
assert(!app.marketArchive.card(captionReel, market).includes('instagram-load'), 'Direct calls also enforce caption-only fallback');
assert.equal(app.marketMedia.socialURL('douyin', 'https://jingxuan.douyin.com/m/video/7611910504256353359').url, 'https://jingxuan.douyin.com/m/video/7611910504256353359');
assert.equal(app.marketMedia.socialURL('douyin', 'https://jingxuan.douyin.com/search/market'), null);

// Foreign platforms keep credited exact-post cards without inventing a player.
for (const [platform, url] of Object.entries({
  douyin: 'https://www.douyin.com/video/1234567890123456789',
  xiaohongshu: 'https://www.xiaohongshu.com/explore/1234567890abcdef12345678?xsec_token=public-link-token',
  bilibili: 'https://www.bilibili.com/video/BV1234567890/',
  weibo: 'https://weibo.com/2/detail/1234567890123456',
  note: 'https://note.com/travel/n/n123456abcdef',
  huya: 'https://www.huya.com/video/play/1234567890.html',
  lemon8: 'https://www.lemon8-app.com/@traveller/1234567890123456789'
})) {
  const post = { ...captionReel, platform, url, title: 'Market visit on ' + platform,
    publisher: 'Credited creator', language: 'en', languageBasis: 'subtitles',
    creatorMetadata: { status: 'verified', sourceURL: url, checkedAt: '2026-10-28', name: 'Source author', handle: '@source', profileURL: 'https://unrelated.test/profile' } };
  assert(app.marketMedia.isSocialPost(post));
  assert.equal(app.marketMedia.canEmbed(post), false, 'Known playback language does not imply embed support');
  const html = app.marketArchive.card(post, market);
  assert(html.includes('social-post-card') && html.includes(app.marketMedia.platformName(platform)));
  assert(html.includes('Source author') && html.includes(app.dom.esc(url)));
  assert(!/iframe|social-native-load|instagram-load|unrelated\.test|x\.com\//.test(html));
  assert.equal(app.marketMedia.socialURL(platform, url.replace('https://', 'http://')), null);
  assert.equal(app.marketMedia.socialURL(platform, url.replace(new URL(url).host, new URL(url).host + '.evil.test')), null);
  assert.equal(app.marketMedia.socialURL(platform, 'https://user:password@' + new URL(url).host + new URL(url).pathname), null);
}

const image = { status: 'verified', url: 'https://example.com/article/photo.jpg', sourceURL: articles[0].url, checkedAt: '2026-10-26', credit: 'Photographer / Publisher', alt: 'Actual article image' };
const illustrated = { ...articles[0], thumbnail: image.url, thumbnailMetadata: image };
assert(app.marketArchive.card(illustrated, market, true).includes('<figure class="article-thumbnail">'));
assert(app.marketArchive.card(illustrated, market, true).includes('Photographer / Publisher'));
assert(app.marketArchive.card(illustrated, market, true).includes('width="640" height="400"'));
const imageHost = host();
app.marketMedia.preview(imageHost, [app.marketArchive.card(illustrated, market, true)], 'Article image', 'Empty');
imageHost.listeners.error[0].handler({ target: imageHost.querySelector('img') });
assert.equal(imageHost.querySelector('figure').hidden, true);
assert(imageHost.querySelector('h3 a'), 'Image failure keeps the text title and original source link');
for (const metadata of [undefined, { ...image, status: 'candidate-review' }, { ...image, sourceURL: 'https://elsewhere.example/' }]) {
  assert(!app.marketArchive.card({ ...illustrated, thumbnailMetadata: metadata }, market, true).includes('<img'));
}

const native = environment();
const nativeHost = native.host();
const tiktok = { ...reels[0], platform: 'tiktok', url: 'https://www.tiktok.com/@creator/video/7188464280075881729', title: 'Verified TikTok fixture' };
const xpost = { ...tiktok, platform: 'x', url: 'https://twitter.com/creator/status/1039300341089484800', title: 'Written X fixture', languageBasis: 'post-text', mediaType: 'text' };
assert(native.app.marketArchive.card(xpost, market, true).includes('social-native-load'), 'A verified written X post still offers click-to-load in the written section');
assert(native.app.marketArchive.card({ ...xpost, mediaType: 'image' }, market, true).includes('social-native-load'));
for (const mediaType of ['video', 'unverified', undefined]) assert(!native.app.marketArchive.card({ ...xpost, mediaType }, market, true).includes('social-native-load'));
const poster = { ...image, kind: 'social-post-poster', sourceURL: captionReel.url };
const captionPoster = native.app.marketArchive.card({ ...captionReel, thumbnail: poster.url, thumbnailMetadata: poster }, market, true);
assert(captionPoster.includes('Original post image:'));
assert(captionPoster.includes('Written post summary'));
assert(!captionPoster.includes('instagram-load'));
assert(captionPoster.includes('class="post-poster '), 'Caption-only posts still have an image preview linking to the source');
assert(captionPoster.includes('class="post-creator"'));
const credited = { ...captionReel, publisher: 'Official creator · @real_creator', thumbnail: poster.url, thumbnailMetadata: poster };
const creditedMarkup = native.app.marketArchive.card(credited, market, true);
assert(creditedMarkup.includes('https://www.instagram.com/real_creator/'));
assert(creditedMarkup.includes('<strong>Official creator</strong>'));
assert(creditedMarkup.includes('@real_creator'));
for (const metadata of [undefined, { ...poster, sourceURL: reels[1].url }, { ...poster, status: 'unverified' }, { ...poster, credit: '' }, { ...poster, url: 'https://user:password@example.com/image.jpg' }]) {
  assert(!native.app.marketArchive.card({ ...credited, thumbnail: metadata?.url, thumbnailMetadata: metadata }, market).includes('<img'), 'Never substitute unverified or mismatched images');
}
const brokenPreviewHost = native.host();
native.app.marketMedia.preview(brokenPreviewHost, [creditedMarkup], 'Preview', 'Empty');
brokenPreviewHost.listeners.error[0].handler({ target: brokenPreviewHost.querySelector('img') });
assert.equal(brokenPreviewHost.querySelector('.post-poster').hidden, true);
assert.equal(brokenPreviewHost.querySelector('.post-preview-fallback').hidden, false);
assert(brokenPreviewHost.querySelector('.post-creator'), 'Failed image keeps creator credit');
assert(brokenPreviewHost.querySelector('.social-original'), 'Failed image keeps original post accessible');
const spoofedCreator = native.app.marketArchive.card({ ...credited, creatorMetadata: { status: 'verified', sourceURL: reels[1].url, checkedAt: '2026-10-27', name: 'Wrong creator', handle: 'wrong' } }, market);
assert(!spoofedCreator.includes('Wrong creator'));
assert(!creditedMarkup.includes('Follow'), 'No fabricated follow, verification or engagement controls');
for (const value of ['https://tiktok.com.evil.test/@a/video/7188464280075881729', 'https://www.tiktok.com/@a/photo/7188464280075881729', 'http://www.tiktok.com/@a/video/7188464280075881729', 'https://user@www.tiktok.com/@a/video/7188464280075881729', 'https://www.tiktok.com:123/@a/video/7188464280075881729']) assert.equal(native.app.marketMedia.socialURL('tiktok', value), null);
assert.equal(native.app.marketMedia.socialURL('x', 'https://x.com.evil.test/a/status/12345'), null);
assert.equal(native.app.marketMedia.socialURL('x', xpost.url).url, 'https://x.com/creator/status/1039300341089484800');
assert.equal(native.app.marketMedia.canEmbed({ ...tiktok, languageBasis: 'caption-only' }), false);
native.app.marketMedia.preview(nativeHost, [native.app.marketArchive.card(tiktok, market)], 'Native', 'Empty');
assert.equal(nativeHost.querySelector('iframe'), null);
assert.equal(native.document.head.children.length, 0);
nativeHost.querySelector('.social-native-load').click();
let nativeFrame = nativeHost.querySelector('iframe');
nativeFrame.contentWindow = {};
assert.match(nativeFrame.src, /^https:\/\/www.tiktok.com\/player\/v1\/7188464280075881729\?.*autoplay=0/);
nativeFrame.onload();
assert.equal(native.timers.size, 1, 'Document load does not prove TikTok player readiness');
const send = event => [...native.windowListeners.message].forEach(handler => handler(event));
send({ origin: 'https://evil.test', source: nativeFrame.contentWindow, data: { 'x-tiktok-player': true, type: 'onPlayerReady' } });
assert.equal(native.timers.size, 1);
send({ origin: 'https://www.tiktok.com', source: {}, data: { 'x-tiktok-player': true, type: 'onPlayerReady' } });
assert.equal(native.timers.size, 1, 'An unrelated TikTok frame cannot mark this player ready');
send({ origin: 'https://www.tiktok.com', source: nativeFrame.contentWindow, data: { 'x-tiktok-player': true, type: 'onPlayerReady' } });
assert.equal(native.timers.size, 0);
send({ origin: 'https://www.tiktok.com', source: nativeFrame.contentWindow, data: { 'x-tiktok-player': true, type: 'onPlayerError' } });
assert.equal(nativeHost.querySelector('iframe'), null);
assert.equal(native.windowListeners.message.size, 0);
assert(nativeHost.querySelector('a.social-original'));
nativeHost.querySelector('.social-native-load').click();
[...native.timers.values()][0]();
assert.equal(nativeHost.querySelector('iframe'), null);
assert.equal(native.timers.size, 0);
assert(nativeHost.querySelector('a.social-original'));
nativeHost.querySelector('.social-native-load').click();
native.app.marketMedia.release(nativeHost);
assert.equal(native.timers.size, 0);
assert.equal(native.windowListeners.message.size, 0);

// Load failures and late widget promises must not replace the restored preview.
native.app.marketMedia.preview(nativeHost, [native.app.marketArchive.card(xpost, market)], 'X', 'Empty');
assert.equal(native.document.head.children.length, 0, 'No X script before a click');
nativeHost.querySelector('.social-native-load').click();
assert.equal(native.document.head.children.length, 1);
assert.equal(native.document.head.firstElementChild.src, 'https://platform.twitter.com/widgets.js');
native.document.head.firstElementChild.onerror();

async function checkX() {
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(native.timers.size, 0);
  assert(nativeHost.querySelector('.social-native-load'));
  assert(nativeHost.querySelector('a.social-original'));
  let finish;
  native.window.twttr = { widgets: { createTweet: (id, target, options) => {
    assert.equal(id, '1039300341089484800');
    assert.equal(options.dnt, true);
    return new Promise(resolve => { finish = resolve; });
  } } };
  nativeHost.querySelector('.social-native-load').click();
  await new Promise(resolve => setImmediate(resolve));
  [...native.timers.values()][0]();
  finish({});
  await new Promise(resolve => setImmediate(resolve));
  assert(nativeHost.querySelector('.social-native-load'), 'Late widget completion cannot remount a timed-out card');
  assert.equal(native.timers.size, 0);
}

async function checkCopy() {
  let copied;
  native.context.navigator = { clipboard: { writeText: async value => { copied = value; } } };
  const copyHost = native.host();
  native.app.marketMedia.preview(copyHost, [creditedMarkup], 'Copy test', 'Empty');
  const button = copyHost.querySelector('.post-copy');
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(copied, captionReel.url, 'Copy action uses the original post URL');
  assert.equal(copyHost.querySelector('.post-copy-status').textContent, 'Post link copied.');
  native.context.navigator.clipboard.writeText = async () => { throw new Error('Permission denied'); };
  button.click();
  await new Promise(resolve => setImmediate(resolve));
  assert.match(copyHost.querySelector('.post-copy-status').textContent, /Could not copy/);
  assert(copyHost.querySelector('.social-original'), 'Clipboard failure preserves source navigation');
  native.context.navigator.clipboard = undefined;
  button.click();
  assert.match(copyHost.querySelector('.post-copy-status').textContent, /original-post link/);
}

const korean = environment('ko');
const koreanHost = korean.host();
korean.app.marketMedia(videos.map(video => ({ ...video, language: 'ko' })), koreanHost, records);
assert.match(moreFor(koreanHost).textContent, /더 보기/);
assert.equal(koreanHost.querySelectorAll('article').length, 3);

// The home rail starts with ten sourced featured visits; general visits are
// only revealed by See more. Region/language filters never get padded.
const featuredVideos = Array.from({ length: 12 }, (_, index) => {
  const videoId = 'guest' + String(index).padStart(6, '0');
  const source = 'https://www.youtube.com/watch?v=' + videoId;
  return { ...videos[0], videoId, source, title: 'Featured visit ' + index,
    featuredVisit: { people: [{ name: 'Guest ' + Math.floor(index / 4), nameEn: 'Guest ' + Math.floor(index / 4) }], evidenceURL: source, basis: 'original-title', evidence: 'Fixture original title names the visiting guest.' } };
});
const visits = environment();
const visitsHost = visits.host();
const allVisits = featuredVideos.concat(videos);
visits.app.marketMedia(allVisits, visitsHost, records, { featuredHome: true });
assert.equal(visitsHost.querySelectorAll('article').length, 10);
assert.equal(visitsHost.querySelectorAll('[data-featured-visit]').length, 10);
assert.deepEqual(titles(visitsHost).slice(0, 3), ['Featured visit 0', 'Featured visit 4', 'Featured visit 8'], 'First cards offer different visitors, not one repeated channel');
assert.equal(visitsHost.querySelectorAll('iframe').length, 0);
moreFor(visitsHost).click();
assert.equal(visitsHost.querySelectorAll('article').length, 18);
assert.equal(visitsHost.querySelectorAll('[data-featured-visit]').length, 12);
assert(titles(visitsHost).includes('Video 0'), 'Ordinary visits stay available in See more');
const unrelated = { ...featuredVideos[0], marketId: 'other-market' };
const foreign = { ...featuredVideos[0], language: 'ko' };
assert.equal(visits.app.marketMedia.videoSelection([unrelated, foreign], records, true).posts.length, 0);
assert.equal(visits.app.marketMedia.featuredVisit({ ...featuredVideos[0], featuredVisit: { ...featuredVideos[0].featuredVisit, evidenceURL: videos[0].source } }), false);
visits.app.marketMedia(videos, visitsHost, records, { featuredHome: true });
assert.equal(visitsHost.querySelectorAll('article').length, 0, 'No unverified filler when a region has no featured visits');
moreFor(visitsHost).click();
assert.equal(visitsHost.querySelectorAll('article').length, 6);
assert.equal(visitsHost.querySelectorAll('p.national-note').length, 0, 'Empty featured note is replaced when general visits are expanded');
visits.app.marketMedia([{ ...featuredVideos[0], startSeconds: 331 }], visitsHost, records, { featuredHome: true });
visitsHost.querySelector('.media-play').click();
assert.equal(new URL(visitsHost.querySelector('iframe').src).searchParams.get('start'), '331', 'A sourced chapter opens directly at the market visit');
visits.app.marketMedia.release(visitsHost);
checkX().then(checkCopy).then(() => console.log('PASS: credited social previews, exact-source images, copy-link success/failure, language restrictions, click-only Instagram/TikTok/X, timeout recovery and cleanup.')).catch(error => { console.error(error); process.exitCode = 1; });
