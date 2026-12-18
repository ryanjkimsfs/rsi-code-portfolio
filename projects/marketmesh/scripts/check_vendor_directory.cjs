const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const app = {
  dom: { esc: String }, i18n: { lang: 'en' },
  stallObservations: { get: v => v.observed || null }
};
vm.runInNewContext(fs.readFileSync(path.join(__dirname, '../assets/js/market-profiles.js'), 'utf8'), { window: { MM: app } });
function row(id, fields = {}) {
  return { id, marketId: 'market-a', name: '같은 상회', matchReview: 'ambiguous-name', products: ['과일'], menu: [], voucherEvidence: [{ listingId: id, dataset: 'onnuri' }], ...fields };
}
const records = { vendors: [
  row('first'), row('second', { name: '같은상회', products: ['채소'] }),
  row('other-market', { marketId: 'market-b' }),
  row('address', { address: 'A verified address' }),
  row('phone', { phone: '02-1234-5678' }),
  row('stall', { stall: 'A-1' }),
  row('coordinates', { lat: 37.5, lng: 127 }),
  row('photographed', { observed: { phone: '010-1234-5678' } }),
  row('reviewed', { matchReview: 'reviewed' })
] };
const before = JSON.stringify(records);
const listings = app.marketProfiles.listVendors(records, 'market-a');
assert.equal(listings.length, 7);
assert.equal(JSON.stringify(records), before, 'Raw source data is unchanged');
const group = listings.find(v => v.id === 'first');
assert.deepEqual(Array.from(group.groupedVendorIds), ['first', 'second']);
assert.deepEqual(Array.from(group.products), ['과일', '채소']);
assert.equal(group.voucherEvidence.length, 2);
assert.equal(app.marketProfiles.displayVendor(records, 'second').id, 'first', 'Old member links resolve to the complete group');
assert.equal(app.marketProfiles.listVendors(records).length, 8, 'Markets stay separate');
assert.equal(app.marketProfiles.displayVendor(records, 'unknown'), null);
const contact = { phone: '02-1234-5678', observed: { phone: '02 1234 5678', additionalPhones: [{ phone: '010-1234-5678' }] } };
assert.deepEqual(Array.from(app.marketProfiles.phoneNumbers(contact)), ['02-1234-5678', '010-1234-5678']);
assert.deepEqual(Array.from(app.marketProfiles.phoneNumbers({phone:'(02) 1234-5678'})), ['02-1234-5678']);
assert(app.marketProfiles.phone({phone:'1588-1234'}, true).includes('tel:15881234'));
const links = app.marketProfiles.phone(contact, true);
assert.equal((links.match(/href="tel:/g) || []).length, 2);
assert(links.includes('tel:0212345678') && links.includes('tel:01012345678'));
console.log('PASS: duplicate display grouping preserves source rows, separates known identities, resolves member links, and deduplicates telephone links.');
