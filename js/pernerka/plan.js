// Former distillery between Kpt. Bartoše and Palackého, metres east/south
// of the station. Inset from the mapped fences to keep the pavement and
// the eastern service loop, spur and electrical building outside the works.
// Reference: galeriepernerka.cz, 12 Nov 2026 photos. iROZHLAS, 25 Jul:
// 250 x 140 m pit, seven towers, 64.5 m max hook. Layout is approximate.
export const GRADE = 220.25;
export const BASE = -8.6;
export const FENCE = [
  [-66,-342],[78,-342],[96,-334],[184,-334],[184,-268],
  [146,-253],[146,-207],[99,-192],[-23,-192],[-44,-232],
];
export const PIT = [
  [-58,-328],[75,-328],[98,-322],[171,-322],[171,-280],
  [132,-266],[132,-222],[95,-207],[-15,-207],[-33,-247],
];
// The survey is lower at the rear. Leave enough overdig for the 4 m
// terrain triangles and draped pavement to disappear behind the shoring.
export const excavation = {
  pts: PIT, closed: true, mode: 'dig', base: GRADE + BASE - 1.2,
  prof: [[-74,0,1],[4.3,0,1],[7,0,0]],
};

// Mast centres, hook heights above foot, jib lengths, bearings, trolley
// offsets and load elevations. Different working levels for adjacent jibs.
export const CRANES = [
  [-30,-299,48,55,26,34,11],
  [ 29,-305,59,65,161,29,25],
  [ 92,-296,45,51,-13,36,13],
  [150,-299,55,58,138,26,17],
  [ -9,-232,54,54,-38,37,12],
  [ 52,-242,64.5,68,11,34,19],
  [112,-235,49,50,-151,26,11],
].map(([x,z,hook,reach,degrees,trolley,load],i) => ({
  x,z,top: BASE + hook + 3.2,reach,angle: degrees * Math.PI / 180,trolley,load,
  head: [0,2,4,6].includes(i), number:i+1,
}));

export function inYard(x,z) {
  if (x < -66 || x > 184 || z < -342 || z > -192) return false;
  let inside = false;
  for (let i=0, j=FENCE.length-1; i<FENCE.length; j=i++) {
    const [a,b]=FENCE[i], [c,d]=FENCE[j];
    if ((b>z)!==(d>z) && x < (c-a)*(z-b)/(d-b)+a) inside=!inside;
  }
  return inside;
}

export function oldFence(f) {
  // Retire only the two runs around the former vacant lot.
  if (f.k !== 'fence' || !f.p?.length) return false;
  const [x,z]=f.p[0], [u,v]=f.p[f.p.length-1];
  // The regional .atc and the older JSON split at different X coordinates.
  return (x===149.7 && z===-345.6 && v===-221.3 && (u===-51.2 || u===-39.7)) ||
    ((x===-51.2 || x===-39.7) && z===-221.3 && u===204.7 && v===-210.1);
}

export function nearYard(x,z) {
  return x>-100 && x<216 && z>-375 && z<-159;
}

function push(p,r,x,z,inside=false) {
  const dx=p.x-x, dz=p.z-z, d=Math.hypot(dx,dz);
  if (!inside && d>=r) return false;
  const k=(inside ? -r : r)/(d||1);
  p.x=x+(d ? dx*k : r);
  p.z=z+dz*k;
  return true;
}

export function collideYard(p,r,y=GRADE) {
  if (!nearYard(p.x,p.z) || y>GRADE+70) return false;
  // Closed worksite. Also catch players returning to a save inside the
  // former field. Solve against the closest face even after a fast step.
  if (y< GRADE+2.25) {
    let best=Infinity, x,z, nx,nz;
    for (let i=0; i<FENCE.length; i++) {
      const [a,b]=FENCE[i], [c,d]=FENCE[(i+1)%FENCE.length], dx=c-a, dz=d-b;
      const t=Math.max(0,Math.min(1,((p.x-a)*dx+(p.z-b)*dz)/(dx*dx+dz*dz)));
      const u=a+t*dx,v=b+t*dz,dist=(p.x-u)**2+(p.z-v)**2;
      if (dist<best) { best=dist; x=u; z=v; nx=dz; nz=-dx; }
    }
    if (best<1e-10) {
      const step=(r+.11)/Math.hypot(nx,nz);
      p.x=x+nx*step; p.z=z+nz*step;
      return true;
    }
    return push(p,r+.11,x,z,inYard(p.x,p.z));
  }
  for (const c of CRANES) {
    const h=y-GRADE-c.top;
    if (h>(c.head ? 10 : 2.5)) continue;
    if (push(p,r+1.4,c.x,c.z)) return true;
    if (h < -4 || h > 2.5) continue;
    const dx=Math.cos(c.angle), dz=Math.sin(c.angle);
    const t=Math.max(-16,Math.min(c.reach,(p.x-c.x)*dx+(p.z-c.z)*dz));
    if (push(p,r+1,c.x+dx*t,c.z+dz*t)) return true;
  }
  return false;
}
