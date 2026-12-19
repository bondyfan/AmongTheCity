import { K, hash2 } from '../landmarkskit.js';
import { signQuad } from '../stores/signs.js';

export function plaque(F,marks,name,u,v,y,w,h) {
  const [x,z]=F.xz(u,v);
  signQuad(marks,{label:'@carre/'+name,sign:0x291e1a,trim:0xffe6bc},
    x,z,F.k.ground+F.y+y,w,h,F.nx,F.nz);
}

// Exposed faces on both sides, including the underside of overhangs.
export function box(F,x,y,z,w,h,d,c,kind=K.wood,glow=0) {
  F.k.set(c,kind).gl=glow;
  F.box(x-w/2,x+w/2,z-d/2,z+d/2,y-h/2,y+h/2,null,true,true);
}

export function round(F,x,z,profile,color,n=7,glow=0) {
  F.k.set(color,K.wood).gl=glow;
  F.k.lathe(...F.xz(x,z),profile.map(([r,y])=>[r,F.y+y]),n);
}

export function blade(F,marks,x,name,tone,y=4.2) {
  const B=F.sub(x,.66,y,Math.PI/2);
  box(B,0,.61,0,1.42,.065,.068,0x262525,K.metal);
  for (const u of [-.29,.29]) box(B,u,.51,0,.033,.2,.035,0x352924);
  box(B,0,0,0,.86,.98,.12,0x40342e);
  for (const a of [0,Math.PI]) plaque(B.sub(0,0,0,a),marks,'blade/'+name+'/'+tone,0,.094,0,.81,.93);
}

export function lamp(F,x,y,z) {
  const p=F.sub(x,z,y);
  const iron=0x30292b;
  round(p,0,0,[[.045,-.28],[.09,-.21],[.09,-.18]],iron,6);
  round(p,0,0,[[.08,-.18],[.15,.12]],0xffd686,6,.98);
  round(p,0,0,[[.175,.12],[.175,.15],[.043,.24],[.032,.3]],iron,6);
}

// Each blade curves from the centre of the clump, folded about a lighter rib.
export function leaves(F,x,y,z,size,seed,count=10,hanging=false) {
  const k=F.k;
  for(let i=0;i<count;i++) {
    const b=F.sub(x,z,y,i*2.4+seed);
    const reach=size*(.35+.5*hash2(seed,i)),h=(hanging?-1:1)*size*(1.12-.72*i/count);
    const w=size*(.075+.065*hash2(i,seed));
    const a=b.P(0,0,0),m=b.P(0,reach*.45,h*.83),t=b.P(0,reach,h-.13*size);
    for(const s of [-1,1]) {
      const q=b.P(s*w,reach*.47,h*.74);
      k.set([0x428149,0x8eaa4b,0x508845,0x216148,0x709748][(i+(s+1))%5]);
      for(const up of [-1,1]) {
        k.tri(a,q,m,0,up,0);
        k.tri(m,q,t,0,up,0);
      }
    }
  }
}

export function pot(F,x,z,height,size,seed,count) {
  round(F,x,z,[[.18,height-.12],[.26,height+.42],[.28,height+.46],[.28,height+.51],[0,height+.51]],0x955039,8);
  round(F,x,z,[[.263,height+.35],[.27,height+.39]],0x543429,8);
  leaves(F,x,height+.48,z,size,seed,count);
}
