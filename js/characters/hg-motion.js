// Optional WebGPU detail. Game sockets, the seat solver, hit tests and the
// shared avatar keep the original 53 bones. Only this draw has extra joints.
import { BufferGeometry, BufferAttribute } from 'three';

const templates = new WeakMap();
const HEAD = 5, HAIR = 53, FACE = HAIR + 24, HEM = FACE + 120;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
function fade(a, b, x) {
  const u = clamp((x-a)/(b-a), 0, 1);
  return u*u*(3-2*u);
}

export function motionTemplate(base, data) {
  const view = new DataView(data), count = view.getUint16(4, true);
  const dress = !!view.getUint16(6, true), flex = view.getFloat32(8, true);
  const p = base.attributes.position;
  const start = 48 + 120*6*3*2;
  if (view.getUint32(0) !== 0x48474d31 || count !== p.count || data.byteLength !== start+8*count ||
      !(flex >= 0 && flex <= 1)) throw Error('Incompatible HG motion');
  let at = 12;
  for (const i of [0, count >> 1, count-1]) for (let j=0; j<3; j++, at+=4) {
    if (p.getComponent(i,j) !== view.getFloat32(at,true)) throw Error('Changed HG vertex order');
  }
  const n = dress ? HEM+18 : HEM;
  const indices = new Uint8Array(data,start,count*4);
  const weights = new Uint8Array(data,start+4*count,count*4);
  for (let i=0; i<indices.length; i+=4) {
    if (Math.max(indices[i],indices[i+1],indices[i+2],indices[i+3]) >= n ||
        weights[i]+weights[i+1]+weights[i+2]+weights[i+3] !== 255) throw Error('Invalid HG weights');
  }
  const geometry = new BufferGeometry();
  for (const [k,v] of Object.entries(base.attributes)) geometry.setAttribute(k,v);
  geometry.setIndex(base.index);
  geometry.setAttribute('skinIndex',new BufferAttribute(indices,4));
  geometry.setAttribute('skinWeight',new BufferAttribute(weights,4,true));
  return { geometry, n, flex, dress, expressions:new Int16Array(data,48,120*18) };
}

function request(base,id) {
  const pending = { value:null };
  templates.set(base,pending);
  const abort = new AbortController();
  const release = () => {
    abort.abort();
    pending.value?.geometry.dispose();
    templates.delete(base);
    base.removeEventListener('dispose',release);
  };
  base.addEventListener('dispose', release);
  fetch('assets/people/hg-motion/'+id+'.bin',{signal:abort.signal})
    .then(r=>{
      if (!r.ok) throw Error('HTTP '+r.status);
      return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer();
    })
    .then(buffer=>{
      if (!abort.signal.aborted) pending.value = motionTemplate(base,buffer);
    })
    .catch(e=>{
      if (!abort.signal.aborted) console.warn('[people] '+id+' using regular pose',e.message);
    });
  return pending;
}

function controls(tpl) {
  return { geometry:tpl.geometry, bones:new Float32Array(tpl.n*16),
    mood:new Float32Array(6), at:-1, speed:0, yaw:0, turn:0, accel:0, amount:0,
    x:0, z:0, vx:0, vz:0, cloth:0, clothV:0 };
}

function express(out,tpl,st,t,w) {
  const b=out.bones, d=tpl.expressions, f=out.mood;
  const effort=fade(2.4,5.6,st.v), cycle=(t+st.seed*.017)%12;
  const talk=clamp(st.mouth || 0,0,1);
  const smile=fade(.3,1.3,cycle)*(1-fade(2.3,3.8,cycle));
  const glance=fade(6,6.45,cycle)*(1-fade(6.7,7.3,cycle));
  f[0]=(.03+smile*.44)*(1-effort);
  f[1]=.42*glance+.23*talk;
  f[2]=.34*glance+.20*talk+.11*smile;
  f[3]=.1+.36*effort;
  f[4]=.15*talk;
  f[5]=.22*effort;
  for (let k=0;k<6;k++) f[k]*=w*.00001;
  const head=HEAD*16;
  for (let i=FACE*16,r=0;i<HEM*16;i+=16) {
    let x=0,y=0,z=0;
    for (let k=0;k<6;k++,r+=3) {
      x+=d[r]*f[k]; y+=d[r+1]*f[k]; z+=d[r+2]*f[k];
    }
    b.copyWithin(i,head,head+16);
    for (let j=0;j<3;j++) b[i+12+j]+=x*b[i+j]+y*b[i+4+j]+z*b[i+8+j];
  }
}

// Each guide follows the animated head or its own thigh. A damped spring
// trails a change in direction or pace, with capped substeps after a stall.
export function moveDetail(out,tpl,source,st,yaw,t,wind,distance) {
  const b=out.bones;
  b.set(source);
  let dt=t-out.at;
  if (out.at<0 || dt>.18 || dt<0) {
    dt=0;
    out.turn=out.accel=out.vx=out.vz=out.x=out.z=out.cloth=out.clothV=out.amount=0;
  }
  if (dt>0) {
    const change=Math.atan2(Math.sin(yaw-out.yaw),Math.cos(yaw-out.yaw));
    const k=1-Math.exp(-11*dt);
    out.turn+=k*(clamp(change/dt,-6,6)-out.turn);
    out.accel+=k*(clamp((st.v-out.speed)/dt,-12,12)-out.accel);
  }
  out.at=t; out.speed=st.v; out.yaw=yaw;
  out.amount=Math.min(1,out.amount+dt*6);
  const w=out.amount*(1-fade(5.2,8.5,distance));
  const gust=(.35+wind*2.7)*(.68+.32*Math.sin(2.7*t)+.18*Math.sin(t*5.2));
  const ax=gust*Math.cos(yaw+.37)-out.turn*.86;
  const az=gust*Math.sin(yaw+.37)+out.accel*.36+st.v*.31;
  const stride=st.kind==='move' ? Math.sin(st.phase*Math.PI*2)*Math.min(1,st.v*.8) : 0;
  const spring=256-139*tpl.flex;
  const steps=Math.max(1,Math.ceil(dt*100)), h=dt/steps;
  for (let i=0;i<steps;i++) {
    out.vx=(out.vx+h*(ax-spring*out.x))/(1+10*h);
    out.vz=(out.vz+h*(az-spring*out.z))/(1+10*h);
    out.x=clamp(out.x+h*out.vx,-.045,.045);
    out.z=clamp(out.z+h*out.vz,-.045,.045);
    if (tpl.dress) {
      out.clothV=(out.clothV+h*(ax+stride*1.25-106*out.cloth))/(1+10*h);
      out.cloth=clamp(out.cloth+h*out.clothV,-.04,.04);
    }
  }
  for (let j=0;j<24;j++) {
    const at=(HAIR+j)*16;
    b.copyWithin(at,HEAD*16,(HEAD+1)*16);
    const flex=tpl.flex*w*(j%3+1)/3*(1+.11*Math.cos((j/3|0)*Math.PI/4));
    b[at+12]+=out.x*flex;
    b[at+14]+=out.z*flex;
  }
  express(out,tpl,st,t,w);
  if (tpl.dress) for (let j=0;j<18;j++) {
    const at=(HEM+j)*16, src=(j%3===0 ? 0 : j%3===1 ? 11 : 34)*16;
    b.copyWithin(at,src,src+16);
    const f=w*((j/3|0)+1)/6;
    b[at+12]+=out.cloth*f*f;
    b[at+14]+=out.z*.42*f*f;
  }
  return out;
}

export function hgDetail(mesh,av,st,distance2,wind) {
  const base=mesh.geometry;
  if (distance2>=8.5**2 || base!==av.nearGeometry || base.userData.hgLevel!==0 ||
      av.rig.n!==HAIR || av.rig.slotBone[0]!==0 || mesh.skeleton.boneMatrices.length!==HAIR*16) return null;
  const tpl=(templates.get(base) ?? request(base,av.id)).value;
  if (!tpl) return null;
  const out=mesh.hgMotion?.geometry===tpl.geometry ? mesh.hgMotion : controls(tpl);
  const m=mesh.matrixWorld.elements, yaw=Math.atan2(m[8],m[10]);
  return moveDetail(out,tpl,mesh.skeleton.boneMatrices,st,yaw,performance.now()*.001,wind,Math.sqrt(distance2));
}
