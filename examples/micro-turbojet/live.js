const D = __DATA__;
const root = document.querySelector(".iso-figure");
const stage = root.querySelector(".mt-stage");
const svg = stage.querySelector(".mt-front");
const canvas = stage.querySelector(".mt-gl");
const readout = root.querySelector("[data-readout]");
const needle = svg.querySelector('[data-part="needle"]');
const knob = svg.querySelector('[data-part="knob"]');
const wheel = svg.querySelector("#mt-wheel");
const turbine = svg.querySelector("#mt-turbine");
const gas = [...svg.querySelectorAll("[data-gas]")];
const still = matchMedia("(prefers-reduced-motion: reduce)");
const LIGHT = root.closest("[data-theme]")?.getAttribute("data-theme") !== "dark" ? 1 : 0;
const clamp = (value, low, high) => Math.min(high, Math.max(low, value));
const fmt = (value) => Math.round(value).toLocaleString("es-ES");
const dec = (value, digits = 1) => value.toFixed(digits).replace(".", ",");
const SLOW = 2000;
const SPOOL = 1.15;

const FRAGMENT = `
uniform float uJet;
uniform float uHeat;
uniform float uSpeed;
uniform float uFlow;
uniform float uLight;
uniform vec3 uO;
uniform vec3 uA;
uniform vec3 uU;
uniform vec3 uV;
uniform vec4 uLiner;
uniform vec2 uExit;
vec4 over(vec4 top,vec4 under){return top+under*(1.-top.a);}
vec3 flameHue(float e){
  vec3 deep=vec3(.62,.10,.02),orange=vec3(1.,.42,.06),gold=vec3(1.,.74,.26),pale=vec3(1.,.93,.76);
  vec3 c=mix(deep,orange,smoothstep(.05,.35,e));
  c=mix(c,gold,smoothstep(.35,.7,e));
  return mix(c,pale,smoothstep(.72,1.,e));
}
vec4 glowInk(float e,float cap){
  float a=cap*(1.-exp(-2.2*e/cap));
  vec3 seen=mix(vec3(1.),flameHue(clamp(e*.9,0.,1.)),.85);
  vec3 absorbed=1.-seen;
  float k=max(max(absorbed.r,max(absorbed.g,absorbed.b)),.0001);
  return vec4((vec3(k)-absorbed)/k*a,a);
}
vec4 hazeInk(float e){
  float a=.32*(1.-exp(-2.*e));
  vec3 tint=vec3(.86,.74,.62);
  return vec4(tint*a,a);
}
void main(){
  vec2 vb=viewOf(gl_FragCoord.xy);
  vec3 dir=towardViewer();
  vec3 p0=rayOf(vb);
  float px=pixelOf();
  float dither=hash12(gl_FragCoord.xy);
  // Combustor: gas between the liners, behind the cut plane only.
  vec3 q0=p0-uO;
  float u=dot(q0,uU);
  float v0=dot(q0,uV);
  float s0=dot(q0,uA);
  float dv=dot(dir,uV);
  float ds=dot(dir,uA);
  float flame=0.;
  float au=abs(u);
  if(uHeat>.001&&au>uLiner.z-1.&&au<uLiner.w+1.){
    float vmax=sqrt(max(0.,uLiner.w*uLiner.w-u*u));
    float tPlane=-v0/dv;
    float sPlane=s0+tPlane*ds;
    float edge=smoothstep(uLiner.z,uLiner.z+1.5,au)*(1.-smoothstep(uLiner.w-1.5,uLiner.w,au));
    for(int i=0;i<12;i++){
      float f=(float(i)+dither)/12.;
      float v=f*vmax;
      float s=sPlane-v*ds/dv;
      float r=sqrt(u*u+v*v);
      float zone=smoothstep(uLiner.x,uLiner.x+14.,s)*(1.-smoothstep(uLiner.x+40.,uLiner.y-6.,s));
      float core=exp(-pow((r-40.)/7.,2.));
      float n=fbm3(vec3(s*.06-uFlow*1.1,r*.11,v*.05+uTime*.8));
      float lick=pow(n,2.2)*2.6;
      flame+=zone*core*lick*(vmax/12.)/22.;
    }
    flame*=edge;
  }
  // Exhaust jet: a widening column downstream of the exit plane.
  vec3 E=uO+uA*uExit.x;
  vec3 w0=p0-E;
  float b=dot(dir,uA);
  float denom=1.-b*b;
  float tc=(dot(w0,uA)*b-dot(w0,dir))/denom;
  float jet=0.;
  if(uJet>.001){
    float reach=40.+70.*uSpeed;
    float span=(uExit.y*2.2)/sqrt(denom);
    for(int i=0;i<16;i++){
      float t=tc+span*((float(i)+dither)/16.*2.-1.);
      vec3 p=p0+dir*t-E;
      float x=dot(p,uA);
      float r=length(p-uA*x);
      float R=uExit.y*.92+x*.1;
      float born=smoothstep(0.,3.,x);
      float fade=exp(-x/reach)*(1.-smoothstep(reach*1.4,reach*2.,x));
      float body=exp(-pow(r/R,2.)*2.2);
      float churn=.6+.8*fbm3(vec3(x*.025-uFlow*1.6,r*.05,dot(p,uU)*.03+uTime*.3));
      jet+=born*fade*body*churn*(span*2./16.)/(uExit.y*2.);
    }
  }
  vec4 dark=vec4(0.);
  vec3 fc=tonemap(flameHue(clamp(flame*.8*uHeat,0.,1.))*flame*uHeat,1.1);
  vec3 jc=tonemap(vec3(1.,.36,.08)*jet*.4*uJet,1.);
  vec3 sum=fc+jc*(1.-max(fc.r,max(fc.g,fc.b)));
  float da=max(sum.r,max(sum.g,sum.b));
  dark=vec4(sum,da);
  vec4 light=over(glowInk(flame*uHeat*1.25,.9),hazeInk(jet*uJet*.9));
  vec4 col=mix(dark,light,uLight);
  col.rgb=min(col.rgb,vec3(col.a));
  float g=(dither-.5)/255.*smoothstep(0.,1.5/255.,col.a);
  gl_FragColor=max(col+vec4(g),0.);
}`;

const layer = glLayer({
  canvas,
  fragment: FRAGMENT,
  view: [D.W, D.H],
  camera: D.camera,
  uniforms: ["uJet", "uHeat", "uSpeed", "uFlow"],
  fixed: { uLight: LIGHT, uO: D.axis.o, uA: D.axis.a, uU: D.axis.u, uV: D.axis.v, uLiner: [D.liner.s0, D.liner.s1, D.liner.rIn, D.liner.rOut], uExit: [D.sExit, D.exitR] },
});
if (layer) stage.setAttribute("data-gl", "");

const MIN_SHARE = N_IDLE / N_MAX;
let throttle = 0;
let lever = 0;
let rpm = N_IDLE;
let angle = 0;
let flowPhase = 0;
let dash = 0;
let clock = 0;
let tourClock = 0;
let touring = !still.matches;
let idleTimer = 0;
let visible = false;
let frame = 0;
let last = 0;
const jet = { x: 0, v: 0 };
const heat = { x: 0, v: 0 };
let shownWheel = -1;
let shownTurbine = -1;
let shownText = "";

const TOUR = [
  [0, 3.2],
  [1, 5.5],
  [0.45, 4],
  [1, 4.5],
];
const TOUR_LENGTH = TOUR.reduce((sum, [, hold]) => sum + hold, 0);
function tourAt(time) {
  let t = time % TOUR_LENGTH;
  for (const [value, hold] of TOUR) {
    if (t < hold) return value;
    t -= hold;
  }
  return 0;
}

function draw(engine, dt) {
  const share = clamp(engine.thrust / D.dial.full, 0, 1);
  needle.setAttribute("d", lineOnTopAt(share));
  knob.setAttribute("transform", translateAlong(D.P, [D.slot[0] + lever * (D.slot[1] - D.slot[0]), 0, 0]));
  const pitchW = (Math.PI * 2) / D.wheelBlades;
  const pitchT = (Math.PI * 2) / D.turbineBlades;
  const wi = Math.floor((((angle % pitchW) + pitchW) % pitchW) / pitchW * D.phases) % D.phases;
  const ti = Math.floor((((angle % pitchT) + pitchT) % pitchT) / pitchT * D.phases) % D.phases;
  if (wi !== shownWheel) {
    wheel.innerHTML = D.wheelFrames[wi];
    shownWheel = wi;
  }
  if (ti !== shownTurbine) {
    turbine.innerHTML = D.turbineFrames[ti];
    shownTurbine = ti;
  }
  for (const path of gas) path.style.strokeDashoffset = dash.toFixed(2);
  const text = `${fmt(engine.rpm)} rpm · ${fmt(engine.thrust)} N · EGT ${fmt(engine.egtC)} °C · ${dec(engine.litresPerMin)} L/min`;
  if (text !== shownText) {
    readout.textContent = text;
    stage.setAttribute("aria-valuenow", String(Math.round(throttle * 100)));
    stage.setAttribute("aria-valuetext", text);
    shownText = text;
  }
  if (layer) {
    const speedShare = clamp(engine.ve / 500, 0, 1);
    layer.draw({ uJet: jet.x, uHeat: heat.x, uSpeed: speedShare, uFlow: flowPhase }, still.matches ? 3 : clock);
  }
}

function lineOnTopAt(share) {
  const a = D.dial.from + D.dial.sweep * share;
  const [cx, cy] = D.dial.at;
  return lineOnTop([cx - Math.sin(a) * 2.6, cy + Math.cos(a) * 2.6], [cx + Math.sin(a) * (D.dial.r - 2), cy - Math.cos(a) * (D.dial.r - 2)], D.dial.top + 0.2, D.P);
}

function tick(now) {
  const dt = last ? Math.min((now - last) / 1000, 1 / 30) : 1 / 60;
  last = now;
  const calm = still.matches;
  clock += dt;
  if (touring) {
    tourClock += dt;
    throttle = tourAt(tourClock);
  }
  lever = calm ? throttle : lever + (throttle - lever) * (1 - Math.exp(-dt / 0.18));
  const target = rpmOfThrottle(lever);
  rpm = calm ? target : rpm + (target - rpm) * (1 - Math.exp(-dt / SPOOL));
  const engine = engineAt(rpm);
  if (!calm) {
    angle += ((rpm / 60) * Math.PI * 2 * dt) / SLOW;
    flowPhase += dt * (0.3 + 1.7 * (engine.flow / FLOW_MAX));
    dash -= dt * (8 + 34 * (engine.flow / FLOW_MAX));
  }
  settle(jet, engine.thrust / THRUST_MAX, dt, 0.35, calm);
  settle(heat, 0.25 + 0.75 * (engine.fuelFlow / (FLOW_MAX * engineAt(N_MAX).fuel)), dt, 0.3, calm);
  draw(engine, dt);
  frame = visible && !calm ? requestAnimationFrame(tick) : 0;
}

const run = () => {
  if (!frame && visible) {
    last = 0;
    frame = requestAnimationFrame(tick);
  }
};
const steer = (value) => {
  touring = false;
  throttle = clamp(value, 0, 1);
  clearTimeout(idleTimer);
  idleTimer = setTimeout(() => {
    touring = !still.matches;
    tourClock = 0;
    run();
  }, 3600);
  if (still.matches) {
    last = 0;
    tick(performance.now());
  }
  run();
};

new IntersectionObserver((entries) => {
  visible = entries[entries.length - 1].isIntersecting;
  if (visible) run();
}, { rootMargin: "120px 0px" }).observe(stage);

stage.addEventListener("pointermove", (event) => {
  const box = stage.getBoundingClientRect();
  steer(((event.clientX - box.left) / box.width - 0.15) / 0.7);
});
stage.addEventListener("keydown", (event) => {
  let next = null;
  if (event.key === "ArrowRight" || event.key === "ArrowUp") next = Math.round(throttle * 10 + 1) / 10;
  if (event.key === "ArrowLeft" || event.key === "ArrowDown") next = Math.round(throttle * 10 - 1) / 10;
  if (event.key === "Home") next = 0;
  if (event.key === "End") next = 1;
  if (next === null) return;
  event.preventDefault();
  steer(next);
});
still.addEventListener?.("change", () => {
  touring = !still.matches;
  run();
});
if (still.matches) {
  throttle = 1;
  lever = 1;
  rpm = N_MAX;
}
tick(performance.now());
