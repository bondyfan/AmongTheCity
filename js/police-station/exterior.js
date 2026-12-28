import { K, hash2, prism } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { label, pane } from '../hospital-pardubice/details.js';
import { stationId, front, floorBase, steps, rise, run, landing, apron, pathWidth, slope } from './site.js';

const axes = k => new Frame(k,front.x,front.z,front.nx,front.nz);
const ochre=0xecc77c, pale=0xffe6a3, bronze=0x594434, rim=0xc4c5c1, slate=0x565152;
const top=16.2, wing=9.15;
const slab = (F,a,b,v,w,y,h,color,kind=K.metal) => {
  F.k.set(color,kind);
  F.box(a,b,v,w,y,h,null,true,true);
};
const face = (F,a,b,v,y,h,color) => {
  F.k.set(color);
  F.face('f',a,b,0,v,y,h);
};

// The map splits the long centre block at both rear corners. Keep the two
// lower returns on those exact outlines, including the recessed connectors.
function blocks(f) {
  const F=axes(null);
  const mid=f.o.filter(([x,z])=>Math.abs(F.local(x,z)[0])<31.6);
  const side=s=>f.o.filter(([x,z])=>s*F.local(x,z)[0]>28);
  return [[mid,top],[side(-1),wing],[side(1),wing]];
}
function shell(F,f) {
  const k=F.k;
  for (const [o,h] of blocks(f)) {
    const base=k.terrain?-1:0;
    k.set(0x73605a,K.stone);
    k.ringWalls(o,base,1.3);
    k.set(h===top?pale:ochre);
    k.ringWalls(o,1.3,h,({len,nz})=>{
      if (len<2.8 || (h===top && nz<-.9)) return null;
      const rows=Array.from({length:h===top?4:2},(_,i)=>({y:.89+i*3.48,w:1.35,h:1.89,nx:1,ny:2,rev:.09,glow:.17}));
      return {pitch:2.55,rows,seed:123};
    });
    k.set(0x585558,K.metal);
    k.cap(o,null,h);
    k.ringWalls(o,h,h+.19);
  }
  // Light upper storeys, darker ground floor and basement, thirty bays.
  face(F,-30,30,.19,1.28,5.17,ochre);
  for (let i=0;i<30;i++) {
    const x=i*2-29;
    if (Math.abs(x)>5) {
      face(F,x-.78,x+.78,.22,.35,1.21,bronze);
      pane(F,x-.69,x+.69,.24,.41,1.16,1,1,0x293340,0);
    }
    for (let j=0;j<4;j++) {
      if (!j && Math.abs(x)<=5) continue;
      const y=2.23+3.46*j, r=hash2(i,j,37);
      face(F,x-.735,x+.735,.235,y-.075,y+1.98,bronze);
      face(F,x-.69,x+.69,.255,y-.017,y+1.93,rim);
      pane(F,x-.641,x+.641,.28,y+.04,y+.44,1,1,0x414c61,0);
      pane(F,x-.641,x+.641,.28,y+.51,y+1.89,1,1,r<.3?0x627590:r<.66?0x495972:0x8995a4,r<.21?.61:0);
      face(F,x-.7,x+.7,.292,y+.447,y+.492,bronze);
    }
  }
  slab(F,-30.12,30.12,-.1,.42,5.02,5.16,slate);
  slab(F,-30.23,30.23,-.26,.55,15.92,16.21,0x8e6750);
  for(const u of [-21,21]) slab(F,u-.052,u+.052,.18,.35,.2,16,0x817568);
  k.set(ochre);
  const grid={cols:15,rows:[{y:.52,h:1.68,w:1.34,nx:1,ny:1,glow:.21}]};
  F.box(-15,15,-12.8,-1.7,top,19.12,{f:grid,b:grid});
  slab(F,-15.34,15.34,-13.1,-1.45,19.06,19.27,0x776b5a);
  // Rooftop aerial and braces.
  for (const s of [-1,1]) {
    slab(F,s*2.15-.05,s*2.15+.05,-7.12,-7,19.26,22.9,slate);
    for(let i=0;i<3;i++) {
      const y=19.32+1.16*i;
      k.set(slate,K.metal);
      k.quad(F.P(-2.15*s,-7,y),F.P(-2.15*s,-7,y+.1),F.P(2.15*s,-7,y+1.26),F.P(2.15*s,-7,y+1.16),front.nx,0,front.nz);
    }
  }
  for(const y of [20.4,21.56,22.72]) slab(F,-2.36,2.36,-7.17,-6.9,y,y+.11,slate);
  slab(F,-.065,.065,-7.1,-6.97,22.7,26,slate);
}

function portal(F) {
  const k=F.k;
  // Paired glazed doors and side lights between the bronze piers.
  slab(F,-5.18,5.18,.05,.38,.86,4.89,bronze);
  for(const s of [-1,1]) {
    const u=s*1.59, side=s*3.98;
    pane(F,side-.73,side+.73,.41,.94,4.56,1,1,0x3e5363);
    pane(F,u-1.19,u+1.19,.41,3.43,4.56,1,1,0x536985);
    for (const x of [u-.57,u+.57]) {
      pane(F,x-.54,x+.54,.423,.96,3.33,1,1,0x2d4155);
      const handle=x+Math.sign(u-x)*.43;
      slab(F,handle-.024,handle+.024,.42,.52,1.64,2.13,rim);
    }
    for (const x of [u-1.18,u,u+1.18]) slab(F,x-.04,x+.04,.39,.45,.9,3.41,slate);
    for (let i=0;i<22;i++) {
      const x=s*(.52+i*.185);
      face(F,x-.04,x+.04,.46,2.08,2.147,0xeeeeea);
    }
    slab(F,s*5.25-.18,s*5.25+.18,.21,.97,.85,4.88,bronze);
  }
  slab(F,-6.61,6.61,-.12,3.86,4.7,5.01,0x795437);
  slab(F,-6.7,6.7,-.12,3.96,5,5.09,0xb98c61);
  for(const x of [-4.6,-2.3,0,2.3,4.6]) {
    k.set(0xfff5dc); k.gl=.95; F.box(x-.17,x+.17,2.75,3.02,4.64,4.71,null,false,true);
  }
  face(F,-.34,.34,.452,2.21,3.95,0xe3dbc7);
  for (const y of [2.26,2.53,2.8,3.07]) face(F,-.3,.3,.472,y,y+.22,0x153864);
  label(F,'POLICIE',0,.49,3.143,.064);
  face(F,-.175,.175,.48,3.46,3.87,0x982e23);
  face(F,-.115,.115,.49,3.57,3.79,0xe9b859);
  // Legible from the camera at the foot of the stairs.
  face(F,-1.5,1.5,3.89,4.711,5.002,0x153964);
  label(F,'POLICIE',0,3.91,4.755,.19);
  face(F,4.95,5.57,1,2.24,2.52,0x943326);
  label(F,'251',5.21,1.02,2.32,.104);
  // The shared stroke alphabet stops at five.
  for (const y of [2.313,2.365,2.417]) face(F,5.37,5.45,1.02,y,y+.014,0xffffff);
  face(F,5.365,5.38,1.02,2.32,2.425,0xffffff);
  face(F,5.44,5.455,1.02,2.32,2.37,0xffffff);
  for (let i=0;i<=steps;i++) {
    const a=i?landing+(i-1)*run:0, b=i?landing+i*run:landing;
    const h=(steps-i)*rise;
    slab(F,-5.7,5.7,a,b,-.05,h,0xa69e90,K.stone);
    slab(F,-5.7,5.7,b-.052,b+.008,h-.034,h+.005,0xd1cbbf);
  }
  for(const x of [-5.81,5.81]) slab(F,x-.12,x+.12,0,apron,-.1,1.03,0x72695e,K.stone);
  for (const v of [1.32,2.43,3.54]) slab(F,-.036,.036,v-.036,v+.036,.05,1.77-.42*(v-1.32),rim);
  for(let i=0;i<12;i++) {
    const v=1.2+i*.215, y=1.84-i*.09;
    slab(F,-.043,.043,v,v+.225,y-.1,y,rim);
  }
}

function court(F) {
  const k=F.k;
  function strip(a,b,v,w,h,c) {
    k.set(c,K.paving);
    k.quad(F.P(a,v,h+slope(v)),F.P(b,v,h+slope(v)),F.P(b,w,h+slope(w)),F.P(a,w,h+slope(w)),0,1,0);
  }
  for (const [v,w] of [[0,6],[6,19.6]]) {
    const width=pathWidth(v);
    strip(-width,width,v,w,0,0xccc1aa);
    for(let i=v+.6;i<w;i+=.6) strip(-width,width,i-.008,i+.008,.006,0xb6ab98);
    for(let i=-Math.floor(width/.6);i<=Math.floor(width/.6);i++)
      strip(i*.6-.007,i*.6+.007,v,w,.007,0xb6ab98);
    for(const side of [-1,1]) {
      const x=side*width;
      strip(x-side*.17,x,v,w,.012,0x8f6958);
      k.quad(F.P(x,v,slope(v)),F.P(x,w,slope(w)),F.P(x,w,-.65),F.P(x,v,-.65),side*F.ux,0,side*F.uz);
      if (v===0) face(F,side*4.65,x,w,-.6,0,0x958877);
    }
  }
  face(F,-4.65,4.65,19.6,-.65,slope(19.6),0x958877);
  strip(-4.65,4.65,17.1,17.44,.016,0x9d6652);
  for(const side of [-1,1]) {
    const u=side*6.8;
    slab(F,u-.055,u+.055,4.44,4.55,-.75,8.7,rim);
    slab(F,u-.09,u+.09,4.41,4.58,8.68,8.79,rim);
    // U-shaped racks framing the pedestrian route.
    for(let i=0;i<8;i++) {
      const v=7.15+i*.95, x=side*4.15, y=slope(v);
      for(const j of [-.38,.38]) slab(F,x+j-.025,x+j+.025,v,v+.05,y-.04,y+.68,0x29544b);
      slab(F,x-.405,x+.405,v,v+.05,y+.68,y+.73,0x28514a);
    }
  }
  slab(F,-4.26,-4.18,15.6,15.68,-.45,2.61,slate);
  slab(F,-4.51,-3.93,15.6,15.7,2,2.7,rim);
  face(F,-4.475,-3.965,15.72,2.035,2.665,0x1856a4);
  label(F,'P',-4.22,15.74,2.18,.34);
  slab(F,-4.54,-3.91,15.77,16.22,-.22,.58,0x39734f);
  slab(F,-4.59,-3.86,15.74,16.27,.55,.69,0x325540);
}

function build(k,f) {
  const F=axes(k);
  shell(F,f);
  const floor=k.terrain?floorBase(k.terrain)-k.ground:0;
  portal(F.sub(0,0,k.terrain?floor:.1));
  if (k.terrain) court(F.sub(0,0,floor));
}
function solids(f) {
  const F=axes(null);
  const list=blocks(f).map(([o,y])=>prism({o},y));
  const box=(a,b,v,w,top,bot=0)=>list.push({ring:F.ring(a,b,v,w),bot,top});
  box(-15,15,-12.8,-1.7,19.25,top);
  box(-6.7,6.7,0,3.96,6.25,5.6);
  box(-.05,.05,1.17,3.78,2.48);
  for (const s of [-1,1]) {
    box(s*5.69,s*5.93,0,apron,1.8);
    box(s*6.8-.065,s*6.8+.065,4.42,4.57,9.34);
    box(s*3.75,s*4.56,7.15,13.88,1.28);
  }
  box(-4.58,-3.86,15.57,16.28,2.95);
  return list;
}
export const headquarters = {
  id:stationId, at:[1291.46,329.45], area:2771.55, kind:'civic', r:2, tol:.04,
  protectStructure:true, top, reach:20, build, solids, paving:[{layer:'ground',ring:axes(null).ring(-4.7,4.7,0,19.6)}],
};
export const oldCanopy = {
  id:'oop-pardubice-canopy', at:[1291.95,305.78], area:50.7, kind:'roof', r:1.2, tol:.08, hide:true,
};
