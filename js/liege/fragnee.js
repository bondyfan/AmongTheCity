import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { GOLD } from '../landmarks-parts.js';

import { bridgeAxis, deckAt } from './deck.js';

const box = [3047,-143477,3238,-143389];
const steel = 0x455b67, bronze = 0x476761, granite = 0x988f80;

function fame(k,F,far) {
  const pos = F.xz(0,0);
  k.set(granite,K.stone);
  F.box(-1.45,1.45,-1.45,1.45,-3,2);
  k.lathe(...pos,[[1.54,2],[1.54,2.4],[1.04,2.7],[.78,11.8],[1.2,12.4],[1.2,12.9],[.68,13.2],[.5,14]],far?6:12);
  k.set(GOLD,K.metal);
  k.lathe(...pos,[[.5,14],[.2,15],[.35,15.7],[.14,16],[.27,16.3],[0,16.6]],7);
  for (const s of [-1,1]) {
    F.slab([[0,15.3],[.6*s,16.2],[1.52*s,17.1],[1.07*s,15.95],[.42*s,15.4]],-.24,.06);
  }
  if (far) return;
  k.set(bronze,K.copper);
  k.lathe(...pos,[[1.18,2.5],[1.18,2.9],[1,3],[.78,11.5],[1.25,12.1]],12);
  for (const s of [-1,1]) {
    k.lathe(...F.xz(s*1.1,0),[[.42,2],[.42,3.3],[.21,3.55],[.31,3.82],[0,4.1]],6);
  }
}

function lamp(k,F) {
  k.set(bronze,K.copper);
  k.lathe(...F.xz(0,0),[[.22,0],[.22,.75],[.08,1.1],[.08,3.7],[.16,4]],7);
  for (const s of [-1,0,1]) {
    const x = s*.48, h = s===0 ? 4.65 : 4;
    k.set(bronze,K.copper);
    if (s) F.slab([[0,3.15],[x,3.47],[x,3.61],[0,3.4]],-.055,.055);
    k.lathe(...F.xz(x,0),[[.1,h-.53],[.22,h-.42],[.24,h+.12],[0,h+.39]],6);
    k.set(0xffe6ad,K.metal);
    k.gl = 1;
    k.lathe(...F.xz(x,0),[[.21,h-.42],[.265,h+.05]],6);
  }
}

function spans(k,F,far) {
  k.set(steel,K.metal);
  F.box(-89,89,-8.6,8.6,-.6,far ? .08 : -.25,null,true,true);
  for (const u of [-82,-31.5,31.5,82]) {
    k.set(granite,K.stone);
    F.box(u-1.94,u+1.94,-9,9,-14,-.27);
    for(const s of [-1,1]) {
      k.lathe(...F.xz(u,8.7*s),[[2.5,-13],[2.5,-6.2],[2,-5.7],[1.65,-.4],[1.9,.05],[1.85,.27]],8);
      if (Math.abs(u)===82) fame(k,F.sub(u,9*s,0,Math.PI/2),far);
    }
  }
  for(const [a,b] of [[-82,-31.5],[-31.5,31.5],[31.5,82]]) {
    const n = far?6:16;
    const curve = Array.from({length:n+1},(_,i)=>[a+(b-a)*i/n,-1.32-5*(2*i/n-1)**2]);
    for(const v of (far?[-8,8]:[-8,-4,0,4,8])) {
      k.set(steel,K.metal);
      F.slab([...curve,...curve.map(([x,y])=>[x,y-.77]).reverse()],v-.22,v+.22);
      if (!far) for (const [x,y] of curve.slice(1,-1)) F.box(x-.102,x+.102,v-.13,v+.13,y,-.55);
    }
  }
  if (far) return;
  for (const s of [-1,1]) {
    const v = 8.53*s;
    k.set(0xa6a198,K.paving);
    F.box(-89,89,7.36*s-1.22,7.36*s+1.22,-.45,.115);
    k.set(granite,K.stone);
    F.box(-89,89,6.17*s-.09,6.17*s+.09,-.15,.17);
    k.set(bronze,K.copper);
    for(const h of [.22,1.16]) F.box(-89,89,v-.1,v+.1,h,h+.12);
    for(let i=-88;i<=88;i+=2) {
      k.set(steel,K.metal);
      F.box(i-.064,i+.064,v-.12,v+.12,-.22,1.3);
      if (i===88) continue;
      k.set(GOLD,K.metal);
      for(const d of [-1,1]) {
        F.slab([[i,.75],[i+1,.75+d*.45],[i+2,.75],[i+1,.75+d*.26]],v-.06,v+.06);
      }
    }
    for(const x of [-70,-55,-41,-28,-14,0,14,28,41,55,70]) lamp(k,F.sub(x,v));
  }
}

export const FRAGNEE = {
  id:'fragnee',region:'liege',box,
  build(k,ctx) {
    if (ctx.chunkOf(...bridgeAxis.slice(0,2)) !== ctx.key) return;
    k.ground = deckAt(0);
    const start = k.s.pos.length;
    k.floodFn = (x,y)=>y>1 ? .78 : .38;
    spans(k,new Frame(k,...bridgeAxis),false);
    // Keep the kerbs and railing level with the sloping deck.
    const p = k.s.pos;
    for (let i=start;i<p.length;i+=3) {
      const u = (p[i]-axis.ox)*axis.ux + (p[i+2]-axis.oz)*axis.uz;
      p[i+1] += deckAt(u)-k.ground;
    }
  },
};

export const FRAGNEE_FAR = {
  id:'fragnee',ground:deckAt(0),frame:bridgeAxis,box,
  build:(k,F)=>spans(k,F,true),
};

const axis = new Frame(null,...bridgeAxis);
// A thin fence either side of the footways, wider at the four plinths.
// The quays and river below the road remain open.
export function collideFragnee(pos,radius,y) {
  if (pos.z < box[1] || pos.z > box[3] || pos.x < box[0] || pos.x > box[2] ||
      y === undefined || y < deckAt(0)-1 || y > deckAt(0)+1.8) return false;
  const [u,v] = axis.local(pos.x,pos.z);
  if (Math.abs(u)>89+radius) return false;
  const plinth = Math.abs(Math.abs(u)-82) < 1.45+radius;
  const edge = plinth ? 9 : 8.53;
  const clearance = radius + (plinth ? 1.45 : .12);
  const delta = Math.abs(v)-edge;
  if (Math.abs(delta)>=clearance) return false;
  const shift = Math.sign(v) * ((delta>0 ? clearance : -clearance)-delta);
  pos.x += shift*axis.nx;
  pos.z += shift*axis.nz;
  return true;
}
