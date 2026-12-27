import { ARMS, validGun } from './armory.js';
import { Hands } from './handguns.js';
import { nowMs } from './worldclock.js';
import { DEFAULT_REGION, regionId } from './regions.js';

// JSON loses the sign of negative zero. Normalize the local copy too.
const vec=v=>[v.x,v.y,v.z].map(x=>Math.round(x*1000)/1000 + 0);
const valid=(v,n)=>Array.isArray(v) && v.length===3 && v.every(x=>Number.isFinite(x) && Math.abs(x)<=n);
const point=([x,y,z])=>({x,y,z});

export function weaponPose(foot) {
  if (!foot?.armed) return;
  const a=foot.arms;
  return [a.slot,Math.round(foot.pitch*1000),Math.round(a.zoom*100),Math.round(a.reloadPhase*100),Math.round(a.draw*100)];
}

export function poseShooter(r,g,dt,sounds) {
  if (!Array.isArray(g) || g.length!==5 || !validGun(g[0]) ||
      !g.every(Number.isInteger) || Math.abs(g[1])>1600 || g.slice(2).some(x=>x<0 || x>100)) return r.hands?.hide();
  const [slot,pitch,zoom,phase,draw]=g;
  if (r.warmed!==slot) { sounds?.draw(ARMS[slot]); r.warmed=slot; }
  const hands=r.hands??=new Hands();
  r.kick=Math.max(0,(r.kick||0)-dt*.11);
  hands.pose({_cit:r.cit},{slot,gun:ARMS[slot],kick:r.kick,zoom:zoom/100,draw:Math.min(24,draw)/100,reloadPhase:phase/100},pitch/1000);
}

let sequence=0;
export function combatEvent(slot,start,end,hit,indoors) {
  return {type:'shot',slot,start:vec(start),end:vec(end),inside:!!indoors,
    ...(validGun(slot) ? {at:Math.round(nowMs()),seq:++sequence} : {}),
    ...(hit && hit.material ? {mat:hit.material,normal:vec(hit.normal??hit.direction),
      stage:hit.paneStage||0,flat:!!hit.puncture} : {})};
}

// Both roles observe the same rounded barrel and final world point, even
// for a scoped camera, a shotgun pattern or a shot through a car window.
export function streetShot(ev,foot,sender=foot) {
  if (!validGun(ev.slot)) return;
  const a=point(ev.start), at=ev.at ?? Math.round(nowMs());
  const id=[at,ev.seq ?? 0,a.x,a.z].join('/');
  const shot={id,...a,end:point(ev.end),at,occupant:ev.occupant===true};
  const peds=foot.combat.peds;
  foot.traffic?.onGunfire?.(shot);
  peds?.onGunfire?.(shot);
  // Voices and animals respond once per burst, independently per shooter.
  if (sender.bangAt==null || at-sender.bangAt>=2800 || at<sender.bangAt-1200) {
    sender.bangAt=at;
    peds?.onBang?.(a.x,a.z,38);
  }
}

// WebSocket preserves order. Keep the watermark on the sender's live
// avatar, so a reconnect cannot inherit the previous connection's serial.
function freshShot(ev,r) {
  const now=nowMs();
  if (ev.at===undefined && ev.seq===undefined) {
    // Older clients have no serial. Only collapse immediate identical
    // copies, never the next round (the fastest interval is 68 ms).
    const key=[ev.slot,...ev.start,...ev.end].join('/');
    if (r.oldShot===key && now-r.oldShotAt<45) return false;
    r.oldShot=key;
    r.oldShotAt=now;
    return true;
  }
  if (!Number.isSafeInteger(ev.at) || ev.at<now-1000 || ev.at>now+200 ||
      !Number.isSafeInteger(ev.seq) || ev.seq<1 || (r.shotSeq>=ev.seq && r.shotJoined===r.state?.joined)) return false;
  r.shotSeq=ev.seq;
  r.shotJoined=r.state?.joined;
  return true;
}

// Feedback and bystanders only. Do not replay a hit or report a crime.
export function hearShot(ev,r,foot,player) {
  if (!r || !foot || (ev.slot!==0 && !validGun(ev.slot)) || !valid(ev.start,1e6) || !valid(ev.end,1e6)) return;
  if ((ev.rg??DEFAULT_REGION)!==regionId() || (r.state?.rg??DEFAULT_REGION)!==regionId()) return;
  const a=point(ev.start),b=point(ev.end),gun=ARMS[ev.slot];
  const dx=b.x-a.x,dy=b.y-a.y,dz=b.z-a.z,n=Math.hypot(dx,dy,dz);
  if (n>(gun?.range??3)+3 || n<.001 || Math.hypot(a.x-r.x,a.z-r.z)>20 ||
      Math.hypot(a.x-player.pos.x,a.z-player.pos.z)>430) return;
  if (gun) {
    if (!freshShot(ev,r)) return;
    r.kick=gun.kick;
    foot.sounds.fire(gun,a,!!ev.inside,true);
    if (!gun.rocket) foot.fx.fire(a,b,gun.key!==2,Math.atan2(-dx,-dz));
    streetShot(ev,foot,r);
    foot.world?.interiors?.palac?.visitors?.panic(a);
  }
  if (typeof ev.mat==='string' && /^(metal|glass|wood|concrete|brick|asphalt|water|snow|earth|rubber)$/.test(ev.mat) && valid(ev.normal,1.1))
    foot.fx.impact({point:b,material:ev.mat,direction:{x:dx/n,y:dy/n,z:dz/n},
      normal:point(ev.normal),paneStage:[1,2,3].includes(ev.stage)?ev.stage:0,puncture:ev.flat===true},!gun);
}
