import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { terrainHeight } from './physics.js';

const C = {lime:0xd9f48b, cyan:0x7bd9d1, blue:0x7baeff, amber:0xffc080, ink:0x0b1114, frame:0x39464b, dim:0x536366};
const vec = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const mat = (color, extra={}) => new THREE.MeshStandardMaterial({color,roughness:0.43,metalness:0.35,...extra});

/** One isolated, disposable scientific viewport. Physics is exclusively owned by the model. */
export function createScene(container, sim, options={}) {
  let renderer;
  try { renderer = new THREE.WebGLRenderer({antialias:true,alpha:false,powerPreference:'high-performance'}); }
  catch { return createFallback(container,sim); }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,options.preview?1.25:1.8));
  renderer.setClearColor(C.ink); renderer.outputColorSpace=THREE.SRGBColorSpace;
  renderer.toneMapping=THREE.ACESFilmicToneMapping; renderer.toneMappingExposure=1.35;
  renderer.shadowMap.enabled=!options.preview; renderer.shadowMap.type=THREE.PCFSoftShadowMap;
  renderer.domElement.setAttribute('aria-label',`${sim.id} interactive three-dimensional simulation. Drag to orbit; scroll to zoom.`);
  renderer.domElement.style.cssText='display:block;width:100%;height:100%;touch-action:none';
  container.appendChild(renderer.domElement);
  const scene=new THREE.Scene(); scene.background=new THREE.Color(C.ink); scene.fog=new THREE.Fog(C.ink,28,65);
  const camera=new THREE.PerspectiveCamera(40,1,0.05,300);
  camera.position.set(8,6,11);
  const controls=new OrbitControls(camera,renderer.domElement);
  controls.enableDamping=true; controls.dampingFactor=.08; controls.minDistance=2; controls.maxDistance=45; controls.maxPolarAngle=Math.PI*.91;
  controls.target.set(0,1,0); controls.enablePan=true;
  if(options.preview) {controls.enabled=false; controls.autoRotate=true; controls.autoRotateSpeed=.35;}
  scene.add(new THREE.HemisphereLight(0xe2f4f0,0x172528,2.1));
  const key=new THREE.DirectionalLight(0xf5f9e6,4.3); key.position.set(7,12,6); key.castShadow=true;
  key.shadow.mapSize.set(1024,1024); key.shadow.camera.left=-14; key.shadow.camera.right=14; key.shadow.camera.top=14; key.shadow.camera.bottom=-14;
  key.shadow.normalBias=.035; scene.add(key);
  const fill=new THREE.DirectionalLight(0x7ccbd6,2.1); fill.position.set(-8,5,-7); scene.add(fill);
  const world=new THREE.Group(); scene.add(world);
  const annotations=new THREE.Group(); world.add(annotations);
  const vectors=new THREE.Group(); world.add(vectors);vectors.visible=false;annotations.visible=false;
  const floor=new THREE.Mesh(new THREE.PlaneGeometry(100,100),mat(0x0d1518,{roughness:.9,metalness:.1}));
  floor.rotation.x=-Math.PI/2; floor.position.y=-1.9; floor.receiveShadow=true; world.add(floor);
  const grid=new THREE.GridHelper(40,40,0x30403e,0x1a292c); grid.position.y=-1.89; grid.material.transparent=true; grid.material.opacity=.55; world.add(grid);
  const ctx={scene,world,camera,controls,annotations,vectors,renderer,sim,floor,grid,options};
  const builder=BUILDERS[sim.id]||buildPendulum;
  const model=builder(ctx);
  const home=camera.position.clone(), homeTarget=controls.target.clone();
  let dead=false;
  function resize(){if(dead)return;const w=Math.max(1,container.clientWidth),h=Math.max(1,container.clientHeight);renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix();}
  const resizeObserver=new ResizeObserver(resize);resizeObserver.observe(container);resize();
  function update(dt=0){if(dead)return;model.update?.(Math.min(dt,.1));controls.update(dt);renderer.render(scene,camera);}
  update(0);
  return {
    update,resize,
    setView(view){const target=model.getViewTarget?.()??homeTarget,distance=model.getViewDistance?.()??home.distanceTo(homeTarget);controls.target.copy(target);if(view==='top')camera.position.copy(target).add(vec(.01,distance,.01));else if(view==='front')camera.position.copy(target).add(vec(0,1,distance));else camera.position.copy(target).add(home.clone().sub(homeTarget).normalize().multiplyScalar(distance));controls.update();update(0);},
    setVectors(on){vectors.visible=!!on;annotations.visible=!!on;update(0);},
    dispose(){if(dead)return;dead=true;resizeObserver.disconnect();controls.dispose();model.dispose?.();const geometries=new Set(),materials=new Set(),textures=new Set();scene.traverse(o=>{if(o.geometry)geometries.add(o.geometry);for(const m of (Array.isArray(o.material)?o.material:[o.material]))if(m){materials.add(m);for(const value of Object.values(m))if(value?.isTexture)textures.add(value);}});textures.forEach(x=>x.dispose());geometries.forEach(x=>x.dispose());materials.forEach(x=>x.dispose());renderer.dispose();renderer.forceContextLoss();renderer.domElement.remove();}
  };
}

function mesh(group,geometry,material,position){const m=new THREE.Mesh(geometry,material);if(position)m.position.copy(position);m.castShadow=true;m.receiveShadow=true;group.add(m);return m;}
function box(group,w,h,d,color,pos,extra){return mesh(group,new THREE.BoxGeometry(w,h,d),mat(color,extra),pos);}
function ball(group,r,color,pos,extra){return mesh(group,new THREE.SphereGeometry(r,28,20),mat(color,extra),pos);}
function rod(group,a,b,r=.04,color=C.frame){const m=mesh(group,new THREE.CylinderGeometry(r,r,1,12),mat(color));setRod(m,a,b);return m;}
function setRod(m,a,b){m.position.copy(a).add(b).multiplyScalar(.5);m.scale.y=Math.max(.001,a.distanceTo(b));m.quaternion.setFromUnitVectors(vec(0,1,0),b.clone().sub(a).normalize());}
function line(group,points,color=C.cyan,opacity=1){const g=new THREE.BufferGeometry().setFromPoints(points);const l=new THREE.Line(g,new THREE.LineBasicMaterial({color,transparent:opacity<1,opacity}));group.add(l);return l;}
function setLine(l,points){l.geometry.dispose();l.geometry=new THREE.BufferGeometry().setFromPoints(points);}
function ring(group,r,color,pos,rotation){const m=mesh(group,new THREE.TorusGeometry(r,.012,6,120),new THREE.MeshBasicMaterial({color,transparent:true,opacity:.4}),pos);if(rotation)m.rotation.set(...rotation);return m;}
function label(group,text,position,color='#91aba8',scale=.75){const c=document.createElement('canvas');c.width=512;c.height=64;const x=c.getContext('2d');x.clearRect(0,0,512,64);x.fillStyle=color;x.font='500 25px monospace';x.textAlign='center';x.fillText(text,256,42);const t=new THREE.CanvasTexture(c);t.colorSpace=THREE.SRGBColorSpace;const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false}));s.scale.set(scale*4,scale*.5,1);s.position.copy(position);group.add(s);return s;}
function arrow(group,color=C.lime){const a=new THREE.ArrowHelper(vec(1,0,0),vec(),1,color,.18,.1);group.add(a);return a;}
function setArrow(a,origin,direction,length){a.position.copy(origin);a.setDirection(direction.lengthSq()?direction.clone().normalize():vec(0,1,0));a.setLength(clamp(length,.001,7),.16,.08);}
function platform(ctx,w=9,d=6,y=-1.78){box(ctx.world,w,.15,d,0x172326,vec(0,y,0));for(const x of [-w/2+.25,w/2-.25])for(const z of [-d/2+.25,d/2-.25])ball(ctx.world,.055,0x79908a,vec(x,y+.09,z));}
function trace(group,color,max=900){const points=[];const l=line(group,[],color,.65);let lastTime=-1;return {update(p,t){if(t<lastTime){points.length=0;}if(t!==lastTime){points.push(p.clone());if(points.length>max)points.shift();setLine(l,points);lastTime=t;}},clear(){points.length=0;setLine(l,[]);}};}

function buildPendulum(ctx){
  const {world,camera,controls,sim,annotations,vectors}=ctx;
  platform(ctx,8,4);camera.position.set(5,3.4,10);controls.target.set(0,1.1,0);
  const pivot=vec(0,3.4,0);
  for(const x of [-2.8,2.8]){box(world,.16,5,.24,0x344343,vec(x,.8,-.45));box(world,.8,.15,1.5,0x58645b,vec(x,-1.62,-.25));}
  box(world,5.8,.18,.3,0x44504b,vec(0,3.35,-.45));rod(world,vec(0,3.4,-.5),pivot,.11,0x8a9c8c);
  const arm1=rod(world,pivot,vec(0,1.5,0),.045,0xbac8bb),arm2=rod(world,vec(0,1.5,0),vec(1,0,0),.045,0xbac8bb);
  const b1=ball(world,.19,C.lime),b2=ball(world,.23,C.cyan);ball(world,.12,0xf0f4d8,pivot);
  const tail=trace(world,C.cyan,700);const gravity=arrow(vectors,C.amber);
  label(annotations,'NONLINEAR DYNAMICS',vec(0,4.1,0));label(annotations,'FIXED PIVOT',vec(0,3.7,.1),'#d8e4cf',.5);
  return {update(){const s=sim.state;const a=s.points[1],b=s.points[2];const p1=vec(a.x,a.y+.9,a.z),p2=vec(b.x,b.y+.9,b.z);b1.position.copy(p1);b2.position.copy(p2);setRod(arm1,pivot,p1);setRod(arm2,p1,p2);tail.update(p2,sim.time);setArrow(gravity,p2,vec(0,-1,0),.9);}};
}

function buildOrbit(ctx){
  const {world,camera,controls,sim,annotations,vectors,floor,grid,scene}=ctx;floor.visible=false;grid.visible=false;scene.fog=null;
  camera.position.set(8,7,11);controls.target.set(0,0,0);
  const planet=ball(world,1.1,0x305d64,vec(),{metalness:.12,roughness:.8});
  const sphereGrid=mesh(world,new THREE.SphereGeometry(1.115,32,16),new THREE.MeshBasicMaterial({color:0x80b9ac,wireframe:true,transparent:true,opacity:.16}));
  for(let r=2;r<=8;r+=1.5)ring(world,r,0x405a58,vec(),[Math.PI/2,0,0]);
  const positions=new Float32Array(1200*3);let seed=43;const random=()=>{seed=(1664525*seed+1013904223)>>>0;return seed/4294967296;};for(let i=0;i<1200;i++){const r=35+random()*40,theta=random()*Math.PI*2,z=random()*2-1;positions[3*i]=r*Math.sqrt(1-z*z)*Math.cos(theta);positions[3*i+1]=r*z;positions[3*i+2]=r*Math.sqrt(1-z*z)*Math.sin(theta);}const starGeometry=new THREE.BufferGeometry();starGeometry.setAttribute('position',new THREE.BufferAttribute(positions,3));world.add(new THREE.Points(starGeometry,new THREE.PointsMaterial({color:0xb4c8c8,size:.055,transparent:true,opacity:.7})));
  const satellite=new THREE.Group();world.add(satellite);box(satellite,.3,.3,.3,0xe0dfbb,vec());box(satellite,1.2,.025,.42,0x2b5665,vec());for(let x=-.6;x<.7;x+=.15)line(satellite,[vec(x,.02,-.21),vec(x,.02,.21)],0x8dcac3,.5);ball(satellite,.09,C.lime,vec(0,.23,0),{emissive:C.lime,emissiveIntensity:.7});
  const trail=trace(world,C.lime,1500);const velocity=arrow(vectors,C.lime),force=arrow(vectors,C.cyan);
  label(annotations,'CENTRAL GRAVITATIONAL FIELD',vec(0,-2.1,0));
  return {update(){const s=sim.state;const p=vec(s.position.x*1.6,s.position.y*1.6,s.position.z*1.6);satellite.position.copy(p);satellite.rotation.y=-Math.atan2(s.velocity.z,s.velocity.x);trail.update(p,sim.time);setArrow(velocity,p,vec(s.velocity.x,s.velocity.y,s.velocity.z),1.2);setArrow(force,p,p.clone().negate(),.9);planet.rotation.y=sim.time*.03;sphereGrid.rotation.y=planet.rotation.y;}};
}

function buildFlow(ctx){
  const {world,camera,controls,sim,annotations,vectors}=ctx;camera.position.set(9,9,9);controls.target.set(0,.4,0);platform(ctx,13,8);
  const cylinder=mesh(world,new THREE.CylinderGeometry(1,1,1.1,72),mat(0x526c70,{metalness:.8,roughness:.22}),vec(0,.6,0));
  const lines=[],particles=[];for(let i=0;i<sim.state.streamlines.length;i++){const l=line(world,[],C.cyan,.32);lines.push(l);}for(let i=0;i<sim.state.particles.length;i++){particles.push(ball(world,.04,C.lime,undefined,{emissive:C.lime,emissiveIntensity:1}));}
  for(let i=0;i<5;i++){const a=arrow(vectors,C.lime);setArrow(a,vec(-5.7,.15,-3+i*1.5),vec(1,0,0),.7);}
  label(annotations,'POTENTIAL FLOW',vec(0,2.3,0));label(annotations,'UNIFORM INFLOW',vec(-4.3,.3,4.1),'#9db1ad',.55);label(annotations,'INVISCID · IRROTATIONAL',vec(2.9,.3,4.1),'#9db1ad',.55);
  let previousState;
  return {update(){const s=sim.state;cylinder.scale.set(s.radius,1,s.radius);if(s!==previousState){for(let i=0;i<lines.length;i++)setLine(lines[i],s.streamlines[i].map(p=>vec(p.x,.15,p.y)));previousState=s;}for(let i=0;i<particles.length;i++){const p=s.particles[i];particles[i].position.set(p.x,.15,p.y);}}};
}

function buildBeam(ctx){
  const {world,camera,controls,sim,annotations,vectors,floor,grid,scene}=ctx;scene.fog=null;camera.position.set(8,4,11);controls.target.set(0,.4,0);floor.visible=false;grid.visible=false;
  const start=-3.55,baseY=.5,worldScale=3,deflectionGain=10;
  box(world,.8,3.4,1.6,0x3a4a4d,vec(start-.4,-.05,0));for(const y of [-.8,.8])for(const z of [-.5,.5])ball(world,.09,0xa5b2a9,vec(start+.05,y,z));
  const count=80,geometry=new THREE.BufferGeometry(),positions=new Float32Array((count+1)*4*3),colors=new Float32Array(positions.length),indices=[];
  for(let i=0;i<count;i++)for(let j=0;j<4;j++){const a=i*4+j,b=i*4+(j+1)%4,c=(i+1)*4+j,d=(i+1)*4+(j+1)%4;indices.push(a,b,c,b,d,c);}geometry.setIndex(indices);geometry.setAttribute('position',new THREE.BufferAttribute(positions,3));geometry.setAttribute('color',new THREE.BufferAttribute(colors,3));
  mesh(world,geometry,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.45,roughness:.4,side:THREE.DoubleSide}));
  const load=arrow(vectors,C.amber),neutral=line(world,[],0xf4e9c3,.7),baseline=line(world,[],0x5d7474,.35);
  const title=label(annotations,'CANTILEVER · FIXED–FREE',vec(0,2.5,0));
  const scaleLabel=label(world,'GEOMETRY TO SCALE · VERTICAL DEFLECTION ×10',vec(0,-1.8,1.2),'#abc5b1',.62);
  const c1=new THREE.Color(C.cyan),c2=new THREE.Color(C.amber);let previousState,target=vec(),distance=14;
  return {getViewTarget:()=>target,getViewDistance:()=>distance,update(){const s=sim.state,p=sim.params;if(previousState===s)return;previousState=s;
    const points=[],depth=p.depth*worldScale,width=p.width*worldScale,endX=start+p.length*worldScale,endY=baseY-s.tipDeflection*worldScale*deflectionGain;
    for(let i=0;i<=count;i++){const f=i/count,pt=s.points[i],y=baseY+pt.y*worldScale*deflectionGain;points.push(vec(start+pt.x*worldScale,y,width/2+.005));
      for(let j=0;j<4;j++){const idx=(i*4+j)*3;positions[idx]=start+pt.x*worldScale;positions[idx+1]=y+(j<2?depth/2:-depth/2);positions[idx+2]=(j===0||j===3?-width/2:width/2);const localStress=s.stress*(1-f),mix=localStress/(localStress+120e6),color=c1.clone().lerp(c2,mix);colors[idx]=color.r;colors[idx+1]=color.g;colors[idx+2]=color.b;}}
    geometry.attributes.position.needsUpdate=true;geometry.attributes.color.needsUpdate=true;geometry.computeVertexNormals();geometry.computeBoundingSphere();
    setLine(neutral,points);setLine(baseline,[vec(start,baseY,0),vec(endX,baseY,0)]);setArrow(load,vec(endX,endY+2.1,0),vec(0,-1,0),1.9);load.visible=p.load>0;
    const minY=Math.min(-1.8,endY-depth/2),maxY=2.7;target.set((start+endX)/2,(minY+maxY)/2,0);title.position.set(target.x,maxY,0);scaleLabel.position.set(target.x,minY-.5,width/2+.5);
    const span=Math.max(p.length*worldScale+2,maxY-minY+2);distance=Math.max(12,span*1.75);controls.maxDistance=Math.max(45,distance*1.6);controls.target.copy(target);camera.position.copy(target).add(vec(.42,.24,1).normalize().multiplyScalar(distance));
  }};
}

function buildWaves(ctx){
  const {world,camera,controls,sim,annotations}=ctx;camera.position.set(9,9,10);controls.target.set(0,0,0);platform(ctx,13,10);
  const size=110,geo=new THREE.PlaneGeometry(11,8,size,size);geo.rotateX(-Math.PI/2);const pos=geo.attributes.position,base=pos.array.slice(),colors=new Float32Array(pos.count*3);geo.setAttribute('color',new THREE.BufferAttribute(colors,3));
  const surface=mesh(world,geo,new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide,roughness:.5,metalness:.15}));surface.position.y=-.7;
  const slit1=ball(world,.11,C.lime,vec(-3.5,-.4,-.8),{emissive:C.lime,emissiveIntensity:1}),slit2=ball(world,.11,C.lime,vec(-3.5,-.4,.8),{emissive:C.lime,emissiveIntensity:1});
  const screen=box(world,.08,1.8,8,0x253b3d,vec(5.45,.1,0),{transparent:true,opacity:.65});
  const bars=new THREE.InstancedMesh(new THREE.BoxGeometry(.12,1,.0158),mat(0xffffff,{emissive:C.cyan,emissiveIntensity:.35}),501);world.add(bars);const barDummy=new THREE.Object3D(),barColor=new THREE.Color();let screenState;
  label(annotations,'COHERENT WAVE SOURCES',vec(-3.5,2.1,0));label(annotations,'INTERFERENCE SCREEN',vec(5.5,2.1,0),'#cbdabf',.65);
  const dark=new THREE.Color(0x163439),bright=new THREE.Color(0x9fe3c2);let frame=0;
  label(annotations,'WAVEFRONTS SCHEMATIC · SCREEN PROFILE QUANTITATIVE',vec(0,-1.05,5),'#93aaa5',.65);
  return {update(){const p=sim.params,s=sim.state;const sep=clamp(p.separation*3,.4,3);slit1.position.z=-sep/2;slit2.position.z=sep/2;const wavelength=clamp(p.wavelength/550*.9,.35,1.8);for(let i=0;i<pos.count;i++){const x=base[i*3],z=base[i*3+2],r1=Math.hypot(x+3.5,z+sep/2),r2=Math.hypot(x+3.5,z-sep/2);const wave=(Math.sin(r1/wavelength*Math.PI*2-s.phase)+Math.sin(r2/wavelength*Math.PI*2-s.phase))*.15;pos.array[i*3+1]=wave;const intensity=Math.pow((Math.cos((r1-r2)/wavelength*Math.PI)+1)/2,1.4)*.8;colors[i*3]=dark.r+(bright.r-dark.r)*intensity;colors[i*3+1]=dark.g+(bright.g-dark.g)*intensity;colors[i*3+2]=dark.b+(bright.b-dark.b)*intensity;}pos.needsUpdate=true;geo.attributes.color.needsUpdate=true;if(frame++%3===0)geo.computeVertexNormals();const samples=s.profile;if(screenState!==s){bars.count=samples.length;for(let i=0;i<samples.length;i++){const intensity=samples[i].intensity;barDummy.position.set(5.55,.1,-4+i*8/(samples.length-1));barDummy.scale.set(1,.06+intensity*1.6,1);barDummy.updateMatrix();bars.setMatrixAt(i,barDummy.matrix);barColor.setRGB(.05+intensity*.4,.1+intensity*.7,.12+intensity*.6);bars.setColorAt(i,barColor);}bars.instanceMatrix.needsUpdate=true;bars.instanceColor.needsUpdate=true;screenState=s;}}};
}

function buildQuantum(ctx){
  const {world,camera,controls,sim,annotations,vectors}=ctx;camera.position.set(8,5.5,12);controls.target.set(0,.7,0);platform(ctx,13,5);
  const barrier=box(world,1.4,3,1.8,0xb38b67,vec(0,.2,0),{transparent:true,opacity:.3,roughness:.15,metalness:.15});
  const edges=new THREE.LineSegments(new THREE.EdgesGeometry(barrier.geometry),new THREE.LineBasicMaterial({color:C.amber,transparent:true,opacity:.7}));barrier.add(edges);
  const incident=line(world,[],C.cyan),transmitted=line(world,[],C.lime),inside=line(world,[],C.amber),energy=line(world,[vec(-5,1,0),vec(5,1,0)],C.amber,.3);
  const progress=ball(world,.09,C.lime,vec(),{emissive:C.lime,emissiveIntensity:1});
  label(annotations,'INCIDENT WAVE',vec(-3.3,3.1,0),'#9fd6d1',.7);label(annotations,'POTENTIAL BARRIER',vec(0,4.0,0),'#e3bf92',.7);label(annotations,'TRANSMITTED WAVE',vec(3.6,3.1,0),'#d3e5a6',.7);
  label(annotations,'STATIONARY-STATE AMPLITUDE · NOT A PARTICLE PATH',vec(0,-1.25,1.6),'#96aaa7',.62);
  const incoming=arrow(vectors,C.cyan);setArrow(incoming,vec(-4.5,-.4,0),vec(1,0,0),1.1);
  return {update(){const s=sim.state,w=clamp((s.barrierEnd-s.barrierStart)*3,.2,4),factor=w/(s.barrierEnd-s.barrierStart);const energyScale=3/Math.max(s.height,s.energy,5);barrier.scale.set(w/1.4,s.height*energyScale/3,1);barrier.position.y=-1.3+1.5*barrier.scale.y;const a=[],b=[],c=[];const minX=s.profile[0].x,maxX=s.profile.at(-1).x,drawScale=10/(maxX-minX);const cx=(s.barrierEnd+s.barrierStart)/2;barrier.scale.x=(s.barrierEnd-s.barrierStart)*drawScale/1.4;for(const pt of s.profile){const x=(pt.x-cx)*drawScale,y=.3+(pt.re*Math.cos(s.phase)+pt.im*Math.sin(s.phase))*.75;(pt.x<s.barrierStart?a:pt.x>s.barrierEnd?b:c).push(vec(x,y,.95));}setLine(incident,a);setLine(transmitted,b);setLine(inside,c);energy.position.y=-2.3+s.energy*energyScale;progress.visible=false;}};
}

function buildGas(ctx){
  const {world,camera,controls,sim,annotations}=ctx;camera.position.set(8,6,11);controls.target.set(0,1,0);platform(ctx,10,8);
  const chamber=new THREE.Group();world.add(chamber);const edge=new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(5,5,5)),new THREE.LineBasicMaterial({color:0x7ba4a2,transparent:true,opacity:.55}));edge.position.y=1;chamber.add(edge);
  box(chamber,5,.09,5,0x254244,vec(0,-1.5,0));const lid=box(chamber,5,.08,5,0x74928a,vec(0,3.5,0),{transparent:true,opacity:.17});
  const count=500;const particles=new THREE.InstancedMesh(new THREE.SphereGeometry(.06,8,6),mat(C.cyan,{emissive:C.cyan,emissiveIntensity:.25}),count);particles.count=0;world.add(particles);const dummy=new THREE.Object3D(),c=new THREE.Color();
  label(annotations,'IDEAL-GAS KINETIC THEORY',vec(0,4.5,0));label(annotations,'ELASTIC WALL COLLISIONS',vec(0,-1.35,3.2),'#9fb8ac',.6);
  return {update(){const s=sim.state,ps=s.particles,L=s.edge;particles.count=Math.min(count,ps.length);for(let i=0;i<particles.count;i++){const a=ps[i];const scale=L/.1;chamber.scale.setScalar(scale);chamber.position.y=1-scale;dummy.position.set(a.x/.1*4.8,a.y/.1*4.8+1,a.z/.1*4.8);dummy.updateMatrix();particles.setMatrixAt(i,dummy.matrix);const speed=Math.hypot(a.vx,a.vy,a.vz);c.setHSL(.51-clamp(speed/1200,0,1)*.31,.6,.58);particles.setColorAt(i,c);}particles.instanceMatrix.needsUpdate=true;if(particles.instanceColor)particles.instanceColor.needsUpdate=true;}};
}

function buildDrone(ctx){
  const {world,camera,controls,sim,annotations,vectors,floor,grid,scene}=ctx;camera.position.set(12,8,15);controls.target.set(0,1,0);floor.visible=false;grid.visible=false;scene.fog=new THREE.Fog(0x0b1418,24,65);
  const horizon=mesh(world,new THREE.PlaneGeometry(2000,2000),mat(0x263c3a,{roughness:1}),vec(0,-1.5,0));horizon.rotation.x=-Math.PI/2;
  const terrainGeo=new THREE.PlaneGeometry(180,180,160,160);terrainGeo.rotateX(-Math.PI/2);const pos=terrainGeo.attributes.position;const cols=[];for(let i=0;i<pos.count;i++){const x=pos.getX(i),z=pos.getZ(i),h=terrainHeight(x,z);pos.setY(i,h);const c=new THREE.Color(h>.5?0x53656a:0x263c3a);c.multiplyScalar(.9+.15*Math.sin(x*4+z*3));cols.push(c.r,c.g,c.b);}terrainGeo.setAttribute('color',new THREE.Float32BufferAttribute(cols,3));terrainGeo.computeVertexNormals();mesh(world,terrainGeo,new THREE.MeshStandardMaterial({vertexColors:true,roughness:1,flatShading:true}));
  const landing=mesh(world,new THREE.CylinderGeometry(2,2,.12,60),mat(0x384e49),vec(0,terrainHeight(0,0)+.06,0));ring(world,1.65,C.lime,vec(0,terrainHeight(0,0)+.13,0),[Math.PI/2,0,0]);box(world,.12,.015,1.3,C.lime,vec(-.5,terrainHeight(0,0)+.13,0));box(world,.12,.015,1.3,C.lime,vec(.5,terrainHeight(0,0)+.13,0));box(world,1,.015,.12,C.lime,vec(0,terrainHeight(0,0)+.13,0));
  const drone=new THREE.Group();world.add(drone);box(drone,.8,.22,.55,0xe2e5d1,vec());box(drone,.3,.16,.35,0x1d343a,vec(0,.18,0));const rotors=[];
  for(const x of [-1,1])for(const z of [-1,1]){rod(drone,vec(0,0,0),vec(x*.85,0,z*.65),.055,0x708c82);mesh(drone,new THREE.CylinderGeometry(.13,.13,.17,16),mat(0x2a4142),vec(x*.85,.05,z*.65));const rotor=new THREE.Group();rotor.position.set(x*.85,.17,z*.65);drone.add(rotor);box(rotor,1.1,.025,.1,0xa8c6b9,vec());box(rotor,.1,.025,1.1,0xa8c6b9,vec());const blur=mesh(drone,new THREE.CircleGeometry(.56,32),new THREE.MeshBasicMaterial({color:0xbdd5c5,transparent:true,opacity:.08,side:THREE.DoubleSide}),vec(x*.85,.185,z*.65));blur.rotation.x=-Math.PI/2;rotors.push(rotor);ball(drone,.045,x<0?C.lime:C.amber,vec(x*.9,0,z*.68),{emissive:x<0?C.lime:C.amber,emissiveIntensity:2});}
  for(const x of [-.3,.3]){rod(drone,vec(x,-.1,-.3),vec(x,-.125,-.4),.025,0xa1b6a7);rod(drone,vec(x,-.1,.3),vec(x,-.125,.4),.025,0xa1b6a7);rod(drone,vec(x,-.125,-.5),vec(x,-.125,.5),.025,0xa1b6a7);}
  const thrust=arrow(vectors,C.lime),weight=arrow(vectors,C.amber),tail=trace(world,C.cyan,800);
  label(annotations,'THRUST · GRAVITY · DRAG',vec(0,7,0));
  let follow=vec(0,1,0),previousState=sim.state;
  return {getViewTarget:()=>follow.clone(),update(dt){const s=sim.state;const p=vec(s.position.x,s.position.y,s.position.z);drone.position.copy(p);drone.rotation.set(0,0,-s.pitch);for(let i=0;i<rotors.length;i++)rotors[i].rotation.y+=(i%2?-1:1)*dt*65;setArrow(thrust,p,vec(Math.sin(s.pitch),Math.cos(s.pitch),0),clamp(s.thrust/(sim.params.mass*9.81),.1,2)*1.2);setArrow(weight,p,vec(0,-1,0),1);tail.update(p,sim.time);const desired=vec(p.x,Math.max(1,p.y-1),p.z);if(previousState!==s){follow.copy(vec(0,1,0));controls.target.copy(follow);camera.position.set(12,8,15);previousState=s;}const delta=desired.clone().sub(follow).multiplyScalar(.035);follow.add(delta);controls.target.add(delta);camera.position.add(delta);}};
}

function buildCyclotron(ctx){
  const {world,camera,controls,sim,annotations,vectors}=ctx;camera.position.set(9,7,11);controls.target.set(0,.3,0);platform(ctx,12,9);
  for(const y of [-1.3,3.8]){const m=mesh(world,new THREE.CylinderGeometry(4,4,.23,64),mat(y<0?0x37515c:0x47554d,{transparent:y>0,opacity:y>0?.23:1}),vec(0,y,0));ring(world,3.8,C.cyan,vec(0,y+.15,0),[Math.PI/2,0,0]);}
  for(let x=-3;x<=3;x+=1.5)for(let z=-3;z<=3;z+=1.5){if(Math.hypot(x,z)>3.8)continue;const a=arrow(vectors,0x4f7678);setArrow(a,vec(x,-.7,z),vec(0,1,0),3.8);a.line.material.transparent=true;a.line.material.opacity=.3;a.cone.material.transparent=true;a.cone.material.opacity=.3;}
  const particle=ball(world,.12,C.lime,undefined,{emissive:C.lime,emissiveIntensity:1});const trail=trace(world,C.lime,1800),velocity=arrow(vectors,C.amber);
  label(annotations,'UNIFORM MAGNETIC FIELD',vec(0,5,0));label(annotations,'MAGNETIC FORCE ⟂ VELOCITY',vec(0,-1.2,4.6),'#acc8b9',.7);
  let stateRef,scale=1,radius0=1;
  return {update(){const s=sim.state;if(s!==stateRef){scale=2.6/Math.max(.15,s.radius);radius0=s.radius;stateRef=s;trail.clear();}const p=vec(s.position.x*scale,s.position.z*scale+.2,-(s.position.y+radius0)*scale);particle.position.copy(p);trail.update(p,sim.time);setArrow(velocity,p,vec(s.velocity.x,s.velocity.z,-s.velocity.y),.8);}};
}

const BUILDERS={pendulum:buildPendulum,orbit:buildOrbit,flow:buildFlow,beam:buildBeam,waves:buildWaves,quantum:buildQuantum,gas:buildGas,drone:buildDrone,cyclotron:buildCyclotron};

function createFallback(container,sim){
  const wrap=document.createElement('div');wrap.style.cssText='height:100%;display:grid;place-content:center;text-align:center;padding:32px;color:#dce4db;background:#10191b';wrap.innerHTML='<strong>3D rendering is unavailable on this device.</strong><p>The numerical experiment and live measurements still work.<br>Enable WebGL 2 in a supported browser to explore the apparatus.</p>';container.appendChild(wrap);
  return {update(){},resize(){},setView(){},setVectors(){},dispose(){wrap.remove();}};
}
