// Bespoke, decorative scientific plates. Numerical visualizations live in scene.js.
const TAU = Math.PI * 2;
const C = { lime: '#d7ee91', cyan: '#87cbc8', amber: '#e8b486', white: '#e6ece0', muted: '#71918b', blue: '#7c9fad' };

function path(ctx, points, color, width = 1, close = false) {
  ctx.beginPath();
  points.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p));
  if (close) ctx.closePath();
  ctx.strokeStyle = color;
  ctx.lineWidth = width;
  ctx.stroke();
}
function line(ctx, a, b, color, width = 1) { path(ctx, [a, b], color, width); }
function circle(ctx, x, y, r, fill, stroke) {
  ctx.beginPath(); ctx.arc(x, y, r, 0, TAU);
  if (fill) { ctx.fillStyle = fill; ctx.fill(); }
  if (stroke) { ctx.strokeStyle = stroke; ctx.stroke(); }
}
function ball(ctx, x, y, r, color = C.lime) {
  const g = ctx.createRadialGradient(x-r*.33, y-r*.4, r*.02, x, y, r);
  g.addColorStop(0, '#f0f3d4'); g.addColorStop(.22, color); g.addColorStop(1, '#182c2b');
  circle(ctx, x, y, r, g, color + '60');
}
function glow(ctx, x, y, r, color = '135,203,200', strength = .12) {
  const g = ctx.createRadialGradient(x, y, 0, x, y, r);
  g.addColorStop(0, `rgba(${color},${strength})`); g.addColorStop(1, `rgba(${color},0)`);
  ctx.fillStyle = g; ctx.fillRect(x-r, y-r, r*2, r*2);
}
function polygon(ctx, points, fill, stroke) {
  ctx.beginPath(); points.forEach((p, i) => i ? ctx.lineTo(...p) : ctx.moveTo(...p)); ctx.closePath();
  ctx.fillStyle = fill; ctx.fill();
  if (stroke) { ctx.strokeStyle = stroke; ctx.lineWidth = 1; ctx.stroke(); }
}
function arrow(ctx, x, y, dx, dy, color = C.lime) {
  line(ctx, [x,y], [x+dx,y+dy], color, 1.2);
  const a = Math.atan2(dy, dx), s = 5;
  path(ctx, [[x+dx-s*Math.cos(a-.5),y+dy-s*Math.sin(a-.5)],[x+dx,y+dy],[x+dx-s*Math.cos(a+.5),y+dy-s*Math.sin(a+.5)]], color, 1.2);
}
function dashed(ctx, a, b, color) { ctx.setLineDash([3,5]); line(ctx,a,b,color); ctx.setLineDash([]); }
function floor(ctx) {
  for (let i = -10; i <= 10; i++) line(ctx,[280+i*14,135],[280+i*70,340],'#73948b0b');
  for (let i = 0; i < 8; i++) line(ctx,[0,150+i*i*3],[560,150+i*i*3],'#73948b0d');
}
function tickmarks(ctx) {
  ctx.strokeStyle = '#9ab0a32a'; ctx.lineWidth = 1;
  [[22,22],[538,22],[22,278],[538,278]].forEach(([x,y]) => {
    line(ctx,[x-4,y],[x+4,y],'#9ab0a345'); line(ctx,[x,y-4],[x,y+4],'#9ab0a345');
  });
}
function pendulum(ctx) {
  glow(ctx,300,155,150);
  const pivot = [245,49], a=[320,139], b=[225,207];
  for(let j=0;j<5;j++) {
    const points=[];
    for(let i=0;i<320;i++) {
      const t=i*.021, x=275+Math.sin(t*1.3+j*.008)*88+Math.sin(t*2.3)*38, y=170+Math.cos(t*1.1)*47;
      points.push([x,y]);
    }
    path(ctx,points,`rgba(170,203,132,${.11-j*.012})`,.6);
  }
  polygon(ctx,[[208,40],[278,40],[291,46],[222,46]],'#344542','#648178');
  line(ctx,[pivot[0],43],[pivot[0],55],C.white,3);
  dashed(ctx,pivot,[245,253],'#8aa59940');
  path(ctx,[pivot,a,b],'#1e2d2b',9); path(ctx,[pivot,a,b],'#a7b4a1',4);
  path(ctx,[[pivot[0]-1,pivot[1]],[a[0]-1,a[1]],[b[0]-1,b[1]]],'#d7e7c6',1);
  ball(ctx,...pivot,5,C.white); ball(ctx,...a,14,C.cyan); ball(ctx,...b,18,C.lime);
  arrow(ctx,b[0]+20,b[1],48,-35,C.lime);
  ctx.beginPath(); ctx.arc(...pivot,30,.85,Math.PI/2); ctx.strokeStyle='#99b08b70'; ctx.stroke();
}
function orbit(ctx) {
  glow(ctx,270,145,180,'120,170,180',.12);
  for(let i=0;i<55;i++) { const x=(i*137.507)%560,y=(i*i*17.1)%285; circle(ctx,x,y,i%7===0?1:.5,'#b2c2b43a'); }
  ctx.save(); ctx.translate(280,147); ctx.rotate(-.28);
  for(let i=0;i<3;i++) {ctx.beginPath();ctx.ellipse(0,0,125+i*25,43+i*8,0,0,TAU);ctx.strokeStyle=i===1?'#a6cda55a':'#84a99c28';ctx.stroke();}
  ctx.restore();
  const g=ctx.createRadialGradient(252,125,3,279,147,58);g.addColorStop(0,'#59766c');g.addColorStop(.5,'#314d49');g.addColorStop(1,'#101a1b');
  circle(ctx,280,147,58,g,'#7db2a448');
  ctx.save();ctx.beginPath();ctx.arc(280,147,58,0,TAU);ctx.clip();
  for(let j=-2;j<=2;j++){ctx.beginPath();ctx.ellipse(280,147+j*17,Math.sqrt(58*58-j*j*17*17),8,0,0,TAU);ctx.strokeStyle='#a3bfb42c';ctx.stroke();}
  for(let j=-2;j<=2;j++){ctx.beginPath();ctx.ellipse(280,147,Math.abs(j)*18+4,58,-.18,0,TAU);ctx.strokeStyle='#a3bfb424';ctx.stroke();}
  ctx.restore();
  ctx.save();ctx.translate(280,147);ctx.rotate(-.28);ctx.beginPath();ctx.ellipse(0,0,150,51,0,.05,Math.PI);ctx.strokeStyle='#b6d69b9a';ctx.lineWidth=1.3;ctx.stroke();ctx.restore();
  const sx=414,sy=94; glow(ctx,sx,sy,20,'215,238,145',.2);ball(ctx,sx,sy,6,C.lime);
  arrow(ctx,sx+7,sy+5,18,20,C.lime);
}
function flow(ctx) {
  glow(ctx,280,145,145,'130,190,170',.13);
  for(let j=-9;j<=9;j++) {
    const points=[];
    for(let x=20;x<=540;x+=3) {
      const s=(x-280)/80;
      const offset=j===0?0:Math.sign(j)*43*Math.exp(-s*s*.7)*Math.exp(-Math.abs(j)*.12);
      const y=150+j*10+offset;
      if(j!==0||Math.abs(x-280)>52) points.push([x,y]);
    }
    if(j) path(ctx,points,j%3===0?'#add2b284':'#73aba055',j%3===0?1.2:.7);
    if(j%3===0) {let x=90+(j+9)*7, s=(x-280)/80, y=150+j*10+Math.sign(j)*43*Math.exp(-s*s*.7)*Math.exp(-Math.abs(j)*.12);arrow(ctx,x,y,18,-Math.sign(j)*1.5,'#b3d2b99a');}
  }
  circle(ctx,280,150,52,'#142321','#8fac9560');
  const g=ctx.createLinearGradient(235,100,325,200);g.addColorStop(0,'#71877b');g.addColorStop(.3,'#435b50');g.addColorStop(1,'#182722');
  circle(ctx,280,150,49,g,'#b3ceac60');
  circle(ctx,280,150,41,null,'#81978132');
  dashed(ctx,[205,150],[355,150],'#a6bd9660');
  circle(ctx,228,150,3,C.lime);circle(ctx,332,150,3,C.lime);
}
function beam(ctx) {
  glow(ctx,320,160,170,'212,185,112',.08);
  const pr=(x,y,z)=>[110+x*.85+z*.65,180-y-z*.34];
  polygon(ctx,[pr(-12,-35,-20),pr(0,-35,-20),pr(0,112,-20),pr(-12,112,-20)],'#31413c','#61796b');
  polygon(ctx,[pr(0,-35,-20),pr(0,-35,28),pr(0,112,28),pr(0,112,-20)],'#253630','#61796b');
  for(let j=-25;j<105;j+=12) line(ctx,pr(0,j,-20),pr(0,j+10,28),'#82998538');
  for(let i=0;i<40;i++) {
    const x=i*9, x1=(i+1)*9, y=58-0.000001*x*x*(1080-x), y1=58-0.000001*x1*x1*(1080-x1);
    const hue=38+i*1.5;
    polygon(ctx,[pr(x,y,0),pr(x1,y1,0),pr(x1,y1+12,0),pr(x,y+12,0)],`hsl(${hue} 30% ${43-i*.35}%)`);
    polygon(ctx,[pr(x,y+12,0),pr(x1,y1+12,0),pr(x1,y1+12,28),pr(x,y+12,28)],`hsl(${hue} 25% ${57-i*.35}%)`);
    if(i%4===0)line(ctx,pr(x,y,0),pr(x,y+12,28),'#ecedc949',.6);
  }
  dashed(ctx,pr(0,70,0),pr(360,70,0),'#b4c7a547');
  const end=pr(360,58-.000001*360*360*720,14);arrow(ctx,end[0],end[1]-70,0,52,C.amber);
  line(ctx,[end[0]+25,110],[end[0]+25,end[1]],'#b8ba9050');
  line(ctx,[end[0]+20,110],[end[0]+30,110],'#b8ba9050');line(ctx,[end[0]+20,end[1]],[end[0]+30,end[1]],'#b8ba9050');
}
function waves(ctx) {
  glow(ctx,300,148,170,'119,182,177',.12);
  const p=(x,y,z)=>[280+x*1.3-y*.67,165+y*.43-z*13];
  for(let j=-100;j<=100;j+=7) {
    const points=[];
    for(let x=-130;x<=130;x+=3) {const r1=Math.hypot(x+35,j),r2=Math.hypot(x-35,j); const h=(Math.sin(r1*.12)+Math.sin(r2*.12))*Math.exp(-Math.hypot(x,j)*.003); points.push(p(x,j,h));}
    path(ctx,points,j>0?'#8bbdb895':'#8bbdb83f',.8);
  }
  for(let x=-120;x<=120;x+=12) {
    const points=[];for(let y=-100;y<=100;y+=3){const h=(Math.sin(Math.hypot(x+35,y)*.12)+Math.sin(Math.hypot(x-35,y)*.12))*Math.exp(-Math.hypot(x,y)*.003);points.push(p(x,y,h));}
    path(ctx,points,'#719f942c',.55);
  }
  for(const x of [-35,35]){const q=p(x,0,0);glow(ctx,...q,18,'215,238,145',.2);circle(ctx,...q,3,C.lime);}
}
function quantum(ctx) {
  glow(ctx,250,145,170,'137,164,190',.12);
  const x0=261,x1=315,base=200;
  polygon(ctx,[[x0,base],[x0,70],[x0+18,60],[x1+18,60],[x1+18,base-10],[x1,base]],'#34434c3f','#93abbe45');
  polygon(ctx,[[x0,70],[x1,70],[x1,base],[x0,base]],'#50667527','#93abbe66');
  line(ctx,[x1,70],[x1+18,60],'#93abbe60');line(ctx,[x1,70],[x1,base],'#93abbe60');
  dashed(ctx,[40,135],[520,135],'#b1c59455');line(ctx,[40,base],[520,base],'#708a8649');
  const points=[];
  for(let x=40;x<520;x+=1){const a=x<x0?37:x>x1?10:37*Math.exp(-(x-x0)*.024);points.push([x,154-Math.sin(x*.15)*a]);}
  path(ctx,points,'#b8d3d2',1.5);
  const env=[];for(let x=40;x<520;x+=2){const a=x<x0?37:x>x1?10:37*Math.exp(-(x-x0)*.024);env.push([x,154-a]);}
  ctx.setLineDash([3,5]);path(ctx,env,'#d7ee9170',.7);ctx.setLineDash([]);
  arrow(ctx,165,230,48,0,C.lime); arrow(ctx,390,230,30,0,C.cyan);
}
function gas(ctx) {
  glow(ctx,290,150,150,'202,164,118',.08);
  const p=(x,y,z)=>[280+x+z*.5,165-y-z*.32];
  const b=[[-100,-70,-70],[100,-70,-70],[100,70,-70],[-100,70,-70],[-100,-70,70],[100,-70,70],[100,70,70],[-100,70,70]].map(v=>p(...v));
  polygon(ctx,[b[0],b[1],b[5],b[4]],'#37504b14');polygon(ctx,[b[1],b[2],b[6],b[5]],'#6a8c7911');
  [[0,1],[1,2],[2,3],[3,0],[0,4],[1,5],[2,6],[3,7],[4,5],[5,6],[6,7],[7,4]].forEach(([a,d])=>line(ctx,b[a],b[d],'#88a19565',1));
  const particles=[];
  for(let i=0;i<44;i++){const x=Math.sin(i*137.2)*90,y=Math.cos(i*59.4)*61,z=Math.sin(i*71.2)*62;particles.push({x,y,z,i});}
  particles.sort((a,b)=>a.z-b.z).forEach(({x,y,z,i})=>{const q=p(x,y,z),angle=i*1.3;line(ctx,q,[q[0]-Math.cos(angle)*16,q[1]-Math.sin(angle)*16],'#cbb99235',1);ball(ctx,...q,3.1+z*.008,i%3===0?C.amber:C.lime);});
  polygon(ctx,[b[3],b[2],b[6],b[7]],'#a6c2b013','#afc3ae64');
}
function drone(ctx) {
  glow(ctx,370,105,170,'149,177,165',.07);
  for(let layer=0;layer<3;layer++) {
    const pts=[[0,300]];for(let x=0;x<=580;x+=14){const y=135+layer*44-Math.abs(Math.sin(x*.008+layer*1.5))*65+Math.sin(x*.075)*7;pts.push([x,y]);}pts.push([560,300]);
    polygon(ctx,pts,['#23342e','#1b2c27','#16221e'][layer],['#3a4a3e','#314b3d','#294032'][layer]);
    for(let x=20;x<550;x+=35){const y=135+layer*44-Math.abs(Math.sin(x*.008+layer*1.5))*65+Math.sin(x*.075)*7;line(ctx,[x,y],[x+30,300],'#80a17a14',.8);}
  }
  const x=275,y=120;
  ctx.save();ctx.translate(x,y);ctx.rotate(-.12);
  path(ctx,[[-40,-13],[40,13]],'#9db4a3',4);path(ctx,[[-40,13],[40,-13]],'#9db4a3',4);
  for(const [rx,ry] of [[-40,-13],[40,13],[-40,13],[40,-13]]){ctx.beginPath();ctx.ellipse(rx,ry,26,7,0,0,TAU);ctx.fillStyle='#b4c2a817';ctx.fill();ctx.strokeStyle='#c4d6b090';ctx.stroke();circle(ctx,rx,ry,3,C.lime);}
  polygon(ctx,[[-10,-8],[11,-7],[16,4],[0,11],[-15,3]],'#384b40','#bdcbb1');
  circle(ctx,5,9,2,C.lime);ctx.restore();
  dashed(ctx,[275,140],[275,240],'#b6cb985c');ctx.beginPath();ctx.ellipse(275,242,32,10,0,0,TAU);ctx.strokeStyle='#bbd3944a';ctx.stroke();
  arrow(ctx,338,132,40,-8,C.cyan);
}
function cyclotron(ctx) {
  glow(ctx,300,150,170,'144,186,166',.12);
  for(let y=70;y<260;y+=34)for(let x=65;x<510;x+=39){circle(ctx,x,y,4,null,'#789d8d30');circle(ctx,x,y,1,'#9dbfa142');}
  const pts=[];for(let t=0;t<TAU*3.7;t+=.025){const x=90+t*16,y=150+Math.sin(t)*51;pts.push([x,y]);}
  path(ctx,pts,'#172a24',7);path(ctx,pts,'#bcd694a0',1.7);
  const t=TAU*3.7,x=90+t*16,y=150+Math.sin(t)*51;glow(ctx,x,y,20,'215,238,145',.3);ball(ctx,x,y,5,C.lime);
  dashed(ctx,[65,150],[505,150],'#94b7a240');arrow(ctx,x+10,y,16,Math.cos(t)*32,C.lime);
}
function hero(ctx,t) {
  glow(ctx,303,138,225,'136,176,144',.12);
  const p=(x,y,z)=>[293+x*.96+z*.24,142+y*.84-z*.31];
  for(let j=-10;j<=10;j++) {
    const points=[];
    for(let i=-20;i<=20;i++){const x=i*10,z=j*12;const y=95+20*Math.sin(Math.hypot(x,z)*.025-t*.12)*Math.exp(-Math.hypot(x,z)*.003);points.push(p(x,y,z));}
    path(ctx,points,`rgba(124,166,140,${.1+(j+10)*.007})`,.65);
  }
  const cx=293,cy=126,r=67;
  const g=ctx.createRadialGradient(cx-35,cy-35,2,cx,cy,r);g.addColorStop(0,'#819278');g.addColorStop(.25,'#465f4e');g.addColorStop(.75,'#263c31');g.addColorStop(1,'#101b18');
  circle(ctx,cx,cy,r,g,'#bdd09f43');
  ctx.save();ctx.beginPath();ctx.arc(cx,cy,r,0,TAU);ctx.clip();
  for(let j=-6;j<=6;j++){const ry=j*10,rr=Math.sqrt(Math.max(0,r*r-ry*ry));ctx.beginPath();ctx.ellipse(cx,cy+ry,rr,rr*.17,-.18,0,TAU);ctx.strokeStyle='#b9cda12c';ctx.lineWidth=.6;ctx.stroke();}
  for(let j=-5;j<=5;j++){ctx.beginPath();ctx.ellipse(cx,cy,Math.abs(j*12)+2,r,-.18,0,TAU);ctx.strokeStyle='#b9cda11e';ctx.stroke();}
  ctx.restore();
  for(let j=0;j<3;j++) {
    ctx.save();ctx.translate(cx,cy);ctx.rotate([-.38,.84,1.7][j]);
    ctx.beginPath();ctx.ellipse(0,0,112+j*13,40+j*7,0,0,TAU);ctx.strokeStyle=['#c1d4a477','#8abfb26b','#9faea04a'][j];ctx.lineWidth=j===0?1.2:.7;ctx.stroke();
    const a=.4+t*.07+j*1.85,x=(112+j*13)*Math.cos(a),y=(40+j*7)*Math.sin(a);
    ball(ctx,x,y,j===0?4:2.7,j===0?C.lime:C.cyan);ctx.restore();
  }
  const pts=[];for(let i=0;i<280;i++){const u=i*.029;pts.push([88+i*1.45,243+Math.sin(u*3.3)*Math.exp(-(((i-145)/75)**2))*26]);}
  path(ctx,pts,'#bace956b',1);
  for(const [x,y] of [[92,69],[443,200],[428,47]]){line(ctx,[x-7,y],[x+7,y],'#a8bc9150');line(ctx,[x,y-7],[x,y+7],'#a8bc9150');}
}

const drawings = { pendulum, orbit, flow, beam, waves, quantum, gas, drone, cyclotron };

export function drawArtwork(canvas, id, { hero: isHero = false } = {}) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return () => {};
  let frame = 0, dead = false, last = -100, width = 560, height = 300;
  const animated = (isHero || id === 'hero') && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  function draw(time = 0) {
    if (dead) return;
    ctx.setTransform(canvas.width / width,0,0,canvas.height / height,0,0);
    ctx.clearRect(0,0,width,height);
    ctx.fillStyle='#111917'; ctx.fillRect(0,0,width,height);
    const scale=Math.max(width/560,height/300);
    ctx.save();ctx.translate((width-560*scale)/2,(height-300*scale)/2);ctx.scale(scale,scale);
    floor(ctx);
    if (isHero || id==='hero') hero(ctx,time*.001); else (drawings[id] || orbit)(ctx);
    tickmarks(ctx);
    ctx.restore();
  }
  function resize() {
    const bounds=canvas.getBoundingClientRect();width=bounds.width||560;height=bounds.height||300;
    const dpr=Math.min(window.devicePixelRatio||1,2);canvas.width=Math.round(width*dpr);canvas.height=Math.round(height*dpr);draw(performance.now());
  }
  function animate(time) { if(dead)return; if(time-last>45){draw(time);last=time;} frame=requestAnimationFrame(animate); }
  const observer=new ResizeObserver(resize);observer.observe(canvas);resize();
  if(animated) frame=requestAnimationFrame(animate);
  return () => {dead=true;observer.disconnect();cancelAnimationFrame(frame);};
}
