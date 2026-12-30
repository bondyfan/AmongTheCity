import { INTERIOR, WALK } from './config.js';
import { hullParts } from './carhull.js';
import { pedestrianAtLevel, sameLevel } from './levelsep.js';
import { PROP } from './pedprops.js';
import { DW } from './dwell.js';
import { escapePosition } from './pedestrian-threat.js';
import { walkHeight } from './characters/walk-cycle.js';

const LOOK = .74;
const R = WALK.radius + .05;
const parts = [];
const ease = t => t*t*(3-2*t);

// Entry time for the swept body against a slightly enlarged vehicle box,
// including reverse and lateral motion. Infinity also covers a parallel miss.
function entry(c,x,z,vx,vz,limit) {
  const dx=x-c.x, dz=z-c.z;
  const a=dx*c.ch-dz*c.sh, b=dx*c.sh+dz*c.ch;
  const u=(vx-c.vx)*c.ch-(vz-c.vz)*c.sh, v=(vx-c.vx)*c.sh+(vz-c.vz)*c.ch;
  const w=c.hw+R, l=c.hl+R;
  if (Math.abs(a)>w+Math.abs(u)*limit || Math.abs(b)>l+Math.abs(v)*limit) return Infinity;
  const x1=u ? (-w-a)/u : -Infinity, x2=u ? (w-a)/u : Infinity;
  const z1=v ? (-l-b)/v : -Infinity, z2=v ? (l-b)/v : Infinity;
  const start=Math.max(0,Math.min(x1,x2),Math.min(z1,z2));
  return start<=Math.min(limit,Math.max(x1,x2),Math.max(z1,z2)) ? start : Infinity;
}

function freeOfPeople(sys,actor,x,y,z,player) {
  if (player && actor!==player && Math.abs(player.y-y)<1 &&
      (player.pos.x-x)**2+(player.pos.z-z)**2<.82**2) return false;
  for (const p of sys.peds) {
    if (p===actor || !pedestrianAtLevel(p,y)) continue;
    if ((p.x-x)**2+(p.z-z)**2<.82**2) return false;
    const d=p.dodge;
    if (d && (d.tx-x)**2+(d.tz-z)**2<.82**2) return false;
  }
  if (sys.busPassengers) for (const p of sys.busPassengers.people) {
    if ((p.x-x)**2+(p.z-z)**2<.82**2 && pedestrianAtLevel(p,y)) return false;
  }
  return true;
}

export class VehicleDodge {
  constructor(sys) {
    this.sys=sys;
    this.seen=new Set();
    this.boxes=[];
  }

  // Build once per frame for the local street, never scan the fleet for
  // every distant walker. world.carHulls reuses its array on collision tests.
  begin(focus,player) {
    const sys=this.sys;
    this.focus=focus;
    this.player=player;
    this.seen.clear();
    this.count=0;
    this.moving=false;
    if (!sys.world?.collide || !sys.world.supportY) return;
    if (sys.playerCar) this.add(sys.playerCar);
    if (sys.cars) for (const car of sys.cars) this.add(car);
    if (sys.hulls) for (const car of sys.hulls) this.add(car);
  }

  add(car) {
    if (!car || this.seen.has(car) || !(car.len>0 && car.wid>0)) return;
    const speed=car.speed || 0, lat=car._lat || 0;
    const reach=28+car.len+(Math.abs(speed)+Math.abs(lat))*LOOK;
    if (Math.abs(car.x-this.focus.x)>reach || Math.abs(car.z-this.focus.z)>reach) return;
    this.seen.add(car);
    const n=hullParts(car,parts);
    const {ch,sh}=parts[0];
    for (let i=0;i<n;i++) {
      const b=this.boxes[this.count++] ??= {};
      Object.assign(b,parts[i]);
      b.vx=-sh*speed+ch*lat;
      b.vz=-ch*speed-sh*lat;
      b.y=car.y;
      b.fast=speed*speed+lat*lat>=16;
      if (b.fast) this.moving=true;
    }
  }

  // Capsule probes cover the whole route, not just the landing. Test
  // traffic throughout the step and for a short time after landing.
  route(actor,x,y,z,tx,tz,duration,hold) {
    const {world}=this.sys;
    const dx=tx-x, dz=tz-z, n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/.16));
    const probe={x,z}, opts={interior:true};
    for (let i=1;i<=n;i++) {
      const px=x+dx*i/n, pz=z+dz*i/n;
      if (actor!==this.player && this.sys.terrain?.blocked?.(px,pz)) return;
      const floor=world.supportY(px,pz,y+INTERIOR.stepUp);
      if (!Number.isFinite(floor) || Math.abs(floor-y)>.24) return;
      y=floor;
      probe.x=px; probe.z=pz;
      opts.aboveY=y+.3; opts.yLo=y+.14; opts.yHi=y+INTERIOR.headroom;
      if (world.collide(probe,R,opts) || !freeOfPeople(this.sys,actor,px,y,pz,this.player)) return;
    }
    for (let i=0;i<this.count;i++) {
      const b=this.boxes[i];
      if (!sameLevel(b.y,y)) continue;
      if (entry(b,x,z,dx/duration,dz/duration,duration)<Infinity ||
          entry(b,tx-b.vx*duration,tz-b.vz*duration,0,0,hold)<Infinity) return;
    }
    return y;
  }

  plan(actor,pos,y,walking,wt) {
    let c, time=Infinity;
    const vx=-Math.sin(actor.heading)*walking, vz=-Math.cos(actor.heading)*walking;
    for (let i=0;i<this.count;i++) {
      const b=this.boxes[i];
      if (!b.fast || !sameLevel(b.y,y)) continue;
      const t=entry(b,pos.x,pos.z,vx,vz,LOOK);
      if (t>0 && t<time) { c=b; time=t; }
    }
    if (!c) return;
    // Perpendicular to actual travel. Project both ends of a skidding
    // vehicle onto that axis before choosing which side can be reached.
    const speed=Math.hypot(c.vx,c.vz), ux=-c.vz/speed, uz=c.vx/speed;
    const edge=Math.abs(c.ch*ux-c.sh*uz)*c.hw+Math.abs(c.sh*ux+c.ch*uz)*c.hl+R+.24;
    const offset=(pos.x-c.x)*ux+(pos.z-c.z)*uz;
    const preferred=Math.sign(offset) || (actor.pid&1 ? -1 : 1);
    for (const sign of [preferred,-preferred]) {
      const length=edge-sign*offset;
      const duration=.15+length*.16;
      if (length<.14 || length>2.25 || duration+.06>time) continue;
      const dx=ux*sign, dz=uz*sign, tx=pos.x+dx*length, tz=pos.z+dz*length;
      if (this.route(actor,pos.x,y,pos.z,tx,tz,duration,LOOK-duration+.35)==null) continue;
      actor.dodge={x:pos.x,z:pos.z,homeX:pos.x,homeZ:pos.z,tx,tz,dx,dz,duration,phase:0,
        back:false,oldSpeed:actor.speed,recheck:wt+duration};
      actor.dodgeAfter=wt+1.35;
      this.sys.reactions.cue(actor,'dodge',c.x,c.z,Math.sign(dx*Math.cos(actor.heading)-dz*Math.sin(actor.heading)) || 1);
      return;
    }
    this.sys.reactions.cue(actor,'cover',c.x,c.z);
    actor.dodgeAfter=wt+.18;
  }

  // Never teleport if something enters the chosen path after take-off.
  move(actor,pos,y,dt) {
    const d=actor.dodge;
    const phase=Math.min(1,d.phase+Math.min(.1,dt)/d.duration);
    const k=ease(phase), x=d.x+(d.tx-d.x)*k, z=d.z+(d.tz-d.z)*k;
    const floor=this.route(actor,pos.x,y,pos.z,x,z,dt,0);
    if (floor==null) { d.phase=1; d.back=false; return y; }
    pos.x=x; pos.z=z;
    d.phase=phase;
    return floor;
  }

  stepPlayer(player,dt,wt,allowed) {
    if (this.lastPlayer && this.lastPlayer!==player) this.lastPlayer.dodge=null;
    this.lastPlayer=player;
    if (!player) return;
    if (!allowed || player.speed>.05 || !player.grounded || !(dt>0) ||
        !this.sys.world?.collide || !this.sys.world.supportY) {
      player.dodge=null;
      return;
    }
    if (!player.dodge && this.moving && !(player.dodgeAfter>wt))
      this.plan(player,player.pos,player.y,0,wt);
    if (!player.dodge) return;
    player.y=this.move(player,player.pos,player.y,dt);
    player.mesh.position.set(player.pos.x,player.y,player.pos.z);
    if (player.dodge.phase===1) player.dodge=null;
  }

  // A driver may park on the old spot. Look for a reachable point a few
  // steps along the same pavement. Do not time out through a blocked route.
  rejoin(p,d,wt,y,lane) {
    d.recheck=wt+.15;
    for (let i=0;i<=(wt>p.dodgeAfter ? 3 : 0);i++) {
      const arc=p.rArc+i*lane;
      if (i && (arc<p.fLo || arc>p.fSpan || p.cross?.some(c=>arc>=c.g0 && arc<=c.g1))) break;
      const q=i && escapePosition(this.sys,p,arc,lane,false);
      const tx=i ? q.x : d.homeX, tz=i ? q.z : d.homeZ;
      const length=Math.hypot(tx-p.x,tz-p.z), duration=.14+length/2.5;
      if (length>3.7 || this.route(p,p.x,y,p.z,tx,tz,duration,.45)==null) continue;
      Object.assign(d,{back:true,tx,tz,arc,x:p.x,z:p.z,dx:(tx-p.x)/(length||1),
        dz:(tz-p.z)/(length||1),phase:0,duration});
      return;
    }
  }

  // Pause only the local arc. The existing rush accounting catches up
  // after a checked return, without advancing the clock or skipping stops.
  stepWalker(p,dt,wt) {
    const sys=this.sys;
    if (!p.dodge && (!this.moving || p.dodgeAfter>wt ||
        (p.x-this.focus.x)**2+(p.z-this.focus.z)**2>23**2)) return false;
    if (p.sidestep || p.passStep || p.boardCar || p.lateS || p.fright || p.motion?.fright ||
        p.dead || p.blend>0 || p.hitCd>0 || p.pose===2 || p.cit?.state?.actOn || !(dt>0) ||
        !sys.world?.collide || !sys.world.supportY) { p.dodge=null; return false; }
    const y=p.gy ?? sys._gy(p.x,p.z);
    if (!p.dodge) {
      if (p.prop===PROP.PRAM || p.arch==='m90' || p.outside) return false;
      this.plan(p,p,y,p.pose ? 0 : p.speed,wt);
      if (!p.dodge) return false;
    }
    const d=p.dodge, a=p.sch && sys._arcAt(p.sch,wt);
    if (a?.kind===DW.GONE) { p.dodge=null; return false; }
    if (a) p.rush=p.rArc-a.arc;
    if (d.phase===1 && !d.back && wt>=d.recheck) this.rejoin(p,d,wt,y,a?.sign ?? p.fDir);
    const ground=d.phase<1 ? this.move(p,p,y,dt) : y;
    if (p.pose!==1) { p.standPose(); p.pose=1; }
    p.stride.at=wt; p.stride.speed=p.speed=0;
    p.gx=p.x; p.gz=p.z; p.gy=ground;
    p.mesh.position.set(p.x,walkHeight(p.mesh.position.y,ground,dt),p.z);
    p.mesh.rotation.y=p.heading;
    sys._noteCrossing(p.cross,p.rArc,a?.sign ?? p.fDir,true,p.x,p.z,ground);
    if (d.back && d.phase===1) {
      p.dodge=null; p.rejoinUntil=wt+1.2;
      p.rArc=d.arc;
      if (p.free) { p.speed=d.oldSpeed; p.fArc=d.arc; }
      else p.rush=d.arc-a.arc;
    }
    return true;
  }
}
