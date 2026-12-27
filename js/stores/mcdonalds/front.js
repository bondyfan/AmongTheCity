// Fixed details are part of the pavilion batch, including in the mesh worker.
// Metres in the door frame. Keep the centre clear for automatic door leaves.
import { K } from '../../landmarkskit.js';
import { apronOf, apronY, hashK } from '../site.js';

const graphite = 0x282e2d, trim = 0x424746;
const cedar = [0xad7042, 0xbc8455, 0xd09b66, 0xbf8752];

function planter(kit, F, site, x, v, length, floor) {
  const a = x - length / 2, b = x + length / 2;
  kit.set(graphite, K.metal);
  F.box(a, b, v - .25, v + .25, floor - .09, floor + .51);
  kit.set(0x714930, K.wood);
  F.box(a - .015, b + .015, v - .27, v + .27, floor + .1, floor + .47);
  kit.set(0x453123, K.wood);
  F.flat(a + .055, b - .055, v - .19, v + .19, floor + .514);
  const greens = [0x36532e, 0x536d35, 0x70863d, 0x94a550, 0x425e32];
  const rand = i => hashK(site.key, Math.round(x * 100) + i);
  // Clumps of ornamental grass, folded blades catching light on both sides.
  for (let i = 0; i < length * 12; i++) {
    const u = a + .1 + (length - .2) * rand(7*i), z = v + .31 * (rand(7*i+1) - .5);
    const h = floor + .68 + rand(7*i+2) * .32;
    for (let j = 0; j < 5; j++) {
      const t = 2.4 * j + i, du = Math.cos(t), dv = Math.sin(t);
      const A = F.P(u, z, floor + .5);
      const B = F.P(u - dv * .072, z + du * .072, floor + .51);
      const C = F.P(u + du * .19, z + dv * .19, h - j * .029);
      kit.set(greens[(i+j)%5], K.plaster);
      kit.tri(A,B,C,0,1,0);
      kit.tri(A,B,C,0,-1,0);
    }
  }
}

export function entrance(kit, F, site) {
  const { uL, uR, hF, glassTop, floor, spots } = site;
  const c = spots.canopy, top = c.y + .14;
  // Dark reveal under the parapet and a standing seam folded over its top.
  kit.set(graphite, K.metal);
  F.box(uL, uR, .005, .19, glassTop + .02, glassTop + .17, null, true, true);
  F.box(uL, uR, -.18, .115, hF - .045, hF + .048);
  const n = Math.ceil((uR - uL) / 2.15);
  for (let i = 0; i < n; i++) {
    const lo = uL + (uR-uL) * i/n, hi = uL + (uR-uL) * (i+1)/n;
    kit.set(i%2 ? 0x383c39 : 0x343936, K.metal);
    F.face('f', lo+.009, hi-.009, .01, .054, hF-.926, hF-.045);
  }
  kit.set(0xa87248, K.wood);
  for (let j = 0; j < 3; j++) {
    const y = glassTop + .19 + .094*j;
    F.box(uL,uR,.004,.094,y,y+.081,null,true,true);
  }
  // Slim supported awning, oak soffit, gold blade and recessed downlights.
  kit.set(graphite, K.metal);
  F.box(c.u0-.06,c.u1+.06,-.02,c.d+.055,top,top+.085,null,true,true);
  for (const s of [-1,1]) {
    const x = s*(site.door.w/2+.088);
    F.box(x-.078,x+.078,.03,.29,floor-.13,c.y);
    F.box(x-.092,x+.092,.02,c.d-.07,c.y-.084,c.y);
  }
  kit.set(0xbc854e, K.wood);
  F.flat(c.u0,c.u1,.03,c.d-.04,c.y-.014,false);
  for (const x of [-.9,0,.9]) {
    const [px,pz] = F.xz(x,.94);
    kit.set(graphite,K.metal);
    kit.lathe(px,pz,[[.094,c.y],[.094,c.y-.035],[0,c.y-.035]],10);
    kit.set(0xffecc0,K.plaster); kit.gl = 1;
    kit.lathe(px,pz,[[0,c.y-.04],[.075,c.y-.04]],10);
  }
  const ap = apronOf(site, (x,z) => kit.rel(x,z));
  // Keep the new planting against the glazing and off the pedestrian lanes.
  for (const s of [-1,1]) {
    const x = s * 5.37, v = .48;
    if (x - 1.48 < ap.u0 || x + 1.48 > ap.u1) continue;
    planter(kit,F,site,x,v,2.85,apronY(ap,x,v));
  }
}

export function finCladding(kit,F,site,left,right,H) {
  const step = (right-left)/11;
  for (let j=0; j<11; j++) {
    const x=left+j*step;
    kit.set(cedar[(j*3+Math.floor(j/3))%4],K.wood);
    F.box(x+.011,x+step-.011,.54,.641,site.floor+.18,H-1.54,{b:false});
  }
  kit.set(graphite,K.metal);
  F.box(left-.035,right+.035,-.08,.624,H-1.515,H-.14);
  F.box(left-.02,right+.02,.03,.67,site.floor-.16,site.floor+.18);
  F.box(left-.042,right+.042,-.13,.675,H-.06,H+.039);
  kit.set(0xffcd6b,K.plaster); kit.gl=.94;
  F.face('f',left+.035,right-.035,.605,.648,H-1.566,H-1.526);
}
