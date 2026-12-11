// Fieldwork: transparent, deterministic undergraduate physics models.
// Model units and limitations are part of each experiment, not hidden defaults.
const G = 9.80665, KB = 1.380649e-23, R = 8.314462618, MP = 1.67262192369e-27, QE = 1.602176634e-19;
const rad = Math.PI / 180;
const point = (x=0,y=0,z=0) => ({x,y,z});
const norm = v => Math.hypot(v.x,v.y,v.z);
const p = (key,label,min,max,step,value,unit) => ({key,label,min,max,step,value,unit});
const m = (key,label,unit) => ({key,label,unit});
const source = (label,url) => ({label,url});

export const experiments = [
  {id:'pendulum',title:'The edge of chaos',category:'Mechanics',description:'Two pendulums. Four state variables. A world of unpredictable motion. Trace the boundary between periodicity and chaos.',tag:'Nonlinear dynamics',color:'#c9f36c',
    parameters:[p('length1','Upper length',.5,2.5,.05,1.3,'m'),p('length2','Lower length',.5,2.5,.05,1.1,'m'),p('mass1','Upper mass',.2,3,.1,1,'kg'),p('mass2','Lower mass',.2,3,.1,1,'kg'),p('angle1','Initial upper angle',-175,175,1,125,'°'),p('angle2','Initial lower angle',-175,175,1,-35,'°'),p('damping','Joint damping',0,.4,.01,0,'N·m·s')],
    metrics:[m('energy','Mechanical energy','J'),m('speed','Lower-bob speed','m/s'),m('theta','Upper angle','°'),m('drift','Energy drift','%')],
    equations:['M(θ) θ̈ + C(θ, θ̇) + ∇V(θ) = τ','T = ½(m₁+m₂)l₁²ω₁² + ½m₂l₂²ω₂² + m₂l₁l₂ω₁ω₂ cos(θ₁−θ₂)','V = −(m₁+m₂)gl₁ cos θ₁ − m₂gl₂ cos θ₂'],
    assumptions:['Point masses, massless rigid rods, planar motion, uniform gravity.','Fourth-order Runge–Kutta with internal steps ≤ 1/480 s. Damping acts at the pivot and relative elbow joint.','Energy drift is relative to initial mechanical energy; with damping it represents physical energy loss as well as numerical error.'],
    challenge:'Run without damping, then change one initial angle by 1°. Compare trajectories and energy conservation.',source:source('MIT · Underactuated Robotics','https://underactuated.mit.edu/acrobot.html')},
  {id:'orbit',title:'Celestial mechanics',category:'Mechanics',description:'Launch a satellite into a gravitational field. Discover why a small velocity change can reshape an entire orbit.',tag:'Central-force systems',color:'#9ab4f7',
    parameters:[p('radius','Initial orbital radius',1,5,.1,3,'DU'),p('speedFactor','Circular-speed ratio',.4,1.6,.01,.85,'×'),p('inclination','Orbital inclination',0,80,1,25,'°')],
    metrics:[m('radius','Orbital radius','DU'),m('speed','Speed','DU/TU'),m('energy','Specific energy','DU²/TU²'),m('momentum','Angular momentum','DU²/TU')],
    equations:['r̈ = −μr / |r|³,  μ = 1 DU³/TU²','ε = ½|v|² − μ/r','v_circular = √(μ/r),  v_escape = √(2μ/r)'],
    assumptions:['Restricted two-body model with a fixed point-mass primary; no atmosphere, perturbations, relativity, or collisions.','Distance units (DU) and time units (TU) are nondimensional; values are not Earth kilometers or seconds.','Velocity Verlet, steps ≤ 1/240 TU. The drawn central sphere is a schematic size.'],challenge:'Find the circular orbit, then locate the escape threshold. Verify that specific energy changes sign at escape.',source:source('OpenStax · Satellite Orbits','https://openstax.org/books/university-physics-volume-1/pages/13-4-satellite-orbits-and-energy')},
  {id:'flow',title:'Invisible currents',category:'Engineering',description:'Make a flow field visible. Follow streamlines around a cylinder and connect velocity to surface pressure.',tag:'Fluid mechanics',color:'#7be0d1',
    parameters:[p('speed','Freestream velocity',.5,8,.1,2.5,'m/s'),p('radius','Cylinder radius',.3,1.4,.05,.8,'m'),p('density','Fluid density',1,1200,.025,1.225,'kg/m³')],
    metrics:[m('dynamicPressure','Dynamic pressure','Pa'),m('maxSpeed','Surface max speed','m/s'),m('minCp','Minimum pressure coefficient',''),m('drag','Ideal drag per span','N/m')],
    equations:['uₓ = U[1 − a²(x²−y²)/(x²+y²)²]','uᵧ = −2Ua²xy/(x²+y²)²','Cₚ = 1 − 4 sin² θ,  q = ½ρU²'],
    assumptions:['Analytic 2D incompressible, inviscid, irrotational flow with zero circulation.','No boundary layer, separation, turbulence, wake, or viscous drag. Zero drag is the ideal-flow paradox, not a real-cylinder prediction.','Streamlines and tracer particles visualize the analytic velocity field; this is not a Navier–Stokes CFD solver.'],challenge:'Locate stagnation points and the lowest-pressure regions. Explain why this ideal model predicts zero drag.',source:source('UT Austin · Flow Past a Cylindrical Obstacle','https://farside.ph.utexas.edu/teaching/336L/Fluidhtml/node74.html')},
  {id:'beam',title:'Structures under stress',category:'Engineering',description:'Load a cantilever and watch its elastic curve. Investigate how geometry changes stiffness more than material choice.',tag:'Solid mechanics',color:'#eab281',
    parameters:[p('length','Beam length',.5,3,.05,2,'m'),p('load','Tip load',0,2000,10,600,'N'),p('modulus',"Young’s modulus",50,250,5,200,'GPa'),p('width','Cross-section width',.04,.2,.005,.08,'m'),p('depth','Cross-section depth',.05,.2,.005,.08,'m')],
    metrics:[m('deflection','Tip deflection','mm'),m('stress','Root bending stress','MPa'),m('stiffness','Tip stiffness','kN/m'),m('strainEnergy','Elastic energy','J')],
    equations:['I = bh³/12','v(x) = −Px²(3L−x)/(6EI),  δ_tip = PL³/(3EI)','σ_max = PL(h/2)/I,  U = ½Pδ_tip'],
    assumptions:['Euler–Bernoulli, linearly elastic slender rectangular beam, fixed left end and static tip load.','Shear deformation, plasticity, buckling, self-weight, and material failure are not modeled.','Visual deflection is amplified; the displayed measurement is the physical result. Large deflections invalidate this model.'],challenge:'Double the depth and predict the stiffness change before moving the slider. Test the cubic relationship.',source:source('MIT OpenCourseWare · Solid Mechanics','https://ocw.mit.edu/courses/1-050-solid-mechanics-fall-2004/fd4eff39aec922b8c07660006f40686e_pset04_11.pdf')},
  {id:'waves',title:'Interference patterns',category:'Waves',description:'Coherent light meets two narrow slits. Explore the fringes, missing orders, and diffraction envelope that emerge.',tag:'Physical optics',color:'#b7a0ef',
    parameters:[p('wavelength','Light wavelength',380,750,5,550,'nm'),p('separation','Slit separation',.2,1.2,.01,.4,'mm'),p('width','Slit width',.01,.15,.005,.06,'mm'),p('distance','Screen distance',.5,4,.1,2,'m')],
    metrics:[m('fringeSpacing','Fringe spacing','mm'),m('envelopeWidth','Central envelope width','mm'),m('frequency','Optical frequency','THz'),m('peak','Normalized peak','')],
    equations:['I(θ)/I₀ = [sin β/β]² cos² α','β = πa sin θ/λ,  α = πd sin θ/λ','Δx ≈ λL/d'],
    assumptions:['Monochromatic coherent illumination and identical finite-width slits; far-field Fraunhofer approximation.','The screen profile is quantitative. Propagation rings and optical phase are schematic and slowed for visibility.','No single-photon sampling, near-field propagation, or polarization calculation.'],challenge:'Set slit separation to a multiple of slit width. Find an interference maximum erased by a diffraction minimum.',source:source('OpenStax · Double-Slit Diffraction','https://openstax.org/books/university-physics-volume-3/pages/4-3-double-slit-diffraction')},
  {id:'quantum',title:'Through the barrier',category:'Quantum',description:'An electron encounters a classically forbidden region. Investigate tunneling and above-barrier resonances.',tag:'Quantum scattering',color:'#ef92b5',
    parameters:[p('energy','Electron energy',.2,12,.1,3,'eV'),p('height','Barrier height',.2,15,.1,5,'eV'),p('width','Barrier width',.1,1.5,.01,.3,'nm')],
    metrics:[m('transmission','Transmission','%'),m('reflection','Reflection','%'),m('wavelength','Incident wavelength','nm'),m('decayLength','Evanescent decay length','nm')],
    equations:['−(ℏ²/2mₑ)ψ″ + V(x)ψ = Eψ','T = [1 + V₀² sinh²(κa)/(4E(V₀−E))]⁻¹  for E < V₀','κ = √[2mₑ(V₀−E)]/ℏ,  R + T = 1'],
    assumptions:['Exact stationary 1D rectangular-barrier scattering for a nonrelativistic electron. Wave amplitude normalized to unit incident amplitude.','The animation changes global phase at an illustrative rate; density is stationary. It is not a time-dependent wave-packet solver.','Above-barrier resonances are included. Evanescent decay length is shown as 0 when E ≥ V₀ (not applicable).'],challenge:'Compare doubling barrier width with doubling barrier height. Then raise energy above the barrier to find a transmission resonance.',source:source('OpenStax · Quantum Tunneling','https://openstax.org/books/university-physics-volume-3/pages/7-6-the-quantum-tunneling-of-particles-through-potential-barriers')},
  {id:'gas',title:'Order from motion',category:'Thermodynamics',description:'A cloud of moving particles becomes pressure and temperature. Explore the microscopic origin of the ideal-gas law.',tag:'Kinetic theory',color:'#edc46d',
    parameters:[p('temperature','Temperature',80,800,10,300,'K'),p('volume','Container volume',.2,3,.1,1,'L'),p('moles','Amount of gas',.005,.1,.005,.04,'mol')],
    metrics:[m('pressure','Gas pressure','kPa'),m('rmsSpeed','RMS molecular speed','m/s'),m('energy','Internal energy','J'),m('density','Mass density','kg/m³')],
    equations:['PV = nRT','v_rms = √(3RT/M),  M_Ar = 0.039948 kg/mol','U = 3nRT/2'],
    assumptions:['100 deterministic tracer particles represent a monatomic ideal argon ensemble. Maxwell-like samples are rescaled to the exact RMS temperature.','Specular elastic walls, point particles, no interparticle collisions or forces. Pressure is computed from kinetic theory, not noisy wall-hit counts.','Physical time advances at 0.0001× playback time. Slider changes prepare a new equilibrium state rather than a thermodynamic process.'],challenge:'Keep temperature fixed and halve the volume. Then hold volume fixed and double temperature. Compare pressure ratios.',source:source('OpenStax · Pressure, Temperature, and RMS Speed','https://openstax.org/books/university-physics-volume-2/pages/2-2-pressure-temperature-and-rms-speed')},
  {id:'drone',title:'Flight through terrain',category:'Engineering',description:'Balance thrust, gravity, wind, and drag in a mountainous landscape. Learn why tilting a rotorcraft trades altitude for speed.',tag:'Flight dynamics',color:'#91c7bc',
    parameters:[p('mass','Vehicle mass',.5,4,.1,1.5,'kg'),p('throttle','Collective thrust',0,1,.01,.53,'fraction'),p('tilt','Pitch command',-30,30,1,0,'°'),p('wind','Horizontal wind',-8,8,.5,1,'m/s'),p('drag','Quadratic drag coefficient',0,.3,.01,.08,'kg/m')],
    metrics:[m('altitude','Altitude above terrain','m'),m('speed','Ground speed','m/s'),m('thrust','Rotor thrust','N'),m('verticalSpeed','Vertical speed','m/s')],
    equations:['m a = T(sin θ, cos θ, 0) − mgŷ − c|v−w|(v−w)','T = 2mg · throttle','Hover: T cos θ = mg'],
    assumptions:['Reduced point-mass translational model with commanded tilt, not a full six-degree-of-freedom quadrotor or autopilot.','Constant air density and steady horizontal wind; no rotor interaction, battery depletion, turbulence, or sensor model.','Inelastic terrain contact stops velocity. Semi-implicit Euler at ≤ 1/240 s.'],challenge:'Find hover in still air, then tilt 20°. Calculate the thrust needed to keep altitude and test your prediction.',source:source('MIT · Quadrotor Dynamics','https://underactuated.mit.edu/acrobot.html')},
  {id:'cyclotron',title:'Fields in motion',category:'Electromagnetism',description:'Steer a proton with invisible forces. Separate the effects of magnetic curvature and electric-field acceleration.',tag:'Charged-particle dynamics',color:'#85c9ef',
    parameters:[p('field','Magnetic field',.2,3,.05,1,'mT'),p('speed','Initial proton speed',30,400,5,120,'km/s'),p('electric','Electric field',0,150,5,0,'V/m')],
    metrics:[m('speed','Proton speed','km/s'),m('radius','Instantaneous gyroradius','m'),m('energy','Kinetic energy','eV'),m('frequency','Cyclotron frequency','kHz')],
    equations:['m v̇ = q(E + v × B)','r_L = mv⊥/(qB),  f_c = qB/(2πm)','dK/dt = qE · v'],
    assumptions:['Single nonrelativistic proton; uniform B along +z and optional E along +x. No collisions, radiation, or self-fields.','Boris rotation preserves speed in a pure magnetic field. Adaptive substeps keep rotation angle ≤ 0.02 rad.','Physical time advances at 0.000001× playback time. Radius is instantaneous and is not a fixed orbit radius when E ≠ 0.'],challenge:'Double the field while holding initial speed fixed. Check radius and frequency, then add an electric field and inspect energy.',source:source('OpenStax · Charged-Particle Motion','https://openstax.org/books/university-physics-volume-2/pages/11-3-motion-of-a-charged-particle-in-a-magnetic-field')}
];

function rk4(y,h,f){
  const a=f(y),b=f(y.map((v,i)=>v+h*a[i]/2)),c=f(y.map((v,i)=>v+h*b[i]/2)),d=f(y.map((v,i)=>v+h*c[i]));
  return y.map((v,i)=>v+h*(a[i]+2*b[i]+2*c[i]+d[i])/6);
}
function trail(s,p){s.trail.push({...p}); if(s.trail.length>500)s.trail.shift();}
function seeded(seed=7461){return()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return(seed+.5)/4294967296;};}
function pendulumEnergy(s,p){const [a,b]=s.angles,[u,v]=s.omega;return .5*(p.mass1+p.mass2)*p.length1**2*u*u+.5*p.mass2*p.length2**2*v*v+p.mass2*p.length1*p.length2*u*v*Math.cos(a-b)-(p.mass1+p.mass2)*G*p.length1*Math.cos(a)-p.mass2*G*p.length2*Math.cos(b);}
function updatePendulum(s,p){const [a,b]=s.angles;s.points=[point(0,2.5),point(p.length1*Math.sin(a),2.5-p.length1*Math.cos(a))];s.points.push(point(s.points[1].x+p.length2*Math.sin(b),s.points[1].y-p.length2*Math.cos(b)));}
export function terrainHeight(x,z){return -1.5 + 5*Math.exp(-((x-15)**2+(z+12)**2)/65)+7*Math.exp(-((x+18)**2+(z-14)**2)/85)+3*Math.exp(-((x-25)**2+(z-20)**2)/90);}
export function flowVelocity(x,y,U,a){const r2=x*x+y*y;if(r2<a*a*.999)return point();return point(U*(1-a*a*(x*x-y*y)/(r2*r2)), -2*U*a*a*x*y/(r2*r2));}
function buildFlow(p){
  const s={particles:[],radius:p.radius,speed:p.speed,streamlines:[],surface:[]},random=seeded();
  for(let i=0;i<130;i++){let x=random()*12-6,y=(random()*2-1)*3;if(x*x+y*y<p.radius*p.radius){x=-5.8;}s.particles.push(point(x,y));}
  // Trace the field geometrically, independent of freestream magnitude.
  for(let row=-12;row<=12;row++){let x=-6,y=row*.24+(row===0?.025:0);const line=[];for(let i=0;i<650&&x<6;i++){line.push(point(x,y));const v=flowVelocity(x,y,1,p.radius),speed=Math.hypot(v.x,v.y);if(speed<1e-6)break;const h=.025/speed;const y0=[x,y],f=q=>{const w=flowVelocity(q[0],q[1],1,p.radius);return[w.x,w.y];};[x,y]=rk4(y0,h,f);}s.streamlines.push(line);}
  for(let i=0;i<=100;i++){const angle=i/100*2*Math.PI;s.surface.push({...point(p.radius*Math.cos(angle),p.radius*Math.sin(angle)),cp:1-4*Math.sin(angle)**2});}return s;
}
function buildBeam(p){const I=p.width*p.depth**3/12,E=p.modulus*1e9,tip=p.load*p.length**3/(3*E*I),points=[];for(let i=0;i<=80;i++){const x=p.length*i/80;points.push(point(x,-p.load*x*x*(3*p.length-x)/(6*E*I)));}return{points,deflections:points,tipDeflection:tip,stress:p.load*p.length*p.depth/(2*I),displayScale:tip>0?Math.max(1,Math.min(120,.35/tip)):1,I,warning:tip/p.length>.05?'Tip deflection exceeds 5% of span. Small-deflection beam theory is becoming unreliable.':p.length/p.depth<10?'Span/depth is below 10. Shear deformation may be significant.':''};}
function buildWaves(p){const wavelength=p.wavelength*1e-9,separation=p.separation*.001,width=p.width*.001,distance=p.distance,profile=[];for(let i=0;i<=500;i++){const x=(i/500-.5)*.06,sinTheta=x/Math.hypot(x,distance),b=Math.PI*width*sinTheta/wavelength,a=Math.PI*separation*sinTheta/wavelength,sinc=Math.abs(b)<1e-10?1:Math.sin(b)/b;profile.push({x,intensity:sinc*sinc*Math.cos(a)**2});}return{wavelength,slitSeparation:separation,screenDistance:distance,profile,phase:0,sources:[point(-.8,-.35),point(-.8,.35)]};}
const complex=(re,im=0)=>({re,im});
const cmul=(a,b)=>complex(a.re*b.re-a.im*b.im,a.re*b.im+a.im*b.re);
const cadd=(a,b)=>complex(a.re+b.re,a.im+b.im);
const cdiv=(a,b)=>{const den=b.re*b.re+b.im*b.im;return complex((a.re*b.re+a.im*b.im)/den,(a.im*b.re-a.re*b.im)/den);};
const cis=x=>complex(Math.cos(x),Math.sin(x));
const amp=a=>a.re*a.re+a.im*a.im;
function buildQuantum(p){
  const k=5.123167224*Math.sqrt(p.energy),q2=5.123167224**2*(p.energy-p.height),a=p.width;
  const q=Math.sqrt(Math.abs(q2));let cos,sinOverQ;
  if(Math.abs(q2)<1e-10){cos=1;sinOverQ=a;}else if(q2>0){cos=Math.cos(q*a);sinOverQ=Math.sin(q*a)/q;}else{cos=Math.cosh(q*a);sinOverQ=Math.sinh(q*a)/q;}
  const den=complex(cos,-(k*k+q2)/(2*k)*sinOverQ),ta=cdiv(complex(1),den),reflectionAmp=cdiv(complex(0,-(k*k-q2)/(2*k)*sinOverQ),den);
  const transmission=amp(ta),reflection=amp(reflectionAmp),profile=[];
  for(let i=0;i<=400;i++){const x=-1.2+i/400*(a+2.4);let psi;if(x<0){psi=cadd(cis(k*x),cmul(reflectionAmp,cis(-k*x)));}else if(x>a){psi=cmul(ta,cis(k*(x-a)));}else{const dx=x-a;let c,sq;if(Math.abs(q2)<1e-10){c=1;sq=dx;}else if(q2>0){c=Math.cos(q*dx);sq=Math.sin(q*dx)/q;}else{c=Math.cosh(q*dx);sq=Math.sinh(q*dx)/q;}psi=cmul(ta,complex(c,k*sq));}profile.push({x,re:psi.re,im:psi.im,density:amp(psi),potential:x>=0&&x<=a?p.height:0});}
  return{transmission,reflection,barrierStart:0,barrierEnd:a,profile,energy:p.energy,height:p.height,phase:0,k};
}
function buildGas(p){const edge=Math.cbrt(p.volume*.001),random=seeded(),particles=[];const gaussian=()=>Math.sqrt(-2*Math.log(random()))*Math.cos(2*Math.PI*random());let vsum=0;for(let i=0;i<100;i++){const q={x:(random()-.5)*edge,y:(random()-.5)*edge,z:(random()-.5)*edge,vx:gaussian(),vy:gaussian(),vz:gaussian()};vsum+=q.vx*q.vx+q.vy*q.vy+q.vz*q.vz;particles.push(q);}const scale=Math.sqrt(3*R*p.temperature/.039948/(vsum/particles.length));for(const q of particles){q.vx*=scale;q.vy*=scale;q.vz*=scale;}return{particles,edge,temperature:p.temperature,pressure:p.moles*R*p.temperature/(p.volume*.001)};}
function reflectAxis(x,v,h,edge){const length=edge,raw=x+edge/2+v*h,period=2*length,u=((raw%period)+period)%period;return u<=length?[u-edge/2,v]:[period-u-edge/2,-v];}

export function createSimulation(id,overrides={}){
  const meta=experiments.find(e=>e.id===id);if(!meta)throw new Error(`Unknown experiment: ${id}`);
  const params=Object.fromEntries(meta.parameters.map(q=>[q.key,q.value]));
  for(const q of meta.parameters){if(Number.isFinite(overrides[q.key]))params[q.key]=Math.max(q.min,Math.min(q.max,overrides[q.key]));}
  const sim={id,params,state:{},time:0,
    reset(){this.time=0;const p=this.params;switch(id){
      case'pendulum':this.state={angles:[p.angle1*rad,p.angle2*rad],omega:[0,0],points:[],trail:[]};updatePendulum(this.state,p);this.state.initialEnergy=pendulumEnergy(this.state,p);break;
      case'orbit':this.state={position:point(p.radius),velocity:point(0,p.speedFactor/Math.sqrt(p.radius)*Math.sin(p.inclination*rad),p.speedFactor/Math.sqrt(p.radius)*Math.cos(p.inclination*rad)),trail:[],centralRadius:.3};break;
      case'flow':this.state=buildFlow(p);break;
      case'beam':this.state=buildBeam(p);break;
      case'waves':this.state=buildWaves(p);break;
      case'quantum':this.state=buildQuantum(p);break;
      case'gas':this.state=buildGas(p);break;
      case'drone':this.state={position:point(0,3,0),velocity:point(),acceleration:point(),trail:[],pitch:p.tilt*rad,roll:0,thrust:2*p.mass*G*p.throttle,grounded:false};break;
      case'cyclotron':this.state={position:point(),velocity:point(p.speed*1000),trail:[],radius:MP*p.speed*1000/(QE*p.field*.001),magneticField:p.field*.001};break;
    }return this;},
    setParameter(key,value){const q=meta.parameters.find(x=>x.key===key);if(!q||!Number.isFinite(Number(value)))return false;params[key]=Math.max(q.min,Math.min(q.max,Number(value)));this.reset();return true;},
    step(dt){if(!Number.isFinite(dt)||dt<=0)return;dt=Math.min(dt,.25);const p=this.params,s=this.state;const factor=id==='gas'?1e-4:id==='cyclotron'?1e-6:1;const elapsed=dt*factor;
      if(id==='pendulum'){
        const count=Math.ceil(elapsed*480),h=elapsed/count;
        const f=y=>{const[a,b,u,v]=y,delta=a-b,M11=(p.mass1+p.mass2)*p.length1*p.length1,M22=p.mass2*p.length2*p.length2,M12=p.mass2*p.length1*p.length2*Math.cos(delta),cross=p.mass2*p.length1*p.length2*Math.sin(delta),d=p.damping;
          const F1=-(p.mass1+p.mass2)*G*p.length1*Math.sin(a)-cross*v*v-d*u-d*(u-v),F2=-p.mass2*G*p.length2*Math.sin(b)+cross*u*u-d*(v-u),det=M11*M22-M12*M12;return[u,v,(F1*M22-F2*M12)/det,(F2*M11-F1*M12)/det];};
        let y=[...s.angles,...s.omega];for(let i=0;i<count;i++)y=rk4(y,h,f);s.angles=y.slice(0,2);s.omega=y.slice(2);updatePendulum(s,p);trail(s,s.points[2]);
      }else if(id==='orbit'){
        const peri=p.speedFactor<1?p.radius*p.speedFactor**2/(2-p.speedFactor**2):p.radius,maxStep=Math.min(1/240,.01*Math.sqrt(peri**3)),count=Math.ceil(elapsed/maxStep),h=elapsed/count;for(let i=0;i<count;i++){let r=norm(s.position),d=Math.max(r,1e-8)**3;const a=point(-s.position.x/d,-s.position.y/d,-s.position.z/d);for(const k of ['x','y','z'])s.position[k]+=s.velocity[k]*h+.5*a[k]*h*h;r=norm(s.position);d=Math.max(r,1e-8)**3;for(const k of ['x','y','z'])s.velocity[k]+=.5*h*(a[k]-s.position[k]/d);}trail(s,s.position);
      }else if(id==='flow'){
        const count=Math.ceil(elapsed*p.speed*40),h=elapsed/count;for(const q of s.particles){for(let i=0;i<count;i++){const next=rk4([q.x,q.y],h,a=>{const v=flowVelocity(a[0],a[1],p.speed,p.radius);return[v.x,v.y];});q.x=next[0];q.y=next[1];if(q.x>6){q.x=-6;}const radius=Math.hypot(q.x,q.y);if(radius<p.radius*1.001){q.x*=p.radius*1.001/radius;q.y*=p.radius*1.001/radius;}}}
      }else if(id==='waves'||id==='quantum'){s.phase=(this.time+elapsed)*2.5;
      }else if(id==='gas'){for(const q of s.particles){[q.x,q.vx]=reflectAxis(q.x,q.vx,elapsed,s.edge);[q.y,q.vy]=reflectAxis(q.y,q.vy,elapsed,s.edge);[q.z,q.vz]=reflectAxis(q.z,q.vz,elapsed,s.edge);}
      }else if(id==='drone'){
        const count=Math.ceil(elapsed*240),h=elapsed/count;for(let i=0;i<count;i++){const relative=point(s.velocity.x-p.wind,s.velocity.y,s.velocity.z),speed=norm(relative);s.thrust=2*p.mass*G*p.throttle;s.pitch=p.tilt*rad;s.acceleration=point((s.thrust*Math.sin(s.pitch)-p.drag*speed*relative.x)/p.mass,(s.thrust*Math.cos(s.pitch)-p.drag*speed*relative.y)/p.mass-G,-p.drag*speed*relative.z/p.mass);for(const k of ['x','y','z']){s.velocity[k]+=s.acceleration[k]*h;s.position[k]+=s.velocity[k]*h;}const floor=terrainHeight(s.position.x,s.position.z)+.15;s.grounded=s.position.y<floor;if(s.grounded){s.position.y=floor;s.velocity=point();}}trail(s,s.position);
      }else if(id==='cyclotron'){
        const omega=QE/MP*p.field*.001,count=Math.max(1,Math.ceil(elapsed*omega/.02)),h=elapsed/count,halfE=QE/MP*p.electric*h/2,t=omega*h/2,rotation=2*t/(1+t*t);
        for(let i=0;i<count;i++){const old={...s.velocity},ux=s.velocity.x+halfE,uy=s.velocity.y,px=ux+uy*t,py=uy-ux*t;s.velocity.x=ux+py*rotation+halfE;s.velocity.y=uy-px*rotation;s.position.x+=(old.x+s.velocity.x)*h/2;s.position.y+=(old.y+s.velocity.y)*h/2;}s.radius=MP*norm(s.velocity)/(QE*p.field*.001);trail(s,s.position);
      }
      this.time+=elapsed;
    },
    getMetrics(){const p=this.params,s=this.state;switch(id){
      case'pendulum':{const energy=pendulumEnergy(s,p),[a,b]=s.angles,[u,v]=s.omega,speed=Math.hypot(p.length1*u*Math.cos(a)+p.length2*v*Math.cos(b),p.length1*u*Math.sin(a)+p.length2*v*Math.sin(b));return{energy,speed,theta:a/rad,drift:(energy-s.initialEnergy)/Math.max(Math.abs(s.initialEnergy),1)*100};}
      case'orbit':{const r=norm(s.position),v=norm(s.velocity),a=s.position,b=s.velocity;return{radius:r,speed:v,energy:.5*v*v-1/r,momentum:Math.hypot(a.y*b.z-a.z*b.y,a.z*b.x-a.x*b.z,a.x*b.y-a.y*b.x)};}
      case'flow':return{dynamicPressure:.5*p.density*p.speed*p.speed,maxSpeed:2*p.speed,minCp:-3,drag:0};
      case'beam':return{deflection:s.tipDeflection*1000,stress:s.stress/1e6,stiffness:3*p.modulus*1e9*s.I/p.length**3/1000,strainEnergy:.5*p.load*s.tipDeflection};
      case'waves':return{fringeSpacing:s.wavelength*p.distance/(p.separation*.001)*1000,envelopeWidth:2*s.wavelength*p.distance/(p.width*.001)*1000,frequency:299792458/s.wavelength/1e12,peak:1};
      case'quantum':return{transmission:s.transmission*100,reflection:s.reflection*100,wavelength:2*Math.PI/s.k,decayLength:p.energy<p.height?1/(5.123167224*Math.sqrt(p.height-p.energy)):0};
      case'gas':return{pressure:s.pressure/1000,rmsSpeed:Math.sqrt(3*R*p.temperature/.039948),energy:1.5*p.moles*R*p.temperature,density:p.moles*.039948/(p.volume*.001)};
      case'drone':return{altitude:Math.max(0,s.position.y-terrainHeight(s.position.x,s.position.z)),speed:norm(s.velocity),thrust:s.thrust,verticalSpeed:s.velocity.y};
      case'cyclotron':return{speed:norm(s.velocity)/1000,radius:s.radius,energy:.5*MP*norm(s.velocity)**2/QE,frequency:QE*p.field*.001/(2*Math.PI*MP)/1000};
    }}
  };return sim.reset();
}
