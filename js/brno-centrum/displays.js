// Window fittings in front of the opaque background. Use the existing
// night mask, with warmer pools above the counters and cool reflected sky
// at the top. All small graphics are geometry in the same chunk batch.
import { K, hash2 } from '../landmarkskit.js';
import { block, iron } from './detail.js';

function panel(F,x,y,w,h,depth,color,light=0) {
  F.k.set(color,K.metal).gl=light;
  F.face('f',x-w/2,x+w/2,depth-.01,depth,y,y+h);
}

function cloth(F,u,y,c) {
  const k=F.k;
  k.set(c,K.wood).gl=.12;
  for(const s of [-1,1]) {
    const p=(a,b)=>F.P(u+s*a,.145,y+b);
    k.quad(p(0,0),p(.23,0),p(.21,.89),p(0,.84),F.nx,0,F.nz);
    k.quad(p(.21,.89),p(.33,.81),p(.38,.57),p(.21,.53),F.nx,0,F.nz);
  }
}

export function display(F,w,h,i,style) {
  const k=F.k, seed=Math.round(F.ox*10);
  const cafe=['glass','loggia','atlas','cream','point','crown'].includes(style);
  const palette=[0xcc9965,0xa2553d,0x354c53,0x859d9c,0xbbb19a,0xcdc6b7,0x523946];
  const tint=cafe?0x635749:0x485058;
  const deep=cafe?0x302525:0x232e32;
  const variant=hash2(i,seed);
  // Side walls with a shadowed return and lighter display face.
  k.set(deep,K.metal).gl=.037;
  F.box(-w/2,w/2,-.065,.01,0,h,null,false);
  const T=F.sub(0,.035);
  panel(T,0,.33,w-.14,h-.53,.01,tint,.085);
  panel(T,0,h*.49,w-.24,h*.35,.016,deep,.043);
  panel(T,0,h-.18,w-.2,.061,.03,0xffebb2,.78);
  block(T,0,0,.08,w,.26,.21,iron,K.wood);
  if(cafe) {
    // Suspended brass pendants, broad timber counter, menu and shelving.
    panel(T,0,.46,w-.15,.37,.11,0x574034,.033);
    panel(T,0,.83,w-.08,.067,.14,0xd4a775,.21);
    for(const s of [-1,1]) {
      const u=s*w*.275, y=h*.7+.17*hash2(i,s);
      panel(T,u,y,.024,h-y-.1,.09,iron);
      k.set(0xbe9051,K.metal);
      k.tri(T.P(u-.174,.12,y),T.P(u+.174,.12,y),T.P(u,.12,y+.19),F.nx,0,F.nz);
      panel(T,u,y-.029,.34,.044,.127,0xffe6ae,.88);
      panel(T,u,.9,.13,.21,.122,0xbcb2a2);
    }
    const a=variant>.5 ? .14:-.14;
    panel(T,a,1.05,.64,.76,.089,0x222525,.016);
    for(let j=0;j<5;j++) panel(T,a,1.18+.107*j,.32+hash2(i,j)*.19,.019,.101,0xd2c198,.15);
  } else if(style==='red'||style==='slats'||variant<.38) {
    for(let j=0;j<3;j++){
      const y=.38+j*.53;
      panel(T,0,y,w*.82,.067,.132,0x926e50,.13);
      for(let m=-1;m<=1;m++) {
        const u=m*w*.26, c=palette[(i+j*2+m+1)%palette.length];
        panel(T,u,y+.066,w*.18,.137,.085,c,.067);
        panel(T,u-w*.044,y+.198,w*.09,style==='red' ? .08:.21,.083,c,.09);
      }
    }
  } else {
    panel(T,0,1.74,1.92,.034,.098,0xbab5a5);
    for(let j=-1;j<=1;j++){
      panel(T,j*.59,1.55,.026,.19,.102,iron);
      cloth(T,j*.59,.66,palette[(i+j+1)%palette.length]);
    }
  }
  // Slim glazing bars and a cool transom with a shared reflection.
  panel(T,0,h-.09,w,.09,.181,iron);
  if(h>2.66) {
    k.set(variant>.5?0x434b53:0x30414d,K.glassDark).gl=.052;
    const P=(u,y)=>T.P(w*u,.19,y);
    k.pane(P(-.5,h-.59),P(.5,h-.59),P(.5,h),P(-.5,h),F.nx,F.nz,3,1);
    panel(T,0,h-.64,w,.051,.192,iron);
  }
  const pos=cafe ? .38:.31;
  for(const s of [-1,1]) panel(T,s*w*pos,0,.053,h,.2,iron);
}
