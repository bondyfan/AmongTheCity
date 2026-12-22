// East elevation and ambulatory in the same frame and material as the shaft.
import { K } from './landmarkskit.js';
import { circle, rect } from './landmarks-parts.js';

const limestone = 0xcbb798, deep = 0x574636, trim = 0xab9170;
function dial(S) {
  const k = S.k, y = 33.65;
  for (const [radius, offset, hex] of [[2.28,.1,deep],[2.12,.18,0xe5ad53],[1.94,.21,0x15151c],
    [1.32,.23,0xba873d],[1.25,.25,0x282320]]) {
    k.set(hex,K.metal);
    S.slab(circle(0,y,radius,48),offset-.04,offset);
  }
  k.set(0xffc957,K.metal);
  k.gl = .24;
  function radial(a, r0, r1, w, z) {
    const x = Math.sin(a), h = Math.cos(a);
    const p = (r,u) => [r*x + u*h,y + r*h - u*x];
    S.slab([p(r0,-w),p(r0,w),p(r1,w*.68),p(r1,-w*.68)],z,z+.035);
  }
  for(let i=0;i<60;i++) {
    const a=i*Math.PI/30;
    if(i%5) radial(a,1.77,1.91,.023,.24);
    else {
      radial(a,1.37,1.85,.093,.24);
      radial(a,1.4,1.45,.14,.28);
      radial(a,1.79,1.84,.14,.28);
    }
  }
  radial(-1.04,-.33,1.18,.115,.31);
  radial(.77,-.32,1.67,.074,.36);
  S.slab(circle(0,y,.19,10),.28,.44);
}

function lancet(S, u, y, w, h, glass) {
  const k=S.k;
  const arch=(a,b,c)=>[[u-a,y-b],[u+a,y-b],[u+a,y+h*.68],[u+.78*a,y+h*.84],
    [u,y+h+c],[u-.78*a,y+h*.84],[u-a,y+h*.68]];
  k.set(trim,K.stone);
  S.slab(arch(w+.16,.12,.32),-.03,.12);
  k.set(0x261e18,K.wood);
  k.gl=glass;
  S.slab(arch(w,0,.1),.115,.15);
  k.set(limestone,K.stone);
  S.slab(rect(u-w-.26,y-.23,u+w+.26,y-.05),-.035,.27);
  S.slab(rect(u-.045,y,u+.045,y+h*.87),.15,.22);
  S.slab(rect(u-w,y+h*.61,u+w,y+h*.61+.09),.15,.22);
}

export function eastElevation(T,hu,hv) {
  const k=T.k, C=T.sub(hu,0,0,Math.PI/2);
  dial(C);
  for(const s of [-1,1]) {
    for(const [x,y,w,h] of [[1.86,19.5,.43,2.1],[1.86,25.5,.46,2.12],
      [1.72,36.57,.5,2.17],[.8,39.55,.56,1.77]]) lancet(C,s*x,y,w,h,0);
    // Dressed corner quoins have alternating long and short returns.
    for(let i=0;i<40;i++) {
      const y=15.15+i*.66, w=i%2?.54:.92;
      k.set(i%3?0xb7a58d:0xccbaa0,K.stone);
      T.box(hu-w,hu+.074,s*hv-(s<0?.075:w),s*hv+(s<0?w:.075),y,y+.604,null,true,true);
    }
  }
  for (const [a,r] of [[0,hv],[Math.PI,hv],[Math.PI/2,hu],[-Math.PI/2,hu]]) {
    const B=T.sub(0,0,0,a).sub(0,r+.73);
    k.set(deep,K.stone);
    B.slab(rect(-5.65,42.5,5.65,45.46),-.9,-.71);
    for(let i=-4;i<=4;i++) {
      const u=i*1.17;
      k.set(trim,K.stone);
      B.slab([[u-.18,40.95],[u+.18,40.95],[u+.41,42.06],[u-.41,42.06]],-.79,-.08);
      k.set(limestone,K.stone);
      B.slab([[u-.585,43.04],[u-.445,43.04],[u-.445,44.55],[u-.32,44.9],[u,45.11],
        [u+.32,44.9],[u+.445,44.55],[u+.445,43.04],[u+.585,43.04],[u+.585,45.54],[u-.585,45.54]],-.42,.08);
      B.slab(rect(u-.58,44.49,u-.32,44.63),-.39,.14);
    }
    for (const [y,d] of [[42.45,.23],[43.41,.17],[45.37,.14]]) {
      k.set(limestone,K.stone);
      B.slab(rect(-5.72,y,5.72,y+.14),-.45,d);
    }
    // A projecting dormer breaks each slate slope.
    const D=B.sub(0,-2.16);
    k.set(0x3a3228,K.metal);
    D.slab([[-.76,49.05],[.76,49.05],[.76,50.43],[0,51.57],[-.76,50.43]],-1.6,.38);
    lancet(D.sub(0,.39),0,49.32,.41,1.31,.06);
  }
}

export function northWing(F) {
  const k=F.k, S=F.sub(33.9,-2.5,0,Math.PI/2);
  for (const s of [-1,1]) {
    const x=s*2.99;
    k.set(0xe4cfa9,K.stone);
    S.slab(rect(x-.19,0,x+.19,14.9),-.01,.16);
    for (const y of [4.6,8.8]) {
      const u=s*1.25;
      k.set(0x776451,K.stone);
      S.slab(rect(u-.84,y-.14,u+.84,y+2.18),0,.05);
      k.set(0x33231a,K.wood);
      k.gl=.09;
      S.slab(rect(u-.61,y,u+.61,y+2),.05,.08);
      k.set(0xdac6a0,K.stone);
      S.slab(rect(u-.93,y-.24,u+.93,y),0,.23);
      S.slab(rect(u-.06,y,u+.06,y+2),.08,.15);
      S.slab(rect(u-.61,y+1.23,u+.61,y+1.34),.08,.15);
    }
    lancet(S,s*1.38,.26,.81,3.04,.62);
  }
  for (const y of [3.89,12.12,14.56]) {
    k.set(limestone,K.stone);
    S.slab(rect(-3.4,y,3.4,y+.22),0,.28);
  }
}
