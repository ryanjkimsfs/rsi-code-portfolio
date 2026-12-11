import test from 'node:test';
import assert from 'node:assert/strict';
import {experiments,createSimulation,flowVelocity,terrainHeight} from './physics.js';
const near=(a,b,tolerance=1e-8)=>assert.ok(Math.abs(a-b)<=tolerance,`${a} ≠ ${b}, tolerance ${tolerance}`);
const advance=(sim,duration,dt=1/60)=>{for(let t=0;t<duration-dt/2;t+=dt)sim.step(dt);};

test('all nine models expose finite metrics, controls, sources and reset coherently',()=>{
  assert.equal(experiments.length,9);
  for(const definition of experiments){const sim=createSimulation(definition.id);advance(sim,1);for(const metric of definition.metrics)assert.ok(Number.isFinite(sim.getMetrics()[metric.key]),`${definition.id}.${metric.key}`);const first=definition.parameters[0];sim.setParameter(first.key,first.max);assert.equal(sim.time,0);assert.equal(sim.params[first.key],first.max);assert.ok(definition.source.url.startsWith('https://'));}
});

test('undamped nonlinear pendulum conserves total energy over 30 seconds',()=>{
  const sim=createSimulation('pendulum'),initial=sim.getMetrics().energy;advance(sim,30);near(sim.getMetrics().energy,initial,2e-5);
  const [a,b,c]=sim.state.points;near(Math.hypot(b.x-a.x,b.y-a.y),sim.params.length1);near(Math.hypot(c.x-b.x,c.y-b.y),sim.params.length2);
});
test('damping dissipates mechanical energy',()=>{
  const sim=createSimulation('pendulum',{damping:.2});let previous=sim.getMetrics().energy;for(let i=0;i<1200;i++){sim.step(1/120);const next=sim.getMetrics().energy;assert.ok(next<=previous+1e-8);previous=next;}
});
test('circular orbit preserves radius, energy and angular momentum',()=>{
  const sim=createSimulation('orbit',{radius:2,speedFactor:1,inclination:35}),initial=sim.getMetrics();advance(sim,40);const final=sim.getMetrics();near(final.radius,2,1e-5);near(final.energy,initial.energy,1e-9);near(final.momentum,initial.momentum,1e-11);
});
test('orbit escape energy changes sign at sqrt(2) circular speed',()=>{
  near(createSimulation('orbit',{speedFactor:Math.SQRT2}).getMetrics().energy,0,1e-12);assert.ok(createSimulation('orbit',{speedFactor:1.5}).getMetrics().energy>0);
});
test('eccentric orbit resolves close periapsis without a large energy spike',()=>{
  const sim=createSimulation('orbit',{radius:1,speedFactor:.4}),energy=sim.getMetrics().energy;let drift=0;for(let i=0;i<2400;i++){sim.step(1/240);drift=Math.max(drift,Math.abs((sim.getMetrics().energy-energy)/energy));}assert.ok(drift<.0002,`relative drift ${drift}`);
});
test('potential flow has impermeable cylinder surface and stagnation points',()=>{
  for(let i=0;i<100;i++){const angle=i/100*2*Math.PI,x=.8*Math.cos(angle),y=.8*Math.sin(angle),v=flowVelocity(x,y,3,.8);near(v.x*x+v.y*y,0,1e-12);}
  near(flowVelocity(.8,0,3,.8).x,0);near(flowVelocity(0,.8,3,.8).x,6);
});
test('cantilever obeys cubic length and section-depth scaling',()=>{
  const base=createSimulation('beam',{length:1,depth:.08}),long=createSimulation('beam',{length:2,depth:.08}),deep=createSimulation('beam',{length:1,depth:.16});near(long.state.tipDeflection/base.state.tipDeflection,8);near(base.state.tipDeflection/deep.state.tipDeflection,8);near(base.state.points[0].y,0);near(base.state.points.at(-1).y,-base.state.tipDeflection);
});
test('double-slit profile is symmetric and normalized, spacing scales with wavelength',()=>{
  const sim=createSimulation('waves'),profile=sim.state.profile;near(profile[250].intensity,1);for(let i=0;i<profile.length;i++)near(profile[i].intensity,profile[profile.length-1-i].intensity,1e-12);const low=createSimulation('waves',{wavelength:400}),high=createSimulation('waves',{wavelength:600});near(high.getMetrics().fringeSpacing/low.getMetrics().fringeSpacing,1.5);
});
test('quantum flux conservation below, at and above the barrier',()=>{
  for(const energy of [.2,3,5,7,12])for(const width of [.1,.3,1.5]){const sim=createSimulation('quantum',{energy,height:5,width});near(sim.state.transmission+sim.state.reflection,1,2e-12);assert.ok(sim.state.transmission>=0&&sim.state.transmission<=1+1e-12);assert.ok(sim.state.profile.every(p=>Number.isFinite(p.density)&&p.density>=0));}
});
test('tunneling follows analytic rectangular barrier coefficient',()=>{
  const energy=3,height=5,width=.3,sim=createSimulation('quantum',{energy,height,width}),kappa=5.123167224*Math.sqrt(height-energy),expected=1/(1+height*height*Math.sinh(kappa*width)**2/(4*energy*(height-energy)));near(sim.state.transmission,expected,1e-12);assert.ok(createSimulation('quantum',{width:.6}).state.transmission<sim.state.transmission);
});
test('ideal gas obeys Boyle law; elastic boundaries preserve all kinetic energy',()=>{
  const sim=createSimulation('gas'),basePressure=sim.getMetrics().pressure;near(createSimulation('gas',{volume:.5}).getMetrics().pressure,2*basePressure);
  const energy=()=>sim.state.particles.reduce((sum,p)=>sum+p.vx*p.vx+p.vy*p.vy+p.vz*p.vz,0),initial=energy();advance(sim,40);near(energy(),initial,1e-7);for(const p of sim.state.particles)for(const key of ['x','y','z'])assert.ok(Math.abs(p[key])<=sim.state.edge/2+1e-12);
  near(Math.sqrt(initial/sim.state.particles.length),sim.getMetrics().rmsSpeed,1e-9);
});
test('drone hover balances gravity and tilt requires extra collective thrust',()=>{
  const sim=createSimulation('drone',{throttle:.5,tilt:0,wind:0});advance(sim,10);near(sim.state.position.y,3);near(sim.state.velocity.y,0);
  const angle=20,tilted=createSimulation('drone',{tilt:angle,throttle:.5/Math.cos(angle*Math.PI/180),wind:0,drag:0});advance(tilted,3);near(tilted.state.velocity.y,0,1e-12);assert.ok(tilted.state.velocity.x>0);
});
test('drone falls and stops at actual terrain rather than passing through',()=>{
  const sim=createSimulation('drone',{throttle:0,wind:0});advance(sim,10);near(sim.state.position.y,terrainHeight(sim.state.position.x,sim.state.position.z)+.15,1e-9);near(sim.state.velocity.y,0);
});
test('Boris rotation preserves kinetic energy and correct cyclotron radius',()=>{
  const sim=createSimulation('cyclotron',{electric:0}),initial=sim.getMetrics(),radius=sim.state.radius;advance(sim,100);near(sim.getMetrics().energy,initial.energy,1e-8);near(Math.hypot(sim.state.position.x,sim.state.position.y+radius),radius,1e-9);
  const stronger=createSimulation('cyclotron',{field:2});near(stronger.state.radius,radius/2);near(stronger.getMetrics().frequency,initial.frequency*2);
});
test('seeded gas and model reset are reproducible; invalid time cannot corrupt state',()=>{
  const sim=createSimulation('gas'),initial=JSON.stringify(sim.state);advance(sim,1);sim.reset();assert.equal(JSON.stringify(sim.state),initial);sim.step(NaN);sim.step(-1);assert.equal(sim.time,0);assert.equal(sim.setParameter('temperature',NaN),false);
});

function assertFiniteTree(value,path){
  if(typeof value==='number'){assert.ok(Number.isFinite(value),`${path} is not finite`);return;}
  if(value&&typeof value==='object')for(const[key,child]of Object.entries(value))assertFiniteTree(child,`${path}.${key}`);
}
for(const definition of experiments){
  test(`${definition.id}: every control endpoint and combined extremes remain finite for 10 playback seconds`,()=>{
    const cases=[
      ['all minimum',Object.fromEntries(definition.parameters.map(p=>[p.key,p.min]))],
      ['all maximum',Object.fromEntries(definition.parameters.map(p=>[p.key,p.max]))],
      ...definition.parameters.flatMap(p=>[[`${p.key} minimum`,{[p.key]:p.min}],[`${p.key} maximum`,{[p.key]:p.max}]])
    ];
    for(const[name,params]of cases){
      const sim=createSimulation(definition.id,params);advance(sim,10);const label=`${definition.id} ${name}`;
      assertFiniteTree(sim.state,`${label}.state`);assertFiniteTree(sim.getMetrics(),`${label}.metrics`);
      near(sim.time,definition.id==='gas'?.001:definition.id==='cyclotron'?.00001:10,1e-10);
      if(definition.id==='quantum')near(sim.state.transmission+sim.state.reflection,1,1e-10);
      if(definition.id==='waves')assert.ok(sim.state.profile.every(p=>p.intensity>=0&&p.intensity<=1+1e-12));
      if(definition.id==='gas')for(const particle of sim.state.particles)for(const axis of ['x','y','z'])assert.ok(Math.abs(particle[axis])<=sim.state.edge/2+1e-12,`${label} escaped container`);
      if(definition.id==='flow')for(const particle of sim.state.particles)assert.ok(Math.hypot(particle.x,particle.y)>=sim.params.radius*.999,`${label} penetrated cylinder`);
      if(definition.id==='drone')assert.ok(sim.state.position.y>=terrainHeight(sim.state.position.x,sim.state.position.z)+.15-1e-9,`${label} penetrated terrain`);
    }
  });
}
