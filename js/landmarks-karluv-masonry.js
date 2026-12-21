// Charles Bridge stonework. All colour changes stay on the vertices of the
// landmark batch, so they receive the same sun, snow and night wash as the span.
import { K, hash2 } from './landmarkskit.js';
import { WIDTH as W, HALF_PIER, TIP, RIVER_END, waterline } from './landmarks-karluv-contact.js';
import { poolLevelAt } from './riverpools.js';

export const FOOT = 182;
const stones = [0x726652, 0x918067, 0xb09d80, 0x8c7c69, 0xae977a, 0x999080, 0xc3b194, 0x897864];
const wedges = [0x9d8b73, 0x988571, 0xbca88e, 0xa09381, 0xbdaa8e, 0x897a67, 0xb8a085];
const mix = (a, b, t) => a + (b-a)*t;
const between = (a,b,t) => [mix(a[0],b[0],t),mix(a[1],b[1],t),mix(a[2],b[2],t)];
const lift = (p,y) => [p[0],y,p[2]];

// Shade in linear colour. The kit resolves winding, so use emitted positions
// rather than assuming an order for the two triangles of a face.
export function shade(kit, start, fn) {
  const { col, pos } = kit.s;
  for (let i = start; i < col.length; i += 3) {
    const k = fn(pos[i], pos[i+1], pos[i+2]);
    col[i] *= k;
    col[i+1] *= k;
    col[i+2] *= k;
  }
}

// A radial joint on a segmental arch. The ring leans back into the spandrel
// at its outer radius. Its inner edge is shared with the vault below.
export const LIP = .105;
export function voussoir(kit, A, s0, s1, e, at, nx, nz, id) {
  const crown = Math.abs(s0-A.mid)<1e-6;
  const key = crown || Math.abs(s1-A.mid)<1e-6;
  const edge = s => {
    const y = A.y(s), k = (key ? .84 : .72) / A.R;
    return [at(s, e*(W+LIP), y), at(s+(s-A.mid)*k, e*(W-.015), y+(y-A.cy)*k)];
  };
  const [a,b] = edge(s0), [d,c] = edge(s1);
  const f = crown ? 0 : Math.min(.25, .033/Math.hypot(d[0]-a[0],d[1]-a[1],d[2]-a[2]));
  const p = between(a,d,f), q = between(b,c,f);
  // The unpatterned grain of the kit keeps horizontal courses off the wedges.
  if (!crown) {
    kit.set(0x6a5946, K.plaster);
    kit.quad(a,p,q,b,nx,0,nz);
  }
  kit.set(key ? 0xc9ae87 : wedges[Math.floor(hash2(id,e,45)*wedges.length)], K.plaster);
  const start = kit.s.col.length;
  kit.quad(p,d,c,q,nx,0,nz);
  shade(kit,start,(x,y,z) => (x === p[0] && z === p[2]) || (x === d[0] && z === d[2]) ? .71 : 1.1);
}

// Project onto the same horizontal axis as lmBond, including its quantised
// normal. A whole replacement stone then changes colour at its mortar joint.
function joints(a, b, row, stride = 1) {
  const dx = b[0]-a[0], dz = b[2]-a[2], k = 127/Math.hypot(dx,dz);
  const x = Math.round(dx*k), z = Math.round(dz*k);
  const col = p => (p[0]*x + p[2]*z) / (.86*Math.hypot(x,z)) + .5*(row & 1);
  const start = col(a), span = col(b)-start;
  const cuts = [0];
  for (let j=Math.ceil(start+.34); j<start+span-.34; j+=stride) cuts.push((j-start)/span);
  cuts.push(1);
  return cuts;
}

// Battered drip edge above a damp course. The outline at the water is never
// wider than the existing cutwater. Joint heights follow the kit's 43 cm bond.
function cheek(kit, a, b, h, normal, base, tip, id, river) {
  const top = 187.9;
  const wall = (p,q,r,s,colour) => {
    kit.set(colour, K.stone);
    kit.quad(p,q,r,s,...normal);
  };
  const p = (t,y) => lift(between(a,b,t),y);
  const random = (row,i) => hash2(id,row,i);
  let low = FOOT;
  if (river) {
    const y0 = Math.min(top-.8, base), y1 = Math.min(top-.8, tip);
    const mark = (t,rise) => p(t,mix(y0,y1,t)+rise);
    // At the bottom a film of water borrows the kit's cool, broad highlight.
    // Only the last few centimetres above water catch it, never the dry wall.
    const film = kit.s.uv1.length;
    kit.set(0x383528, K.metal);
    kit.quad(lift(a,FOOT),lift(b,FOOT),mark(1,.085),mark(0,.085),...normal);
    for (let k=film+1; k<kit.s.uv1.length; k+=2) kit.s.uv1[k]=.5;
    low = Math.min(top-.29,Math.ceil((Math.max(y0,y1)+.41)/.43)*.43);
    const cuts = joints(a,b,Math.round(low/.43)-1,2);
    const line = (t,k) => mark(t,.16 + .22*random(99,k));
    for (let j=0; j+1<cuts.length; j++) {
      const u = cuts[j], v = cuts[j+1];
      const left = line(u,j), right = line(v,j+1);
      const moss = random(81,j);
      const start = kit.s.col.length;
      wall(mark(u,.085),mark(v,.085),right,left,moss > .41 ? 0x706d35 : 0x5e5543);
      wall(left,right,p(v,low),p(u,low),moss > .61 ? 0x8b835b : stones[Math.floor(random(91,j)*stones.length)]);
      shade(kit,start,(x,y) => y===low ? .9 : .37+.23*random(12,j));
    }
  }
  const shoulder = top-.21;
  const rows = river ? Math.max(1,Math.min(5,Math.round((shoulder-low)/.43))) : 1;
  for (let j=0; j<rows; j++) {
    const next = j+1 === rows ? shoulder : low+.43;
    const cuts = river ? joints(a,b,Math.round(low/.43),1+(j%2)) : [0,1];
    for (let k=0; k+1<cuts.length; k++) {
      const u = cuts[k], v = cuts[k+1];
      const start = kit.s.col.length;
      wall(p(u,low),p(v,low),p(v,next),p(u,next),stones[Math.floor(random(j,k)*stones.length)]);
      shade(kit,start,(x,y) => y===shoulder ? .43 : .72+.34*random(k,j));
    }
    low = next;
  }
  const rim = q => [q[0]+(q[0]-h[0])*.027,top,q[2]+(q[2]-h[2])*.027];
  const A = rim(a), B = rim(b);
  wall(lift(a,shoulder),lift(b,shoulder),B,A,0x877656);
  // The sloped hood has a weathered lower bed and lighter stones on the ridge.
  const normalUp = [normal[0],1,normal[2]];
  const count = river ? 6 : 1;
  for (let k=0; k<count; k++) {
    const u = k/count, v = (k+1)/count;
    kit.set(k===0 ? 0x998360 : 0xbca98b,K.stone);
    const start = kit.s.col.length;
    kit.quad(between(A,h,u),between(B,h,u),between(B,h,v),between(A,h,v),...normalUp);
    shade(kit,start,(x,y,z) => {
      if (y===h[1]) return .52;
      const q = Math.round(100*(y-top));
      return .56+.59*random(q,Math.round(x+z));
    });
  }
}

export function cutwaters(kit, roads, at, s, i, [x,z,dx,dz,nx,nz], deck) {
  const river = s < RIVER_END;
  for (const e of [-1,1]) {
    const levels = waterline(roads,s,e,poolLevelAt(x,z));
    const c = at(s,e*TIP,0), h = at(s,e*(W-.1),Math.min(190.5,deck-.24));
    for (const sign of [-1,1]) {
      const end = at(s+sign*HALF_PIER,e*W,0);
      cheek(kit,end,c,h,[e*nx+sign*dx,0,e*nz+sign*dz],levels[1+sign],levels[1],4*i+e+1+(sign>0 ? 1 : 0),river);
    }
  }
}

// Close the spring at the Old Town end and return the masonry under the
// tower. Follow the surveyed corners of the shore only up to the two wings.
export function abutment(kit, at, s, deck, dx, dz) {
  const ends = [
    at(s,W,deck-.44), [-96194.2,deck-.38,-6065], [-96192.72,192.3,-6072.65],
    [-96190.3,191.2,-6083.7], [-96188.6,190.7,-6083.5],
  ];
  const south = [
    at(s,-W,deck-.44), [-96193.95,deck-.48,-6053.8], [-96191.05,187.54,-6043.2],
    [-96182.65,190.55,-6051.45],
  ];
  kit.set(0x786a55,K.stone);
  kit.quad(lift(ends[0],FOOT),lift(south[0],FOOT),south[0],ends[0],dx,0,dz);
  for (const wing of [ends,south]) {
    const e = wing===ends ? 1 : -1;
    for (let i=1; i<wing.length; i++) {
      const a = wing[i-1], b = wing[i];
      const nx = e*(b[2]-a[2]), nz = e*(a[0]-b[0]);
      const inset = q => [q[0]-nx*.85/Math.hypot(nx,nz),q[1]-.06,q[2]-nz*.85/Math.hypot(nx,nz)];
      const start = kit.s.col.length;
      kit.set(0x998669,K.stone);
      kit.quad(lift(a,FOOT),lift(b,FOOT),b,a,nx,0,nz);
      shade(kit,start,(x,y) => y===FOOT ? .16 : 1);
      kit.set(0xc0ad8e,K.stone);
      kit.quad(a,b,inset(b),inset(a),0,1,0);
    }
  }
}
