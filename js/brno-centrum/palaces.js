// Architectural details in a frame looking out of each street wall.
// Photographic references: GoToBrno (náměstí Svobody), Commons (eastern
// frontage 6889, Dům pánů z Lipé and Dum u ctyr mamlasu Brno).
import { K, hash2 } from '../landmarkskit.js';
import { block, pane, rod, round, sheen, label, stone, iron, gold } from './detail.js';

function atlas(F) {
  const k=F.k, marble=0xe0d5c1, shadow=0xbeb39e;
  block(F,0,.26,-1.7,.98,1.04,3.05,0x897d72,K.stone);
  block(F,0,.3,1.35,1.14,1.14,.18,stone);
  // Feet together, hips back, neck bent under the projecting balcony.
  for(const s of [-1,1]) {
    const p=(u,v,y)=>F.P(s*u,v,y);
    block(F,s*.15,.45,1.53,.21,.53,.12,marble);
    k.set(marble);
    rod(k,p(.16,.33,1.62),p(.18,.28,2.14),.094,.146,7);
    rod(k,p(.18,.28,2.14),p(.21,.36,2.37),.146,.123,7);
    rod(k,p(.21,.36,2.37),p(.18,.18,2.91),.147,.19,7);
    rod(k,p(.37,.45,3.53),p(.5,.4,3.08),.167,.135,7);
    rod(k,p(.5,.4,3.08),p(.31,.53,2.78),.135,.083,7);
    round(F,s*.34,.51,[[.064,2.68],[.103,2.8],[.082,2.9]],marble,7);
  }
  k.set(marble);
  rod(k,F.P(0,.15,2.76),F.P(0,.27,3.13),.35,.266,9);
  rod(k,F.P(0,.27,3.13),F.P(0,.45,3.52),.266,.446,9);
  rod(k,F.P(0,.45,3.52),F.P(0,.28,3.86),.446,.3,9);
  round(F,0,.72,[[.1,3.38],[.185,3.56],[.196,3.78],[.123,3.86],[0,3.88]],marble,10);
  round(F,0,.71,[[.21,3.66],[.22,3.77],[.142,3.89],[0,3.93]],shadow,9);
  block(F,0,.92,3.53,.06,.065,.09,marble);
  for(const s of [-1,1]){
    block(F,s*.077,.903,3.616,.076,.022,.028,0x8c8275);
    block(F,s*.48,.18,3.65,.21,.77,.45,stone);
  }
}

export function mamlas(F) {
  const k=F.k;
  const pale=0xf1e7d2, cap=0x516960;
  for(let i=0;i<4;i++) atlas(F.sub((i-1.5)*4.12,-.99));
  block(F,0,-.045,4.03,20.36,2.24,.37,stone);
  block(F,0,.44,4.37,20.48,1.56,.15,pale);
  block(F,0,1.11,5.34,20.3,.12,.1,iron,K.metal);
  for(let i=-36;i<=36;i++) block(F,i*.277,1.11,4.52,.038,.045,.82,iron,K.metal);
  block(F,0,.62,12.69,20.36,1.03,.22,stone);
  block(F,0,.96,13.65,20.36,.29,.15,pale);
  for(let i=-33;i<=33;i++) block(F,i*.301,.96,12.89,.129,.19,.76,pale);
  block(F,0,.71,19.69,20.31,1.1,.24,stone);
  block(F,0,.52,20.03,20.32,1.28,.39,pale);
  for(let i=-2;i<=2;i++) {
    const u=i*4.12;
    round(F,u,.64,[[.55,4.46],[.55,4.78],[.47,4.88],[.38,4.98],[.31,18.86],
      [.44,18.94],[.59,19.12],[.59,19.41]],pale,12);
    block(F,u,.64,19.41,1.25,1.12,.28,stone);
    for(const s of [-1,1]) round(F,u+s*.34,.9,[[.11,18.93],[.216,19.23],[.16,19.43]],stone,7);
  }
  for(const side of [-1,1]){
    const u=side*12.01;
    block(F,u,.64,13.64,4.17,1.11,.57,stone);
    block(F,u,.25,4.43,4.07,1.09,16.9,pale);
    for(let i=0;i<4;i++){
      const y=5.28+i*3.93;
      pane(F,u,.83,y,1.55,2.44,0x453731,i===0 ? .34:.045);
      block(F,u,.86,y-.16,2.28,.37,.15,stone);
      block(F,u,.87,y+2.42,2.12,.36,.19,stone);
    }
    block(F,u,.94,14.4,1.36,.18,1.45,iron);
    block(F,u,1.05,14.75,.65,.08,.76,gold,K.metal);
    const T=F.sub(u,-1.16);
    block(T,0,0,21.08,4.17,4.23,.42,stone);
    block(T,0,0,21.5,2.81,2.81,3.31,pale);
    for(let j=0;j<4;j++) {
      const S=T.sub(0,0,0,j*Math.PI/2);
      pane(S,0,1.44,22.17,.92,1.82,0x382e28,.11,1,1);
      k.set(stone);
      S.slab([[-1.58,24.49],[0,25.41],[1.58,24.49]],1.3,1.64);
    }
    round(T,0,0,[[2.1,24.61],[1.91,24.93],[1.67,25.39],[1.04,25.99],[.14,26.42],[.04,27.15]],cap,12,K.copper);
  }
}

export function omega(F, W, H) {
  const h=(H-4.19)/5;
  block(F,0,.17,4.14,W,.51,H-4.11,0x232e32,K.metal);
  for(let j=0;j<5;j++) {
    const y=4.2+j*h;
    let x=-W/2;
    for(let i=0;x<W/2-.02;i++){
      const w=Math.min(W/2-x,i%2 ? .47+.86*hash2(i,j) : 1.63+1.22*hash2(j,i,3));
      const d=.47+.12*hash2(j,i,12);
      if(i%2) block(F,x+w/2,d,y,w-.02,.13,h-.08,0x223338,K.metal,.04*hash2(i,j));
      else {
        const col=[0x88c0c2,0x98c9c7,0x84b7bd,0xadd3cc][(i+j*3)%4];
        block(F,x+w/2,d-.033,y,w-.018,.18,h-.067,col,K.clad,.015+.1*hash2(i,j));
      }
      x+=w;
    }
  }
}

function bay(F, h, scroll) {
  const k=F.k, dark=scroll?0x374b51:0x665445, belt=scroll?0x547077:0xc2aa85;
  const r=scroll?1.38:1.55;
  const start=k.s.uv1.length;
  round(F,0,0,[[.28,4.18],[r*.67,4.7],[r,5.21],[r,5.54],[r*.91,5.68],[r*.91,h],
    [r,h+.23],[r,h+.43],[.37,h+.9],[0,h+.95]],belt,14,K.metal);
  if(scroll) sheen(k,start);
  for(let i=0;i<2;i++){
    const y=5.69+i*(h-5.69)/2;
    const wh=(h-5.69)/2-.86;
    round(F,0,0,[[r*.98,y],[r*.98,y+.13]],dark,14);
    for(let j=-2;j<=2;j++){
      const S=F.sub(0,0,0,j*Math.PI/5);
      pane(S,0,r*.929,y+.16,r*.597,wh,0x3e3735,.091+i*.18,1,2);
      block(S,-r*.298,r*.93,y+.1,.098,.12,wh+.1,dark);
      block(S,0,r*.93,y+wh+.16,r*.61,.14,.11,belt);
      S.k.set(scroll?dark:stone);
      S.slab([[-.31,y+wh+.55],[0,y+wh+.79],[.31,y+wh+.55],[0,y+wh+.32]],r*.86,r*.94);
    }
  }
}

export function lipe(F,W,H,marks) {
  const k=F.k;
  for(const s of [-1,1]) {
    bay(F.sub(s*W*.411,.09),H-4.31,false);
    block(F,s*2.15,.42,5,.23,.55,7.36,0xa0855f);
  }
  // Sgraffito frieze, the central arms and the pediment above the portal.
  for(const y of [5.06,9.37,13.58]) for(let i=-10;i<=10;i++) {
    const u=i*.68;
    k.set(i%2 ? 0xb19a76:0xefdbab);
    F.slab([[u-.34,y],[u,y+.19],[u+.34,y],[u,y-.19]],.32,.37);
  }
  k.set(stone);
  F.slab([[-2.63,4.08],[0,5.26],[2.63,4.08]],.29,.87);
  k.set(0x5e4937);
  F.slab([[-1.89,4.23],[0,5.06],[1.89,4.23]],.85,.89);
  for(const s of [-1,1]) {
    block(F,s*1.67,.43,-.35,.29,.45,4.4,stone);
    k.set(0x7d694f);
    rod(k,F.P(s*1.85,.62,8.05),F.P(s*2.77,1.96,12.41),.042);
    block(F,s*2.77,1.94,8.08,.41,.075,4.33,s<0?0xcc3524:0xf3bd25);
  }
  label(F,marks,'DŮM PÁNŮ Z LIPÉ',0,.46,H-.63,8.5,.56,0xccaf89,0x514537);
}

export function klein(F,W,H) {
  const mark=F.k.s.uv1.length;
  for(const s of [-1,1]) bay(F.sub(s*W*.318,.14),H-1.74,true);
  block(F,0,.5,4.56,6,.99,.25,0x486367,K.metal);
  block(F,0,1,5.69,5.81,.1,.09,0x314247,K.metal);
  for(let i=-11;i<=11;i++) block(F,i*.25,1,4.81,.044,.047,.89,iron,K.metal);
  // The railing and apron are cast iron.
  for(let i=mark;i<F.k.s.uv1.length;i+=2)
    if(F.k.s.uv[i]===K.metal/16) F.k.s.uv1[i+1]=.5;
}
