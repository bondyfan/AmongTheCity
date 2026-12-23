// Clockmaker's coordinates in a wall frame. The dial has unit radius, with
// depth in metres. Only the exposed sides of each turned moulding are emitted.
import { K } from './landmarkskit.js';

export const TAU = Math.PI * 2;
const roman = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
export const polar = (a, r, w = 0) => [r * Math.sin(a) + w * Math.cos(a), r * Math.cos(a) - w * Math.sin(a)];

export function dialTools(S, y, radius) {
  const k = S.k;
  const point = ([u, h], v) => S.P(u * radius, v, y + h * radius);
  const plate = (pts, v, hex) => {
    k.set(hex, K.metal);
    const p = pts.map(q => point(q, v));
    for (let i = 2; i < p.length; i++) k.tri(p[0], p[i-1], p[i], S.nx, 0, S.nz);
  };
  function stroke([x,y], [u,h], width, v, hex) {
    const s = width / (2 * Math.hypot(u-x, h-y)), a = (h-y)*s, b = (x-u)*s;
    plate([[x-a,y-b],[x+a,y+b],[u+a,h+b],[u-a,h-b]], v, hex);
  }
  // [radius, depth, colour of the surface leading to this point]
  // For a flat disc the first ring is a triangle fan. No hidden caps.
  function turn([x,h], section, steps, kind = K.metal) {
    for (let i = 1; i < section.length; i++) {
      const [r0,v0] = section[i-1], [r1,v1,hex] = section[i];
      k.set(hex, kind);
      const rim = (r, v, t) => point([x+r*Math.sin(t),h+r*Math.cos(t)],v);
      let a = rim(r0,v0,0), b = rim(r1,v1,0);
      for (let j = 1; j <= steps; j++) {
        const t = TAU*j/steps, c = rim(r1,v1,t), d = rim(r0,v0,t);
        // Keep the winding through the cylindrical edges of a raised bead.
        if (r0 === 0) k.tri(a,c,b,S.nx,0,S.nz);
        else k.quad(a,d,c,b,0,0,0);
        a = d; b = c;
      }
    }
  }
  function disk(center, r, v, hex, n = 16) {
    turn(center, [[0,v],[r,v,hex]],n);
  }
  function marks(count, start, end, width, v, hex, skip = 0, center = [0,0]) {
    for (let i = 0; i < count; i++) {
      if (skip && i % skip === 0) continue;
      const at = r => { const [x,h] = polar(TAU*i/count,r); return [x+center[0], h+center[1]]; };
      stroke(at(start), at(end), width, v, hex);
    }
  }
  function numerals(count, r, height, width, v, hex) {
    for (let i = 0; i < count; i++) {
      const s = roman[i%12], a = TAU*i/count;
      const pitch = Math.min(height*.52, TAU*r/(count*4.8));
      for (let j = 0; j < s.length; j++) {
        const x = (j-(s.length-1)/2)*pitch, w = pitch*.35;
        const p = (dx,dy) => polar(a, r+dy*height/2, x+dx);
        if (s[j] === 'I') stroke(p(0,-1),p(0,1),width,v,hex);
        else {
          stroke(p(-w,1), p(s[j]==='V' ? 0 : w,-1), width,v,hex);
          stroke(p(w,1), p(s[j]==='V' ? 0 : -w,-1), width*.69,v,hex);
        }
        for (const sign of [-1,1]) {
          const serif = s[j]==='I' || (s[j]==='V' && sign<0) ? w*.68 : w*1.25;
          stroke(p(-serif,sign),p(serif,sign),width*.68,v,hex);
        }
      }
    }
  }
  function hand(angle, end, width, v, hex, tail = .16) {
    const p = (r,w) => polar(angle,r,w);
    const pts = [p(-tail,0),p(-tail*.65,-width),p(0,-width*.58),p(end*.7,-width*.65),
      p(end*.77,-width*1.24),p(end,0),p(end*.77,width*1.24),p(end*.7,width*.65),
      p(0,width*.58),p(-tail*.65,width)].map(([x,h]) => [x * radius, y+h*radius]);
    k.set(hex,K.metal);
    S.slab(pts,v-.034,v);
  }
  return {plate, stroke, turn, disk, marks, numerals, hand};
}

// Ordinary tower clocks have one twelve-hour scale, either on cream enamel
// or a dark iron face. Gilt and shadow lines separate the bezel from masonry.
export function towerClock(S, y, r, light = false) {
  const {turn, marks, numerals, hand} = dialTools(S,y,r);
  const ink = light ? 0x31231d : 0xf6d086, face = light ? 0xeee2c3 : 0x24252a;
  turn([0,0], [[0,.105],[.89,.105,face],
    [.91,.157,0x523722],[.94,.18,0xedc687],[1,.005,0x41332b]],32);
  marks(60,.824,.876,.015,.12,ink);
  numerals(12,.72,.166,.024,.122,ink);
  hand(-1.01,.555,.057,.168,ink);
  hand(.72,.81,.039,.212,ink);
  turn([0,0],[[0,.255],[.052,.247,0xffdb88],[.078,.20,0xa57435]],10);
}
