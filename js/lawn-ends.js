// Map simplification can reduce an entire planting strip to a long
// needle beside a straight walk. Complete the end against that walk
// only where one long side of the needle closely follows its edge.
import { CHUNK } from './config.js';

function along(p, q, d) {
  const scale=d/Math.hypot(q[0]-p[0],q[1]-p[1]);
  return [p[0]+(q[0]-p[0])*scale,p[1]+(q[1]-p[1])*scale];
}

function matchingEdge(tip, side, opposite, roads) {
  const probe=along(tip,side,16);
  for (const r of roads) {
    if (r.d || r.br || r.l || r.tunnel || r.tun || r.t!=='footway' || r.s!=='asphalt' || r._square || !r.p) continue;
    const half=r.w/2;
    if (!(half>.5 && half<=2)) continue;
    for (let i=1; i<r.p.length; i++) {
      const [x,z]=r.p[i-1], dx=r.p[i][0]-x, dz=r.p[i][1]-z;
      const len=Math.hypot(dx,dz);
      if (len<16) continue;
      const nx=dz/len, nz=-dx/len;
      const distance=p=>(p[0]-x)*nx+(p[1]-z)*nz;
      const station=p=>((p[0]-x)*dx+(p[1]-z)*dz)/len;
      if (station(tip)<0 || station(tip)>len || station(probe)<0 || station(probe)>len) continue;
      const sign=Math.sign(distance(tip));
      const d=distance(tip)*sign, e=distance(probe)*sign;
      if (d<half || d>half+3 || e<half || e>half+3 || Math.abs(d-e)>.9) continue;
      if (distance(along(tip,opposite,16))*sign<=e) continue;
      // Tuck the common edge just inside the walk. A short bevel at
      // either end avoids tapering the new lawn back into a point.
      const offset=(p,h)=>[p[0]+nx*sign*(h-distance(p)*sign),p[1]+nz*sign*(h-distance(p)*sign)];
      const end=along(tip,side,3);
      const run=Math.min(Math.hypot(side[0]-tip[0],side[1]-tip[1])-1,
        station(tip)<station(probe) ? len-station(tip) : station(tip));
      const back=along(tip,side,run);
      if (distance(back)*sign<half-.1 || distance(back)*sign>half+3) continue;
      return [offset(back,half-.1),offset(end,half-.1),along(tip,opposite,3)];
    }
  }
}

function simple(ring) {
  const turn=([x,z],[u,v],[p,q])=>(u-x)*(q-z)-(v-z)*(p-x);
  const n=ring.length;
  for (let i=0; i<n; i++) {
    const a=ring[i], b=ring[(i+1)%n];
    for (let j=i+2; j<n; j++) {
      if (!i && j===n-1) continue;
      const c=ring[j], d=ring[(j+1)%n];
      if (turn(a,b,c)*turn(a,b,d)<0 && turn(c,d,a)*turn(c,d,b)<0) return false;
    }
  }
  return true;
}

// Round the convex corners at the short ends of planting strips. Keep
// long kerb lines straight, and leave fields, concave cuts and holes alone.
export function roundLawnEnds(f) {
  const p=f.o, n=p?.length;
  if (f.t!=='grass' || f.game || f.sp || f.l || f.i?.length || !n || n<3 || n>32) return;
  let area=0;
  for (let i=0; i<n; i++) {
    const [x,z]=p[i], [u,v]=p[(i+1)%n];
    area+=(x-p[0][0])*(v-p[0][1])-(u-p[0][0])*(z-p[0][1]);
  }
  const ring=[];
  for (let i=0; i<n; i++) {
    const v=p[i], a=p[(i+n-1)%n], b=p[(i+1)%n];
    const ax=a[0]-v[0], az=a[1]-v[1], bx=b[0]-v[0], bz=b[1]-v[1];
    const A=Math.hypot(ax,az), B=Math.hypot(bx,bz), short=Math.min(A,B);
    if (short<1.4 || short>5 || Math.max(A,B)<4*short ||
        (ax*bz-az*bx)*area>=0 || Math.abs(ax*bx+az*bz)>.6*A*B) {
      ring.push(v);
      continue;
    }
    const d=Math.min(1.05,short*.4), start=along(v,a,d), end=along(v,b,d);
    for (let k=0; k<=5; k++) {
      const t=k/5, u=1-t;
      ring.push([u*u*start[0]+2*t*u*v[0]+t*t*end[0], u*u*start[1]+2*t*u*v[1]+t*t*end[1]]);
    }
  }
  if (ring.length>n && simple(ring)) return ring;
}

export function finishLawn(f, index) {
  const p=f.o;
  if (f.t!=='grass' || f.game || f.sp || f.l || f.i?.length || !p || p.length<3 || p.length>32) return;
  for (let i=0; i<p.length; i++) {
    const tip=p[i], a=p[(i+p.length-1)%p.length], b=p[(i+1)%p.length];
    const ax=a[0]-tip[0], az=a[1]-tip[1], bx=b[0]-tip[0], bz=b[1]-tip[1];
    const A=Math.hypot(ax,az), B=Math.hypot(bx,bz);
    if (A<18 || B<18 || ax*bx+az*bz < .985*A*B) continue;
    // Only an outer tip. A notch points against the polygon winding.
    const cross=ax*bz-az*bx;
    let area=0;
    for (let j=0; j<p.length; j++) {
      const [x,z]=p[j], [u,v]=p[(j+1)%p.length];
      area+=(x-tip[0])*(v-tip[1])-(u-tip[0])*(z-tip[1]);
    }
    if (cross*area>=0) continue;
    const cell=index.get(Math.floor(tip[0]/CHUNK)+','+Math.floor(tip[1]/CHUNK));
    if (!cell?.roads?.length) continue;
    const end=matchingEdge(tip,a,b,cell.roads) ?? matchingEdge(tip,b,a,cell.roads)?.reverse();
    if (end) {
      const ring=[...p.slice(0,i),...end,...p.slice(i+1)];
      if (simple(ring)) return ring;
    }
  }
}
