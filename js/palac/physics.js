import { C,S,BASE,H,local,worldAt,inside,flights,along,gates,sides,openAt,rise,lifts,front,island } from './plan.js';
import { forecourt } from './forecourt.js';
import { bridgePlan,southLimit } from './bridge-plan.js';
import { units } from './units.js';
import { garage,grade,inRamp,threshold,streetLevels,apron } from './garage-plan.js';

const key=(u,v)=>Math.floor(u/6)*128+Math.floor(v/6);
const inBox=(u,v,[x,z,r,t])=>u>=x&&u<=r&&v>=z&&v<=t;
export { garage };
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
  add(u,v,y,w,d,h,kind='wall',du=1,dv=0) {
    const box={u,v,y,w:w/2,d:d/2,top:y+h,kind,du,dv};
    if(this.fixture){
      box.fixture=this.fixture;
      box.kind=this.fixture.kind==='wall'?'wall':this.fixture.kind==='glass'?'glass':'prop';
      this.fixture.boxes.push(box);
    }
    // Index the enclosing rectangle, but collide and raycast in the frame
    // of the actual glass pane, including the circular balcony and its comb.
    if(dv) [w,d]=[Math.abs(w*du)+Math.abs(d*dv),Math.abs(w*dv)+Math.abs(d*du)];
    for(let i=Math.floor((u-w/2-1)/6);i<=Math.floor((u+w/2+1)/6);i++)
      for(let j=Math.floor((v-d/2-1)/6);j<=Math.floor((v+d/2+1)/6);j++) {
        const k=i*128+j;
        if(!this.cells.has(k))this.cells.set(k,[]);
        this.cells.get(k).push(box);
      }
    return box;
  }
  nearbyFixtures(u,v,r) {
    const pieces=new Set();
    for(let i=Math.floor((u-r)/6);i<=Math.floor((u+r)/6);i++)
      for(let j=Math.floor((v-r)/6);j<=Math.floor((v+r)/6);j++)
        for(const b of this.cells.get(i*128+j)??[])if(b.fixture)pieces.add(b.fixture);
    return pieces;
  }
  // The fall solver needs nearby contacts, including intact shop windows.
  // Its floor height is supplied separately by the visitor's deck.
  fallBoxes(x,y,z,add) {
    const {u,v}=local(x,z);
    if(u< -14||u>184||v<southLimit||v>201)return;
    const seen=new Set();
    for(let i=Math.floor((u-4)/6);i<=Math.floor((u+4)/6);i++)
      for(let j=Math.floor((v-4)/6);j<=Math.floor((v+4)/6);j++)
        for(const b of this.cells.get(i*128+j)??[]){
          if(seen.has(b)||b.raised||b.rayOnly||b.kind==='slab'||b.fixture?.hidden||
             b.y>y-BASE+2.7||b.top<y-BASE-.4)continue;
          seen.add(b);
          add({...worldAt(b.u,b.v),y:BASE+(b.top+b.y)/2,hx:b.w,hy:(b.top-b.y)/2,hz:b.d,
            yaw:Math.atan2(S,C)+Math.atan2(b.dv,b.du),kind:'wall',get dead(){return b.fixture?.hidden||b.raised;}});
        }
  }
  pushVehicle(pos,r,lo,profile) {
    const {u,v}=local(pos.x,pos.z);
    if(v>192&&v<200&&inRamp(u,v)&&profile) {
      const {cargo,green,hull}=profile;
      if(cargo&&cargo.y+cargo.h>2.1||green?.sts.some(p=>p[2]>2.1)||hull?.sts.some(p=>p[2]>2.1)){
        Object.assign(pos,worldAt(u,200));
        return true;
      }
    }
    return this.push(pos,r,lo,lo+1.55,true);
  }
  push(pos,r,lo,hi,vehicle=false) {
    let {u,v}=local(pos.x,pos.z);
    const list=this.cells.get(key(u,v));
    if(!list) return false;
    let hit=false;
    for(let pass=0;pass<2;pass++) for(const b of list) {
      if(b.rayOnly||b.fixture?.hidden||b.kind==='slab'||b.top<=lo-BASE||b.y>=hi-BASE||b.kind==='kerb'&&!vehicle||b.raised)continue;
      const x=(u-b.u)*b.du+(v-b.v)*b.dv,z=(v-b.v)*b.du-(u-b.u)*b.dv;
      const a=b.w+r-Math.abs(x),c=b.d+r-Math.abs(z);
      if(a<=0||c<=0)continue;
      let dx=a<c?(x<0?-a:a):0,dz=a<c?0:(z<0?-c:c);
      // Round the contact at an angled panel's corner. Extending its
      // end face by the full player radius catches walkers at every seam.
      if(b.dv&&a<r&&c<r){
        const distance=Math.hypot(r-a,r-c);
        if(distance>=r)continue;
        dx=Math.sign(x)*(r-a)*(r/distance-1);
        dz=Math.sign(z)*(r-c)*(r/distance-1);
      }
      u+=dx*b.du-dz*b.dv;
      v+=dx*b.dv+dz*b.du;
      hit=true;
    }
    if(hit) Object.assign(pos,worldAt(u,v));
    return hit;
  }
  occupied(x,y,z,pad=0) {
    const {u,v}=local(x,z);
    return this.cells.get(key(u,v))?.some(b=>!b.raised&&!b.rayOnly&&!b.fixture?.hidden&&Math.abs((u-b.u)*b.du+(v-b.v)*b.dv)<b.w+pad &&
      Math.abs((v-b.v)*b.du-(u-b.u)*b.dv)<b.d+pad &&
      y-BASE>b.y-pad && y-BASE<b.top+pad) ?? false;
  }
  tracePieces(o,d,max,test) {
    const {u,v}=local(o.x,o.z),du=C*d.x-S*d.z,dv=-S*d.x-C*d.z;
    // Clip even an unbounded ray to the building and avoid distant empty cells.
    let start=0;
    for(const [x,dx,lo,hi] of [[u,du,-14,184],[v,dv,southLimit,295],[o.y-BASE,d.y,-7,22]]){
      if(Math.abs(dx)<1e-9){
        if(x<lo||x>hi)return;
        continue;
      }
      const a=(lo-x)/dx,b=(hi-x)/dx;
      start=Math.max(start,Math.min(a,b));
      max=Math.min(max,Math.max(a,b));
    }
    if(!Number.isFinite(max)||start>max)return;
    const y0=o.y-BASE+d.y*start,y1=o.y-BASE+d.y*max;
    const low=Math.min(y0,y1)-1e-7,high=Math.max(y0,y1)+1e-7;
    const seen=new Set();
    for(let i=start;i<max+2;i+=2) {
      const t=Math.min(max,i),x=u+t*du,z=v+t*dv;
      if(x< -14||x>184||z<southLimit||z>295)continue;
      for(const b of this.cells.get(key(x,z))??[]) if(!b.raised&&!b.fixture?.hidden&&!seen.has(b)){
        seen.add(b);
        // Most products in a cell are on other floors or beside the ray.
        // Reject them before allocating world boxes or running the slab test.
        if(b.decal||b.top<low||b.y>high)continue;
        const cross=(b.u-u)*dv-(b.v-v)*du;
        if(Math.abs(cross)>b.w*Math.abs(b.du*dv-b.dv*du)+b.d*Math.abs(b.dv*dv+b.du*du)+1e-7)continue;
        // A muzzle can start inside a projecting cap, rail or canopy.
        // Only test its entering face, never a zero-distance self hit.
        if((b.kind==='wall'||b.kind==='rail') && o.y-BASE>=b.y && o.y-BASE<=b.top &&
           Math.abs((u-b.u)*b.du+(v-b.v)*b.dv)<=b.w+1e-7 &&
           Math.abs((v-b.v)*b.du-(u-b.u)*b.dv)<=b.d+1e-7)continue;
        // Shot effects scatter shards along the local X axis of the pane.
        const turn=b.kind==='glass'&&b.w<b.d;
        test({...worldAt(b.u,b.v),y:BASE+(b.top+b.y)/2,hx:turn?b.d:b.w,hy:(b.top-b.y)/2,hz:turn?b.w:b.d,
          yaw:Math.atan2(S,C)+Math.atan2(b.dv,b.du)+(turn?Math.PI/2:0),kind:b.kind,hitFixture:b.fixture?.hit});
      }
    }
  }
  floor(x,z,maxY) {
    const {u,v}=local(x,z);
    if(v>274)return apron(u,v,this.street)??-Infinity;
    if(inRamp(u,v)&&(v>threshold||maxY<BASE-2))return grade(v,this.street,u);
    if(maxY<BASE-2&&garage(u,v)&&!inside(u,v))return BASE-H;
    if(!inside(u,v)) {
      if(v<0 && this.bridge){
        const deck=this.bridge.floor(u,v,maxY);
        if(Number.isFinite(deck))return deck;
      }
      const plaza=this.plaza?.height(u,v);
      if(Number.isFinite(plaza))return plaza;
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
      const [t,q]=along(f,u,v);
      if(t<0||t>f.len||Math.abs(q)>f.r)continue;
      const h=H*f.level+rise(f,t);
      if(h<=max && max<h+H-.2)return BASE+h;
    }
    for(let n=2;n>0;n--) {
      if(n*H>max)continue;
      if(openAt(n,u,v))continue;
      return BASE+n*H;
    }
    return BASE;
  }
  ramps(sample,road=sample) {
    this.street=streetLevels(road);
    this.bridge=bridgePlan(sample);
    this.plaza=forecourt(sample);
    for(const gate of gates) {
      const [a,b]=sides[gate.side],length=5.5;
      const p=worldAt(gate.u+a*length,gate.v+b*length);
      this.approaches.push({gate,a,b,length,drop:Math.max(.15,BASE-sample(p.x,p.z)+.05)});
    }
  }
}
