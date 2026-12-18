// Signed-cookie bootstrap tests. Public page-load totals are tested separately.
const assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm');
const source=fs.readFileSync(require('node:path').join(__dirname,'../assets/js/site-visits.js'),'utf8');
const settle=async()=>{for(let i=0;i<12;i++)await Promise.resolve()};
function environment(){
 const requests=[],listeners={};let poll;
 const app={},document={visibilityState:'visible',addEventListener:(name,fn)=>listeners[name]=fn};
 vm.runInNewContext(source,{window:{MM:app},document,location:{protocol:'http:'},AbortController,setTimeout:()=>1,clearTimeout(){},setInterval(fn,delay){assert.equal(delay,10000);poll=fn},fetch(url,options){assert.equal(url,'/api/site/visitors');return new Promise(resolve=>requests.push({method:options.method||'GET',resolve}));}});
 return{app,requests,poll:()=>poll(),visibility(state){document.visibilityState=state;listeners.visibilitychange()},async reply(ok=true){requests.at(-1).resolve({ok,json:async()=>({visitors:1,basis:'browser',since:'2026-11-18'})});await settle()}};
}
(async()=>{
 const page=environment();page.poll();page.visibility('visible');assert.equal(page.requests.length,1);
 await page.reply();assert.equal(await page.app.siteVisits.ready,true);assert.deepEqual(page.requests.map(r=>r.method),['GET','POST']);await page.reply();
 page.poll();page.visibility('hidden');page.poll();page.visibility('visible');assert.equal(page.requests.length,2,'Established identity does not poll or record again');
 const recovery=environment();await recovery.reply(false);assert.equal(await recovery.app.siteVisits.ready,false);recovery.visibility('hidden');recovery.poll();assert.equal(recovery.requests.length,1);recovery.visibility('visible');await recovery.reply();assert.equal(await recovery.app.siteVisits.ready,true);await recovery.reply();assert.deepEqual(recovery.requests.map(r=>r.method),['GET','GET','POST']);
 console.log('PASS: signed-cookie sequencing, one internal unique-browser record, no repeated identity reads, hidden-tab suppression and failed-handshake recovery.');
})().catch(e=>{console.error(e);process.exitCode=1});
