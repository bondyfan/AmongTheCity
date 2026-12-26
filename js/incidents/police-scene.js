import { Vector3 } from 'three';
import { relaxed } from '../playrules.js';
import { approach } from '../rescue-route.js';
import { footPath } from '../rescue-walk.js';
import { projectEdge } from '../roadlaw.js';
import { distPointToSegment, polygonArea } from '../geo.js';
import { sameLevel } from '../levelsep.js';
import { clearMedicAlerts, takeMedicAlerts } from './medic-alert.js';
import { makeTape } from './police-tape.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const MAX_PATROLS = 2;
const hand = new Vector3();

// A service drive can end perpendicular to the wall. Align the barrier
// with the breached facade, up to the nearest parallel kerb.
function perimeter(ctx, fire, road) {
  const model=ctx.world?.interiors?.models?.get(fire.buildingId);
  const ring=model?.plan?.ring ?? model?.f?.o;
  if (ring?.length) {
    let best=Infinity, wall;
    const side=Math.sign(polygonArea(ring)), q={};
    for (let i=0; i<ring.length; i++) {
      const [x,z]=ring[i], [bx,bz]=ring[(i+1)%ring.length];
      const d=distPointToSegment(fire.x,fire.z,x,z,bx,bz,q);
      const len=Math.hypot(bx-x,bz-z);
      if (len<.2 || d>=best) continue;
      const dx=(bx-x)/len, dz=(bz-z)/len;
      wall={x:q.x,z:q.z,dx,dz,nx:-dz*side,nz:dx*side};
      best=d;
    }
    if (wall && best<fire.radius+1) {
      let width=fire.radius+2;
      ctx.traffic.edgesNear?.(wall.x,wall.z,e=>{
        const p=projectEdge(e,wall.x,wall.z,q);
        if (p.d>width+10 || e.road?.br || Math.abs(p.dx*wall.dx+p.dz*wall.dz)<.8) return;
        const [ax,az]=e.pts[0];
        if ((ax-wall.x)*wall.nx+(az-wall.z)*wall.nz>=0) return;
        width=Math.min(width,Math.max(1.2,p.d-(e.road?.w ?? 6)*.5-.95));
      });
      return {...wall, offsets:[-width,-width*.78,-width*.55]};
    }
  }
  const {dx,dz,s} = projectEdge(road,fire.x,fire.z,{});
  let k = 0;
  while (k<road.pts.length-2 && road.cum[k+1]<s) k++;
  const x = road.pts[k][0]+dx*(s-road.cum[k]);
  const z = road.pts[k][1]+dz*(s-road.cum[k]);
  const side = Math.sign(dx*(fire.z-z)-dz*(fire.x-x)) || 1;
  const kerb = (road.road?.w ?? 6)*.5;
  return {x,z,dx,dz,nx:-dz*side,nz:dx*side,offsets:[kerb+1.1,kerb+.36,kerb-.18]};
}

// Keep a gap in the middle for the stretcher and hose. Shorten each wing
// independently at a wall.
function frontage(ctx, fire, road) {
  const {x,z,dx,dz,nx,nz,offsets}=perimeter(ctx,fire,road);
  const ground = (x,z) => ctx.world?.walkY?.(x,z) ?? fire.groundY;
  const point = (along,off) => {
    const px=x+along*dx+off*nx, pz=z+along*dz+off*nz;
    return { x:px, y:ground(px,pz), z:pz };
  };
  const clear = p => Number.isFinite(p.y) && !ctx.world?.buildingAt?.(p.x,p.z);
  const wings = [-1,1].map(sign => {
    for (const off of offsets) {
      const start = point(sign*2.15,off);
      if (!clear(start)) continue;
      let end = start;
      for (let a=2.65; a<=fire.radius+7; a+=.5) {
        const p = point(a*sign,off);
        if (!clear(p) || Math.abs(p.y-end.y)>.41) break;
        end=p;
      }
      if (distance(start,end)<2.5) continue;
      const foot = p => ({x:p.x-.43*nx,z:p.z-.43*nz});
      return { start,end, from:foot(start), to:foot(end), stage:'walk', time:0,
        target:{}, hand:{}, face:Math.atan2(-nx,-nz) };
    }
    return null;
  });
  return { wings, ground, outward:Math.atan2(nx,nz) };
}

class Cordon {
  constructor(ctx, fire, route) {
    this.ctx=ctx;
    this.police=ctx.police;
    this.x=fire.x; this.z=fire.z;
    this.route=route;
    this.next=new Map();
    this.stops=new Map();
    this.timeout=0;
    this.crowd=0;
    let e=route.e, left=route.s+route.length-Math.max(14,fire.radius+8);
    for (const next of route.path) {
      this.next.set(e,next);
      this.stops.set(e,left);
      left-=e.len;
      e=next;
    }
    this.stops.set(e,left);
    this.line=frontage(ctx,fire,e);
  }

  near(u) { return this.stops.get(u.edge)-u.s < 1 || distance(u,this)<42; }

  // Brake for the planned stop and for other responders already on the road.
  speedLimit(u) {
    let gap=this.stops.get(u.edge)-u.s;
    const fx=-Math.sin(u.heading), fz=-Math.cos(u.heading);
    for (const b of this.ctx.traffic.blockers ?? []) {
      const dx=b.x-u.x, dz=b.z-u.z, ahead=dx*fx+dz*fz;
      if (ahead<.25 || ahead>46 || Math.abs(dx*fz-dz*fx)>2.1 || !sameLevel(u.y,b.y,ahead)) continue;
      gap=Math.min(gap,ahead-3.8-(b.half ?? (b.len ?? 4.6)*.5));
    }
    return gap<.15 ? 0 : Math.min(19,Math.sqrt(9*gap));
  }

  heading(r) {
    const w=this.line.wings[r.slot];
    return !w || w.stage==='guard' ? this.line.outward : w.face;
  }

  // Officers._step still owns collisions, stride, health and sight. Each
  // officer must physically reach a post before tying or removing the tape.
  post(r,dt) {
    const w=this.line.wings[r.slot];
    if (!w || w.stage==='done') return this.idle ??= { x:r.x,z:r.z,speed:0 };
    const { target }=w;
    if (w.stage==='walk') {
      if (!w.path) {
        const {traffic,vehicles,police}=this.ctx;
        w.path=footPath({traffic,vehicles:vehicles ?? police.vehicles,cars:police.cars,peds:{groundAt:this.line.ground}},r,w.from);
      }
      if (distance(r,w.path[0])<.13) w.path.shift();
      if (w.path.length) {
        target.x=w.path[0].x; target.z=w.path[0].z; target.speed=3.45;
        return target;
      }
      w.stage='tie';
    }
    w.time+=dt;
    if (w.stage==='tie' && w.time>.8) {
      this.tape?.anchor(2*r.slot,w.start);
      w.stage='stretch';
    }
    if (w.stage==='stretch' && distance(r,w.to)<.12) {
      w.stage='fasten'; w.time=0;
    }
    if (w.stage==='fasten' && w.time>.75) {
      this.tape?.anchor(2*r.slot+1,w.end);
      this.tape?.draw(r.slot,w.start,w.end);
      w.stage='guard';
    }
    if (w.stage==='collect' && distance(r,w.from)<.12) {
      this.tape?.draw(r.slot,w.start,w.start);
      this.tape?.anchor(2*r.slot,null);
      w.stage='done';
    }
    const dest=w.stage==='stretch' ? w.to : w.stage==='collect' ? w.from : r;
    target.x=dest.x; target.z=dest.z; target.speed=dest===r ? 0 : 1.65;
    return target;
  }

  pose(r) {
    const w=this.line.wings[r.slot];
    if (!w) return;
    const tying=w.stage==='tie' || w.stage==='fasten';
    const holding=w.stage==='stretch' || w.stage==='collect';
    if (!tying && !holding) return;
    const b=r.body;
    if (b?.parts?.armR) {
      if (tying) b.sitPose?.(0,1,true);
      const j=b.parts;
      const bend=tying ? Math.sin(Math.min(1,w.time/.8)*Math.PI) : 0;
      j.torso.rotation.x=-.26*bend;
      j.armR.rotation.set(.41+.17*bend,0,.14);
      j.elbowR.rotation.x=.81;
      if (tying) {
        j.armL.rotation.set(.53,0,-.12);
        j.elbowL.rotation.x=.58+.38*bend;
      }
    }
    if (!holding || !this.tape) return;
    hand.set(r.x,r.y+.94,r.z);
    b?.parts?.handR?.getWorldPosition(hand);
    const end=w.hand;
    end.x=hand.x; end.z=hand.z; end.y=hand.y-.94;
    this.tape.draw(r.slot,w.start,end);
  }

  update(dt,fire) {
    const u=this.unit;
    if (u.cordon!==this || this.police!==this.ctx.police) return false;
    if (u.mode!=='parked') {
      this.timeout+=dt;
      return !!fire && this.timeout<42;
    }
    if (!fire || this.packing) {
      if (!this.packing) {
        this.packing=true; this.timeout=0;
        for (const [slot,w] of this.line.wings.entries()) {
          if (!w) continue;
          this.tape?.anchor(slot*2+1,null);
          w.stage=['walk','tie'].includes(w.stage) ? 'done' : 'collect';
        }
      }
      this.timeout+=dt;
      return this.timeout<10 && this.line.wings.some(w => w?.stage==='collect');
    }
    if (!this.tape && this.ctx.scene) this.tape=makeTape(this.ctx.scene);
    if ((this.crowd-=dt)<=0) {
      this.crowd=.65;
      const peds=this.ctx.peds, radius=fire.radius+10;
      // panic follows the pedestrian's own pavement graph. Only refresh
      // when a new walker enters or one is about to resume the old route.
      for (const p of peds?.peds ?? []) {
        if (p.state!=='walk' || p.dead || p.calm>1 || distance(p,fire)>radius) continue;
        peds.panic?.(fire.x,fire.z,radius);
        break;
      }
    }
    return true;
  }

  release(reset=false) {
    this.police.releaseScene(this,reset);
    this.tape?.dispose();
  }
}

export function createLayer(ctx) {
  const posts=new Map();
  const anonymous=new Map();
  let retry=0, disposed=false;
  function reset() {
    clearMedicAlerts();
    anonymous.clear();
    for (const post of posts.values()) post.release(true);
    posts.clear();
    retry=0;
  }
  function update(dt,incidents) {
    if (disposed) return;
    if (ctx.relaxed || relaxed) {
      if (posts.size) reset();
      else clearMedicAlerts();
      return;
    }
    // This radio channel also serves ordinary ambulances without any fire.
    const alerts=takeMedicAlerts();
    if (alerts && !ctx.police?.vitals?.down?.()) {
      if (!ctx.wanted?.stars?.()) anonymous.clear();
      for (const alert of alerts) {
        const {x,z,fatal}=alert;
        // The crew supplies the actual actor. For coordinate-only radio
        // reports coalesce repeats at the same spot within this pursuit.
        let victim=alert.victim;
        if (!victim) {
          const key=x+','+z;
          if (!anonymous.has(key)) {
            if (anonymous.size>=32) anonymous.delete(anonymous.keys().next().value);
            anonymous.set(key,{});
          }
          victim=anonymous.get(key);
        }
        ctx.wanted?.add?.(fatal ? 'zabiti_zachranare' : 'napadeni_zachranare',undefined,victim);
      }
    }
    if (!posts.size && !incidents.length) return;
    for (const [id,post] of posts) {
      const live=incidents.find(f => f.buildingId===id && f.phase!=='out');
      if (!post.update(dt,live)) {
        post.release();
        posts.delete(id);
      }
    }
    if (!ctx.police?.dispatchScene || !ctx.traffic || posts.size>=MAX_PATROLS ||
        (retry-=dt)>0 || ctx.wanted?.stars?.()>0) return;
    for (const fire of incidents) {
      if (posts.has(fire.buildingId) || fire.age<2.5 || fire.phase==='out') continue;
      const eye=ctx.player?.pos ?? ctx.camera?.position;
      if (eye && distance(eye,fire)>360) continue;
      retry=2;
      const route=approach(ctx.traffic,fire,1);
      if (!route || route.walk>55) continue;
      const post=new Cordon(ctx,fire,route);
      post.unit=ctx.police.dispatchScene(post);
      if (!post.unit) continue;
      posts.set(fire.buildingId,post);
      break;
    }
  }
  return {update,reset,dispose() { reset(); disposed=true; }};
}
