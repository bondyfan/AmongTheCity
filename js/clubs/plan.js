import { dance } from './palette.js';
import { DOOR, notch } from './duplex/plan.js';
// The local +v axis points through the street door. +u runs along the facade.
// Anchors lie on the surveyed front edges of the two CZ footprints in 0_-1.
function site(label, x, z, angle, drop, width, end, gate, stage) {
  const c = Math.cos(angle), s = Math.sin(angle);
  return {
    x, z, angle, c, s, label, drop, width, end, gate, stage,
    at: (u,v) => ({x:x+c*u+s*v, z:z-s*u+c*v}),
    local: (a,b) => ({u:(a-x)*c-(b-z)*s, v:(a-x)*s+(b-z)*c}),
  };
}

export const BAR = site('Prostě Bar',1173.85,-524.51,Math.atan2(3.4,8.4),4.86,7.5,26,15,24.5);
BAR.palette=dance;
// The narrow end of the long wing faces the junction on Ke Koupališti.
export const DOG = site('Žlutý pes',1368.15,-1975.35,Math.atan2(2.55,-35),0,3.55,20.8,4,17.4);
export const approachLength = p => p === BAR ? 2.4 : 7;
// Terrain at the uphill side of the hall rises 38 cm above the doorway.
// The street apron meets the raised floor over its whole seven-metre run.
export const threshold = p => p === BAR ? .09 : .46;
export const CLUBS = [BAR,DOG];
// The roof has its own stacked floor solver. CLUBS contains the single
// storey rooms handled by layout() below.
export const DUPLEX=site('DupleX Praha',-95255.42,-5639.52,Math.atan2(7.1,-7),0,20,39,12,28);
export const MARKS = CLUBS.map(p=>({...p.at(0,-1),kind:'club',label:p.label}));
MARKS.push({...DUPLEX.at(DOOR,-1),kind:'club',label:DUPLEX.label});
export const STAIR = {start:.72,end:7.44,count:27,half:1.28};
export const clamp = x => Math.max(0,Math.min(1,x));
export function rise(p,v) {
  return p.drop * clamp((STAIR.end-v)/(STAIR.end-STAIR.start));
}

// Leave the other ground-floor businesses and the rest of the block to the
// street generator. Recess just the stair bay, capped by our own bay above.
export function clubFootprint(f) {
  if(f.n==='Desirred')return notch(f);
  const a=f.o?.[0];
  if (!a) return;
  if (f.n==='Žlutý pes' && Math.hypot(a[0]-1346.3,a[1]+2007.6)<.2) {
    f.sealed=1;
    f.musicHall=true;
  }
  if (f.n!=='Bio market' || Math.hypot(a[0]-1209,a[1]+477.3)>.2) return;
  const i=f.o.findIndex(([x,z])=>x===1175.8 && z===-525.3);
  if (i<0 || f.o[i+1]?.[0]!==1167.4) return;
  const bay=[[1.5,0],[1.5,7.8],[-1.5,7.8],[-1.5,0]].map(([u,v])=>{
    const {x,z}=BAR.at(u,v);
    return [x,z];
  });
  f.o.splice(i+1,0,...bay);
}

// A single list for the visible partitions and the walker. Coordinates
// are centre, size, bottom and height, relative to the dance floor.
export function layout(p) {
  const bar=p===BAR, H=bar?3.16:4.65, start=bar?STAIR.end:0;
  const blocks=[], bars=[], seats=[], lamps=[];
  function box(u,v,w,d,y,h,kind) {
    const b={u,v,w,d,y,h,kind};
    blocks.push(b);
    return b;
  }
  const span=p.end-start;
  for (const sign of [-1,1]) {
    box(sign*p.width,start+span/2,.22,span,0,H,'wall');
    const frontGap=bar?STAIR.half:1.32;
    box(sign*(p.width+frontGap)/2,start,p.width-frontGap,.24,0,H,'wall');
    box(sign*(p.width+1.52)/2,p.gate,p.width-1.52,.24,0,H,'wall');
    if(bar) box(sign*1.39,STAIR.end/2,.22,STAIR.end+.28,0,p.drop+2.9,'stairs');
    box(sign*(bar?3.1:2.88),p.stage+.48,.86,.92,bar?0:.72,2.38,'stack');
  }
  box(0,p.end,p.width*2+.2,.22,0,H,'wall');
  box(0,p.gate,3.04,.24,2.5,H-2.5,'wall');
  box(0,p.stage+(p.end-p.stage)/2,bar?5.4:7.1,p.end-p.stage,0,bar?1.12:.72,'stage');
  function counter(sign,v,length) {
    const u=sign*(p.width-1.94);
    bars.push({...box(u,v,.76,length,0,1.08,'counter'),sign});
    for(const dir of [-1,1]) box(sign*(p.width-.88),v+dir*(length-.3)/2,1.7,.3,0,1.06,'counter');
  }
  function booth(sign,v) {
    const u=sign*(p.width-.62);
    seats.push({u,v,sign});
    // The .34 m knee space between table and seat cannot admit a walker.
    box(u-sign*.53,v,2.02,2.74,0,1.06,'seat');
  }
  if(bar) {
    for(const u of [-2.32,2.32])for(const v of [9.5,12.7])lamps.push({u,v,w:.2,d:.2});
    counter(1,11.2,5.5);
    counter(-1,20.45,5.7);
    booth(-1,9.42); booth(-1,12.65);
    booth(1,17.56); booth(1,21.04);
    box(-3.98,10.36,.18,5.8,0,H,'screen');
  } else {
    for(const s of [-1,1]) box(s*1.196,.58,.34,1.22,0,2.46,'leaf');
    box(-1.91,2.935,.66,.66,0,1.08,'table');
    counter(1,8.1,5.55);
    booth(-1,6.23); booth(-1,9.46);
  }
  return {blocks,bars,seats,lamps,H,start};
}

export function contains(p,u,v) {
  if(v<0 || v>p.end) return false;
  return Math.abs(u)<=(p===BAR && v<STAIR.end?STAIR.half:p.width);
}

// Player motion is already substepped. Push out on the nearest expanded face
// of a solid. The second pass handles an inside corner of adjoining boxes.
export function push(blocks,point,r,yLo,yHi) {
  let hit=false;
  for(let pass=0;pass<2;pass++) {
    for(const b of blocks) {
      if(yHi<=b.y || yLo>=b.y+b.h) continue;
      const du=point.u-b.u, dv=point.v-b.v;
      const x=b.w/2+r-Math.abs(du), z=b.d/2+r-Math.abs(dv);
      if(x<=0 || z<=0) continue;
      // At the exact centre choose the clear side. Sofas face inward,
      // speaker cabinets flank a solid stage.
      if(x<z) point.u+=(du || (b.kind==='stack'?b.u:-b.u))<0?-x:x;
      else point.v+=dv<0?-z:z;
      hit=true;
    }
  }
  return hit;
}
