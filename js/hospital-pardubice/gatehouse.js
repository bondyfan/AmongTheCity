import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { blue, label, pane, steel, yellow } from './details.js';

// The building carrying Zdravotnické potřeby straddles the inbound lane
// from Kyjevská. u runs east to the street, v south to the separate exit.
const frame=k=>new Frame(k,2414.7,238,.18,.984);
const height=8.24;
function boom(F) {
  const k=F.k;
  k.set(0xd45330);
  F.box(-.19,.19,-.18,.18,0,1.16);
  k.set(steel,K.metal);
  F.box(-.21,.21,-.19,.19,1.16,1.39);
  for(let i=0;i<8;i++) {
    k.set(i%2?0xd03726:0xffffff);
    F.box(-.055,.055,.18,.25,1.26+i*.38,1.64+i*.38);
  }
  k.set(0x64ed8d); k.gl=.82;
  F.face('f',-.17,-.09,.18,.21,1.21,1.33);
}
function board(F,text) {
  const k=F.k;
  k.set(blue);
  F.box(-2.51,2.51,-.14,.08,4.45,5.48,null,true,true);
  label(F,text,0,.115,4.74,.44);
  k.set(yellow);
  F.face('f',-2.51,2.51,.08,.105,4.46,4.54);
}
function build(k) {
  const F=frame(k);
  k.set(0xcabda6);
  F.box(0,14.13,2.85,15.1,k.terrain?-.55:0,height);
  F.box(0,9.78,-2.5,2.85,4.46,height,null,true,true);
  k.set(0x4c6982,K.panel);
  F.box(-.08,14.19,2.79,15.17,3.55,4.62,null,true,true);
  k.set(0x7d7770,K.metal);
  F.box(-.17,14.35,2.65,15.25,height-.06,height+.26,null,true,true);
  F.box(-.17,9.97,-2.58,2.65,height-.06,height+.26,null,true,true);
  // Upper office, glass retail frontage and the service window facing out.
  for(const S of [F.sub(14.13,15.1,0,Math.PI/2), F.sub(0,2.85,0,-Math.PI/2)]) {
    pane(S,.53,11.8,.042,.82,3.43,8,2);
    for(let i=0;i<4;i++) pane(S,.6+3*i,2.68+3*i,.042,5.18,7.53);
    label(S,'ZDRAVOTNICKÉ POTŘEBY',6.12,.13,3.96,.34);
    k.set(0x1b9459);
    S.face('f',.49,1.35,.105,.14,3.97,4.24);
    S.face('f',.78,1.063,.105,.14,3.71,4.5);
  }
  for(let i=0;i<5;i++) pane(F,.45+2.72*i,2.65+2.72*i,15.15,5.22,7.38);
  pane(F,.42,13.4,15.15,1.16,3.21,8,1);
  k.set(0x394550,K.metal);
  F.box(-.23,14.38,14.9,15.84,3.37,3.55,null,true,true);
  for(const x of [1,8.85]) {
    k.set(0xffcd46);
    F.box(x-.25,x+.25,2.46,2.85,0,1.04);
  }
  const inSign=F.sub(9.78,0,0,Math.PI/2);
  board(inSign,'VJEZD');
  label(inSign,'NEMOCNICE',0,.1,6.35,.42,blue);
  const outSign=F.sub(3.12,17.92,0,-Math.PI/2);
  board(outSign,'VÝJEZD');
  k.set(steel,K.metal);
  outSign.box(-2.95,-2.69,-.18,.1,0,5.5);
  outSign.box(-2.9,2.55,-.17,.085,5.48,5.62,null,true,true);
  F.box(10.47,11.37,14.99,15.36,1.06,2.78);
  k.set(0x4f9586); F.face('f',10.58,11.26,15.36,15.4,1.9,2.34);
  k.set(0xffbf51); F.face('f',10.6,11.23,15.36,15.4,1.5,1.57);
  boom(F.sub(9.35,15.5,k.rel(...F.xz(9.35,15.5)),-Math.PI/2));
  boom(F.sub(10.2,2.66,k.rel(...F.xz(10.2,2.66)),Math.PI/2));
}
function solids() {
  const F=frame(null);
  return [
    {ring:F.ring(0,14.13,2.85,15.1),bot:0,top:height},
    {ring:F.ring(0,9.78,-2.5,2.85),bot:4.46,top:height},
    {ring:F.ring(3,3.3,15,20.44),bot:4.45,top:5.62},
    {ring:F.ring(9.13,9.57,15.3,15.72),bot:0,top:4.3},
    {ring:F.ring(10,10.4,2.47,2.85),bot:0,top:4.3},
  ];
}

export const gatehouse={
  id:'pardubice-hospital-gate',at:[2422.55,243.56],area:231.36,r:1.75,tol:.12,
  protectStructure:true,kind:'yes',name:'Zdravotnické potřeby',top:height,reach:6,build,solids,
};
