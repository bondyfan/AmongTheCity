// Two intersecting gables on a small L. Work in the existing oriented
// box, with the missing corner at (+u,+v). Never edit the wall outline.
import { PIN_U, PIN_V, rnd, roofPin } from './typologycells.js';
import { houseDormer } from './roofgrammar.js';

export function houseWings(ring, S) {
  if (ring.length < 6 || ring.length > 16 || S.fill < .55) return null;
  const { L, W } = S;
  const points = ring.map(([x,z]) => [x*S.ux + z*S.uz - S.cu, x*S.vx + z*S.vz - S.cv]);
  // Three complete corners, one substantial cut. Allow short facade
  // recesses, but reject bays and diagonals reaching outside either arm.
  let su, sv;
  for (const a of [-1,1]) for (const b of [-1,1]) {
    if (points.some(([x,z]) => L/2-a*x < .35 && W/2-b*z < .35)) continue;
    if (su) return null;
    su = a; sv = b;
  }
  if (!su) return null;
  let u, v, depth = 1.8;
  for (const p of points) {
    p[0] = L/2 + su*p[0];
    p[1] = W/2 + sv*p[1];
    const d = Math.min(p[0], L-p[0], p[1], W-p[1]);
    if (d > depth) { depth = d; [u,v] = p; }
  }
  if (!u || Math.min(u,v) < 5 || Math.max(u,v) > 2.1*Math.min(u,v) ||
      Math.abs(L*W - (L-u)*(W-v) - S.area) > S.area*.05) return null;
  const fits = (x,z) => (x <= u+.18 || z <= v+.18) &&
    Math.min(x,z,L-x,W-z,Math.max(Math.abs(x-u),v-z),Math.max(Math.abs(z-v),u-x)) < .88;
  for (let i=0; i<points.length; i++) {
    const [x,z] = points[i], [a,b] = points[(i+1)%points.length];
    if (!fits(x,z) || !fits((x+a)/2,(z+b)/2)) return null;
  }
  return { u, v, su, sv };
}

const up = [0,1,0], down = [0,-1,0], timber = [.091,.061,.043];
function quad(sink, a, b, c, d, n, rgb) {
  sink.triFacing(...a, ...b, ...c, ...n, ...rgb);
  sink.triFacing(...a, ...c, ...d, ...n, ...rgb);
}

// A narrow folded ridge, two faces regardless of the run length.
function ridge(sink, a, b, nx, nz, tan, rgb) {
  const edge = (p, s) => [p[0]+s*.15*nx,p[1]+(s ? -.15*tan+.018 : .105),p[2]+s*.15*nz];
  sink.pinTo?.(...roofPin('barrel'));
  for (const s of [-1,1]) quad(sink,edge(a,s),edge(b,s),edge(b,0),edge(a,0),up,rgb);
  sink.pinTo?.(PIN_U,PIN_V);
}

function verge(sink, low, high, n) {
  const lower = p => [p[0],p[1]-.16,p[2]];
  quad(sink,low,high,lower(high),lower(low),n,timber);
}

// Recessed-looking attic light with a pale surround. The glass is part
// of the roof skin, above the last occupied floor.
function attic(sink, centre, n, top, rise, near) {
  if (rise < 2.45) return;
  const y = top + rise*.4;
  const pt = (w,h,d) => [centre[0]-w*n[2]+d*n[0],y+h,centre[2]+w*n[0]+d*n[2]];
  const face = (w,h,d,c) => quad(sink,pt(-w,-h,d),pt(w,-h,d),pt(w,h,d),pt(-w,h,d),n,c);
  if (near) face(.54,.55,.033,[.63,.58,.49]);
  face(.44,.45,.065,[.046,.072,.089]);
  if (near) face(.036,.46,.095,[.44,.40,.34]);
}

export function houseDetails(sink, fr, roof, id, top, rgb, wall, near) {
  const { cx,cz,ax,az,bx,bz,A,W2,yE,R2,ra,tan,hipped } = fr;
  const pt = (a,b,y) => [cx+a*ax+b*bx,y,cz+a*az+b*bz];
  const r = yE+R2;
  if (near && roof.style === 'tile') ridge(sink,pt(-ra,0,r),pt(ra,0,r),bx,bz,tan,rgb);
  if (hipped) return;
  if (A > 4.7 && rnd(id,705) < .32) {
    // Same side draw as roofFurniture, reversed so the stack stays clear.
    houseDormer(sink,fr,rnd(id,73) < .5 ? 1 : -1,top,wall,rgb,near);
  }
  for (const s of [-1,1]) {
    const n = [s*ax,0,s*az];
    if (near) for (const b of [-W2,W2]) verge(sink,pt(A*s,b,yE),pt(A*s,0,r),n);
    if (rnd(id,706) < .47) attic(sink,pt((A-Math.min(.3,roof.ov))*s,0,r),n,top,fr.rise,near);
  }
}

export function crossRoof(sink, S, roof, top, rgb, wall, opts, id) {
  const { u,v,su,sv } = roof.wing;
  const { L,W,ux,uz,vx,vz } = S;
  const x = S.cu - su*L/2, z = S.cv - sv*W/2;
  const point = (a,b,y) => [ux*(x+su*a)+vx*(z+sv*b), y, uz*(x+su*a)+vz*(z+sv*b)];
  // Equal ridge height and equal eave drop. Different arm widths need
  // different pitches. Both planes meet along the very same valley edge.
  const k = roof.ov / Math.max(u,v), e = top - 2*k*roof.rise, r = top + roof.rise;
  const hip = point(-k*u,-k*v,e), valley = point(u+k*u,v+k*v,e), joint = point(u/2,v/2,r);
  const a = point(L+.28,-k*v,e), b = point(L+.28,v+k*v,e), c = point(L+.28,v/2,r);
  const d = point(-k*u,W+.28,e), f = point(u+k*u,W+.28,e), g = point(u/2,W+.28,r);
  quad(sink,hip,a,c,joint,up,rgb);
  quad(sink,valley,b,c,joint,up,rgb);
  quad(sink,hip,d,g,joint,up,rgb);
  quad(sink,valley,f,g,joint,up,rgb);
  sink.pinTo?.(PIN_U,PIN_V);
  const endU = [su*ux,0,su*uz], endV = [sv*vx,0,sv*vz];
  sink.triFacing(...point(L,0,top),...point(L,v,top),...point(L,v/2,r),...endU,...wall);
  sink.triFacing(...point(0,W,top),...point(u,W,top),...point(u/2,W,r),...endV,...wall);
  if (opts?.bare) return roof.rise; // the plain extrusion already has its lid
  // Close the underside over small recesses and beneath the verges.
  quad(sink,point(0,0,top),point(L+.28,0,top),point(L+.28,v,top),point(0,v,top),down,timber);
  quad(sink,point(0,v,top),point(u,v,top),point(u,W+.28,top),point(0,W+.28,top),down,timber);
  if (rnd(id,705) < .48 && L-u/2 > 4) {
    const [cx,,cz] = point((L+u/2)/2,v/2,r);
    houseDormer(sink,{cx,cz,ax:ux,az:uz,bx:vx,bz:vz,hw:v/2,tan:2*roof.rise/v},-sv,top,wall,rgb,opts?.soffit);
  }
  attic(sink,point(L,v/2,r),endU,top,roof.rise,opts?.soffit);
  attic(sink,point(u/2,W,r),endV,top,roof.rise,opts?.soffit);
  if (opts?.soffit) {
    quad(sink,hip,a,point(L+.28,0,top),point(0,0,top),down,timber);
    quad(sink,hip,d,point(0,W+.28,top),point(0,0,top),down,timber);
    quad(sink,valley,b,point(L+.28,v,top),point(u,v,top),down,timber);
    quad(sink,valley,f,point(u,W+.28,top),point(u,v,top),down,timber);
    for (const low of [a,b]) verge(sink,low,c,endU);
    for (const low of [d,f]) verge(sink,low,g,endV);
    if (roof.style === 'tile') {
      ridge(sink,joint,c,vx,vz,2*roof.rise/v,rgb);
      ridge(sink,joint,g,ux,uz,2*roof.rise/u,rgb);
    }
  }
  return roof.rise;
}
