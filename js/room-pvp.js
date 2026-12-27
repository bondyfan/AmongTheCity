import { ARMS, validGun } from './armory.js';
import { Line3, Vector3 } from '../libs/three.module.js';
import { pointAt, segment, trace } from './foot-trace.js';
import { poseSurfaces, surfaceRay } from './room-pvp-surface.js';
import { nowMs } from './worldclock.js';
import { DEFAULT_REGION, regionId } from './regions.js';
import { takeShot } from './player-hit/feedback.js';

// All timestamps use the ping-corrected clock, independent of the time of day.
const fresh = (at, now) => Number.isSafeInteger(at) && at >= now-1000 && at <= now+200;
const here = packet => (packet.rg ?? DEFAULT_REGION) === regionId();
const vector = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const point = ([x,y,z]) => ({x,y,z});
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

const xyz = v => [v.x,v.y,v.z];

// Only an occupied passenger seat can extend the walking shot protocol.
// The signed direction is checked against the raised hand, independently
// of the cosmetic grip position. Cover and avatar contact are checked below.
export function validPassengerShot(r, slot, from, to) {
  const {veh,back,grip}=r.state;
  if (!veh && !back) return true;
  if (!r.seated || !Array.isArray(grip) || grip.length!==9 || grip[0]!==slot ||
      Math.abs(grip[1])!==1 || !grip.every(Number.isInteger) || !vector(from) || !vector(to)) return false;
  const heading=veh ? veh.h : r.h;
  if (!Number.isFinite(heading)) return false;
  const dx=to[0]-from[0], dz=to[2]-from[2], margin=.1*Math.hypot(dx,dz);
  const c=Math.cos(heading), s=Math.sin(heading);
  const outward=(dx*c-dz*s)*grip[1] > margin;
  if (!veh) return !!r.backSeat && Array.isArray(back) && back.length===3 &&
    (outward || dx*s+dz*c>margin);
  if (!outward || !Number.isInteger(veh.st) || veh.st<1 || veh.st>7) return false;
  if (veh.k==='heli') return veh.st===1 && !!veh.ho && grip[1]===1;
  return veh.k==='car';
}

// Validate the rendered root separately from the contact. Never slide the
// target along its history to make an otherwise missed shot connect.
function drawnRoot(sample,prev,shot) {
  const {root}=sample;
  if (shot.root===undefined) return root;
  if (!vector(shot.root)) return;
  const drawn=new Vector3().fromArray(shot.root);
  if (root.distanceTo(drawn)<.01) return drawn; // centimetre network positions
  if (!prev) return;
  const dt=sample.time-prev.time, travel=root.distanceTo(prev.root);
  if (dt>200 || travel<.01 || travel>dt*.018+.1) return;
  // NetCity eases between 10 Hz packets and predicts horizontal movement
  // by at most half a second. A discontinuity must never bridge a teleport.
  const lead=Math.max(0,Math.min(500,shot.time-shot.sample+50));
  const ahead=root.clone().sub(prev.root).setY(0).multiplyScalar(lead/dt).add(root);
  const line=new Line3(), nearest=new Vector3();
  for (const [a,b] of [[prev.root,root],[root,ahead]]) {
    if (a.equals(b)) continue;
    line.set(a,b).closestPointToPoint(drawn,true,nearest);
    if (drawn.distanceTo(nearest)<.085) return drawn;
  }
}

function contact(history,shot,start,end,gun) {
  const i=history.findIndex(h=>h.time===shot.sample);
  if (i<0) return;
  const sample=history[i], root=drawnRoot(sample,history[i-1],shot);
  if (!root || distance(root,end)>2.6) return;
  const shift=sample.root.clone().sub(root);
  const cast=(o,d,limit)=>surfaceRay(sample.surfaces,new Vector3().copy(o).add(shift),d,limit);
  // The wire endpoint is rounded to millimetres. Use the unrounded sight
  // point to reconstruct the shoulder direction even for a grazing shot.
  const length=distance(start,end);
  let goal=end, sight;
  // An old shoulder-only AWP event cannot prove that the reticle hit.
  if (gun===ARMS[3] || shot.eye!==undefined || shot.goal!==undefined || shot.root!==undefined) {
    if (!vector(shot.eye) || !vector(shot.goal) || !vector(shot.root)) return;
    const eye=point(shot.eye);
    goal=point(shot.goal);
    sight={eye,...segment(eye,goal)};
    if (!(distance(eye,start)<3 && sight.length>.001 && sight.length<=gun.range+4.001)) return;
    const visible=cast(eye,sight.dir,sight.length+.08);
    if (!visible || Math.abs(visible.distance-sight.length)>.08) return;
  }
  const path=segment(start,goal);
  if (!(path.length>=length-.026 && distance(pointAt(start,path.dir,length),end)<.001)) return;
  // Pose phases on the two machines may differ slightly in depth. Neither
  // ray gets any lateral padding, and the first actual triangle owns the zone.
  const hit=cast(start,path.dir,Math.min(gun.range,length+.08));
  if (hit?.kind!==shot.zone || Math.abs(hit.distance-length)>.08) return;
  return {root,dir:path.dir,distance:hit.distance,sight};
}

// Public gunfire only. Never register peers as melee, loot or NPC targets.
export class RoomPvp {
  constructor(net,foot,vitals,publicPlay,clock=nowMs) {
    Object.assign(this,{net,foot,vitals,publicPlay,clock});
    this.history = [];
    this.pending = new Map();
    this.seen = new WeakMap();
    this.sequence = 0;
    vitals.onRevive(() => this.clear());
  }

  clear() {
    this.history.length = 0;
    this.pending.clear();
  }

  // Called only for outgoing state packets. A hit has to name a pose this
  // connection actually published in the current life, before the trigger.
  sample(player) {
    if (!this.publicPlay() || this.vitals.down()) return this.clear();
    const time = this.lastSample = Math.max(Math.round(this.clock()),(this.lastSample ?? 0)+1);
    const mesh = player.mesh;
    const root = mesh.getWorldPosition(mesh.position.clone());
    this.history.push({time,root,surfaces:poseSurfaces(player._cit)});
    if (this.history.length > 24) this.history.shift();
    for (const [id,p] of this.pending) if (time-p.time>2200) this.pending.delete(id);
    return time;
  }

  steadyAim(gun) {
    return gun===ARMS[3] && this.net.online && this.publicPlay() && !this.vitals.down();
  }

  tracePeer(p,o,d,max,sighted) {
    const at=p.mesh.position;
    if (Math.abs((at.x-o.x)*d.z-(at.z-o.z)*d.x)>2 ||
        Math.abs(at.y-o.y)>2.6+Math.abs(d.y)*max) return;
    const surfaces=sighted?.surfaces ?? (p.surfaces=poseSurfaces(p.cit));
    return surfaceRay(surfaces,o,d,max);
  }

  // foot-trace queries this source for both camera and shoulder. The mesh
  // includes the drawn seat anchor, walking pose, aim and avatar scale.
  nearest(x,z,range,want) {
    const now = this.clock();
    if (!this.publicPlay() || this.vitals.down() || !this.net.online) return;
    for (const r of this.net.remotes.values()) {
      const s = r.state, mesh = r.cit?.group;
      if (!mesh?.visible || r.uid===this.net.uid || !Number.isSafeInteger(s?.joined) ||
          s.down || s.aid || !here(s) || !fresh(s.pvp,now) || Math.hypot(r.x-x,r.z-z)>range) continue;
      want({peer:r,mesh,cit:r.cit});
    }
  }

  attach(ev,hit,origin,hits=1) {
    const r = hit.object.peer, time = Math.round(this.clock()), id = ++this.sequence;
    ev.pvp = {id,time,world:this.net.net.code,joined:this.net.net.joined,
      target:r.uid,entered:r.state.joined,sample:r.state.pvp,zone:hit.kind,
      origin:[origin.x,origin.y,origin.z],...(hits>1 ? {hits} : {})};
    // Keep the impact in the avatar's frame while the other client checks it.
    const mesh = hit.object.mesh;
    if (hit.sight) Object.assign(ev.pvp,{root:mesh.getWorldPosition(new Vector3()).toArray(),
      eye:xyz(hit.sight.eye),goal:xyz(hit.sight.goal)});
    const local = mesh.worldToLocal(new Vector3().copy(hit.point));
    const dir = new Vector3().copy(hit.direction).transformDirection(mesh.matrixWorld.clone().invert());
    this.pending.set(id,{r,time,hit,local,dir});
  }

  // WebSocket preserves order. Consume each serial once per sender session,
  // even when a blocked hit is delivered again after the cover disappears.
  receive(ev,player) {
    const {net,foot,vitals} = this, r = net.remotes.get(ev.from), s = r?.state;
    const p = ev.pvp, now = this.clock();
    if (!p || !net.online || !this.publicPlay() || !s || s.down || s.aid ||
        ev.from===net.uid || !here(s) || !here(ev) ||
        p.world!==net.net.code || !Number.isSafeInteger(p.joined) || p.joined!==s.joined ||
        !fresh(p.time,now) || !fresh(s.pvp,p.time) || !fresh(p.sample,p.time) ||
        !Number.isSafeInteger(p.id) || p.id<1 || !validGun(ev.slot) || ARMS[ev.slot].rocket ||
        !Number.isInteger(p.hits??1) || (p.hits??1)<1 || (p.hits??1)>(ARMS[ev.slot].pellets??1) ||
        !Array.isArray(s.gun) || s.gun[0]!==ev.slot || !validPassengerShot(r,ev.slot,p.origin,ev.end) || ev.mat ||
        !['body','head'].includes(p.zone) || !vector(p.origin) || !vector(ev.start) || !vector(ev.end)) return false;
    const last = this.seen.get(r);
    if (last?.joined===p.joined && p.id<=last.id) return false;
    this.seen.set(r,{joined:p.joined,id:p.id});
    if (p.target!==net.uid) return true; // bystander's flash and sound
    if (p.entered!==net.net.joined || vitals.down()) return false;

    const gun = ARMS[ev.slot], start = point(p.origin), end = point(ev.end);
    const length = distance(start,end);
    if (!(length>.001 && length<=gun.range+.002) || distance(start,point(ev.start))>1.46 ||
        !(Math.hypot(start.x-s.x,start.z-s.z)<2 && Math.abs(start.y-s.y-1.4)<1)) return false;
    const hit = contact(this.history,p,start,end,gun);
    if (!hit) return false;
    // Check the original shoulder segment against local cover, including
    // intact glass. Never apply a second impact or select another victim.
    let cars = foot.cars();
    if (player.inCar && !cars.includes(player.inCar)) cars = [...cars,player.inCar];
    if (trace(foot.world,start,hit.dir,Math.max(length,hit.distance)-.002,cars)) return false;
    const sight=hit.sight;
    if (sight && !s.veh && !s.back && trace(foot.world,sight.eye,sight.dir,sight.length-.002,cars)) return false;
    // Keep the accepted wound at the same offset on a moving target.
    // Only the visual point moves. Cover and range used the wire segment.
    const head = p.zone==='head';
    const anchor = player.mesh.getWorldPosition(new Vector3());
    const at = { x:end.x+anchor.x-hit.root.x, y:end.y+anchor.y-hit.root.y, z:end.z+anchor.z-hit.root.z };
    const damage = takeShot(vitals, head ? vitals.hpMax() : gun.damage*(p.hits??1),
      this.feedback, 'pvp', start, at, player.inCar);
    // An acknowledgement paints a wound on the shooter's client. A vest
    // taking the entire hit only produces the local armour cue.
    if (damage) net.net.sendEvent({type:'pvp-hit',id:p.id,joined:p.joined,down:vitals.down()},ev.from);
    return true;
  }

  confirm(ev) {
    const p = this.pending.get(ev.id);
    if (!p || !here(ev) || ev.joined!==this.net.net.joined || this.clock()-p.time>2200 ||
        p.r!==this.net.remotes.get(ev.from) || typeof ev.down!=='boolean') return;
    this.pending.delete(ev.id);
    const {point:q,kind,object} = p.hit;
    // Preserve the text report without lighting the shooter's contact marker.
    this.foot.hud.feedback(ev.down ? 'Sražen' : kind==='head' ? 'Zásah hlavy' : 'Zásah');
    if (object.mesh===p.r.cit?.group) {
      const point = object.mesh.localToWorld(p.local);
      const direction = p.dir.transformDirection(object.mesh.matrixWorld);
      this.foot.combat.fx?.blood?.(point.x,point.y,point.z,direction.x,direction.z,1,
        {...p.hit,point,direction});
    }
    // Count the same peer once without turning them into a local NPC caller.
    this.foot.report(ev.down ? 'zabiti' : 'postreleni',q.x,q.z,null,p.r);
  }
}
