// Rue Varin, unnamed house on the first straight from Guillemins, tile 0_-30.
// Local +Z points onto the pavement, local +X along the street.
const a = [2451, -143650.6], b = [2454.9, -143646.3];
const dx = b[0]-a[0], dz = b[1]-a[1], width = Math.hypot(dx,dz);
export const frontage = {
  x:(a[0]+b[0])/2, z:(a[1]+b[1])/2, c:dx/width, s:dz/width, width,
};

export function isSelene(f) {
  const ring = f.o;
  if (f.t !== 'house' || ring?.length !== 4 || Math.abs(ring[0][0]-frontage.x)>12) return false;
  const near = ([x,z],p)=>Math.abs(x-p[0])<.06 && Math.abs(z-p[1])<.06;
  return ring.some(p=>near(p,a)) && ring.some(p=>near(p,b));
}

export function inDoorway(p) {
  const {x,z,c,s} = frontage;
  const across = (p.x-x)*c + (p.z-z)*s;
  const out = (p.z-z)*c - (p.x-x)*s;
  return Math.abs(across) < 1.45 && out > .15 && out < 3.25;
}
