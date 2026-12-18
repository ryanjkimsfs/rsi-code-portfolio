const fs=require('node:fs'), path=require('node:path'), assert=require('node:assert/strict');
const crypto=require('node:crypto'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const read=f=>fs.readFileSync(path.join(root,f));
const regions=JSON.parse(read('assets/data/photo-regions.json'));
const stalls=JSON.parse(read('assets/data/stall-observations.json')).stalls;
const review=JSON.parse(read('scripts/region-review.json'));
const ctx={window:{}};
vm.runInNewContext(read('assets/js/preview-data.js').toString(),ctx);
assert(!('regions' in ctx.window.photoPreview));
vm.runInNewContext(read('assets/js/product-snapshots.js').toString(),ctx);
const pictures=ctx.window.marketMeshProducts;
const snapshotKeys = new Set();
for(const row of pictures){
  const key=JSON.stringify([row.vendor,row.photo,row.product]);
  assert(!snapshotKeys.has(key));
  snapshotKeys.add(key);
  const stall=stalls.find(s=>s.vendorId===row.vendor);
  assert(stall.products.includes(row.product));
  assert(stall.photos.some(p=>p.id===row.photo));
  assert.match(row.url,/^assets\/img\/stalls\/products\/photo-\d+-[a-f0-9]{12}\.webp$/);
  const bytes=read(row.url);
  assert.equal(bytes.toString('ascii',8,12),'WEBP');
  assert.equal(crypto.createHash('sha256').update(bytes).digest('hex'),row.sha256);
  if(row.source==='detection') {
    assert(regions[row.photo].regions.some(r=>r.kind==='product' && r.product===row.product));
  } else {
    const photo=stall.photos.find(p=>p.id===row.photo);
    assert.equal(row.source,'selection');
    assert(JSON.parse(read('scripts/product-selections.json')).some(s=>s.photoId===row.photo && s.product===row.product && s.sha256===photo.sha256));
  }
}
assert.equal(ctx.window.photoPreview.stalls.length,stalls.length);
let seen=new Set(), total=0;
for(const stall of stalls) for(const photo of stall.photos){
  assert(!seen.has(photo.id));seen.add(photo.id);
  assert.equal(photo.privacy.status,'reviewed');
  for(const size of ['url','fullUrl'])
    assert.equal(crypto.createHash('sha256').update(read(photo[size])).digest('hex'),photo.processedSha256[size]);
  const decision=review[photo.sha256];
  if(decision) {
    assert.equal(decision.photo, photo.id);
    for(const r of regions[photo.id]?.regions || []) {
      assert(!decision.excludeProducts?.[r.product]);
      assert(!decision.excludeAmounts?.[r.won]);
    }
  }
  const row=regions[photo.id]; if(!row) continue;
  assert.equal(row.vendor,stall.vendorId);
  for(const r of row.regions) {
    assert(['amount','store','product'].includes(r.kind));
    assert(r.box.length===4 && r.box.every(n=>Number.isFinite(n)&&n>=0&&n<=1));
    assert(r.box[0]<r.box[2] && r.box[1]<r.box[3]);
    if(r.kind==='product') {
      assert(stall.products.includes(r.product));
      assert(snapshotKeys.has(JSON.stringify([stall.vendorId,photo.id,r.product])));
    }
    if(r.kind==='amount') assert.equal(stall.prices.filter(p=>p.photoId===photo.id && p.amountWon===r.won).length,1);
    total++;
  }
}
assert(Object.keys(regions).every(k=>seen.has(k)));
console.log(stalls.length+' stalls, '+seen.size+' photos, '+total+' localized regions');
