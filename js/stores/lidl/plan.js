// Hůrka, Pardubice. Match the projecting wing by its actual OSM endpoints,
// even if a future export changes ring order. The short south-west facade
// faces the second car park. No map features are inserted here.
const near = ([x,z], a,b) => Math.hypot(x-a,z-b) < .6;
const west = p => near(p,3454.8,-1409.1);
const east = p => near(p,3470,-1423);
export const dubinaFront = ring => ring.findIndex((a,i)=>{
  const b = ring[(i+1)%ring.length];
  return west(a) && east(b) || east(a) && west(b);
});

// Where the fourth aisle has no room, put the weekly specials at the end
// of a long shelf. Keep the rest of that department and its interaction.
export function lidlEndcap(fixtures,points,lane,unit) {
  if(fixtures.some(f=>f.t==='bins')) return;
  const candidates=fixtures.filter(f=>f.t==='gondola' && f.len>=5*unit)
    .sort((a,b)=>Math.abs(a.b-lane)-Math.abs(b.b-lane));
  for(const f of candidates) {
    const start=f.a-f.len/2;
    const row=points.filter(p=>p.cat===f.cat && Math.abs(Math.abs(p.b-f.b)-1.25)<.01 &&
      p.a>start && p.a<start+f.len);
    const first=row.filter(p=>p.a<start+2*unit);
    if(!first.length || first.length===row.length) continue;
    for(const p of first) p.cat='home';
    fixtures.push({...f,t:'bins',a:start+unit,len:2*unit,cat:'home'});
    f.a+=unit;
    f.len-=2*unit;
    return;
  }
}

// Estimated from the approach and the covered corner. Keep the queue of
// trolleys on the long side, away from the finish and the spectator rows.
export function lidlDoor(edge, fallback) {
  if (west(edge.a) && east(edge.b)) return 4.65;
  if (east(edge.a) && west(edge.b)) return edge.len - 4.65;
  return fallback;
}

export function lidlSpots(site, spots) {
  if (dubinaFront(site.ring) < 0) {
    // At an unknown site keep the mast against the facade instead of
    // guessing that there is a verge beyond a corner or out in the road.
    const u = site.side > 0 ? site.uR - .45 : site.uL + .45;
    spots.totem = Math.abs(u)>12 ? {u, v:.55} : null;
    return;
  }
  // The narrow sign seen on the grass between the cycleway and Hůrka.
  // Position estimated from ČÚZK orthophoto, not a surveyed sign node.
  const dx=3472.25-site.door.x, dz=-1379.4-site.door.z;
  spots.totem = {u:dx*site.ux+dz*site.uz,v:dx*site.nx+dz*site.nz,road:true};
  spots.canopy.d = 2.15;
  if (spots.bay) Object.assign(spots.bay,{v0:.12,v1:2.02});
}

// Close the wall thickness beside the windows and at re-entrant corners.
// The flat hall has one head height. No extra pane or damage ID is needed.
export function lidlReveals(walls,ia,ib,au,av,bu,bv,lo,hi) {
  const len=Math.hypot(bu-au,bv-av) || 1;
  const u=(bu-au)/len,v=(bv-av)/len;
  function cap(x,z,[i,j],s) {
    walls.push([[x,lo,z],[i,lo,j],[i,hi,j],[x,hi,z],[s*u,0,s*v]]);
  }
  cap(au,av,ia,-1);
  cap(bu,bv,ib,1);
}

// The return windows sit behind the forward wing at Dubina. A shorter
// return for other stores only where a contiguous side wall meets the front.
export function lidlReturn(edge,front) {
  if (edge.len < 9 || edge.role !== 'left' && edge.role !== 'right') return null;
  const from = near(edge.a,3448.1,-1408.6), to = near(edge.b,3448.1,-1408.6);
  if (from || to) return from ? [.65,edge.len*.87] : [edge.len*.13,edge.len-.65];
  const joins = p => p === front.a || p === front.b;
  const length = Math.min(7.5,edge.len*.42);
  if (joins(edge.a)) return [.58,length];
  if (joins(edge.b)) return [edge.len-length,edge.len-.58];
  return null;
}
