// Optional annotations loaded only on a photo detail page. Preserve the original gallery.
(function () {
  'use strict';
  const app = window.MM;
  const lang = app.i18n.lang;
  const t = (ko,en,ja,zh) => ({ko,en,ja,zh})[lang] || ko;
  const labels = {
    product: t('상품 후보','Possible product','商品候補','可能的商品'),
    amount: t('가격표','Price sign','値札','价签'),
    store: t('간판','Shop sign','看板','店招')
  };
  let index;
  function element(tag,cls,label) {
    const el=document.createElement(tag);
    el.className=cls;
    if (label) el.textContent=label;
    return el;
  }
  function matches(r,entry,photo) {
    if (!Array.isArray(r?.box) || r.box.length!==4 ||
        !r.box.every(n=>Number.isFinite(n) && n>=0 && n<=1) ||
        r.box[2]<=r.box[0] || r.box[3]<=r.box[1]) return false;
    if (r.kind==='amount') return entry.prices.filter(p=>p.photoId===photo.id && p.amountWon===r.won).length===1;
    if (r.kind==='product') return entry.products.includes(r.product);
    return r.kind==='store';
  }
  app.photoRegions = function(gallery,entry,productLabel) {
    const link=gallery.querySelector('.stall-photo-full');
    const img=link.querySelector('img');
    const layer=element('div','mm-regions');
    const panel=element('div','mm-region-panel');
    const toggle=element('button','mm-region-toggle',t('사진 분석 보기','Show photo analysis','写真の分析を表示','查看照片分析'));
    const options=element('div','mm-region-options');
    const explanation=element('p','mm-region-note',t(
      '두 모델이 함께 찾은 상품 후보와 사진에서 읽은 간판·가격표입니다. 현재 판매 가격은 달라질 수 있어요.',
      'Product markers show where two detectors agree. Sign readings reflect the photo date. Prices can change.',
      '2つのモデルが検出した商品候補と撮影時の看板・値札です。現在の価格は異なる場合があります。',
      '商品标记来自两个模型的一致识别。招牌和价签为拍摄时内容，现价可能不同。'));
    toggle.type='button';
    const zoom=element('div','mm-region-zoom');
    const zoomImage=element('img','');
    const caption=element('span','');
    zoomImage.alt='';
    zoom.hidden=true;
    zoom.append(zoomImage,caption);
    panel.hidden=true;
    panel.append(toggle,options,zoom,explanation);
    gallery.append(panel);
    link.before(layer);
    let current=entry.photos[0], data, active=false, selected=-1;
    function visible(on) {
      active=on;
      zoom.hidden=!on || selected<0;
      layer.hidden=options.hidden=explanation.hidden=!on;
      toggle.setAttribute('aria-expanded',String(on));
      toggle.textContent=on?t('분석 숨기기','Hide analysis','分析を隠す','隐藏分析'):t('사진 분석 보기','Show photo analysis','写真の分析を表示','查看照片分析');
      if(on) { position(); magnify(); }
    }
    function position() {
      if(!active || !img.naturalWidth || !img.clientWidth) return;
      const scale=Math.min(img.clientWidth/img.naturalWidth,img.clientHeight/img.naturalHeight);
      const w=img.naturalWidth*scale, h=img.naturalHeight*scale;
      // The link may contain horizontal or vertical letterboxing.
      const frame=link.getBoundingClientRect(), parent=gallery.getBoundingClientRect();
      Object.assign(layer.style,{left:(frame.left-parent.left+(img.clientWidth-w)/2)+'px',
        top:(frame.top-parent.top+(img.clientHeight-h)/2)+'px',width:w+'px',height:h+'px'});
    }
    function magnify() {
      zoom.hidden=selected<0 || !active;
      if (zoom.hidden) return;
      const r=data[current.id].regions.filter(item=>matches(item,entry,current))[selected];
      const [x,y,right,bottom]=r.box;
      const targetRatio=zoom.clientWidth/Math.max(1,zoom.clientHeight);
      const ratio=current.width/current.height;
      const fracW=Math.min(1,Math.max(.10,(right-x)*1.7,(bottom-y)*1.7*targetRatio/ratio));
      const fracH=fracW*ratio/targetRatio;
      const left=Math.min(1-fracW,Math.max(0,(x+right-fracW)/2));
      const top=fracH>1 ? (1-fracH)/2 : Math.min(1-fracH,Math.max(0,(y+bottom-fracH)/2));
      zoomImage.src=current.fullUrl || current.url;
      Object.assign(zoomImage.style,{width:(100/fracW)+'%',left:(-100*left/fracW)+'%',top:(-100*top/fracH)+'%'});
      caption.textContent=options.children[selected].getAttribute('aria-label');
    }
    function select(i) {
      selected=selected===i ? -1 : i;
      magnify();
      Array.from(options.children).forEach((button,k)=>{
        button.setAttribute('aria-pressed',String(selected===k));
        layer.children[k].hidden=selected>=0 && k!==selected;
      });
    }
    function render(photo,amount) {
      current=photo;
      selected=-1;
      zoom.hidden=true;
      layer.replaceChildren();
      options.replaceChildren();
      panel.hidden=true;
      const set=data?.[photo.id];
      if(!set || set.vendor!==(entry.sourceVendorId || entry.vendorId) || !Array.isArray(set.regions))return;
      const rows=set.regions.filter(r=>matches(r,entry,photo));
      if(!rows.length) return;
      rows.forEach((r,i)=>{
        const [x,y,right,bottom]=r.box;
        const caption=r.kind==='amount' ? '₩'+r.won.toLocaleString('en-US') :
          r.kind==='store' ? entry.name : productLabel(r.product);
        const marker=element('span','mm-region-box '+r.kind);
        marker.setAttribute('aria-hidden','true');
        marker.append(element('b','',String(i+1)));
        Object.assign(marker.style,{left:Math.max(0,x-.005)*100+'%',top:Math.max(0,y-.006)*100+'%',width:(right-x+.01)*100+'%',height:(bottom-y+.012)*100+'%'});
        if(y<.08) marker.classList.add('top-edge');
        layer.append(marker);
        const b=element('button','mm-region-option '+r.kind);
        b.type='button';
        b.append(element('b','',String(i+1)),element('span','',caption));
        b.title=labels[r.kind];
        b.setAttribute('aria-label',(i+1)+'. '+labels[r.kind]+' · '+caption);
        b.setAttribute('aria-pressed','false');
        b.onclick=()=>select(i);
        options.append(b);
      });
      panel.hidden=false;
      const hit=rows.findIndex(r=>r.kind==='amount' && r.won===amount);
      visible(amount == null ? active : hit>=0);
      if(hit>=0) select(hit);
    }
    toggle.onclick=()=>visible(!active);
    img.addEventListener('load',position);
    img.addEventListener('error',()=>{layer.hidden=true;panel.hidden=true;});
    if ('ResizeObserver' in window) new ResizeObserver(()=>{position();magnify();}).observe(img);
    index ??= app.embeddedRegions ? Promise.resolve(app.embeddedRegions) : fetch('assets/data/photo-regions.json').then(r=>r.ok?r.json():{}).catch(()=>({}));
    let lastAmount;
    index.then(records=>{data=records;render(current,lastAmount);});
    return (photo,amount)=>{lastAmount=amount;render(photo,amount);};
  };
})();
