import { ARMS, validGun } from './armory.js';
import { Line3, Vector3 } from '../libs/three.module.js';
import { segment, trace } from './foot-trace.js';
import { nowMs } from './worldclock.js';
import { DEFAULT_REGION, regionId } from './regions.js';
import { takeShot } from './player-hit/feedback.js';

// All timestamps use the ping-corrected clock, independent of the time of day.
const fresh = (at, now) => Number.isSafeInteger(at) && at >= now-1000 && at <= now+200;
const here = packet => (packet.rg ?? DEFAULT_REGION) === regionId();
const vector = a => Array.isArray(a) && a.length === 3 && a.every(Number.isFinite);
const point = ([x,y,z]) => ({x,y,z});
const distance = (a,b) => Math.hypot(a.x-b.x,a.y-b.y,a.z-b.z);

// Peers render a smoothed pose between 10 Hz updates. Accept movement along
// a short segment at running speed, never the gap across a teleport.
function nearPose(history,shot,end) {
  const head = shot.zone==='head';
  const line = new Line3(), nearest = new Vector3();
  const near = pos => head ? distance(end,pos)<.46 :
    end.y>pos.y-.15 && end.y<pos.y+2.1 && Math.hypot(end.x-pos.x,end.z-pos.z)<.91;
  let prev, best, error = Infinity;
  function consider(pos) {
    if (!near(pos)) return;
    const gap = distance(end,pos);
    if (gap < error) { best = pos.clone(); error = gap; }
  }
  for (const pose of history) {
    if (pose.time<shot.sample-180 || pose.time>shot.time+150) continue;
    const pos = head ? pose.head : pose.root;
    if (pose.time===shot.sample && near(pos)) return pos;
    consider(pos);
    if (prev) {
      const gap = pose.time-prev.time;
      const from = head ? prev.head : prev.root;
      const length = distance(from,pos);
      if (gap<=200 && length>0 && length<=gap*.018+.1)
        consider(line.set(from,pos).closestPointToPoint(end,true,nearest));
    }
    prev = pose;
  }
  return best;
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
    const head = player._cit?.joints?.().head ?? root.clone().setY(root.y+1.55);
    this.history.push({time,root,head});
    if (this.history.length > 24) this.history.shift();
    for (const [id,p] of this.pending) if (time-p.time>2200) this.pending.delete(id);
    return time;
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
        !Array.isArray(s.gun) || s.gun[0]!==ev.slot || s.veh || ev.mat ||
        !['body','head'].includes(p.zone) || !vector(p.origin) || !vector(ev.start) || !vector(ev.end)) return false;
    const last = this.seen.get(r);
    if (last?.joined===p.joined && p.id<=last.id) return false;
    this.seen.set(r,{joined:p.joined,id:p.id});
    if (p.target!==net.uid) return true; // bystander's flash and sound
    if (p.entered!==net.net.joined || vitals.down() || !this.history.some(h=>h.time===p.sample)) return false;

    const gun = ARMS[ev.slot], start = point(p.origin), end = point(ev.end);
    const {dir,length} = segment(start,end);
    if (!(length>.001 && length<=gun.range+.002) || distance(start,point(ev.start))>1.46 ||
        !(Math.hypot(start.x-s.x,start.z-s.z)<2 && Math.abs(start.y-s.y-1.4)<1)) return false;
    const pose = nearPose(this.history,p,end);
    if (!pose) return false;
    // Check the original shoulder segment against local cover, including
    // intact glass. Never apply a second impact or select another victim.
    let cars = foot.cars();
    if (player.inCar && !cars.includes(player.inCar)) cars = [...cars,player.inCar];
    if (trace(foot.world,start,dir,length-.002,cars)) return false;
    // Keep the accepted wound at the same offset on a moving target.
    // Only the visual point moves. Cover and range used the wire segment.
    const head = p.zone==='head';
    const anchor = player.mesh.getWorldPosition(new Vector3());
    if (head) anchor.copy(player._cit?.joints?.()?.head ?? anchor.setY(anchor.y+1.55));
    const at = { x:end.x+anchor.x-pose.x, y:end.y+anchor.y-pose.y, z:end.z+anchor.z-pose.z };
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
