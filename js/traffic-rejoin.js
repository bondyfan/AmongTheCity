import { AI, kinStep, stanley } from './aidriver.js';
import { laneAt, laneFoot } from './ailane.js';
import { BACK_OUT, holdIfBlocked } from './traffic-clearance.js';

const CRAWL = 1.2;
export const PASS_SPEED = 2.8;

function inLane(b,pt) {
  const across=(b.z-pt.z)*pt.dx-(b.x-pt.x)*pt.dz;
  const along=-Math.sin(b.heading)*pt.dx-Math.cos(b.heading)*pt.dz;
  return Math.abs(across)<.25 && along>.98;
}

// A pass can be interrupted with the front axle already in the other
// lane. Preview steering back from that pose, not from a point on the
// old passing line. Include the tail swing and the original obstacle.
function canRejoin(sys,p,near,arc,offset,probe) {
  const b={...p.body}, pt={};
  probe.body=b;
  probe.blocker=null;
  const L=b.len*AI.WHEELBASE, fa=L*.45;
  const step=.1, end=p.pass.arc+p.pass.back, limit=end-arc+b.len+2;
  for (let d=0;d<limit;d+=step*CRAWL) {
    probe.sx=b.x; probe.sz=b.z; probe.sh=b.heading;
    const x=b.x-Math.sin(b.heading)*fa, z=b.z-Math.cos(b.heading)*fa;
    laneFoot(p.route,p.ri,p.seg,arc+fa,x,z,offset,b.r0,pt,arc-1,arc+fa+2);
    const sw=stanley(b,pt,CRAWL);
    kinStep(b,Math.tan(sw)/L,CRAWL,step,AI.A_LAT);
    if (holdIfBlocked(sys,probe,near)) return false;
    laneFoot(p.route,p.ri,p.seg,arc,b.x,b.z,offset,b.r0,pt,arc,arc+.3);
    arc=pt.arc;
    if (arc>=p.routeEnd || p.route[pt.i].e.mw) return false;
    if (arc>=end && inLane(b,pt)) return true;
  }
  return false;
}

// Only ask the driver actually blocking the turn. Test the same curve
// against the proposed final position before either vehicle moves.
function preview(sys,p,near,arc) {
  const m=p.pass, probe={preview:true,sy:p.sy,edge:p.edge,pass:{moving:true,rejoin:true}};
  const inside=p.body.wid/2+.4;
  m.needsRoom=null;
  // A walker can step towards the kerb yet still need space at
  // the edge of our lane. Also try the inside of the same lane.
  for (const offset of p.laneOff>inside+.2 ? [p.laneOff,inside] : [p.laneOff]) {
    if (canRejoin(sys,p,near,arc,offset,probe)) {
      m.needsRoom=null;
      m.rejoin=offset;
      return true;
    }
    const o=probe.blocker;
    if (!o?.route || o.pass || o.gaveWay || o.atStop>=0 || Math.abs(o.body.speed)>.1 ||
        Math.cos(p.sh-o.sh)>-.75) continue;
    const x=o.sx+Math.sin(o.sh)*BACK_OUT,z=o.sz+Math.cos(o.sh)*BACK_OUT;
    const yielded=near.map(c=>c===o ? {body:o.body,px:x,sx:x,pz:z,sz:z,ph:o.sh,sh:o.sh} : c);
    if (canRejoin(sys,p,yielded,arc,offset,probe)) m.needsRoom=o;
  }
  return false;
}

export function rejoinSpeed(sys,p,near,dt) {
  const m=p.pass, b=p.body, arc=p.bArc ?? p.sR;
  if (!m.rejoin) {
    // Let a passing obstruction clear first. An unsuccessful preview
    // costs no physical movement and is retried only at a standstill.
    if (Math.abs(b.speed)>.08 || (m.retry=(m.retry ?? 0)-dt)>0) return 0;
    m.retry=.4;
    if (!preview(sys,p,near,arc)) return 0;
  }
  if (inLane(b,laneAt(p.route,p.ri,p.seg,arc,m.rejoin,{},b.r0))) {
    // Keep checking the walker until the rear has passed them.
    if (m.d<m.back) return PASS_SPEED;
    p.pass=null;
    return Math.max(0,b.speed);
  }
  return CRAWL;
}
