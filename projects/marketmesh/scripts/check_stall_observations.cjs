const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const esc = v => String(v).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const app = { dom: { esc }, i18n: { lang: 'en' }, national: { loadVendors: async () => {} } };
vm.runInNewContext(fs.readFileSync(path.join(root, 'assets/js/stall-observations.js'), 'utf8'), { window: { MM: app }, URL });
const fixture = { status: 'reviewed', vendorId: 'existing-shop', marketId: 'kr-fixture', name: '시험가게', reviewedAt: '2026-11-16', products: ['사과'], identityEvidence: [{photoId:'p1',text:'시험가게'}], photos: [{ id: 'p1', url: 'assets/img/stalls/observed/test.jpg', source:'https://example.com/photo', alt:'시험가게 사진',credit:'Test fixture',capturedAt:'2026-11-02T15:00:00',width:800,height:600 }], prices: [{status:'reviewed',photoId:'p1',product:'사과',amountWon:5000,unitText:null,signText:'사과 5,000',associationEvidence:'A sign fixed to the apple crate.'}] };
const claims = [];
function claim(name, accepted, mutate) { const entry=structuredClone(fixture); mutate(entry); claims.push({name,accepted,entry}); }
function privacyPhoto(entry, faceCount=0) {
  Object.assign(entry.photos[0], {
    url:'assets/img/stalls/observed/test.webp',fullUrl:'assets/img/stalls/observed/test-full.webp',source:'assets/img/stalls/observed/test-full.webp',
    privacy:{status:'reviewed',method:'local-face-blur',reviewedAt:'2026-11-17',faceCount}
  });
}
claim('legacy HTTPS provenance',true,()=>{});
claim('legacy WebP with HTTPS provenance',true,e=>{e.photos[0].url='assets/img/stalls/observed/test.webp';});
for(const source of ['http://example.com/photo','https://user:password@example.com/photo','//example.com/photo','javascript:alert(1)','data:image/webp;base64,AA==','assets/img/stalls/observed/test.jpg']) {
  claim('unsafe legacy source '+source,false,e=>{e.photos[0].source=source;});
}
for(const count of [0,1,5,Number.MAX_SAFE_INTEGER])claim('reviewed privacy face count '+count,true,e=>privacyPhoto(e,count));
for(const date of ['0001-01-01','2024-02-29','9999-12-31'])claim('privacy calendar date '+date,true,e=>{privacyPhoto(e);e.photos[0].privacy.reviewedAt=date;});
for(const [name,mutate] of [
  ['missing metadata',p=>delete p.privacy],['null metadata',p=>p.privacy=null],['array metadata',p=>p.privacy=[]],['string metadata',p=>p.privacy='reviewed'],
  ['missing status',p=>delete p.privacy.status],['pending status',p=>p.privacy.status='pending'],
  ['missing method',p=>delete p.privacy.method],['other method',p=>p.privacy.method='generative-edit'],
  ['missing review date',p=>delete p.privacy.reviewedAt],['missing face count',p=>delete p.privacy.faceCount],
  ['missing full URL',p=>delete p.fullUrl],['empty full URL',p=>p.fullUrl=''],['null full URL',p=>p.fullUrl=null],
  ['missing source',p=>delete p.source],['original HTTPS source',p=>p.source='https://example.com/private-original'],
  ['thumbnail source',p=>p.source=p.url],['unrelated local source',p=>p.source='assets/img/stalls/observed/other.webp'],
  ['JPEG thumbnail',p=>p.url='assets/img/stalls/observed/test.jpg'],
  ['JPEG full image',p=>p.source=p.fullUrl='assets/img/stalls/observed/test-full.jpg'],
  ['HTTPS full image',p=>p.source=p.fullUrl='https://example.com/photo.webp'],
  ['traversal thumbnail',p=>p.url='assets/img/stalls/observed/../test.webp'],
  ['legacy HTTPS with null privacy',p=>{p.source='https://example.com/photo';p.privacy=null;}]
])claim('privacy rejects '+name,false,e=>{privacyPhoto(e);mutate(e.photos[0]);});
for(const count of [-1,0.5,'0',null,true,Number.MAX_SAFE_INTEGER+1])claim('privacy rejects face count '+JSON.stringify(count),false,e=>privacyPhoto(e,count));
for(const date of ['2026-2-01','2026-02-29','2026-04-31','2026-00-01','2026-13-01','2026-11-00','0000-01-01','2026-11-17T00:00:00','2026-11-17\n','２０２６-１１-１７',null,20261117]) {
  claim('privacy rejects date '+JSON.stringify(date),false,e=>{privacyPhoto(e);e.photos[0].privacy.reviewedAt=date;});
}
for(const fullUrl of ['assets/img/stalls/observed/../test.webp','/assets/img/stalls/observed/test.webp','assets/img/stalls/observed/test.webp?raw=1','assets/img/stalls/observed/test.webp#original','assets/img/stalls/observed/test.webp\n','assets/img/stalls/observed/%2e%2e-test.webp','assets/img/stalls/observed/Test.webp','assets/img/stalls/observed/test.WEBP']) {
  claim('privacy rejects full path '+JSON.stringify(fullUrl),false,e=>{privacyPhoto(e);e.photos[0].source=e.photos[0].fullUrl=fullUrl;});
}
claim('privacy preserves price gate',false,e=>{privacyPhoto(e);e.prices[0].amountWon=7777;});
claim('privacy preserves phone gate',false,e=>{privacyPhoto(e);e.phone='02-1234-5678';});
for (const [sign,amount] of [['5,000원',5000],['5000',5000],['만원',10000],['만 원',10000],['1만',10000],['1만원',10000],['8천원',8000],['오천원',5000],['천 원',1000],['1만5천원',15000],['2만 3천원',23000],['15,000',15000],['₩5,000',5000],['1개 2,000 / 3개 5,000',5000]]) {
  claim('amount agrees: '+sign,true,e=>{e.prices[0].signText=sign;e.prices[0].amountWon=amount;});
}
for (const [sign,amount] of [['6,000원',7777],['15,000',5000],['1만5천원',5000],['50,00',5000],['1.5만원',5000],['-5000',5000],['5000개',5000],['5개 / 6000원',5],['천안 사과',1000],['1만원',1]]) {
  claim('amount contradicts: '+sign,false,e=>{e.prices[0].signText=sign;e.prices[0].amountWon=amount;});
}
for(const value of ['시험 가게','시험·가게','과일 도·소매 시험가게','시험가게 / 시험 가게'])claim('identity agrees: '+value,true,e=>e.identityEvidence[0].text=value);
for(const value of ['다른가게','시험가계','가짜시험가게','시험가게분점'])claim('identity contradicts: '+value,false,e=>e.identityEvidence[0].text=value);
claim('phone evidence',true,e=>{e.phone='02-1234-5678';e.phoneEvidence=[{photoId:'p1',text:'문의 (02) 1234-5678',reason:'Fixed shop sign'}];});
for(const [name,phone,evidence] of [
  ['missing evidence','02-1234-5678',[]],['non-array evidence','02-1234-5678','02-1234-5678'],
  ['wrong photo','02-1234-5678',[{photoId:'wrong',text:'02-1234-5678',reason:'Sign'}]],
  ['contradictory digits','02-1234-5678',[{photoId:'p1',text:'02-1111-2222',reason:'Sign'}]],
  ['missing area','123-4567',[{photoId:'p1',text:'123-4567',reason:'Sign'}]],
  ['missing reason','02-1234-5678',[{photoId:'p1',text:'02-1234-5678'}]]
])claim('phone rejects '+name,false,e=>{e.phone=phone;e.phoneEvidence=evidence;});
for (const [label, accepted, extra] of [
  ['complete', true, [{phone:'010-1234-5678',phoneEvidence:[{photoId:'p1',text:'010-1234-5678',reason:'Own business sign'}]}]],
  ['duplicate', false, [{phone:'02 1234 5678',phoneEvidence:[{photoId:'p1',text:'02-1234-5678',reason:'Own sign'}]}]],
  ['wrong digits', false, [{phone:'010-1234-5678',phoneEvidence:[{photoId:'p1',text:'010-9999-5678',reason:'Own sign'}]}]],
  ['no number', false, [{}]],
  ['not array', false, '010-1234-5678'],
  ['wrong photo', false, [{phone:'010-1234-5678',phoneEvidence:[{photoId:'other',text:'010-1234-5678',reason:'Sign'}]}]],
]) claim('additional phone '+label,accepted,e=>{e.phone='02-1234-5678';e.phoneEvidence=[{photoId:'p1',text:'02-1234-5678',reason:'Own sign'}];e.additionalPhones=extra;});
claim('additional phones without primary',false,e=>{e.additionalPhones=[];});
claim('preserve provenance',true,e=>{e.listingBasis='photographed-storefront-not-verified-legal-business';e.marketMatchEvidence={photographs:[{photoId:'p1',evidence:{certain:false,reason:'No market sign'}}]};});
claim('provenance wrong photo',false,e=>e.marketMatchEvidence={photographs:[{photoId:'other',evidence:{certain:true}}]});
claim('specific sign name',true,e=>{e.prices[0].specificName='시나노 골드';e.prices[0].nameEvidenceText='시나노골드';e.prices[0].signText='시나노골드 / 5,000';});
claim('specific name missing evidence',false,e=>{e.prices[0].specificName='양광';});
claim('specific name contradicts sign',false,e=>{e.prices[0].specificName='양광';e.prices[0].nameEvidenceText='양광';});
claim('unreadable specific name',false,e=>{e.prices[0].specificName='루비[?]';e.prices[0].nameEvidenceText='루비[?]';e.prices[0].signText='루비[?] / 5,000';});
claim('orphan name evidence',false,e=>{e.prices[0].nameEvidenceText='사과';});
(async () => {
  assert.deepEqual(claims.filter(c=>app.stallObservations.valid(c.entry)!==c.accepted).map(c=>c.name),[],'Claim agreement gates');
  assert(app.stallObservations.valid(fixture));
  for (const mutate of [e => e.status='raw_unverified_candidates', e => e.prices[0].status='candidate', e => e.prices[0].photoId='wrong', e => e.prices[0].unitText='1kg', e => e.prices[0].amountWon=null, e => e.prices[0].product='배', e => e.photos[0].url='assets/img/stalls/observed/../../secret.jpg', e => e.identityEvidence[0].photoId='other', e => e.name='', e => e.photos[0].capturedAt='today']) {
    const invalid = structuredClone(fixture); mutate(invalid); assert.equal(app.stallObservations.valid(invalid),false);
  }
  const vendor={id:'existing-shop',marketId:'kr-fixture',name:'시험가게',products:['과일']};
  const records={vendors:[vendor],byId:{'kr-fixture':{id:'kr-fixture'}}};
  await app.stallObservations.attach(records,{schemaVersion:1,stalls:[fixture]});
  assert.equal(records.vendors.length,1,'Reuse exact identities');
  assert.deepEqual(Array.from(vendor.products),['과일','사과']);
  const prices=app.stallObservations.prices(vendor);
  assert(prices.includes('₩5,000') && !prices.includes('Selling unit unconfirmed'));
  assert(!prices.includes('1kg') && !prices.includes('In stock'));
  assert(prices.includes('Nov 2026 prices') && !prices.includes('On the sign'));
  for(const [lang,label] of [['ko','2026년 11월 가격'],['en','Nov 2026 prices'],['ja','2026年11月の価格'],['zh','2026年11月价格']]) {
    app.i18n.lang=lang;assert(app.stallObservations.prices(vendor).includes(label));
    const ui = app.stallObservations.gallery(vendor)+app.stallObservations.prices(vendor)+app.stallObservations.teaser(vendor);
    assert(!/Photographed|photo analysis|촬영일|撮影日|拍摄于|미확인|未確認|unconfirmed|未确认|<time|15:00/.test(ui));
    assert(ui.includes('Test fixture'), 'Credit external images');
  }
  app.i18n.lang='en';
  const changed={...vendor,name:'Another stall'};
  assert.equal(app.stallObservations.get(changed),null,'Never attach to a different name');
  await app.stallObservations.attach({vendors:[changed],byId:records.byId},{schemaVersion:1,stalls:[fixture]});
  assert.equal(app.stallObservations.get(changed),null);
  await testDatesAndPhone();
  await testLazyAndCanonical();
  await testSpecificProductNames();
  const privateEntry=structuredClone(fixture);privacyPhoto(privateEntry);
  await app.stallObservations.attach(records,{schemaVersion:1,stalls:[privateEntry]});
  const privateGallery=app.stallObservations.gallery(vendor);
  assert(privateGallery.includes('href="'+privateEntry.photos[0].fullUrl+'"'));
  assert(!privateGallery.includes('https://example.com'),'Privacy gallery links stay local');
  testPythonGates();
  const actual=JSON.parse(fs.readFileSync(path.join(root,'assets/data/stall-observations.json'),'utf8'));
  const identities=new Set();
  for(const stall of actual.stalls){
    assert(app.stallObservations.valid(stall),stall.name);assert(!identities.has(stall.vendorId));identities.add(stall.vendorId);
    for(const photo of stall.photos){assert(fs.existsSync(path.join(root,photo.url)));if(photo.fullUrl)assert(fs.existsSync(path.join(root,photo.fullUrl)));}
  }
  console.log('PASS: '+claims.length+' shared claim cases, Python -O gates, privacy overwrite protection and dry-run, local privacy gallery links, canonical identity, lazy retry, mixed dates, phone evidence, unchanged existing phones, price month in four languages, and '+actual.stalls.length+' published stalls.');
})().catch(e=>{console.error(e);process.exitCode=1});

async function testSpecificProductNames() {
  const app={dom:{esc},i18n:{lang:'ko'},geo:{haversine:()=>0}};
  const context=vm.createContext({window:{MM:app},URL});
  for(const script of ['national-data','market-profiles','nearby-markets','stall-observations'])vm.runInContext(fs.readFileSync(path.join(root,'assets/js',script+'.js'),'utf8'),context);
  app.national.loadVendors=async()=>{};
  const market={id:'kr-fixture',name:'시험시장',province:'서울특별시',products:[]};
  const vendor={id:'existing-shop',name:'시험가게',marketId:market.id,products:['과일'],menu:[]};
  const records={vendors:[vendor],markets:[market],byId:{[market.id]:market},posts:[],content:[]};
  const select=query=>Array.from(app.nearbyMarkets.select(records,{query,mode:'all'}).vendors,entry=>entry.vendor.id);
  assert.deepEqual(select('시나노골드'),[],'Populate the pre-enrichment search cache');
  assert.deepEqual(select('사과'),[],'Generic fruit does not imply apples');
  const entry=structuredClone(fixture);
  Object.assign(entry.prices[0],{specificName:'시나노 골드',nameEvidenceText:'시나노 골드',signText:'시나노 골드 / 5,000'});
  await app.stallObservations.attach(records,{schemaVersion:1,stalls:[entry]});
  for(const query of ['사과','시나노골드','시나노 골드','시나노골드 사과','apple','りんご','苹果'])assert.deepEqual(select(query),[vendor.id],query+' finds the enriched shop');
  assert.deepEqual(select('감홍'),[],'Do not assign another variety');
  assert(app.stallObservations.prices(vendor).includes('class="observed-price-unit">시나노 골드</span>'));
  assert(app.stallObservations.prices(vendor).includes('<h3>사과</h3>'));
  assert(vendor.products.includes('사과'),'Keep the broad product category');
  app.i18n.lang='en';assert(app.stallObservations.prices(vendor).includes('<h3>Apple</h3>'));
  assert(app.marketProfiles.searchText(vendor).includes('시나노 골드'),'Market/shop searches use the same alias');
}

async function testDatesAndPhone() {
  const entry=structuredClone(fixture);
  entry.photos.push({...entry.photos[0],id:'p2',capturedAt:'2026-12-03T15:00:00'});
  entry.prices[0].photoId='p2';
  const vendor={id:entry.vendorId,marketId:entry.marketId,name:entry.name,products:[],phone:'02-9999-8888'};
  const records={vendors:[vendor],byId:{[entry.marketId]:{id:entry.marketId}}};
  async function render() {await app.stallObservations.attach(records,{schemaVersion:1,stalls:[entry]});return app.stallObservations.prices(vendor);}
  let html=await render();assert(!html.includes('2026-11-02'),'Unreferenced first photo must not date a price');assert(html.includes('Dec 2026 prices') && !html.includes('Nov 2026'));
  entry.prices.push({...entry.prices[0],photoId:'p1'});html=await render();
  assert(html.includes('Guide prices') && !html.includes('Dec 2026') && !html.includes('2026-11-02'));
  assert.equal(html.split('₩5,000').length,2,'One row per distinct offer');
  entry.photos[1].capturedAt=null;html=await render();assert(html.includes('Guide prices') && !html.includes('Capture date unknown'));
  entry.phone='02-1234-5678';entry.phoneEvidence=[{photoId:'p1',text:'02-1234-5678',reason:'Shop sign'}];
  await render();app.stallObservations.reconcile(records);app.stallObservations.reconcile(records);
  assert.equal(vendor.phone,'02-9999-8888');assert.equal(records.stallObservations.length,1);assert.deepEqual(Array.from(vendor.products),['사과']);
  vendor.phone=null;app.stallObservations.reconcile(records);assert.equal(vendor.phone,entry.phone);
}

async function testLazyAndCanonical() {
  const read=name=>JSON.parse(fs.readFileSync(path.join(root,'assets/data',name+'.json')));
  const catalog=read('onnuri-catalog'),ci=Object.fromEntries(catalog.columns.map((v,i)=>[v,i]));
  const row=catalog.rows.find(r=>r[ci.curatedId]==='wonju-store-238');
  const standalone=catalog.rows.find(r=>r[ci.marketId]===row[ci.marketId]&&!r[ci.curatedId]);
  const entries=[row,standalone].map(r=>{const e=structuredClone(fixture);e.vendorId=r[ci.id];e.marketId=r[ci.marketId];e.name=r[ci.name];e.identityEvidence[0].text=e.name;e.photos[0].alt=e.name+' photo';return e;});
  const pack={schemaVersion:1,stalls:entries};
  const app={dom:{esc},i18n:{lang:'en'}},failures=new Set(),requests=[];
  const context=vm.createContext({window:{MM:app},URL,fetch:async url=>{
    const file=url.split('?')[0];requests.push(file);
    return {ok:!failures.has(file),json:async()=>file.endsWith('/stall-observations.json')?pack:JSON.parse(fs.readFileSync(path.join(root,file)))};
  }});
  for(const script of ['stall-observations','national-data'])vm.runInContext(fs.readFileSync(path.join(root,'assets/js',script+'.js'),'utf8'),context);
  const request='assets/data/onnuri-markets/'+row[ci.marketId]+'.json';failures.add(request);
  const records=await app.national.load();assert.equal(records.stallObservations.length,0);
  failures.delete(request);await app.national.loadVendors(records,row[ci.marketId]);
  const canonical=records.vendors.find(v=>v.id===row[ci.curatedId]);
  assert(app.stallObservations.get(canonical),'Recover pending raw-ID observation through authoritative voucher evidence');
  assert(app.stallObservations.get(records.vendors.find(v=>v.id===standalone[ci.id])),'Recover standalone vendor observation too');
  assert(!records.vendors.some(v=>v.id===row[ci.id]));assert.equal(records.stallObservations[0].vendorId,canonical.id);
  await app.national.loadVendors(records,row[ci.marketId]);assert.equal(records.stallObservations.length,2);
  assert.equal(requests.filter(v=>v===request).length,2,'Retry callback must not fetch recursively');
  const wrong=structuredClone(entries[0]);wrong.marketId='kr-2c8996b19cecae92';
  await app.stallObservations.attach(records,{schemaVersion:1,stalls:[wrong]});assert.equal(app.stallObservations.get(canonical),null,'Aliases cannot cross markets');
}

function testPythonGates() {
  const code=String.raw`
import contextlib, copy, importlib.util, io, json, sys, tempfile, unittest
from pathlib import Path
from PIL import Image
from unittest.mock import patch
payload=json.load(sys.stdin)
spec=importlib.util.spec_from_file_location('publication',Path(sys.argv[1])/'scripts/publish_stall_observations.py')
p=importlib.util.module_from_spec(spec);spec.loader.exec_module(p)
class MemoryReview:
 def __init__(self,value):self.value=value
 def read_text(self):return json.dumps(self.value)
class Gates(unittest.TestCase):
 def test_shared_cases(self):
  for case in payload['claims']:
   with self.subTest(case=case['name']):
    if case['accepted']:p.validate_claims(case['entry'])
    else:
     with self.assertRaises(ValueError):p.validate_claims(case['entry'])
 def test_build_optimized(self):
  with tempfile.TemporaryDirectory() as temp:
   root=Path(temp);p.ROOT=root/'site';data=p.ROOT/'assets/data';(data/'onnuri-markets').mkdir(parents=True)
   source=root/'private';(source/'originals').mkdir(parents=True)
   Image.new('RGB',(12,8)).save(source/'originals/one.jpg')
   def write(path,value):path.write_text(json.dumps(value))
   write(source/'drive-manifest.json',[{'id':'drive-1','title':'one.jpg','url':'https://example.com/photo'}])
   write(source/'photo-index.json',[{'number':1,'driveId':'drive-1','capturedAt':'2026:11:02 15:00:00'}])
   write(data/'markets.json',{'markets':[{'id':'kr-fixture'}]})
   curated={'id':'curated-shop','marketId':'kr-fixture','name':'시험가게','products':[],'source':{'url':'https://example.com/shop'}}
   write(data/'seoul-market-profiles.json',{'vendors':[curated]})
   write(data/'onnuri-markets/kr-fixture.json',{'columns':['id','name','marketId','curatedId'],'rows':[['raw-shop','시험가게','kr-fixture','curated-shop']]})
   stall=copy.deepcopy(payload['fixture']);stall.update(vendorId='raw-shop',newVendor=False,photos=[1]);stall['identityEvidence'][0]['photoId']='photo-001';stall['prices'][0]['photoId']='photo-001'
   stall['listingBasis']='photographed-storefront-not-verified-legal-business';stall['marketMatchEvidence']={'photographs':[{'photoId':'photo-001','evidence':{'certain':False,'reason':'No visible market sign'}}]}
   review={'status':'reviewed','reviewedAt':'2026-11-17','stalls':[stall]}
   def build(value,dry_run=True):
    with contextlib.redirect_stdout(io.StringIO()):return p.build(MemoryReview(value),source,dry_run=dry_run)
   pack=build(review);self.assertEqual(pack['stalls'][0]['vendorId'],'curated-shop');self.assertEqual(pack['stalls'][0]['sourceVendorId'],'raw-shop');self.assertEqual(pack['reviewedAt'],'2026-11-17')
   self.assertEqual(pack['stalls'][0]['marketMatchEvidence'],stall['marketMatchEvidence']);self.assertEqual(pack['stalls'][0]['listingBasis'],stall['listingBasis'])
   canonical=copy.deepcopy(review);canonical['stalls'][0]['vendorId']='curated-shop';self.assertEqual(build(canonical)['stalls'][0]['vendorId'],'curated-shop')
   for field in ['review','stall','price','amount','identity','duplicate']:
    with self.subTest(field=field):
     bad=copy.deepcopy(review)
     if field=='review':bad['status']='raw_unverified_candidates'
     elif field=='stall':bad['stalls'][0]['status']='candidate'
     elif field=='price':bad['stalls'][0]['prices'][0]['status']='candidate'
     elif field=='amount':bad['stalls'][0]['prices'][0]['amountWon']=7777
     elif field=='identity':bad['stalls'][0]['identityEvidence'][0]['text']='다른가게'
     else:bad['stalls'].append(canonical['stalls'][0])
     with self.assertRaises(ValueError):build(bad)
   self.assertFalse((data/'stall-observations.json').exists());self.assertFalse((p.ROOT/'assets/img').exists())
   # First publication and legacy-pack updates remain available.
   published_path=data/'stall-observations.json'
   self.assertEqual(build(review,dry_run=False),pack)
   self.assertEqual(build(review,dry_run=False),pack)
   protected=copy.deepcopy(pack)
   private_photo=copy.deepcopy(payload['privateEntry']['photos'][0])
   # A protected photo in a later stall must protect the entire pack, even when
   # this build would drop that stall rather than overwrite its matching ID.
   protected['stalls'].append(dict(payload['privateEntry'],photos=[private_photo]))
   for key in ('url','fullUrl'):
    (p.ROOT/private_photo[key]).write_bytes(b'reviewed derivative sentinel')
   for malformed in (False,True):
    with self.subTest(privacy_metadata_malformed=malformed):
     current=copy.deepcopy(protected)
     if malformed:current['stalls'][-1]['photos'][0]['privacy']={'status':'reviewed'}
     write(published_path,current)
     before={file.relative_to(p.ROOT):file.read_bytes() for file in p.ROOT.rglob('*') if file.is_file()}
     # Fail on any attempted write, even if identical bytes would be saved.
     with patch.object(Image.Image,'save',side_effect=AssertionError('Asset write before privacy guard')), patch.object(Path,'write_text',side_effect=AssertionError('JSON write before privacy guard')), patch.object(Path,'mkdir',side_effect=AssertionError('Directory write before privacy guard')):
      with self.assertRaisesRegex(ValueError,'privacy-reviewed.*unredacted'):
       build(review,dry_run=False)
      self.assertEqual(build(review),pack)
     after={file.relative_to(p.ROOT):file.read_bytes() for file in p.ROOT.rglob('*') if file.is_file()}
     self.assertEqual(before,after,'Privacy guard and dry-run must not change published bytes')
unittest.main(argv=['gates'],verbosity=1)
`;
  const privateEntry=structuredClone(fixture);privacyPhoto(privateEntry);
  const result=spawnSync(process.env.PYTHON||'python3.12',['-O','-B','-c',code,root],{input:JSON.stringify({claims,fixture,privateEntry}),encoding:'utf8'});
  assert.equal(result.status,0,result.stdout+result.stderr);
}
