import { CHUNK } from './config.js';
import { hash32, rnd01 } from './crowdsites.js';
import { climate } from './climate.js';
import { benchApproach } from './outdoor-pauses.js';
import { PROP } from './pedprops.js';
import { SEAT_H } from './street-benches.js';
import { streetOutfit } from './characters/hg-outfits.js';
import { approachTime, approachFraction } from './pedestrian-locomotion.js';

const smooth=k=>k<=0 ? 0 : k>=1 ? 1 : k*k*(3-2*k);
const options={
  park:{p:.59,min:35,vr:48}, divided:{p:.51,min:29,vr:40},
  transit:{p:.43,min:19,vr:31}, village:{p:.37,min:27,vr:43},
  street:{p:.33,min:22,vr:37}, estate:{p:.39,min:26,vr:42},
  iron:{p:.4,min:25,vr:43},
};
const fallback={p:.42,min:24,vr:44};
export const benchTiming=style=>options[style] ?? fallback;

// Keep local weather out of the shared timeline. Decide once per visit
// (same roll for companions), so a shower never snaps a sitter upright.
export function restChance(style,hour,weather=climate) {
  if (weather.snow>.35 || weather.flakes>.12 || weather.rain>.37) return 0;
  let chance=1;
  if (hour<6.5 || hour>=22) chance=style==='transit' ? .14 : .035;
  else if (hour<8 || hour>=20) chance=style==='transit' ? .84 : .48;
  if (weather.rain>=.07 || weather.flakes>=.07) chance*=.035;
  else if (weather.wet>.38) chance*=.28;
  return chance;
}

function beginVisit(sys,p,s,q,half,visit,start) {
  if (!half || (p.prop && p.prop!==PROP.PHONE) ||
      rnd01(hash32(s.rs,q.sid,visit,0x572))>=restChance(q.style,sys._lastHour ?? 12)) return null;
  const key=Math.floor(q.x/CHUNK)+','+Math.floor(q.z/CHUNK);
  const built=sys.world?.built;
  const seat=built?.get(key)?.userData?.benches?.[q.benchId];
  if (built && q.benchId!=null && !seat) return null;
  const h=seat?.[1] ?? q.h, y=seat?.[0] ?? sys._gy(q.x,q.z);
  const dx=Math.sin(h), dz=Math.cos(h), u=(q.shift ?? 0)+half*(q.offset ?? .38);
  const x=q.x+dz*u+dx*.49, z=q.z-dx*u+dz*.49;
  if (Math.abs(sys._gy(x,z)-y)>.19 || !benchApproach(sys,start.x,start.z,{...q,h},x,z)) return null;
  const d=Math.hypot(x-start.x,z-start.z);
  // A shorter walker perches further forward to keep the knee beyond
  // the leading board while the shoe rests on the pavement.
  const hem=streetOutfit(p.cit?.avatar?.id)?.source==='Dress' ? .042 : 0;
  const depth=q.style && p.cit?.human ? .06+Math.min(.142,Math.max(0,.27-p.sitDrop)*.96+hem) : .06;
  return {x,z,y,dx,dz,d,depth,hem,height:SEAT_H,walk:approachTime(d/1.1,.32)};
}

// Walk to a point in front of the assigned slats, turn, then lower the
// pelvis backwards. Reverse that movement before rejoining the route.
export function benchPose(sys,p,s,st,half,visit,tIn,tOut,start,out) {
  if (p.benchVisit!==visit || p.benchHalf!==half || p.benchSite!==st.site) {
    p.benchVisit=visit;
    p.benchHalf=half;
    p.benchSite=st.site;
    p.bench=beginVisit(sys,p,s,st.site,half,visit,start);
  }
  const b=p.bench, tm=Math.min(tIn,tOut);
  out.sit=0;
  out.moving=false;
  if (!b) {
    // Stay on the path rather than blocking a seated person's feet.
    p.outside=st;
    p.pauseWeight=smooth(tm/.86);
    p.pauseAge=tIn;
    p.pauseVisit=visit;
    out.x=start.x; out.z=start.z; out.dx=start.dx; out.dz=start.dz;
    return out;
  }
  const mx=b.x-start.x, mz=b.z-start.z;
  if (tm<b.walk) {
    const k=approachFraction(tm,b.walk);
    out.x=start.x+mx*k; out.z=start.z+mz*k;
    out.moving=b.d>.16;
    const sign=(tIn<tOut ? 1 : -1)/(b.d||1);
    out.dx=out.moving ? mx*sign : b.dx;
    out.dz=out.moving ? mz*sign : b.dz;
  } else {
    out.sit=smooth((tm-b.walk-.57)/1.02);
    out.dx=b.dx; out.dz=b.dz;
    out.x=b.x-(.49-b.depth)*out.sit*b.dx;
    out.z=b.z-(.49-b.depth)*out.sit*b.dz;
  }
  return out;
}

export function restMotion(p,k,t) {
  const j=p.cit.parts;
  if (!j?.head || p.cit.state?.far) return;
  const phase=t+(p.pid&255);
  const glance=Math.max(0,Math.sin(.57*phase))**3;
  const side=p.sch.pair ? p.benchHalf : Math.sin(.23*phase);
  if (!p.prop) j.head.rotation.y+=side*.26*glance*k;
  j.chest.rotation.x+=.016*Math.sin(1.63*phase)*k;
  j.torso.rotation.x-=.21*Math.sin(Math.PI*k);
}
