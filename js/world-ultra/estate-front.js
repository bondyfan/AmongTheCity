// The balcony and flower boxes already belong to the simulation. Fit the
// metalwork to surviving pieces and use the same draw range as the reveals.
import { polygonArea, pointInPolygon } from '../geo.js';
import { LAYER_Y } from '../config.js';
import { vicinity, near } from '../plot-site.js';
import { rng } from '../seeded.js';
import { LEAVES, ZINC, tint, v } from '../brozanska-ultra/houses/geometry.js';

export const SKIRT=10, GRAVEL=11;

export function estateFront(plan,region) {
  return region==='cz' && plan.use==='flats' && plan.typ==='panel' &&
    plan.rows.family==='panel' && !plan.nova && !plan.rows.store;
}

// Fold the outer edge down and leave an air gap beneath its drip. Stop the
// upright returns at the actual glass plane, even on a narrow end panel.
function opening(batch,e,{s,y,depth,p},paint) {
  const x=p.hx-.008, h=p.hy-.007, back=.014-depth, nose=.145;
  const at=(u,h,t)=>e.at(s+u,y+h,t);
  const a=x+.045;
  batch.face(at(-x,-h,back),at(x,-h,back),at(a,-h-.022,nose),at(-a,-h-.022,nose),0xe2e4df,ZINC);
  batch.face(at(-a,-h-.022,nose),at(a,-h-.022,nose),at(a,-h-.061,nose),at(-a,-h-.061,nose),0xb8c2c6,ZINC);
  batch.face(at(-a,-h-.061,nose),at(a,-h-.061,nose),at(a,-h-.054,.001),at(-a,-h-.054,.001),0x525552);
  if(y>11) return;
  for (const sign of [-1,1]) {
    const w=sign*x, u=sign*(x-.066);
    batch.face(at(w,-h,back),at(w,h,back),at(w,h,.004),at(w,-h,.004),paint);
    batch.face(at(w,-h,back),at(u,-h,back),at(u,h,back),at(w,h,back),0xeeeae1);
    batch.face(at(u,-h,back),at(u,h,back),at(u,h,back-.015),at(u,-h,back-.015),0x414444);
    batch.face(at(w,-h,back),at(w,-h+.03,back),at(w,-h+.009,nose),at(w,-h-.022,nose),0xb2b8ba,ZINC);
  }
  batch.face(at(-x,h,back),at(x,h,back),at(x,h,.003),at(-x,h,.003),0x80776a);
}

// Coordinates relative to the original rail or trough, independent of the
// winding and of which street side contains the primary entrance.
function frame(piece,sign) {
  const ux=Math.cos(piece.yaw), uz=-Math.sin(piece.yaw);
  return (s,y,d)=>v(piece.x+ux*s+uz*sign*d,piece.y+y,piece.z+uz*s-ux*sign*d);
}

function railing(batch,rail,sign) {
  const at=frame(rail,sign), w=rail.hx, front=rail.hz+.009;
  const zinc=0x6a7071;
  // Slim U channels around the infill, a protected top on each cheek and
  // a folded corner post connecting the existing handrail to the slab.
  for(const side of [-1,1]) {
    const x=side*(w-.027), u=side*(w-.075);
    batch.face(at(x,-.54,front),at(u,-.54,front),at(u,.501,front),at(x,.501,front),zinc,ZINC);
    batch.face(at(x,-.54,front),at(x,.501,front),at(x,.501,-.066),at(x,-.54,-.066),0x545b5d,ZINC);
    const k=side*(w-.06);
    batch.face(at(k-.065,.503,-1.29),at(k+.065,.503,-1.29),at(k+.065,.503,0),at(k-.065,.503,0),0xa2a6a4,ZINC);
    batch.face(at(side*w,.503,-1.29),at(side*w,.503,0),at(side*w,.48,0),at(side*w,.48,-1.29),zinc,ZINC);
  }
  for(const y of [-rail.hy,rail.hy-.034])
    batch.face(at(-w,y,front-.004),at(w,y,front-.004),at(w,y+.034,front-.004),at(-w,y+.034,front-.004),zinc,ZINC);
}

// Tie relief to the existing planted troughs. Every cluster has its own
// crown, height and tilt. Petals and foliage retire together in winter.
function flowers(batch,box,sign,rand) {
  const at=frame(box,sign);
  const petals=[0xf9352b,0xff6587,0xf5ebd7,0xd73049,0xeb4844][Math.floor(rand()*5)];
  for(let i=0;i<6;i++) {
    const s=box.hx*((i+rand()*.63)/3-.91), d=(rand()-.5)*.136;
    const h=.194+rand()*.121;
    const leaf=tint(0x53883b,.64+rand()*.66);
    for(const dir of [-1,1]) {
      const t=s+dir*(.05+.09*rand());
      batch.face(at(s,.1,d),at(t,h-.09,d-.068),at(t+dir*.033,h,d),at(t,h-.07,d+.062),leaf,LEAVES);
    }
    if (rand()<.16) continue;
    const r=.034+.033*rand(), b=h+.023;
    const c=tint(petals,.84+rand()*.34);
    batch.face(at(s-r,b,d),at(s-.42*r,b+r,d-.02),at(s+r,b+.7*r,d),at(s+.4*r,b-r,d+.02),c,LEAVES);
    batch.face(at(s-.66*r,b,d+r),at(s,b+.93*r,d),at(s+.34*r,b,d-r),at(s,b-r,d),c,LEAVES);
  }
}

// Cut every entrance out of the foundation, including secondary cores.
export function skirtRuns(e,plan) {
  const doors=plan.block?.entrances ?? (plan.entrance?[plan.entrance]:[]);
  const spans=[];
  let start=0;
  for(const door of doors.filter(d=>d.i===e.i).sort((a,b)=>a.t-b.t)) {
    const mid=e.len*door.t, r=door.w/2+.24;
    if(mid-r>start+.12) spans.push([start,mid-r]);
    start=Math.max(start,mid+r);
  }
  if(e.len>start+.12) spans.push([start,e.len]);
  return spans;
}

function foundation(batch,world,plan,edges,seed) {
  const terrain=world.terrain;
  const reach=edges.reduce((r,e)=>Math.max(r,Math.hypot(e.a.x-plan.fr.cx,e.a.z-plan.fr.cz)),0);
  const site=vicinity(world.city,plan.fr.cx,plan.fr.cz,reach+5);
  const avoid=[];
  for(const layer of ['roads','rails','water','paved','buildings','barriers','furniture','trees'])
    for(const f of site[layer]) {
      if(f._id===plan.id || f.o===plan.ring || f.tun || f.br) continue;
      const r=layer==='roads' ? (f.w??(f.d?6:2))*.5+(f.d?2.45:.16) : layer==='rails'?3:.18;
      avoid.push([f,r]);
    }
  const plinth=[0x81796e,0x766e65,0x746e6e,0x78746b][seed%4];
  for(const e of edges) {
    if(e.len<1) continue;
    for(const [left,right] of skirtRuns(e,plan)) {
      const footing=(s,y,d)=>e.at(s,y,d);
      const top=.586, lip=.103;
      batch.face(footing(left,-.54,lip),footing(right,-.54,lip),footing(right,top,lip),footing(left,top,lip),plinth,SKIRT);
      batch.face(footing(left,top,lip),footing(right,top,lip),footing(right,top+.012,0),footing(left,top+.012,0),0xaca89e,ZINC);
      for(const s of [left,right])
        batch.face(footing(s,-.54,0),footing(s,-.54,lip),footing(s,top,lip),footing(s,top,0),plinth,SKIRT);
      // A narrow bed over existing ground. No horizontal geometry over
      // paving, across approaches or where a steep grade would expose it.
      if(!terrain || right-left<1.6) continue;
      const n=Math.ceil((right-left)/1.45);
      const row=s=>{
        const pts=[.097,.414,.457].map(d=>e.at(s,0,d));
        for(const p of pts) {
          if(terrain.ready?.(p.x,p.z)===false) return;
          const h=terrain.heightAt(p.x,p.z);
          if(!Number.isFinite(h) || Math.abs(h-plan.y0)>.44) return;
          p.y=h+LAYER_Y.green+.026;
        }
        if(Math.abs(pts[0].y-pts[2].y)>.075) return;
        return pts;
      };
      const start=left+.22, step=(right-left-.44)/n;
      let a=row(start);
      for(let j=1;j<=n;j++) {
        const s=start+j*step, b=row(s), prev=a;
        a=b;
        if(!prev || !b || Math.abs(prev[1].y-b[1].y)>.12) continue;
        const {x,z}=e.at(s-step/2,0,.29);
        if(pointInPolygon(x,z,plan.ring) || avoid.some(([f,r])=>near(f,x,z,r+step*.5+.08))) continue;
        batch.face(prev[0],prev[1],b[1],b[0],0xb39f89,GRAVEL,[0,0,1,0,1,1,0,1]);
        batch.face(prev[1],prev[2],b[2],b[1],0x928979);
        const u=prev[2], t=b[2];
        batch.face(u,t,v(t.x,t.y-.1,t.z),v(u.x,u.y-.1,u.z),0x6b6151);
      }
    }
  }
}

export function estateDetails(batch,model,world,edges,seed) {
  const plan=model.plan, sign=Math.sign(polygonArea(plan.ring));
  const paint=[0xc9c1b2,0xbfb8ab,0xd1c8b7][seed%3];
  const rand=rng(seed);
  // Fill the low floors on both sides before spending the budget higher.
  let windows=0, rails=0, boxes=0;
  for(const limit of [7,15]) for(const e of edges) for(const pane of e.panes) {
    if(pane.y>limit || (limit===15 && pane.y<=7) || pane.p.dead || pane.depth<.1 ||
        pane.p.hx<.3 || pane.p.hy<.3 || windows>=230) continue;
    opening(batch,e,pane,paint);
    windows++;
  }
  for(const p of model.pieces) {
    if(p.dead || p.y-plan.y0>15) continue;
    if(p.balcony && p.kind==='rail' && rails<104) {
      railing(batch,p,sign);
      rails++;
    }
    if(p.dress && p.y-plan.y0<9 && boxes<36)
      for(const part of p.dress) if(part.trough) {
        flowers(batch,part,sign,rand);
        boxes++;
      }
  }
  foundation(batch,world,plan,edges,seed);
}
