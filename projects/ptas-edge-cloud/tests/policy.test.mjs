import test from 'node:test';
import assert from 'node:assert/strict';
import { Scheduler, dispatch, summarize } from '../frontend/policy.mjs';
const success = mode => ({mode,detections:[]});
test('sample both routes, avoid marginal switches and refresh', () => {
  const p=new Scheduler();
  assert.equal(p.order(0).routes[0],'edge');
  p.report('edge',100,true,100);
  assert.equal(p.order(100).routes[0],'server');
  p.report('server',96,true,196);
  assert.equal(p.order(200).routes[0],'edge');
  p.report('server',25,true,230);
  assert.equal(p.order(250).routes[0],'server');
  assert.equal(p.order(15200).routes[0],'edge');
});
test('hot devices stay off edge through sensor loss until two fresh cool readings', () => {
  const p=new Scheduler();
  for (const t of [null,NaN,Infinity]) assert.equal(p.observe(t,0,0),'unknown');
  assert.equal(p.observe(82,5,5),'hot');
  assert.equal(p.observe(64,6,6000),'unknown');
  assert.deepEqual(p.order(6000).routes,['server']);
  assert.deepEqual(p.order(6000,'edge').routes,[]);
  p.observe(70,6001,6001);
  p.observe(70,6001,6002);
  assert.deepEqual(p.order(6002).routes,['server']);
  assert.equal(p.observe(71,6003,6003),'normal');
  assert.ok(p.order(6004).routes.includes('edge'));
});
test('timeout fallback counts once and includes the time spent on both routes',async()=>{
  const p=new Scheduler(); let now=0;
  p.report('edge',20,true,0);
  const r=await dispatch(p,'auto',k=>{
    now+=10;
    if(k==='server')throw new DOMException('timeout','TimeoutError');
    return success(k);
  },()=>now);
  assert.equal(r.mode,'edge');assert.equal(r.latencyMs,20);
  assert.deepEqual(p.order(100).routes,['edge']);
  assert.equal(p.order(1100).routes[0],'server');
});
test('reject partial data, log both failures and hold until cooldown ends',async()=>{
  const p=new Scheduler();
  const r=await dispatch(p,'auto',k=>k==='edge'?{mode:k,detections:[{box:[0,1,2,3]}]}:Promise.reject(Error('503')),()=>0);
  assert.equal(r.ok,false);assert.equal(r.attempts.length,2);
  assert.deepEqual(p.order(50).routes,[]);
  assert.equal(p.order(1000).routes.length,2);
});
test('fixed edge never sends a frame and cancellation cannot start fallback',async()=>{
  const p=new Scheduler();
  const r=await dispatch(p,'edge',()=>{throw Error('missing model')});
  assert.deepEqual(r.attempts.map(a=>a.route),['edge']);
  const a=new AbortController();
  await assert.rejects(dispatch(new Scheduler(),'auto',k=>{a.abort();return success(k)},()=>1,a.signal),{name:'AbortError'});
});
test('failed frames miss deadlines and never bias the latency distribution',()=>{
  const base={attempts:[],deadlineMs:100,startMs:0,endMs:1000,uploadBytes:0};
  const result=summarize([{...base,ok:true,latencyMs:80},{...base,ok:false,latencyMs:0,uploadBytes:10000}]);
  assert.equal(result.deadline_success_pct,50);assert.equal(result.p95_latency_ms,80);
  assert.equal(result.bandwidth_mb_s,.01);assert.equal(result.tmax_c,null);
});

import {parseDetrOutput} from '../frontend/detr.mjs';
test('DETR uses COCO IDs directly, skips background and clips boxes',()=>{
  const data=new Float32Array(3*92);
  data[1]=12;data[92+53]=12;data[184+91]=12;
  const found=parseDetrOutput({dims:[1,3,92],data},{data:[.5,.5,2,2, .5,.5,.2,.2, .5,.5,1,1]},.35);
  assert.deepEqual(found.map(x=>x.label),['person','apple']);
  assert.deepEqual(found[0].box,[0,0,1,1]);
});

test('valid first readings are logged throughout the hysteresis band', () => {
  const p = new Scheduler();
  assert.equal(p.observe(75, 1, 1), 'normal');
  assert.equal(p.observe(78, 2, 2), 'hot');
  assert.equal(p.observe(undefined, 3, 3), 'unknown');
  assert.equal(p.observe(73, 4, 4), 'hot');
  assert.equal(p.observe(72, 5, 5), 'hot');
  assert.equal(p.observe(72, 6, 6), 'normal');
});

test('checking readiness before a new frame never selects a route', () => {
  const p = new Scheduler();
  p.report('edge', 180, true, 10);
  p.report('server', 70, true, 20);
  assert.deepEqual(p.available(25), ['edge', 'server']);
  assert.equal(p.preferred, 'edge');
  assert.equal(p.order(50).routes[0], 'server');
  assert.equal(p.switched, 50);
});
