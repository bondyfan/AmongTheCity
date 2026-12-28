import { BufferGeometry, Float32BufferAttribute, Mesh, MeshBasicMaterial, DoubleSide } from '../libs/three.module.js';
import { fragments } from './glass-fragments.js';

// Only struck panes allocate geometry. Both sides see the same fracture.
// Store centres in pane coordinates, so a reload or a sliding door cannot
// shift the impact. The second strike extends the original branches too.
const frost = new MeshBasicMaterial({color:0xe2f8ff, transparent:true, opacity:.73,
  side:DoubleSide, depthWrite:false, forceSinglePass:true, toneMapped:false});

export function fracture(hits,hx,hy) {
  const pos=[];
  const clip=(x,r)=>Math.max(-r,Math.min(r,x));
  function line(a,b,w) {
    const dx=b[0]-a[0], dy=b[1]-a[1], k=w/(Math.hypot(dx,dy)||1);
    const v=(p,f)=>pos.push(clip(p[0]-dy*k*f,hx),clip(p[1]+dx*k*f,hy),0);
    v(a,1);v(a,-1);v(b,.6);v(b,.6);v(a,-1);v(b,-.6);
  }
  hits.forEach(([x,y],j)=>{
    let seed=(113+Math.round(x*503+y*311)+j*7043)>>>0;
    const pick=()=>((seed=Math.imul(seed,1664525)+1013904223>>>0)/4294967296);
    const base=seed;
    let prev;
    for(let i=0;i<15;i++) {
      // Reseed each branch so extensions cannot move earlier cracks.
      seed=(base+Math.imul(i,2654435761))>>>0;
      const t=(i+pick()*.62)*2*Math.PI/14;
      const at=(d,a)=>[x+d*Math.cos(a),y+d*Math.sin(a)];
      let p=[x,y];
      const len=(.37+pick()*.68)*.36;
      for(let k=1;k<=(hits.length===1 ? 6 : 13);k++) {
        const d=len*k/6, a=t+(pick()-.5)*.136;
        const q=at(d,a);
        line(p,q,Math.max(1,7-k)*.00055+.00045);
        if(k===1) {
          line(p,at(.027,t+.27),.006);
          if(prev && pick()>.19) line(prev,q,.0013);
          prev=q;
        }
        if(k>1 && pick()>.59) line(q,at(d+.06+pick()*.1,a+(pick()-.5)*.48),.0011);
        p=q;
        if(Math.abs(q[0])>hx || Math.abs(q[1])>hy) break;
      }
    }
  });
  const g=new BufferGeometry();
  g.setAttribute('position',new Float32BufferAttribute(pos,3));
  const mesh=new Mesh(g,frost);
  mesh.renderOrder=7;
  return mesh;
}

export function clearCracks(pane) {
  if(pane.sections) for(const section of pane.sections) clearCracks(section);
  const m=pane.cracks;
  if (!m) return;
  m.removeFromParent();
  m.geometry.dispose();
  pane.cracks=null;
}

// The city draws a framed window with a single plane. Materialise its four
// rectangles only on damage. Dimensions match the glazing shader in destructible.
export function sections(b) {
  if(b.sections) return b.sections;
  const c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  return b.sections=Array.from({length:4},(_,i)=>{
    const x=(i&1 ? .485 : -.485)*b.hx;
    const y=(i&2 ? .675 : -.315)*b.hy;
    return {kind:'glass',x:b.x+c*x,z:b.z-s*x,y:b.y+y,yaw:b.yaw,
      hx:.437*b.hx,hy:(i&2 ? .281 : .641)*b.hy,hz:b.hz,bit:1<<i};
  });
}

function display(model,frame,b,hits) {
  clearCracks(b);
  model.hasCracks=true;
  const broken=hits.length>=3;
  if(broken && !b.bit) {
    if(!model.breakPane(b)) return false;
  } else if(broken) {
    b.dead=true;
    frame.openMask=(frame.openMask||0)|b.bit;
    const hidden=model.roomsHidden;
    model._dirty=true;
    model.sync();
    if(hidden) model.showRooms(false);
  }
  // Keep the rim on the same transform and disposal path as the cracks,
  // including sliding shop doors. It never joins the collision boxes.
  const mark=b.cracks=broken
    ? fragments(2*b.hx,2*b.hy,paneKey(model,frame)+'/'+(b.bit??0)+'/'+hits[0].map(t=>Math.round(t*100)).join('/'))
    : fracture(hits,b.hx,b.hy);
  if (frame.plain) mark.userData.hitU=hits[0][0];
  mark.position.set(b.x,b.y,b.z);
  mark.rotation.y=b.yaw;
  if(model.store) {
    model.group.updateWorldMatrix(true,false);
    model.group.worldToLocal(mark.position);
    mark.rotation.y-=Math.atan2(model.site.nx,model.site.nz);
  }
  model.group.add(mark);
  return broken;
}

function paneKey(m,b) {
  return b.windowId ?? [b.x,b.y-m.plan.y0,b.z,b.hx,b.hy].map(x=>Math.round(x*1000)).join('/');
}

export class WindowDamage {
  constructor() { this.records=new Map(); }
  hit(m,frame,p,index) {
    if(index===-1) return {handled:true,destroyed:false};
    const b=index==null ? frame : sections(frame)[index];
    if(b.dead) return {handled:false,destroyed:false};
    const id=m.f._id;
    let damaged=this.records.get(id);
    if(!damaged) this.records.set(id,damaged=new Map());
    const key=index==null ? paneKey(m,frame) : paneKey(m,frame)+'#'+index;
    let hits=damaged.get(key);
    if(!hits) damaged.set(key,hits=[]);
    if(hits.length<3) hits.push([(p.x-b.x)*Math.cos(b.yaw)-(p.z-b.z)*Math.sin(b.yaw),p.y-b.y]);
    this.onDamage?.(id,key,hits,p);
    return {handled:true,pane:true,glass:b,stage:hits.length,destroyed:display(m,frame,b,hits)};
  }
  repair(id,key,m) {
    const records=this.records.get(id);
    if (!records?.delete(key)) return;
    if (!records.size) this.records.delete(id);
    if (!m) return;
    const [base,index]=String(key).split('#');
    const frame=m.pieces.find(b=>b.kind==='glass' && String(paneKey(m,b))===base);
    if (!frame || frame.blastOpen) return;
    const b=index==null?frame:frame.sections?.[Number(index)];
    if (!b) return;
    clearCracks(b);
    if (!b.dead) return;
    if (m.store) { m.repairPane(b); return; }
    if (b.bit) {
      b.dead=false;
      frame.openMask&=~b.bit;
    } else {
      if (!b.shotOut) return; // Structural damage is rebuilt with the building.
      b.dead=b.shotOut=false;
      m.alive++;
      if (m.interiorBuilt && m._exteriorCounts && m.pieces.indexOf(b)<m.shellPieces) m._exteriorCounts[2]++;
    }
    const hidden=m.roomsHidden;
    m._dirty=true;
    m.sync();
    if (hidden) m.showRooms(false);
  }
  restore(m) {
    const damaged=this.records.get(m.f._id);
    if(!damaged) return;
    for(const b of m.pieces) {
      if(b.kind!=='glass'||b.dead||b.blastOpen) continue;
      const key=paneKey(m,b);
      const hits=damaged.get(key);
      if(hits) display(m,b,b,hits);
      if(b.plain===false) for(let i=0;i<4;i++) {
        const part=damaged.get(key+'#'+i);
        if(part && !sections(b)[i].dead) display(m,b,sections(b)[i],part);
      }
    }
  }
}

export function nearOpening(b,x,y,z,radius) {
  if(b.kind!=='glass') return false;
  if(!b.dead) return !!b.openMask && b.sections.some(s=>nearOpening(s,x,y,z,radius));
  const dx=x-b.x,dz=z-b.z,c=Math.cos(b.yaw),s=Math.sin(b.yaw);
  const du=Math.max(0,Math.abs(c*dx-s*dz)-b.hx);
  const dv=Math.max(0,Math.abs(y-b.y)-b.hy);
  return du*du+dv*dv+(s*dx+c*dz)**2 <= radius*radius;
}
