// The gallery and price components are shared with shop.html.
(function(){
  'use strict';
  const {stalls,regions}=window.photoPreview;
  const app=window.MM={i18n:{lang:'en'},embeddedRegions:regions,dom:{esc(value){
    return String(value).replace(/[&<>"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[k]));
  }}};
  window.addEventListener('DOMContentLoaded',()=>{
    const picker=document.getElementById('stall'), host=document.getElementById('detail');
    const rank=p=>(regions[p.id]?.regions || []).reduce((sum,r)=>sum+({product:5,amount:3,store:1}[r.kind] || 0),0);
    for(const s of stalls) s.photos.sort((a,b)=>rank(b)-rank(a));
    stalls.sort((a,b)=>rank(b.photos[0])-rank(a.photos[0]));
    for(const s of stalls) picker.add(new Option(s.name+' · '+s.photos.length+' photo'+(s.photos.length===1?'':'s'),s.vendorId));
    const item=vendor=>stalls.find(s=>s.vendorId===vendor.id);
    app.stallObservations.lookupPreview=item;
    function render(){
      const s=stalls[picker.selectedIndex], vendor={id:s.vendorId,name:s.name,marketId:s.marketId};
      document.title='MarketMesh · '+s.name;
      host.innerHTML=app.stallObservations.gallery(vendor)+'<section><h1>'+app.dom.esc(s.name)+'</h1>'+app.stallObservations.prices(vendor)+'</section>';
      app.stallObservations.bind(host,vendor);
    }
    picker.onchange=render;
    render();
  });
})();
