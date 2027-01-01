import { K } from '../landmarkskit.js';
import { signQuad } from '../stores/signs.js';

export const WHITE=0xf0ede5, SHADE=0xaba8a1, RIM=0xe6e5df, DARK=0x30363c;
export const RED=0xb61823, FRAME=0xa53724, STEEL=0x849097, BLUE=0x355065;
export const bottom = F => F.k.terrain ? -1 : 0;
// The forecourt has a built staircase. Most side and service doors
// instead meet the surrounding slope, 3.5 m higher in the west.
export const sill = (F,x,v) => F.k.terrain ? F.k.rel(...F.xz(x,v))+.025 : 0;

export function panel(F,x0,x1,v,y0,y1,color,kind=K.plaster,glow=0) {
  F.k.set(color,kind).gl=glow;
  F.face('f',x0,x1,v,v,y0,y1);
}

export function box(F,x0,x1,v0,v1,y0,y1,color,kind=K.plaster,under=false) {
  F.k.set(color,kind);
  F.box(x0,x1,v0,v1,y0,y1,null,true,under);
}

export function pane(F,x0,x1,v,y0,y1,nx=2,ny=1,tint=BLUE,lit=.16,dark=true) {
  const k=F.k;
  k.set(tint,dark?K.glassDark:K.glass).gl=lit;
  k.pane(F.P(x0,v,y0),F.P(x1,v,y0),F.P(x1,v,y1),F.P(x0,v,y1),F.nx,F.nz,nx,ny);
}

export function sign(F,marks,label,x,v,y,w,h,background=RED,trim=0xffffff) {
  signQuad(marks,{label,sign:background,trim},...F.xz(x,v),y+F.k.ground+F.y,w,h,F.nx,F.nz);
}

// Outward looking frame along an edge of a positive-area perimeter.
export function along(F,[a,b],[c,d]) {
  const len=Math.hypot(c-a,d-b);
  return [F.sub((a+c)/2,(b+d)/2,0,Math.atan2(d-b,a-c)),len*.5];
}

export function strip(F,x0,y0,x1,y1,v,width,color) {
  const t=width*.5/Math.hypot(x1-x0,y1-y0),dx=(y1-y0)*t,dy=(x0-x1)*t;
  F.k.set(color,K.metal).quad(F.P(x0+dx,v,y0+dy),F.P(x1+dx,v,y1+dy),
    F.P(x1-dx,v,y1-dy),F.P(x0-dx,v,y0-dy),F.nx,0,F.nz);
}

export function door(F,x,v,y,w=2,h=2.65,detail=true) {
  const a=x-w*.5,b=x+w*.5;
  panel(F,a,b,v,y,y+h,0xd4d3c8,K.metal);
  pane(F,a+.09,b-.09,v+.025,y+.36,y+h-.12,2,1,0x203042,.09,false);
  if (!detail) return;
  panel(F,a+.04,b-.04,v+.05,y+.94,y+1.01,0xd6d7ce);
  for(const s of [-1,1]) {
    const u=x+s*.15;
    panel(F,u-.033,u+.033,v+.08,y+.85,y+1.4,DARK,K.metal);
  }
}
