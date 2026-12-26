import { K } from '../landmarkskit.js';

// Single exposed faces for inlaid ornaments. The stonework around them
// projects in 3D so reveals and string courses can cast real shadows.
export function panel(F,x,v,y,w,h,hex,kind=K.metal,glow=0) {
  F.k.set(hex,kind).gl=glow;
  F.face('f',x-w/2,x+w/2,v,v,y,y+h);
}

export function block(F,x,v,y,w,d,h,hex,kind=K.stone) {
  F.k.set(hex,kind);
  F.box(x-w/2,x+w/2,v-d/2,v+d/2,y,y+h);
}

export function column(F,x,v,y,r,h,hex) {
  F.k.set(hex,K.stone);
  F.k.lathe(...F.xz(x,v),[[r*1.35,F.y+y],[r*1.35,F.y+y+.23],[r,F.y+y+.38],
    [r*.86,F.y+y+h-.39],[r*1.36,F.y+y+h-.2],[r*1.36,F.y+y+h]],8);
}

// Paired arcs meeting at the apex. Two nested layers also form door
// archivolts, slit surrounds and the louvred openings of the belfry.
export function lancet(F,x,v,y,w,h,hex,rise=w*.77,kind=K.metal) {
  const r=w/2, spring=y+h-rise, k=F.k;
  panel(F,x,v,y,w,h-rise,hex,kind);
  for (const sign of [-1,1]) {
    const pivot=F.P(x,v,spring);
    let p=F.P(x+sign*r,v,spring);
    for(let i=1;i<=4;i++) {
      const t=i/4, q=F.P(x+sign*r*(1-t*t*.84-t*.16),v,spring+t*rise);
      k.tri(pivot,p,q,F.nx,0,F.nz);
      p=q;
    }
  }
}

export function gable(F,x,v,y,r,h,hex,depth=.34) {
  F.k.set(hex,K.stone);
  F.slab([[x-r,y],[x,y+h],[x+r,y]],v-depth,v);
}
