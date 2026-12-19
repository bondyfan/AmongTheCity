import { C,S,BASE,H,local,worldAt,inside,flights,along,gates,sides,voids,lifts,front,island } from './plan.js';
import { units } from './units.js';

const key=(u,v)=>Math.floor(u/6)*128+Math.floor(v/6);
const inBox=(u,v,[x,z,r,t])=>u>=x&&u<=r&&v>=z&&v<=t;
const clamp=(x,a,b)=>Math.max(a,Math.min(x,b));
export const garage=(u,v)=>u>=42&&u<=168&&v>=5&&v<=50 || u>=119&&u<=168&&v>=49&&v<=146;
export const stops = lifts.flatMap(l=>l.levels.map(level=>({...l,level})));

export function place(u,v,level) {
  let nearest=null,best=1.65;
  for (const t of units) {
    if(t.level!==level) continue;
    if(!island(t) && u>=t.u && u<=t.u+t.w && v>=t.v && v<=t.v+t.d) return t;
    const e=front(t), across=Math.abs((v-e.v)*e.a-(u-e.u)*e.b);
    const dist=(u-e.u)*e.a+(v-e.v)*e.b;
    if(dist>=-.2 && across<=e.width/2 && dist<best) { best=dist; nearest=t; }
  }
  return nearest;
}

// Physical surfaces are recorded by the very same calls that draw walls,
// glazing, rails, furniture and the lips of the slabs.
export class Solids {
  cells=new Map();
  approaches=[];
  add(u,v,y,w,d,h,kind='wall') {
    const box={u,v,y,w:w/2,d:d/2,top:y+h,kind};
    for(let i=Math.floor((u-w/2-1)/6);i<=Math.floor((u+w/2+1)/6);i++)
      for(let j=Math.floor((v-d/2-1)/6);j<=Math.floor((v+d/2+1)/6);j++) {
        const k=i*128+j;
        if(!this.cells.has(k))this.cells.set(k,[]);
        this.cells.get(k).push(box);
      }
  }
  push(pos,r,lo,hi) {
    let {u,v}=local(pos.x,pos.z);
    const list=this.cells.get(key(u,v));
    if(!list) return false;
    let hit=false;
    for(let pass=0;pass<2;pass++) for(const b of list) {
      if(b.kind==='slab'||b.top<=lo-BASE||b.y>=hi-BASE)continue;
      const x=u-b.u,z=v-b.v,a=b.w+r-Math.abs(x),c=b.d+r-Math.abs(z);
      if(a<=0||c<=0)continue;
      if(a<c)u+=x<0?-a:a;
      else v+=z<0?-c:c;
      hit=true;
    }
    if(hit) Object.assign(pos,worldAt(u,v));
    return hit;
  }
  occupied(x,y,z,pad=0) {
    const {u,v}=local(x,z);
    return this.cells.get(key(u,v))?.some(b=>Math.abs(u-b.u)<b.w+pad && Math.abs(v-b.v)<b.d+pad &&
      y-BASE>b.y-pad && y-BASE<b.top+pad) ?? false;
  }
  tracePieces(o,d,max,test) {
    const {u,v}=local(o.x,o.z),du=C*d.x-S*d.z,dv=-S*d.x-C*d.z;
    // Clip even an unbounded ray to the building and avoid distant empty cells.
    let start=0;
    for(const [x,dx,lo,hi] of [[u,du,-14,184],[v,dv,-10,202],[o.y-BASE,d.y,-7,22]]){
      if(Math.abs(dx)<1e-9){
        if(x<lo||x>hi)return;
        continue;
      }
      const a=(lo-x)/dx,b=(hi-x)/dx;
      start=Math.max(start,Math.min(a,b));
      max=Math.min(max,Math.max(a,b));
    }
    if(!Number.isFinite(max)||start>max)return;
    const seen=new Set();
    for(let i=start;i<max+2;i+=2) {
      const t=Math.min(max,i),x=u+t*du,z=v+t*dv;
      if(x< -14||x>184||z< -10||z>202)continue;
      for(const b of this.cells.get(key(x,z))??[]) if(!seen.has(b)){
        seen.add(b);
        test({...worldAt(b.u,b.v),y:BASE+(b.top+b.y)/2,hx:b.w,hy:(b.top-b.y)/2,hz:b.d,
          yaw:Math.atan2(S,C),kind:b.kind});
      }
    }
  }
  floor(x,z,maxY) {
    const {u,v}=local(x,z);
    if(!inside(u,v)) {
      for(const {a,b,gate,drop,length} of this.approaches) {
        const dx=u-gate.u,dz=v-gate.v,t=dx*a+dz*b;
        if(t>=0&&t<length&&Math.abs(dx*b-dz*a)<gate.width/2+1.6) {
          const n=Math.ceil(drop/.15);
          return BASE-drop*Math.floor(t*n/length)/n;
        }
      }
      return -Infinity;
    }
    const max=maxY-BASE;
    if(max< -2 && garage(u,v))return BASE-H;
    if(max>=3*H)return BASE+3*H;
    // At the high end the stair meets an uninterrupted landing. A walker
    // under the stairs remains downstairs behind the balustrade.
    for(const f of flights) if(inBox(u,v,f.box)){
      const [t]=along(f,u,v);
      const h=H*(f.level+clamp(t/f.len,0,1));
      if(h<=max && max<h+H-.2)return BASE+h;
    }
    for(let n=2;n>0;n--) {
      if(n*H>max)continue;
      if(voids.some(([level,...box])=>n===level&&inBox(u,v,box)))continue;
      if(flights.some(f=>n===f.level+1&&inBox(u,v,f.box)))continue;
      return BASE+n*H;
    }
    return BASE;
  }
  ramps(sample) {
    for(const gate of gates) {
      const [a,b]=sides[gate.side],length=5.5;
      const p=worldAt(gate.u+a*length,gate.v+b*length);
      this.approaches.push({gate,a,b,length,drop:Math.max(.15,BASE-sample(p.x,p.z)+.05)});
    }
  }
}
