import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { HOSPITAL_EXIT } from './site.js';
import { nx, nz } from './plan.js';
import { blue, label, pane, steel, white, wing, yellow } from './details.js';
import { forecourt, forecourtSolids, pavingPlan } from './forecourt.js';

// Geometry from the surveyed footprint, the NPK photograph on pardubice.nempk.cz
// and the CUP section published by Časopis Stavebnictví. The glass notch is
// 17.4 m across. Its public entrance opens between the two ambulance wings.
const { door }=HOSPITAL_EXIT;
const frame=k=>new Frame(k,door.x,door.z,nx,nz);
const wings=[[-30,-8],[9.4,31.55]];
const roof=31.43, pad=32.4;
const columns=[-27.8,-21.95,-16.1,-10.25,11.65,17.55,23.45,29.3];

function vestibule(F) {
  const k=F.k;
  const sill=k.rel(door.x,door.z);
  const D=F.sub(0,0,sill);
  // A lit lobby visible between retracted door leaves, with the return walls
  // recessed behind the threshold. No pane or collision across the opening.
  k.set(0xd0d5d0);
  D.sub(0,-5.66,0).face('f',-1.73,1.73,-.03,0,0,3.15);
  for (const sign of [-1,1]) {
    const side=D.sub(sign*1.71,-1.32,0,-sign*Math.PI/2);
    side.face('f',sign>0?-4.39:0,sign>0?0:4.39,-.02,0,0,3.16);
  }
  k.set(0x89969a); D.flat(-1.72,1.72,-5.7,.3,.11);
  k.set(0xd6d2c7); D.flat(-1.72,1.72,-5.7,.15,3.1,false);
  k.set(blue); D.box(-1.69,1.69,-5.5,-5.38,1.25,2.1);
  label(D,'INFORMACE',0,-5.35,1.53,.26);
  k.set(0xd5b391,K.wood);
  D.box(-1.7,1.7,-5.67,-4.95,0,.91);
  k.set(white);
  D.box(-1.7,1.7,-5.65,-4.83,.91,1.01);
  k.set(steel);
  D.box(.62,.75,-5.22,-5.11,1.01,1.18);
  D.box(.37,1,-5.18,-5.08,1.16,1.49);
  D.face('f',-1.6,1.6,-4.97,-4.92,.17,.22);
  for(const z of [-4.3,-2.1,1.3,3.6]) {
    k.set(0xfff8dd); k.gl=.85;
    const lamp=z<0?3.06:3.34;
    D.box(-1.08,1.08,z-.12,z+.12,lamp,lamp+.04,null,true,true);
  }
  for(const side of [-1,1]) {
    const x=side*2.52;
    k.set(steel,K.metal);
    D.box(x-.83,x+.83,-.19,.015,0,2.83);
    pane(D,x-.76,x+.76,.04,.22,2.74,1,1,0x537989);
    k.set(white);
    for(const y of [.89,1.43]) D.face('f',x-.76,x+.76,0,.065,y,y+.058);
    for(let i=0;i<8;i++) D.face('f',x-.72+i*.19,x-.63+i*.19,0,.066,1.01,1.1);
    k.set(steel); D.box(x-.83,x+.83,-1.36,-.16,0,2.86);
  }
  k.set(steel); D.box(-3.4,3.4,-1.35,.23,2.83,3.38,null,true,true);
  label(D,'VSTUP',0,.265,2.98,.2);
  k.set(0x252f34); D.box(-.19,.19,.22,.33,2.77,2.89);
  k.set(0x54f588); k.gl=1; D.face('f',-.06,.06,.33,.35,2.79,2.82);

  // The deep yellow fold is visible from both ends of the arrivals loop.
  k.set(yellow);
  for(const u of [-5.65,5.65]) D.box(u-.17,u+.17,-1.31,4.84,0,3.38);
  D.box(-5.82,5.82,-1.34,4.84,3.38,4.24,null,true,true);
  label(D,'PARDUBICKÁ NEMOCNICE',0,4.88,3.57,.39,0x142738,1.43);
  k.set(0xe87028); D.box(3.55,4.97,-1.3,-1.16,1.25,2.67);
  label(D,'1',4.26,-1.13,1.56,.8);
  k.set(blue); D.box(-4.99,-3.58,-1.29,-1.14,1.14,2.46);
  label(D,'H',-4.28,-1.11,1.43,.73);
}

function portal(F,u,text) {
  const k=F.k;
  const D=F.sub(u,4.5,k.rel(...F.xz(u,4.5)));
  k.set(yellow);
  D.box(-2.51,2.51,0,1.24,3.09,3.87,null,true,true);
  for(const x of [-2.4,2.4]) D.box(x-.11,x+.11,0,1.24,0,3.09);
  label(D,text,0,1.28,3.31,.31,0x162831);
  k.set(steel); D.box(-2.29,2.29,.06,.24,0,3.09);
  pane(D,-2.22,2.22,.265,.19,2.97,4,1,0x395b67);
  k.set(white);
  D.face('f',-2.22,2.22,.27,.29,1.13,1.21);
  D.face('f',-2.22,2.22,.27,.29,1.3,1.34);
}

function helipad(F) {
  const k=F.k;
  const H=F.sub(1,-33);
  const [x,z]=H.xz(0,0);
  k.set(steel,K.metal);
  for (const u of [-8,0,8]) H.box(u-.23,u+.23,-11,11,roof-.19,pad-.18);
  k.set(0x69757a,K.metal);
  k.lathe(x,z,[[0,pad-.25],[13,pad-.25],[13,pad]],32);
  k.set(0x506969); k.lathe(x,z,[[13,pad],[0,pad]],32);
  k.set(0xffce33); k.lathe(x,z,[[10,pad+.035],[9.6,pad+.035]],32);
  k.set(white);
  H.flat(-1.75,1.75,-4.75,4.75,pad+.04);
  H.flat(-4.75,-1.75,-1.75,1.75,pad+.04);
  H.flat(1.75,4.75,-1.75,1.75,pad+.04);
  k.set(0xd0232c);
  for (const u of [-1.4,1.4]) H.flat(u-.42,u+.42,-2.58,2.58,pad+.08);
  H.flat(-1,1,-.38,.38,pad+.08);
  for(let i=0;i<12;i++) {
    const angle=i*Math.PI/6, u=12.8*Math.sin(angle), v=12.8*Math.cos(angle);
    k.set(0x5be48c); k.gl=.9; H.box(u-.1,u+.1,v-.1,v+.1,pad,pad+.14);
  }
  for (const u of [-21,18]) {
    k.set(0x929d9e,K.slats);
    H.box(u-2.5,u+2.5,-4,4,roof-.16,pad+1.6);
    k.set(white);
    H.box(Math.min(u,Math.sign(u)*12.8),Math.max(u,Math.sign(u)*12.8),-1,1,pad-.2,pad);
  }
}

function build(k) {
  const F=frame(k);
  k.set(0x29323e);
  // Ground floor U with a real reveal behind the inner pair of sliding doors.
  const base=k.terrain?-.65:0;
  F.box(-30,31.55,-73.9,-5.7,base,roof-.06);
  F.box(-30,-1.72,-5.7,-1.34,base,roof-.06,{b:false});
  F.box(1.72,31.55,-5.7,-1.34,base,roof-.06,{b:false});
  F.box(-1.72,1.72,-5.7,-1.34,4.74,roof-.06,{b:false},true,true);
  for(const [a,b] of wings) F.box(a,b,-1.34,4.5,base,roof-.06,{b:false});
  for(const [i,[a,b]] of wings.entries()) {
    wing(F.sub(a,4.5),b-a,6,4+i,1.23);
    const side=i ? 1 : -1;
    const cheek=F.sub(i?a:b,i?-1.34:4.5,0,-side*Math.PI/2);
    wing(cheek,5.84,2,7+i,.56);
    k.set(0xddd2bb);
    for(const x of columns) if(x>=a && x<=b)
      k.lathe(...F.xz(x,5.26),[[.265,base],[.265,9]],10);
  }
  wing(F.sub(-30,-73.9,0,-Math.PI/2),78.4,19,11);
  wing(F.sub(31.55,4.5,0,Math.PI/2),78.4,19,12);
  wing(F.sub(31.55,-73.9,0,Math.PI),61.55,15,13);
  for (let j=1;j<7;j++)
    pane(F,-8,9.4,-1.27,4.74+(j-1)*4.37,4.74+j*4.37,8,2,0x608195,.14);
  for(const [a,b] of [[-8,-1.72],[1.72,9.4]]) pane(F,a,b,-1.28,base,4.74,4,2);
  k.set(steel,K.metal);
  for (let i=0;i<=8;i++) {
    const x=-8+i*2.175;
    F.box(x-.05,x+.05,-1.26,-1.14,4.74,31.1);
    if(i<8) F.slab([[x,31],[x+1.08,31.98],[x+2.175,31],[x+2.05,31],[x+1.08,31.8],[x+.13,31]],-.8,-.72);
  }
  F.box(-8,9.4,-1.35,-.3,31.96,32.1,null,true,true);
  F.box(-8,9.4,-1.35,-.3,30.85,31,null,true,true);
  k.set(0x7d8988);
  F.flat(-30,31.55,-73.9,-1.34,roof);
  for (const [a,b] of wings) F.flat(a,b,-1.34,4.5,roof);
  // Raised coping and separate plant runs either side of the helipad.
  k.set(0xced3d3,K.metal);
  for (const u of [-30,31.55]) F.box(u-.095,u+.095,-74,4.58,roof-.05,roof+.28);
  F.box(-30,31.55,-74,-73.8,roof-.05,roof+.28);
  for (const [a,b] of wings) F.box(a,b,4.39,4.6,roof-.05,roof+.28);
  for (const u of [-21,22]) {
    k.set(0x596668,K.slats);
    F.box(u-2.55,u+2.55,-67,-51,roof,roof+.92);
    for(let i=0;i<4;i++) {
      const v=-64.92+i*3.93;
      k.set(0xbec5c3,K.metal);
      F.box(u-2.65,u+2.65,v-1.86,v+1.86,roof+.92,roof+1);
      k.set(steel,K.slats);
      for (const x of [u-1.28,u+1.28]) k.lathe(...F.xz(x,v),[[.95,roof+1],[.95,roof+1.11],[0,roof+1.11]],10);
    }
    k.set(0x7d8b8e,K.metal);
    F.box(u-.76,u+.76,-51,-39,roof,roof+.65);
  }
  helipad(F);
  vestibule(F);
  portal(F,-19,'AMBULANCE');
  portal(F,20.5,'EMERGENCY');
}

function solids() {
  const F=frame(null), list=[];
  const solid=(a,b,c,d,top,bot=0)=>list.push({ring:F.ring(a,b,c,d),top,bot});
  solid(-30,31.55,-73.9,-5.7,roof);
  solid(-1.7,1.7,-5.7,-4.83,1.01);
  for (const u of [-21,22]) solid(u-2.55,u+2.55,-67,-51,roof+1,roof);
  for (const u of [-20,19]) solid(u-2.5,u+2.5,-37,-29,pad+1.6,roof);
  solid(-30,-1.72,-5.7,-1.33,roof);
  solid(1.72,31.55,-5.7,-1.33,roof);
  solid(-1.72,1.72,-5.7,-1.33,roof,4.74);
  for (const [a,b] of wings) {
    solid(a,b,-1.34,4.5,roof);
    solid(a,b,4.5,5.73,roof,9);
  }
  for(const x of columns) solid(x-.26,x+.26,5,5.52,9);
  for(const x of [-5.65,5.65]) solid(x-.17,x+.17,-1.32,4.84,4.24);
  for(const x of [-2.52,2.52]) solid(x-.83,x+.83,-1.35,0,3.25);
  forecourtSolids(solid);
  for (const x of [-19,20.5]) solid(x-2.51,x+2.51,4.5,5.74,3.87);
  const ring=Array.from({length:32},(_,i)=>F.xz(1+13*Math.cos(i*Math.PI/16),-33+13*Math.sin(i*Math.PI/16)));
  list.push({ring,bot:pad-.25,top:pad});
  return list;
}

export const pavilion={
  id:'pardubice-cup', at:[2372.7,325.7], area:4737, r:3, tol:.09, kind:'hospital', name:'1',
  protectStructure:true, top:roof, reach:3, build, solids, paving:pavingPlan, grounds:k=>forecourt(frame(k)),
};
