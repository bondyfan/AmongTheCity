import { jitter } from '../brook.js';
import { shoreFrogs } from './pond.js';

const tau=Math.PI*2;
const bin=(x,z)=>Math.floor(x)*1048576+Math.floor(z);
export const distance=(p,q)=>Math.hypot(p.x-q.x,p.z-q.z);

// Use the last committed plant buffers, never a partial survey. Ignore
// floating duckweed but leave the stiffer lily pads and stems intact.
function* clearance(layer,eye,radius) {
  const cells=new Map();
  function add(x,z,r) {
    const pad=r+.34;
    for(let i=Math.floor(x-pad);i<=x+pad;i++) for(let j=Math.floor(z-pad);j<=z+pad;j++) {
      const key=bin(i,j);
      if(!cells.has(key)) cells.set(key,[]);
      cells.get(key).push(x,z,r);
    }
  }
  const {world,marsh}=layer;
  for(const [kind,m] of layer.pools) {
    if(!layer.group?.visible || !m.visible || kind==='duckweed') continue;
    const a=m.instanceMatrix.array;
    for(let i=0;i<m.count*16;i+=16) {
      if(i%1024===0) yield;
      add(a[i+12],a[i+14],kind==='pad'?.31*Math.hypot(a[i],a[i+2]):.32);
    }
  }
  for(const b of marsh?.nearby(eye.x,eye.z,radius+4)??[]) {
    // Short rushes are batched after the height lattice in the bed.
    // Their paired root vertices have zero longitudinal UV.
    const a=b.group?.children[0]?.geometry.attributes;
    if(!a?.uv) continue;
    for(let i=b.height.length;i<a.position.count;i++) {
      if(i%1024===0) yield;
      if(a.uv.getY(i)===0) {
        add(b.x+a.position.getX(i),b.z+a.position.getZ(i),.105);
        i++;
      }
    }
    yield;
  }
  const trunks=[];
  const count=world.trunksNear?.(eye.x,eye.z,radius+4,world.terrain.heightAt(eye.x,eye.z)+.2,trunks)??0;
  for(let i=0;i<3*count;i+=3) add(trunks[i],trunks[i+1],trunks[i+2]);
  return (x,z,r)=>{
    const a=cells.get(bin(x,z));
    if(a) for(let i=0;i<a.length;i+=3)
      if((x-a[i])**2+(z-a[i+1])**2<(r+a[i+2])**2) return false;
    return true;
  };
}

// A slightly pinched windward side breaks the symmetry of the turns.
// The heading is tangent to the very same curve sampled for clearance.
export function course(site,t) {
  const {x,z,c,s,a,b}=site;
  const u=a*Math.cos(t),v=b*(Math.sin(t)+.115*Math.sin(2*t));
  const du=-a*Math.sin(t),dv=b*(Math.cos(t)+.23*Math.cos(2*t));
  return {x:x+u*c-v*s,z:z+u*s+v*c,dx:du*c-dv*s,dz:du*s+dv*c};
}

function swimmable(marsh,clear,site) {
  const samples=Math.ceil(site.a*tau/.15);
  for(let i=0;i<samples;i++) {
    const {x,z}=course(site,i*tau/samples);
    if(!clear(x,z,.32)) return false;
    for(const [u,v] of [[0,0],[.26,0],[-.26,0],[0,.26],[0,-.26]]) {
      const q=marsh.at(x+u,z+v);
      if(!q || q.depth<.073 || q.sx*q.sx+q.sz*q.sz>.0025) return false;
    }
  }
  return true;
}

function landing(marsh,x,z,wet) {
  const p=marsh.at(x,z);
  if(!p || (wet?p.depth<.054:p.water>p.y-.006)) return;
  const surface=wet?'water':'y';
  const height=(u,v)=>marsh.at(x+u,z+v)?.[surface];
  const sx=(height(.05,0)-height(-.05,0))*10;
  const sz=(height(0,.05)-height(0,-.05))*10;
  if(!(sx*sx+sz*sz<(marsh.shore?.25:.043))) return;
  return {x,z,sx,sz,y:p[surface]-(wet?.029:0)};
}

// Find a damp takeoff, another patch of exposed silt and a deep enough
// landing. The frog needs a clear arc in both directions.
function bank(marsh,clear,x,z,dx,dz,seed) {
  const start=landing(marsh,x,z,false);
  if(!start) return;
  // Follow the contour on a pond bank. The marsh is flatter, with
  // enough room to hop straight down the exposed silt.
  const side=marsh.shore?(seed<.5?-.37:.37):(seed-.5)*.51;
  const back=marsh.shore?.14:.43;
  const home=landing(marsh,x-back*dx+side*dz,z-back*dz-side*dx,false);
  const water=landing(marsh,x+.74*dx,z+.74*dz,true);
  if(!home || !water) return;
  const path=[home,start,water];
  for(let n=0;n<2;n++) {
    const a=path[n],b=path[n+1];
    if(Math.abs(a.y-b.y)>.115) return;
    for(let j=0;j<=10;j++) {
      const k=j/10,u=a.x+(b.x-a.x)*k,v=a.z+(b.z-a.z)*k;
      const p=marsh.at(u,v);
      if(!p || !clear(u,v,.125) || p.y>a.y+(b.y-a.y)*k+.43*k*(1-k)+.001) return;
      if(!n && p.depth>0) return;
    }
  }
  return {x,z,seed,path};
}

// Visit stable world-space stations, near to far. Keep occupied routes
// across plant refreshes and chunk additions whenever they are still safe.
export function* survey(layer,eye,radius,limit,previous={},play) {
  const {marsh}=layer;
  const clear=yield* clearance(layer,eye,radius);
  let pond=marsh?.cells.size?previous.pond:null;
  if(pond && (distance(pond,eye)>radius || !swimmable(marsh,clear,pond))) pond=null;
  const frogs=[];
  const frogRange=radius*.48;
  function addBank(x,z,dx,dz,seed) {
    if(frogs.length>=limit || Math.hypot(x-eye.x,z-eye.z)>frogRange ||
        frogs.some(p=>Math.hypot(x-p.x,z-p.z)<3.5)) return;
    const p=bank(marsh,clear,x,z,dx,dz,seed);
    if(!p) return;
    const old=previous.frogs?.find(f=>f.x===x && f.z===z);
    frogs.push(old && old.path.every((a,k)=>a.y===p.path[k].y)?old:p);
  }
  for(const f of previous.frogs??[]) {
    if(f.pool || !marsh?.cells.size) continue;
    const w=f.path[2];
    addBank(f.x,f.z,(w.x-f.x)/.74,(w.z-f.z)/.74,f.seed);
  }
  for(let r=0;marsh?.cells.size && r<=radius+1;r++) {
    if(pond && frogs.length===limit) break;
    if(pond && r>frogRange+1) break;
    for(let i=-r;i<=r;i++) for(let j=-r;j<=r;j+=Math.abs(i)===r?1:2*r) {
      const x=Math.floor(eye.x)+i,z=Math.floor(eye.z)+j;
      const q=marsh.at(x,z);
      if(!q) continue;
      const seed=jitter(x,z,958),angle=tau*seed;
      if(!pond && q.depth>.089 && x%2===0 && z%2===0 && Math.hypot(x-eye.x,z-eye.z)<radius) {
        for(const a of [2.28,1.34,.99]) {
          const site={x,z,seed,c:Math.cos(angle),s:Math.sin(angle),a,b:a*(.54+.19*jitter(x,z,945))};
          if(swimmable(marsh,clear,site)) {pond=site;break;}
          yield;
        }
      }
      if(r<=frogRange+1 && frogs.length<limit && q.depth===0 && q.mud) {
        for(let n=0;n<8;n++) {
          const dir=angle+n*tau/8;
          addBank(x,z,Math.cos(dir),Math.sin(dir),jitter(x,z,1129));
        }
      }
    }
    yield;
  }
  if(play?.pond.sites && frogs.length<limit)
    yield* shoreFrogs(play,eye,frogRange,frogs,limit,clear,bank,previous.frogs);
  return {pond,frogs};
}
