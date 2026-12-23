// Cut stone around Kit.wallGrid's pointed openings. The inner edge follows
// the same five chords per side, so the reveal is visible even from below.
import { K } from './landmarkskit.js';

export function lancetTrim(S, x, sill, r, h, shutters = false) {
  const k = S.k;
  const tip = sill + h, rise = Math.min(r * 1.45, h / 2), spring = tip - rise;
  const trim = 0xcbb18f, dark = 0x564034;
  for (const sign of [-1,1]) {
    const arc = (i,w,v) => {
      if (i < 0) return S.P(x + sign*(r+w), v, sill);
      const a = i * Math.PI / 10;
      return S.P(x + sign*(r+w)*Math.cos(a), v, spring + (rise+w)*Math.sin(a)**.72);
    };
    let w = 0, d = -.035;
    for (const [width,depth,stone] of [[.046,.075,dark],[.117,.18,trim],[.21,-.01,0x85694d]]) {
      for (let j = -1; j<5; j++) {
        k.set(stone===trim && j>=0 && j%2===0 ? 0xb49471 : stone, K.stone);
        k.quad(arc(j,w,d),arc(j+1,w,d),arc(j+1,width,depth),arc(j,width,depth),S.nx,0,S.nz);
      }
      w = width; d = depth;
    }
  }
  if (sill < .2) return;
  k.set(dark,K.stone);
  S.box(x-r-.17,x+r+.17,-.02,.16,sill-.19,sill-.114,null,false,true);
  k.set(trim,K.stone);
  S.box(x-r-.24,x+r+.24,-.02,.24,sill-.12,sill+.015,null,true,true);
  if (!shutters) return;
  const n = Math.round((spring-sill)/.32);
  for (let i=0; i<n; i++) {
    const y = sill+i*(spring-sill)/n, z = y+(spring-sill)/n*.84;
    k.set(i%3===0 ? 0x66442f : 0x543728,K.wood);
    k.quad(S.P(x-r,-.07,y),S.P(x+r,-.07,y),S.P(x+r,-.285,z),S.P(x-r,-.285,z),S.nx,1,S.nz);
    k.set(0x261d1a,K.wood);
    k.quad(S.P(x-r,-.07,y),S.P(x+r,-.07,y),S.P(x+r,-.07,y+.044),S.P(x-r,-.07,y+.044),S.nx,0,S.nz);
  }
  // The pierced top is divided into two lobes by the mullion.
  for (const sign of [-1,1]) {
    const p=(u,v)=>[x+sign*u*r,spring+v*rise];
    k.set(trim,K.stone);
    S.slab([p(0,0),p(.15,.31),p(.50,.525),p(.79,.34),p(.95,0),
      p(.86,0),p(.69,.274),p(.50,.399),p(.235,.248),p(.07,0)],-.122,-.036);
  }
  k.set(trim,K.stone);
  S.box(x-.043,x+.043,-.055,.052,sill,spring+.051);
  S.box(x-r,x+r,-.096,.04,spring-.08,spring+.025);
}
