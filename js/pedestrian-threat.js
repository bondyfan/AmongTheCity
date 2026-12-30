import { WORLD_EPOCH_MS } from './config.js';
import { hash32, rnd01 } from './crowdsites.js';
import { sameLevel } from './levelsep.js';
import { PROP } from './pedprops.js';
import { DW } from './dwell.js';
import { groupPose } from './pedestrian-groups.js';
import { stepWalker, walkHeight } from './characters/walk-cycle.js';

// dir +/-1 runs along the existing footway. Stay on the same lateral
// line even when turning back, so a change of mind cannot cross a kerb.
const DUCK = 0, STARTLE = 2;
const trait = (p, salt) => rnd01(hash32(p.pid, salt));
const runSpeed = p => (p.arch==='m60' || p.arch==='f60' ? 2.8 : 3.65)+1.4*trait(p,58);
const radius = (p, q) => Math.hypot(p.x-q.x, p.z-q.z);
const point = p => p && Number.isFinite(p.x) && Number.isFinite(p.y) && Number.isFinite(p.z);
const available = p => p.state === 'walk' && !p.dead && !p.carried && !p.fall && !p.sidestep &&
  !(p.hp < 100 || p.hitCd > 0 || p.blend > 0 || p.pose === 2 || p.cit?.state?.actOn) &&
  !p.boardCar && !p.lateS && !!p.steps?.length;

function solid(sys, x, y, z) {
  const w = sys.world;
  return (w?.buildingHitAt ? w.buildingHitAt(x,y,z) : sys._inBuilding(x,z)) || w?.solidAt?.(x,y,z);
}

// A sound behind masonry can startle. The body on the other side cannot
// see the muzzle or the driver. This is a sight test, never a weapon trace.
function visible(sys, eye, q) {
  const dx=q.x-eye.x, dy=q.y-eye.y, dz=q.z-eye.z, d=Math.hypot(dx,dy,dz);
  if (!sameLevel(eye.y,q.y,Math.hypot(dx,dz))) return false;
  if (d<.2) return true;
  const dir={x:dx/d,y:dy/d,z:dz/d};
  const w=sys.world;
  if (w?.interiors?.traceImpact?.(eye,dir,d-.08)) return false;
  const n=Math.ceil(d/.5);
  for (let i=1;i<n;i++) {
    const t=i/n, x=eye.x+dx*t, y=eye.y+dy*t, z=eye.z+dz*t;
    if (i%4===1 && sys.terrain?.heightAt(x,z)>y) return false;
    if (w?.interiors?.traceImpact && w.buildingHitAt) {
      if (w.buildingHitAt(x,y,z,true) || w.antiStrike?.solid(x,y,z) || w.oldSquare?.solidAt(x,y,z)) return false;
    } else if (solid(sys,x,y,z)) return false;
  }
  return true;
}

// The nearest point is on the finite segment. Shooting skywards or
// stopping in a wall does not put people down the street in the line of fire.
function danger(sys, p, a) {
  const b=a.end, dx=b.x-a.x, dy=b.y-a.y, dz=b.z-a.z;
  const y=p.gy ?? sys._gy(p.x,p.z);
  const t=Math.max(0,Math.min(1,((p.x-a.x)*dx+(y+1.15-a.y)*dy+(p.z-a.z)*dz)/(dx*dx+dy*dy+dz*dz || 1)));
  const near={x:a.x+dx*t,y:a.y+dy*t,z:a.z+dz*t};
  const pass=Math.hypot(near.x-p.x,near.z-p.z,near.y-y-1.15);
  const muzzle=radius(p,a), end=radius(p,b);
  const heard=muzzle<38 && Math.abs(a.y-y-1.4)<7;
  const witness=a.occupant && end<26 && Math.abs(b.y-y-1.2)<5;
  if (!heard && !witness && pass>5) return;
  const eye={x:p.x,y:y+1.45,z:p.z};
  let q=a;
  if (pass<5 && pass+.5<Math.min(end,muzzle)) q=near;
  else if ((witness || pass<5) && end<muzzle) q=b;
  const d=radius(p,q);
  if (!visible(sys,eye,q)) {
    if (heard && muzzle<18) return {q,level:muzzle<6 ? 1 : 0};
    return;
  }
  const facing=(p.x-q.x)*Math.sin(p.heading)+(p.z-q.z)*Math.cos(p.heading)>-.25*d;
  if (pass<4 || d<9 || (witness && (facing || d<15))) return {q,level:2};
  if (d<(facing ? 24 : 15)) return {q,level:1};
  if (heard && (facing || d<30)) return {q,level:0};
}

function position(sys,p,arc,lane,ground=true) {
  const q={}, flow=p.sch?.flow ?? p.trailFlow;
  if (flow) groupPose(flow,arc,lane,q);
  else sys._walkPose(p.steps,arc,lane,p.side*sys._latK(p.tight,arc,lane),p.fSpan,q,p.bay);
  if (ground) {
    const way=sys._way?.(p.steps,arc);
    q.y=sys.terrain?.fit?.(q,way)===false ? NaN : sys._gy(q.x,q.z,way);
  }
  return q;
}

export { position as escapePosition };

function trafficAt(sys,q) {
  if (sys.playerCar && sys._overCar(sys.playerCar,q.x,q.z,q.y)) return true;
  const moving=sys._useGrid ? sys._movingCars.at(q) : sys.cars;
  const parked=sys._useGrid ? sys._parkedCars.at(q) : sys.hulls;
  if (moving) for (const c of moving) if (sys._overCar(c,q.x,q.z,q.y)) return true;
  if (parked) for (const c of parked) if (sys._overCar(c,q.x,q.z,q.y)) return true;
  return false;
}

function safe(sys,p,arc,q,from,live=false) {
  if (!point(q) || Math.abs(q.y-from.y)>.26+.38*radius(q,from)) return false;
  if (p.cross?.some(c=>arc>=c.g0-.42 && arc<=c.g1+.42)) return false;
  let i=p.steps.length-1;
  while (i && p.steps[i].base>arc) i--;
  const r=p.steps[i].r;
  if (sys.drive.on(q.x,q.z,r.l,.23,!!r.br) || trafficAt(sys,q) || solid(sys,q.x,q.y+.85,q.z)) return false;
  const w=sys.world;
  // Fence and tree colliders push their probe, never the walker's actual feet.
  const probe={x:q.x,z:q.z}, opts={aboveY:q.y+.3,yLo:q.y+.14,yHi:q.y+1.6,interior:true};
  if (live && w?.collide) return !w.collide(probe,.31,opts);
  return !w?.gardens?.contacts?.collide(probe,.31,opts) && !w?.gardenContacts?.collide(probe,.31,opts) &&
    !w?.trunks?.collide(probe,.31,q.y) && !w?.poles?.collide(probe,.31,q.y);
}

// Refuse the wrong direction even if the safe direction ends at a wall.
// Probe both signs before committing and check the next stride again live.
function route(sys,p,threat,shot,arc,lane) {
  const base=radius(p,threat);
  let best=0, dir=DUCK;
  for (const sign of [lane,-lane]) {
    let prev={x:p.x,z:p.z,y:p.gy ?? sys._gy(p.x,p.z)}, score=0;
    for (let n=1;n<=10;n++) {
      const next=arc+n*.45*sign;
      if (next<p.fLo || next>p.fSpan) break;
      const q=position(sys,p,next,lane);
      if (radius(q,prev)>.85 || !safe(sys,p,next,q,prev)) break;
      const gain=radius(q,threat)-base;
      const away=radius(q,shot)-radius(p,shot);
      if (gain<-.05 || away<-.25) break;
      if (n>=4 && gain>.1) score=gain+.09*n+.4*away;
      prev=q;
    }
    if (score>best) { best=score; dir=sign; }
  }
  if (dir===DUCK) return {dir,left:0};
  // A path can turn back towards the shooter beyond the first corner.
  // End the sprint before that turn. Replicate this distance with the pose.
  let left=8+trait(p,38)*8;
  for (let step=4.5;step<left;step+=.45) {
    const next=arc+step*dir;
    if (next<p.fLo || next>p.fSpan) break;
    const q=position(sys,p,next,lane,false);
    if (radius(q,threat)<base || radius(q,shot)<radius(p,shot)-.25) left=step-.45;
  }
  return {dir,left};
}

export function hearGunfire(sys,shot) {
  if (!point(shot) || !point(shot.end) || !Number.isFinite(shot.at) ||
      typeof shot.id!=='string' || !shot.id || shot.id.length>160) return;
  const now=sys.now(), at=(shot.at-WORLD_EPOCH_MS)/1000;
  if (now-at>2 || at-now>.5) return;
  const seen=sys._heardShots ??= new Set();
  if (seen.has(shot.id)) return;
  if (seen.size>=128) seen.delete(seen.values().next().value);
  seen.add(shot.id);
  sys.reactions?.event('shot',shot.x,shot.z,30,shot.y);
  if (radius(shot,shot.end)>13) sys.reactions?.event('shot',shot.end.x,shot.end.z,7,shot.end.y);
  for (const p of sys.peds) {
    if (!available(p)) continue;
    const old=p.fright;
    if (old && at<old.start) continue;
    const arc=p.free ? p.fArc : p.rArc;
    if (p.cross?.some(c=>arc>=c.g0 && arc<=c.g1)) continue; // finish crossing
    const risk=danger(sys,p,shot);
    if (!risk) continue;
    // Keep the first reflex and footfall through a burst. A new, closer
    // shot can still turn a startle into an escape.
    if (old && old.until>at && (old.dir!==STARTLE || risk.level===0)) {
      old.until=Math.min(old.start+7.5,Math.max(old.until,at+(old.dir===STARTLE ? .65 : 2.4)));
      // A second gun ahead can close the only escape behind the first one.
      // Take cover here instead of turning back towards the original shot.
      if (risk.level===2 && old.left>0) {
        const next=Math.max(p.fLo,Math.min(p.fSpan,arc+old.dir*.75));
        const q=position(sys,p,next,old.lane,false);
        if (radius(q,risk.q)<radius(p,risk.q)-.25 || radius(q,shot)<radius(p,shot)-.25) old.left=0;
      }
      continue;
    }
    const a=p.sch && sys._arcAt(p.sch,now);
    if (a && a.kind!==DW.WALK && a.kind!==DW.KERB && !p.rush) continue;
    const lane=old?.lane ?? (p.free ? p.fDir : a.sign);
    const mobile=p.prop!==PROP.PRAM && p.arch!=='m90' && Math.abs(p.rush)<27;
    const run=mobile && (risk.level===2 || (risk.level===1 && trait(p,17)>.56 && radius(p,risk.q)>6));
    const {dir,left}=run ? route(sys,p,risk.q,shot,arc,lane) : {dir:risk.level===0 ? STARTLE : DUCK,left:0};
    let duration=(dir===STARTLE ? .52 : dir===DUCK ? 1.65 : 4.1)*(1+trait(p,82)*.55);
    if (left) duration=Math.max(duration,1.42+(left+.8)/runSpeed(p));
    p.fright={start:at,until:at+duration,dir,lane,left};
    p.calm=0;
  }
}

// Reset the base each frame. Flex thighs and shins by their actual lengths
// so the pelvis lowers without sliding either foot across the pavement.
function shelter(p,k) {
  p.standPose();
  const j=p.cit?.parts;
  if (!j?.footL || k<=0) return;
  const thigh=-j.kneeL.position.y, shin=-j.footL.position.y;
  const bend=.79*k, back=Math.asin(Math.min(.96,Math.sin(bend)*thigh/shin));
  j.body.position.y=thigh*(Math.cos(bend)-1)+shin*(Math.cos(back)-1);
  j.torso.rotation.x-=.55*k;
  j.chest.rotation.x-=.14*k;
  j.head.rotation.x-=.28*k;
  for (const side of ['L','R']) {
    j['leg'+side].rotation.x=bend;
    j['knee'+side].rotation.x=-bend-back;
    j['foot'+side].rotation.x=back;
    if (p.cit.hold?.[side]) continue;
    j['arm'+side].rotation.set(1.05*k,0,(side==='L' ? -.48 : .48)*k);
    j['elbow'+side].rotation.x=2.24*k;
  }
}

export function cancelFright(p) {
  if (!p.fright) return;
  p.fright=null;
  p.shelterAt=null;
  p.calm=0;
  if (p.free) p.speed=1.35;
  if (p.pose===1) p.standPose();
}

const smooth=x=>x<=0 ? 0 : x>=1 ? 1 : x*x*(3-2*x);
const ramp=t=>t<=0 ? 0 : t>=.32 ? t-.16 : t*t/.64;

// Brake over the final step. Integrate in distance so a slow frame and
// several fast ones arrive at the same spot.
function advance(left,ds) {
  const stop=.8, free=Math.max(0,left-stop);
  if (ds<=free) return ds;
  const root=Math.max(0,Math.sqrt(left-free)-(ds-free)/(2*Math.sqrt(stop)));
  return left-root*root;
}

// This branch owns only temporary motion. Injury, the timetable itself,
// bus reservations and the generic panic code all keep their own state.
export function stepFright(sys,p,dt,wt) {
  const s=p.sch, m=p.motion;
  let arc=p.free ? p.fArc : p.rArc;
  let since=p.stride.at;
  if (s && m && p.frightSample!==m && sys.street?.frame?.sets[1].get(s.key)===m && wt-m.time<.6) {
    p.frightSample=m;
    if (!m.fright && p.fright && m.time>p.fright.start+.3) {
      // Allow time for the shot to reach the sender, then accept an ordinary
      // walking sample too. StreetRoom already installed the signed offset.
      cancelFright(p);
      return false;
    }
    if (m.fright?.until>wt && available(p) && (!p.fright || m.time>=p.fright.start-.03)) {
      // Rebase at the authority's sample, then follow the path round bends.
      // m.arc is a signed offset, not the distance along the entire walk.
      p.fright={...m.fright};
      arc=Math.max(p.fLo,Math.min(p.fSpan,sys._arcAt(s,m.time).arc+m.arc));
      const way=sys._way?.(p.steps,arc), sample={x:m.x,z:m.z};
      if (sys.terrain?.fit?.(sample,way)!==false) {
        p.x=sample.x; p.z=sample.z; p.gy=sys._gy(p.x,p.z,way);
      }
      since=m.time;
    }
  }
  const f=p.fright;
  if (!f) return false;
  const a=s && sys._arcAt(s,wt);
  if (!available(p) || wt>=f.until || wt<f.start-.5 || a?.kind===DW.GONE ||
      (s && Math.abs(arc-a.arc)>45)) {
    p.rejoinUntil=wt+1;
    cancelFright(p);
    return false;
  }
  const age=wt-f.start, delay=.2+.32*trait(p,45);
  const speed=runSpeed(p);
  const elapsed=Math.max(0,Math.min(.6,wt-since));
  const run=age-delay;
  const ds=speed*(ramp(run)-ramp(run-elapsed));
  let remaining=advance(f.left,ds), moved=0, ground=p.gy ?? sys._gy(p.x,p.z);
  const moving=Math.abs(f.dir)===1;
  while (moving && remaining>.00001) {
    const stride=Math.min(.22,remaining), next=arc+stride*f.dir;
    const q=position(sys,p,Math.max(p.fLo,Math.min(p.fSpan,next)),f.lane);
    if (next<p.fLo || next>p.fSpan || radius(q,p)>stride+.18 ||
        !safe(sys,p,next,q,{x:p.x,z:p.z,y:ground},true)) { f.left=0; break; }
    arc=next;
    p.x=q.x; p.z=q.z; ground=q.y;
    moved+=stride; remaining-=stride; f.left-=stride;
  }
  if (f.left<.00001) f.left=0;
  p.calm=f.until-wt;
  p.rArc=arc;
  if (p.free) p.fArc=arc;
  else p.rush=arc-a.arc;
  if (moving && f.left>0) {
    const look=position(sys,p,Math.max(p.fLo,Math.min(p.fSpan,arc+.6*f.dir)),f.lane,false);
    sys._face(p,look.dx*f.dir*f.lane,look.dz*f.dir*f.lane,dt,moved>0);
  } else {
    const h=m?.fright && p.frightSample===m ? m.h : p.heading;
    sys._face(p,-Math.sin(h),-Math.cos(h),dt,false);
  }
  p.stride.at=wt;
  p.speed=elapsed>0 ? moved/elapsed : moving && f.left>0 ? m?.v ?? p.speed : 0;
  p.pace=p.speed;
  if (p.speed>0) {
    p.shelterAt=null;
    if (p.pose) { p.pose=0; p.standPose(); }
    p.walkT+=moved*1.6;
    stepWalker(p,elapsed,p.speed,p.speed);
  } else {
    p.pose=1;
    p.stride.speed=0;
    const up=moving && f.left>0 ? (delay-age)/.16 : (f.until-wt)/.38;
    const down=moving && !f.left ? wt-(p.shelterAt ??= wt) : age;
    shelter(p,(f.dir===STARTLE ? .35 : moving && f.left>0 ? .55 : 1)*smooth(down/.15)*smooth(up));
  }
  p.gx=p.x; p.gz=p.z; p.gy=ground;
  p.mesh.rotation.y=p.heading;
  p.mesh.position.set(p.x,walkHeight(p.mesh.position.y,ground,elapsed),p.z);
  sys._noteCrossing(p.cross,arc,moving ? f.dir : f.lane,!moved,p.x,p.z,ground);
  return true;
}
