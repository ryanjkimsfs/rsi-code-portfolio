const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
// Minimal DOM: just enough tree, selectors, focus and events for the real preview module.
const VOID = new Set(['img', 'br', 'input', 'path', 'circle']);
const decode = value => value.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&amp;/g, '&');
let focused = null;
class El {
  constructor(tag, attrs = {}) { this.tag = tag; this.attrs = attrs; this.kids = []; this.parent = null; this.listeners = {}; }
  get dataset() { return Object.fromEntries(Object.entries(this.attrs).filter(([key]) => key.startsWith('data-')).map(([key, value]) => [key.slice(5).replace(/-(\w)/g, (_, c) => c.toUpperCase()), value])); }
  get hidden() { return 'hidden' in this.attrs; } set hidden(value) { if (value) this.attrs.hidden = ''; else delete this.attrs.hidden; }
  get open() { return 'open' in this.attrs; } set open(value) { if (value) this.attrs.open = ''; else delete this.attrs.open; }
  get className() { return this.attrs.class || ''; } set className(value) { this.attrs.class = value; }
  get isConnected() { let node = this; while (node.parent) node = node.parent; return node === html; }
  setAttribute(key, value) { this.attrs[key] = String(value); }
  getAttribute(key) { return key in this.attrs ? this.attrs[key] : null; }
  addEventListener(type, callback) { (this.listeners[type] ||= []).push(callback); }
  dispatch(type, init = {}) { const event = Object.assign({ target: this, defaultPrevented: false, preventDefault() { this.defaultPrevented = true; } }, init); for (let node = this; node; node = node.parent) (node.listeners[type] || []).forEach(callback => callback.call(node, event)); }
  click() { this.dispatch('click'); }
  focus() { if (this.isConnected) focused = this; }
  scrollIntoView() {}
  contains(node) { for (; node; node = node.parent) if (node === this) return true; return false; }
  closest(selector) { for (let node = this; node; node = node.parent) if (matches(node, selector)) return node; return null; }
  append(...nodes) { nodes.forEach(node => { if (node instanceof El) node.parent = this; this.kids.push(node); }); }
  replaceChildren(...nodes) { this.kids.forEach(node => { if (node instanceof El) node.parent = null; }); this.kids = []; this.append(...nodes); }
  set innerHTML(markup) { this.replaceChildren(...parse(markup)); }
  insertAdjacentHTML(_where, markup) { this.append(...parse(markup)); }
  get textContent() { return this.kids.map(node => node instanceof El ? node.textContent : node).join(''); }
  set textContent(value) { this.replaceChildren(String(value)); }
  descendants() { return this.kids.filter(node => node instanceof El).flatMap(node => [node, ...node.descendants()]); }
  querySelectorAll(selector) { return this.descendants().filter(node => matches(node, selector)); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
}
function simple(node, selector) {
  return selector.match(/^[a-z][\w-]*|[#.][\w-]+|\[[^\]]+\]/gi).every(part => {
    if (part[0] === '#') return node.attrs.id === part.slice(1);
    if (part[0] === '.') return node.className.split(/\s+/).includes(part.slice(1));
    if (part[0] === '[') { const [, key, value] = part.match(/^\[([\w-]+)(?:="([^"]*)")?\]$/); return key in node.attrs && (value === undefined || node.attrs[key] === value); }
    return node.tag === part.toLowerCase();
  });
}
function matches(node, selector) {
  const parts = selector.trim().split(/\s+/);
  if (!simple(node, parts.pop())) return false;
  for (let up = node.parent; parts.length && up; up = up.parent) if (simple(up, parts.at(-1))) parts.pop();
  return !parts.length;
}
function parse(markup) {
  const fragment = new El('#fragment'); let current = fragment;
  for (const [, closing, tag, rest, textNode] of markup.matchAll(/<(\/?)([a-z][\w-]*)([^>]*)>|([^<]+)/gi)) {
    if (textNode !== undefined) { current.append(decode(textNode)); continue; }
    if (closing) { current = current.parent; continue; }
    const node = new El(tag.toLowerCase(), Object.fromEntries([...rest.matchAll(/([\w:-]+)(?:="([^"]*)")?/g)].map(([, key, value = '']) => [key, decode(value)])));
    current.append(node);
    if (!VOID.has(node.tag) && !rest.endsWith('/')) current = node;
  }
  const nodes = fragment.kids; fragment.replaceChildren(); return nodes;
}
const html = new El('html'), body = new El('body');
html.append(body);
const homeHTML = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const resultRows = () => '<button type="button" data-market="a" data-vendor="a1" aria-controls="discoveryPreview">Alpha Shop row</button><button type="button" data-market="a" aria-controls="discoveryPreview">Alpha row</button><button type="button" data-market="b" aria-controls="discoveryPreview">Beta row</button>';
body.innerHTML = '<div id="results">' + resultRows() + '</div>' + homeHTML.match(/<section id="discoveryPreview"[\s\S]*?<\/section>/)[0] + '<div id="discoveryMapSurface"></div>';
const document = {
  body, get activeElement() { return focused && focused.isConnected ? focused : body; },
  getElementById: id => html.querySelector('#' + id), querySelectorAll: selector => html.querySelectorAll(selector), createElement: tag => new El(tag)
};
// Stubbed dependencies: loadVendors stays pending until the test settles it.
const pending = [], layoutMounts = [];
const esc = value => String(value == null ? '' : value).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const markets = { a: { id: 'a', name: 'Alpha Market', products: [] }, b: { id: 'b', name: 'Beta Market', products: [] } };
const records = { vendors: [{ id: 'a1', marketId: 'a', name: 'Alpha Shop', products: ['apples'] }, { id: 'b1', marketId: 'b', name: 'Beta Shop', products: ['beans'] }] };
let closes = 0; const closeReasons = [];
const app = {
  dom: { esc }, i18n: { text: (_ko, en) => en },
  national: { loadVendors: (_records, id) => new Promise((resolve, reject) => pending.push({ id, resolve, reject })), href: market => 'market.html?m=' + market.id },
  marketArchive: { layouts: () => [{}], open() {}, preview(market, _records, host) { layoutMounts.push(market.id); host.textContent = 'Layout of ' + market.name; } },
  marketProfiles: { officialSocial: () => '', phone: () => '<span class="market-phone">Phone number unavailable</span>', shopHref: vendor => 'shop.html?v=' + vendor.id, name: market => market.name, localized: vendor => vendor, history: () => '', vendorCard: vendor => '<article><h1>' + esc(vendor.name) + '</h1></article>' }
};
vm.runInContext(fs.readFileSync(path.join(root, 'assets/js/discovery-preview.js'), 'utf8'), vm.createContext({ window: { MM: app, matchMedia: () => ({ matches: false }) }, document }));
const preview = app.discoveryPreview.create({ onClose(backToMap) { closes++; closeReasons.push(backToMap); } });
const $ = id => document.getElementById(id);
const content = $('previewContent'), panel = $('discoveryPreview'), surface = $('discoveryMapSurface');
const flush = () => new Promise(resolve => setImmediate(resolve));
async function settle(index, fail) { pending[index][fail ? 'reject' : 'resolve'](); await flush(); }
(async () => {
  // (a) A superseded market's late load must not render or mount into B.
  const rowA = () => html.querySelectorAll('#results [data-market="a"]').find(node => !node.attrs['data-vendor']);
  const triggerA = rowA();
  triggerA.focus();
  preview.open(records, markets.a);
  preview.open(records, markets.b);
  assert.equal(panel.hidden, false); assert.equal(surface.hidden, true);
  assert.equal(body.getAttribute('data-market-detail'), 'open', 'Selection replaces the search workspace');
  await settle(1);
  assert(content.textContent.includes('Beta Market') && !content.textContent.includes('Alpha'));
  await settle(0);
  assert(!content.textContent.includes('Alpha'), 'Late market A load writes nothing');
  assert.equal(content.getAttribute('aria-busy'), 'false');
  assert(document.activeElement === $('backToMap'), 'Initial open keeps focus on Back');
  assert(panel.querySelector('[role="status"]').textContent.includes('Beta Market'), 'Completion is announced in a stable live region');
  // Late toggle from a stale layout <details> must not mount into the newer preview.
  preview.open(records, markets.a); await settle(2);
  const staleLayout = content.querySelector('.preview-layout');
  preview.open(records, markets.b); await settle(3);
  staleLayout.open = true; staleLayout.dispatch('toggle');
  assert.deepEqual(layoutMounts, [], 'Stale toggle mounts nothing');
  const layout = content.querySelector('.preview-layout'); layout.open = true; layout.dispatch('toggle');
  assert.deepEqual(layoutMounts, ['b']); assert(layout.textContent.includes('Layout of Beta Market'));
  // (b) close() while loading clears busy state and restores the map.
  preview.open(records, markets.a);
  assert.equal(content.getAttribute('aria-busy'), 'true');
  preview.close(false);
  assert.equal(content.getAttribute('aria-busy'), 'false'); assert.equal(panel.hidden, true); assert.equal(surface.hidden, false);
  assert.equal(body.getAttribute('data-market-detail'), 'closed', 'Closing restores search and results');
  await settle(4);
  assert.equal(content.textContent, '', 'Load resolving after close writes nothing'); assert.equal(panel.hidden, true);
  // A render exception must not leave the region busy.
  const history = app.marketProfiles.history; app.marketProfiles.history = () => { throw new Error('boom'); };
  const failing = preview.open(records, markets.b); pending[5].resolve();
  await assert.rejects(failing, /boom/);
  assert.equal(content.getAttribute('aria-busy'), 'false');
  app.marketProfiles.history = history;
  preview.close(false);
  // (c) Activating a shop or breadcrumb inside the preview lands on the new title, not <body>.
  triggerA.focus();
  preview.open(records, markets.a); await settle(6);
  const shop = content.querySelector('[data-preview-vendor="a1"]');
  shop.focus(); shop.click(); await settle(7);
  assert(content.querySelector('#previewTitle').textContent.includes('Alpha Shop'));
  assert(document.activeElement === content.querySelector('#previewTitle'));
  const crumb = content.querySelector('[data-preview-market]');
  crumb.focus(); crumb.click(); await settle(8);
  assert(document.activeElement === content.querySelector('#previewTitle'));
  assert(content.textContent.includes('Alpha Market') && content.querySelectorAll('[data-preview-vendor]').length === 1);
  // A failed vendor load is announced too.
  content.querySelector('[data-preview-vendor]').focus(); content.querySelector('[data-preview-vendor]').click(); await settle(9, true);
  assert(panel.querySelector('[role="status"]').textContent.includes('could not load'));
  // (d) Escape respects consumed events; Back/Escape restore focus to the trigger or its re-rendered twin.
  panel.dispatch('keydown', { key: 'Escape', defaultPrevented: true });
  assert.equal(panel.hidden, false, 'Consumed Escape does not close');
  const before = closes;
  content.querySelector('#previewTitle').dispatch('keydown', { key: 'Escape' });
  assert.equal(panel.hidden, true); assert.equal(closes, before + 1);
  assert(document.activeElement === triggerA, 'Escape returns focus to the triggering result');
  preview.open(records, markets.a); await settle(10);
  $('results').innerHTML = resultRows();
  assert.equal(triggerA.isConnected, false);
  $('backToMap').click();
  assert(document.activeElement === rowA(), 'Focus falls back to the equivalent current result');
  assert.equal(document.activeElement.dataset.vendor, undefined, 'The market row, not the same-market shop row');
  // A map-marker open while Back holds focus must not make Back the return target.
  const rowA2 = rowA(); preview.open(records, markets.a); await settle(11);
  assert(document.activeElement === $('backToMap'));
  preview.open(records, markets.b); await settle(12);
  $('backToMap').click();
  assert(document.activeElement === rowA2, 'Back is never recorded as the return target');
  assert(closeReasons.includes(false) && closeReasons.at(-1) === true, 'Back is distinguished from filter-driven close');
  // Product discovery opens a market, then shows only source-matched shops.
  records.markets = Object.values(markets); records.byId = markets; records.content = []; records.posts = [];
  records.vendors.push({ id: 'a2', marketId: 'a', name: 'Unrelated clothes shop', products: ['shirts'] });
  app.national.positioned = value => Boolean(value && Number.isFinite(value.lat) && Number.isFinite(value.lng));
  app.national.match = (market, query) => market.name.toLowerCase().includes(query);
  app.marketProfiles.searchText = vendor => vendor.name + ' ' + vendor.products.join(' ');
  vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/nearby-markets.js'), 'utf8'), { window: { MM: app } });
  preview.open(records, markets.a, undefined, { query: 'apples' }); await settle(13);
  assert(content.textContent.includes('Matching shops'));
  assert.equal(content.querySelectorAll('[data-preview-vendor]').length, 1);
  assert(!content.textContent.includes('Unrelated clothes shop'));
  assert(content.querySelector('.preview-all-shops').textContent.includes('2'), 'All-shops link keeps the actual total');
  content.querySelector('[data-preview-vendor]').click(); await settle(14);
  content.querySelector('[data-preview-market]').click(); await settle(15);
  assert.equal(content.querySelectorAll('[data-preview-vendor]').length, 1, 'Breadcrumb retains the product query');
  preview.open(records, markets.a, undefined, { query: 'seafood' }); await settle(16);
  assert(content.textContent.includes('No recorded shops match this search yet.'));
  assert.equal(content.querySelectorAll('[data-preview-vendor]').length, 0, 'No substitute shops for unmatched goods');
  assert(content.querySelector('.preview-all-shops'), 'Full market directory remains available');
  console.log('PASS: stale market loads and layout toggles are ignored, close/exception clear aria-busy, in-panel navigation focuses the title, live-region announcements, consumed Escape, and focus return to the original or re-rendered trigger.');
})().catch(error => { console.error(error); process.exitCode = 1; });
