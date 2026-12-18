import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';

// Local u follows the rails. The two transverse passenger galleries carry
// 39 trusses about 1.9 m apart. The end canopies fan out towards the square
// and the hill, rising back up from the shoulder of the central vault.
export const stationAxis = [2246,-143823,.771,-.637];
const white = 0xf2f5f5;
const span = 78.5;
const vault = t => 13 + 27*(1-t*t);
function lip(side,t) {
  const arc = 1-t*t;
  return [t*(span+16),side*(40+(side>0?61:46)*arc),8+29*arc*arc];
}

function shell(F, far) {
  const k = F.k;
  const n = far ? 12 : 32;
  // Glass has a cool upper surface and a brighter underside. Keep it
  // separate from the ribs so the underside reads as a deep lattice.
  function glass(a,b,c,d) {
    k.set(0x87a9b5,K.metal);
    k.quad(a,b,c,d,0,1,0);
    k.set(0xb8dae2,K.metal);
    k.quad(a,b,c,d,0,-1,0);
  }
  const at = (t,v) => F.P(t*span,v,vault(t));
  for (let i=0;i<n;i++) {
    const t = 2*i/n-1, s = 2*(i+1)/n-1;
    glass(at(t,-36),at(s,-36),at(s,36),at(t,36));
    for (const sign of [-1,1]) {
      const v = 36*sign;
      const edge = (u,dy) => {
        const [x,z,y] = lip(sign,u);
        return F.P(x,z,y+dy);
      };
      glass(at(t,v),at(s,v),edge(s,0),edge(t,0));
      k.set(white,K.metal);
      const [x,z] = F.dir(0,sign);
      k.quad(edge(t,-.85),edge(s,-.85),edge(s,.22),edge(t,.22),x,0,z);
      if (far) continue;
      // Tapered steel fins from the vault to the curved outer rim.
      for (let j=0;j<3;j++) {
        const r = t+(s-t)*j/3;
        const [u,w,y] = lip(sign,r);
        const point = (outer,du,dy) => outer ? F.P(u+du,w,y+dy) : F.P(r*span+du,v,vault(r)+dy);
        for (const side of [-1,1]) {
          const [dx,dz] = F.dir(side,0), e = side*.16;
          k.quad(point(false,e,-1.7),point(true,e,-.66),point(true,e,.2),point(false,e,.25),dx,0,dz);
        }
        k.quad(point(false,-.16,-1.7),point(true,-.16,-.66),point(true,.16,-.66),point(false,.16,-1.7),0,-1,0);
      }
    }
    if (!far) {
      k.set(white,K.metal);
      F.box(t*span-.12,t*span+.12,-36,36,vault(t)-.46,vault(t)+.25,null,true,true);
    }
  }
  if (far) return;
  for (let i=0;i<39;i++) {
    const v = (i-19)*36/19;
    k.set(white,K.metal);
    for (let j=0;j<n;j++) {
      const a = 2*j/n-1, b = 2*(j+1)/n-1;
      const pt = (t,d,h) => F.P(t*span,v+d,vault(t)+h);
      const depth = Math.abs(i-19)===19 ? 2 : 1.05;
      for (const s of [-1,1]) {
        const [x,z] = F.dir(0,s), w = .19*s;
        k.quad(pt(a,w,-depth),pt(b,w,-depth),pt(b,w,.33),pt(a,w,.33),x,0,z);
      }
      k.quad(pt(a,-.2,-depth),pt(a,.2,-depth),pt(b,.2,-depth),pt(b,-.2,-depth),0,-1,0);
      k.quad(pt(a,-.2,.33),pt(a,.2,.33),pt(b,.2,.33),pt(b,-.2,.33),0,1,0);
    }
  }
}

function supports(F, far, solids) {
  for (const sign of [-1,1]) {
    const u = sign*span;
    if (solids) solids.push({ring:F.ring(u-5,u+5,-43,43),bot:8,top:13});
    else {
      F.k.set(white,K.metal);
      F.box(u-5,u+5,-43,43,8,9.3,null,true,true);
      F.k.set(0x67818b,K.metal);
      F.box(u-4.9,u+4.9,-42,42,9.3,12.4);
      F.k.set(white,K.metal);
      F.box(u-5,u+5,-43,43,12.4,13.3);
      if (!far) for (let v=-41;v<=41;v+=2) F.box(u-5,u+5,v-.1,v+.1,9.3,12.4);
    }
    for (let v=-32;v<=32;v+=16) {
      if (solids) {
        solids.push({ring:F.ring(u-1.6,u+1.6,v-1.8,v+1.8),top:8,bot:0});
        continue;
      }
      F.k.set(white,K.plaster);
      F.box(u-1.5,u+1.5,v-1.8,v+1.8,-3,2);
      for (const s of [-1,1]) {
        F.slab([[v,1.8],[v+s*1.6,1.8],[v+s*7,8.3],[v+s*4.8,8.3]],u-1.35,u+1.35,true);
      }
    }
  }
}

// Platform axes measured halfway between neighbouring pairs of rails.
// The roofs continue beyond the transverse galleries. Keep all posts
// between tracks and keep the open north-east entrance unobstructed.
function platforms(F,solids) {
  const k = F.k;
  for (const v of [-32.5,-17.5,-2,13,28.5]) {
    for (const [a,b] of [[-211,-83],[83,138],[-73.5,73.5]]) {
      if (solids) solids.push({ring:F.ring(a,b,v-4,v+4),bot:5.7,top:6.4});
      else {
        k.set(white,K.metal);
        F.box(a,b,v-4,v+4,6,6.35,null,true,true);
        k.set(0x77919a,K.metal);
        F.box(a,b,v-1.6,v+1.6,5.75,6.05,null,true,true);
      }
      for(let u=a+7;u<b;u+=16) {
        if (solids) {
          solids.push({ring:F.ring(u-.25,u+.25,v-.38,v+.38),bot:0,top:6});
          continue;
        }
        k.set(white,K.metal);
        F.box(u-.22,u+.22,v-.34,v+.34,-3,5.8);
        for (const side of [-1,1]) {
          F.slab([[v,4.4],[v+side*3.4,6],[v+side*2.35,6],[v,4.98]],u-.11,u+.11,true);
        }
      }
    }
  }
}

export function buildStation(k,far=false) {
  const F = new Frame(k,...stationAxis);
  k.floodFn = (x,y) => y>12 ? .62 : .28;
  shell(F,far);
  supports(F,far);
  if (!far) platforms(F);
}
export function stationSolids() {
  const F = new Frame(null,...stationAxis), solids = [];
  supports(F,false,solids);
  platforms(F,solids);
  for (let i=-4;i<=4;i++) {
    const u = i*17.5, y = vault((Math.abs(u)+8.75)/span);
    solids.push({ring:F.ring(u-8.75,u+8.75,-36,36),bot:y-1,top:vault(u/span)+1});
  }
  return solids;
}
