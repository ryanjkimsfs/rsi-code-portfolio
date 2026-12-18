const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const root = path.resolve(__dirname, '..');
const escape = value => String(value).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('"', '&quot;');

function environment(base, fetcher) {
  const requests = [];
  const app = { i18n: { lang: 'en' }, dom: { esc: escape } };
  const context = vm.createContext({
    window: { MM: app }, AbortController, setTimeout, clearTimeout,
    fetch: async (url, options) => { requests.push({ url, options }); return fetcher(url, options); }
  });
  vm.runInContext(fs.readFileSync(path.join(base, 'assets/js/public-engagement.js'), 'utf8'), context);
  return { api: app.publicEngagement, requests };
}
function hostFor(ids) {
  const host = {
    nodes: ids.map(id => ({ dataset: { counts: id }, innerHTML: '', attributes: {}, setAttribute(key, value) { this.attributes[key] = value; } })),
    querySelectorAll() { return this.nodes; },
    contains(node) { return this.nodes.includes(node); }
  };
  return host;
}
const response = markets => ({ ok: true, json: async () => ({ markets }) });

(async () => {
  for (const base of [root, path.join(root, 'previous-design')]) {
    const ids = Array.from({ length: 50 }, (_, i) => 'market-' + i);
    const { api, requests } = environment(base, async url => {
      const batch = new URL(url, 'http://fixture.test').searchParams.get('ids').split(',');
      return response(Object.fromEntries(batch.map(id => [id, { views: id === 'market-0' ? 0 : 1234, likes: 2 }])));
    });
    const host = hostFor(ids.concat('market-1'));
    await api.summary(ids.map(id => ({ id })), host);
    assert.deepEqual(requests.map(item => new URL(item.url, 'http://fixture.test').searchParams.get('ids').split(',').length), [24, 24, 2]);
    assert(requests.every(item => !item.options.method), 'Listing reads must never record views');
    assert(host.nodes[0].innerHTML.includes('Views ') && host.nodes[0].innerHTML.includes('<strong>0</strong>'), 'A real zero is publicly visible');
    assert(host.nodes[1].innerHTML.includes('1,234'));
    assert.equal(host.nodes[1].innerHTML, host.nodes[50].innerHTML, 'Repeated market cards receive the same totals');
    assert(host.nodes.every(node => node.attributes['aria-busy'] === 'false'));
    assert(!api.markup({ id: 'unloaded' }).includes('<strong>0</strong>'), 'Unloaded counts cannot be fabricated as zero');
    assert(!api.markup({ id: '"><script>' }).includes('<script>'));
    await api.summary([], hostFor([]));
    assert.equal(requests.length, 3, 'Empty results do not make invalid API calls');

    for (const totals of [undefined, { views: -1, likes: 0 }, { views: '10', likes: 0 }, { views: 1, likes: NaN }]) {
      const bad = environment(base, async () => response({ market: totals }));
      const invalid = hostFor(['market']);
      await bad.api.summary([{ id: 'market' }], invalid);
      assert(invalid.nodes[0].innerHTML.includes('Counts unavailable'));
      assert(!invalid.nodes[0].innerHTML.includes('<strong>0</strong>'));
    }
    const offline = environment(base, async () => { throw Error('offline'); });
    const missing = hostFor(['market']);
    await offline.api.summary([{ id: 'market' }], missing);
    assert(missing.nodes[0].innerHTML.includes('Views ') && missing.nodes[0].innerHTML.includes('Counts unavailable'));

    let resolve;
    const delayed = environment(base, () => new Promise(done => { resolve = done; }));
    const changing = hostFor(['market']);
    const removedNode = changing.nodes[0];
    const pending = delayed.api.summary([{ id: 'market' }], changing);
    changing.nodes = hostFor(['market']).nodes;
    resolve(response({ market: { views: 987, likes: 1 } }));
    await pending;
    assert.equal(changing.nodes[0].innerHTML, '', 'A stale reply cannot write into replacement rows');
    assert.equal(removedNode.innerHTML, '');
  }
  console.log('PASS: both designs show real zero/nonzero counts, batch at 24 IDs, update duplicate cards, reject invalid data, preserve explicit offline states, avoid stale repaint and never record listing views.');
})().catch(error => { console.error(error); process.exitCode = 1; });
