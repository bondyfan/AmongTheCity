import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { paving, portal } from '../landmarks-passage.js';

// Surface numbers 15 and 16 complete the normalised style range (style/16).
// Dark phonolite rubble and lime mortar, distinct from dressed sandstone.
export const rubble=15, rock=16;
export const limestone=0xc6b597, stone=0xb3a895, patina=0x717c80, oak=0x513a2b, shingle=0x88664f;
export const block=(F,u,v,a,b,top,bot=0)=>({ring:F.ring(u,v,a,b),top,bot});
export function edge(k,[x,z],[a,b]) {
  const L=Math.hypot(a-x,b-z);
  return new Frame(k,x,z,(z-b)/L,(a-x)/L);
}

// One opening description for both solid prisms and the vaulted passage.
// u goes across the road, v along it. Do not close the mouths below grade.
export function archSolids(F,[a,b,d,w,h,top]) {
  const r=w/2;
  return [block(F,a,-r,-d,d,top),block(F,r,b,-d,d,top),block(F,-r,r,-d,d,top,h-.35)];
}
export function arch(F,[a,b,d,w,h,top],detail,low=-3) {
  const k=F.k;
  const opening={cols:1,rows:[{y:0,h:h-low,w,open:true,arch:1}]};
  const half=Math.min(-a,b);
  k.set(stone,rubble);
  F.box(-half,half,-d,d,low,top,{f:opening,b:opening,l:a===-half,r:b===half});
  if (a< -half) F.box(a,-half,-d,d,low,top,{r:false});
  if (b>half) F.box(half,b,-d,d,low,top,{l:false});
  k.set(0x887968,rubble);
  F.sub(0,0,low).tunnel(0,w,-d,d,h-low);
  if (!detail) return;
  for (const sign of [-1,1]) portal(k,F.sub(0,d*sign,0,sign<0?Math.PI:0),-.35,w,h+.35,limestone);
  k.set(0xa59378,K.flagstone);
  paving(k,F,-w/2,w/2,-d-.6,d+.6,.09);
}

// Narrow dressed surrounds, projecting drip sill and a recessed dark cross
// window. The mullions stand proud of the leaded glass, below the lintel.
export function windowAt(F,u,y,w=1.5,h=2.25,lights=2) {
  const k=F.k,l=u-w/2,r=u+w/2,depth=.18;
  k.set(0x746753,K.stone);
  F.flat(l-.24,r+.24,.01,.33,y-.19,false);
  k.set(limestone,K.stone);
  F.box(l-.21,r+.21,-.055,.15,y-.16,y+h+.19);
  F.box(l-.32,r+.32,-.02,.33,y-.19,y+.02);
  k.set(0x281f19,K.wood);
  F.box(l-.04,r+.04,.145,.17,y-.02,y+h+.04);
  k.set(0x242526,K.glassDark);
  k.pane(F.P(l,depth,y),F.P(r,depth,y),F.P(r,depth,y+h),F.P(l,depth,y+h),F.nx,F.nz,lights*2,4);
  k.set(0xa49074,K.stone);
  if (h>1.3) F.box(l,r,.16,.245,y+.64*h,y+.64*h+.125);
  for (let i=1;i<lights;i++) {
    const x=l+w*i/lights;
    F.box(x-.07,x+.07,.155,.252,y,y+h);
  }
}

export function band(F,a,b,d,e,y,thick,over,color,kind) {
  F.k.set(color,kind);
  F.box(a-over,b+over,d-over,e+over,y-thick,y,null,true,true);
}
