// The narrow frontage is the first edge of the mapped bar on En Bergerue.
// The plan uses name/ring and the streamed feature n/o. Require both the
// venue and its actual frontage before replacing the stock fittings.
export function tamEdge(f) {
  if ((f.n ?? f.name) !== 'Tam Tam') return -1;
  const ring = f.o ?? f.ring;
  return ring?.findIndex(([x,z],i) => {
    const [a,b] = ring[(i+1)%ring.length];
    return Math.hypot((x+a)/2-2460,(z+b)/2+145823.35)<.2 &&
      Math.abs(Math.hypot(a-x,b-z)-6.303)<.2;
  }) ?? -1;
}

export const isTamTam = f => tamEdge(f)>=0;

// Les Petits Riens, 22 rue du Pot d'Or. The short side of this corner lot
// has three shop windows with the portal between the second and third.
// Match both corners so a changed footprint falls back to the city planner.
export const POT_PORTAL = 1.31; // metres to the right as seen from the street

// A post on the pedestrian strip would stand directly in front of the arch.
// The suspended lantern above the street takes its place.
export function atPotPortal(x,z) {
  return Math.abs(x-2463.2)<1.3 && Math.abs(z+145748.1)<1.3;
}

export function isPotDor(f) {
  if(f.n!=='Les Petits Riens' || !f.o || f.o.length!==4) return false;
  const [[x,z],[a,b]]=f.o.slice(1,3);
  return Math.hypot(x-2465.2,z+145751)<.25 && Math.hypot(a-2457.9,b+145745.1)<.25;
}
