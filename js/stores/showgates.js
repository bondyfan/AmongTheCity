// Some parcels carry shop=car AND building=no. Their outline is a lot,
// never a solid building over the shop. Filter only after assigning tile IDs.
export const carParcel = f => f.u === 'car' && f.t === 'no';

// Cut a driveway through the first transverse fence, leaving walls,
// longitudinal boundaries and any further neighbouring fences intact.
// The offline survey and the streamed collision and render meshes share it.
export function openDriveway(barriers, {door, nx, nz, uL, uR}) {
  const local = ([x,z]) => [(x-door.x)*nz-(z-door.z)*nx, (x-door.x)*nx+(z-door.z)*nz];
  let fence, reach = 21;
  for (const b of barriers) {
    if (b.k !== 'fence' || !b.p?.length) continue;
    let [u,v] = local(b.p[0]);
    for (let i=1;i<b.p.length;i++) {
      const [a,d] = local(b.p[i]);
      if (u*a <= 0 && Math.abs(a-u) > Math.abs(d-v)*.55) {
        const y = v - u*(d-v)/(a-u);
        if (y >= 0 && y < reach) { reach = y; fence = b; }
      }
      u = a; v = d;
    }
  }
  if (!fence) return barriers;
  // Uncover the shop windows along the frontage. Do not remove the
  // return at either end of the plot or cut into an adjoining business.
  const half = Math.max(3.8,Math.min(19,(uR??5)-1,-(uL??-5)-1));
  const pieces = [];
  let line = [];
  function flush() {
    if (line.length>1) pieces.push({ ...fence, p:line,
      _id: pieces.length ? fence._id + '/gate/' + pieces.length : fence._id });
    line = [];
  }
  for (let i=1;i<fence.p.length;i++) {
    const p=fence.p[i-1], q=fence.p[i];
    const [u,v]=local(p), [a,b]=local(q);
    let lo=0, hi=1;
    for (const [x,dx,r] of [[u,a-u,half],[v-reach,b-v,Math.min(9,half*.45+2)]]) {
      if (Math.abs(dx)<1e-8) {
        if (Math.abs(x)>=r) hi=-1;
      } else {
        const t=(-r-x)/dx, s=(r-x)/dx;
        lo=Math.max(lo,Math.min(t,s)); hi=Math.min(hi,Math.max(t,s));
      }
    }
    const at = t => [p[0]+t*(q[0]-p[0]), p[1]+t*(q[1]-p[1])];
    if (!line.length) line.push(p);
    if (lo>=hi) { line.push(q); continue; }
    if (lo>1e-6) line.push(at(lo));
    flush();
    if (hi<1-1e-6) line.push(at(hi),q);
  }
  flush();
  return barriers.flatMap(b=>b===fence ? pieces : [b]);
}
