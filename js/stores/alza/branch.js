import { cornerSize } from './pardubice.js';

// Inputs are the map's building (u) and point (t) records. A parcel
// locker can carry the very same brand as the shop next door.
const retail = /^(?:electronics|computer|mobile_phone|appliance|electrical|department_store|shop|retail|yes)$/i;
const locker = /(?:box|locker|balíkomat|výdejní automat|skříňk)/i;
const name = /^(?:(?:prodejna|pobočka|výdejna|výdejní místo|showroom)\s+)?alza(?:\s*\.\s*cz)?(?:$|[\s,(:/–-])/i;

export function isAlza(record, trade) {
  if (!record || record.sealed || record.y > .5 || (trade && !retail.test(trade))) return false;
  const title = String(record.n || '').trim();
  const brand = String(record.b || record.brand || '').trim();
  if (locker.test(title) || locker.test(brand) || /kavárna|bufet|centrála|kanceláře/i.test(title)) return false;
  if (!trade && /^(?:warehouse|industrial|roof|garages|office)$/.test(record.t)) return false;
  return name.test(title) || name.test(brand);
}

export function branchBuilding(f) {
  return f._alza || isAlza(f, f.u);
}

export function ownFront(f) {
  return isAlza(f,f.u) || (f._alza && (!f.n || /^(?:prodejna|obchod|shop|hala č\.\s*\d+)$/i.test(f.n))
    && retail.test(f.u));
}

// An axis-aligned rectangle in the entrance's frame. Reject a crossing
// boundary even if all four corners are inside (light wells and L plans).
function crosses(a,b,w,d) {
  let lo=0, hi=1;
  for (const [k,min,max] of [[0,-w,w],[1,-d,-.04]]) {
    const delta=b[k]-a[k];
    if (Math.abs(delta)<1e-8) {
      if (a[k]<=min || a[k]>=max) return false;
    } else {
      const t=(min-a[k])/delta, u=(max-a[k])/delta;
      lo=Math.max(lo,Math.min(t,u));
      hi=Math.min(hi,Math.max(t,u));
      if (lo>=hi) return false;
    }
  }
  return true;
}

export function fitBranch(p) {
  const e=p.entrance;
  if (!e || p.storeys!==1 || !['shop','supermarket'].includes(p.use) || p.sH<3.12) return;
  if (e.pardubice) return cornerSize(p);
  const rings=[p.ring,...(p.holes||[])].map(r=>r.map(([x,z])=>[
    (x-e.x)*e.nz-(z-e.z)*e.nx,(x-e.x)*e.nx+(z-e.z)*e.nz,
  ]));
  let best;
  for (const width of [10.6,9,7.6,6.2,5.2]) {
    for (let depth=13;depth>=7.5;depth-=.5) {
      if (width*depth <= (best?.area || 0)) break;
      if (rings.some(r=>r.some((a,i)=>crosses(a,r[(i+1)%r.length],width/2+.38,depth+.42)))) continue;
      best={width,depth,area:width*depth,height:Math.min(3.28,p.sH-.62),door:e.w};
      break;
    }
  }
  return best;
}

// A shared address keeps its own lobby, neighbours, stairs and upper floors.
// The tenant has a private walkable unit, sized from the available frontage.
export function tenantSize(e) {
  const width=Math.max(5.2,Math.min(9,e.len*.4 || 7.6));
  return {width,depth:Math.min(11,width+2.6),height:3.06,door:1.9};
}
