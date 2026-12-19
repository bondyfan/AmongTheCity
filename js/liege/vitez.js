// Rue Puits-en-Sock 42. The two adjoining footprints share a shop front.
// Origin is the end of the mapped footway. Rue Roture resumes at (0,-10.54)
// on the other side. The iron leaves stand open against the passage walls.
import { paving } from '../landmarks-passage.js';
import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { fittings, plate } from './atelier.js';

export const vitezFrame=k=>new Frame(k,3402.8,-145614.2,1,-1);
const metal=0x343338,stone=0x8c8a83,oak=0x754130,cream=0xe6d6b8,purple=0x34247a;
const top=10.72, ceiling=3.54;

// Use the same dimensions for the walkable room, furniture and collision.
// The serving counter and the seating flank a clear route to the back.
function groundFloor(F,wing,solids) {
  const B=fittings(F,solids);
  if(!wing){
    B(-1.96,-1.62,-10.49,.02,-.6,ceiling,0x985032,K.brick,true);
    B(1.05,1.31,-10.49,.03,-.6,ceiling,0x9d5539,K.brick,true);
    B(1.31,4.24,-10.49,-10.21,-.6,ceiling,cream,K.plaster,true);
    B(1.27,2,-.18,.03,-.6,ceiling,stone,K.stone,true);
    B(2,2.9,-.15,.03,-.5,.51,oak,K.wood,true);
    B(2.9,3.04,-.15,.02,-.5,2.82,metal,K.metal,true);
    B(4.44,4.55,-.16,.02,-.5,2.82,metal,K.metal,true);
    B(1.35,2.33,-8.6,-2.14,-.3,1.02,oak,K.wood,true);
    B(1.32,2.39,-8.65,-2.1,1.02,1.11,cream,K.stone);
    B(1.31,4.24,-8.63,-7.77,-.3,1.05,oak,K.wood,true);
    B(1.31,4.27,-8.65,-7.72,1.03,1.12,stone,K.metal);
    for(const u of [-1.62,.68]) B(u,u+.36,-.09,.06,-.6,ceiling,0x444441,K.metal,true);
  } else {
    B(7.46,7.77,-10,.13,-.45,ceiling,0xb36a48,K.brick,true);
    B(4.24,7.53,-10.49,-10.21,-.6,ceiling,cream,K.plaster,true);
    B(7.28,7.6,-.21,.1,-.5,ceiling,stone,K.stone,true);
    B(4.55,7.3,-.17,.08,-.45,.49,oak,K.wood,true);
    B(6.96,7.48,-9.6,-1,-.3,.52,0x822f30,K.wood,true);
    B(7.25,7.46,-9.6,-1,.52,1.22,0x812d33,K.wood);
    for(const v of [-1.6,-4.1,-6.6,-9.1]){
      B(5.96,6.98,v-.44,v+.44,0,.81,oak,K.wood,true);
      B(5.9,7.01,v-.49,v+.49,.8,.86,cream,K.plaster);
      B(5.36,5.86,v-.24,v+.24,0,.49,oak,K.wood,true);
      B(5.31,5.4,v-.24,v+.24,.45,1.01,oak,K.wood);
    }
  }
}

function diningRoom(F,marks) {
  const B=fittings(F),k=F.k;
  k.floodFn=()=>.9;
  for(let i=0;i<9;i++) for(let j=0;j<15;j++){
    k.set((i+j)%2 ? 0xb89c7e : 0x997356,K.stone);
    F.flat(1.3+i*.69,1.3+(i+1)*.69,-10.45+j*.693,-10.45+(j+1)*.693,.255);
  }
  B(1.3,7.5,-10.5,0,3.43,3.53,cream,K.plaster);
  // Grill, hood, glazed serving ledge and individually stocked shelves.
  B(1.5,4.1,-10.22,-9.45,0,1.16,metal);
  B(1.51,4.1,-10.19,-9.27,2.08,2.65,0xa9a393);
  for(let j=0;j<10;j++) B(1.65+j*.21,1.77+j*.21,-9.9,-9.52,1.17,1.21,0xc05828,K.metal,false,.75);
  for(const v of [-7.61,-4.83,-2.28]) B(2.23,2.28,v,v+.06,1.1,1.76,metal);
  B(1.34,2.31,-7.65,-2.22,1.76,1.81,0xd7cfba);
  for(const y of [1.32,1.86,2.4]){
    B(4.6,7.3,-10.22,-9.95,y,y+.06,oak,K.wood);
    for(let i=0;i<11;i++) {
      const u=4.72+i*.24;
      k.set([0x3e5b3e,0x9f4b24,0x535744,0x8a3026][i%4],K.metal);
      k.lathe(...F.xz(u,-10.08),[[.064,y+.06],[.064,y+.31],[.027,y+.35],[.027,y+.43],[0,y+.43]],6);
    }
  }
  for(const v of [-1.6,-4.1,-6.6,-9.1]){
    for(const u of [6.15,6.78]){
      k.set(0xffefd7);k.lathe(...F.xz(u,v),[[.128,.86],[.153,.89],[0,.89]],10);
      B(u-.04,u+.04,v+.26,v+.34,.86,1.06,0x507039);
    }
    // Framed landscapes over the red banquette.
    B(7.34,7.46,v-.75,v+.75,1.49,2.56,0x533020,K.wood);
    B(7.315,7.34,v-.67,v+.67,1.58,2.47,0x94b0bf);
    B(7.3,7.32,v-.67,v+.67,1.58,2,0x64735b);
    B(7.29,7.31,v-.24,v+.35,1.67,2.1,cream);
    for(const u of [3.65,6.4]) {
      B(u-.018,u+.018,v-.018,v+.018,2.67,3.45,metal);
      k.set(0xa06629,K.metal); k.lathe(...F.xz(u,v),[[.235,2.53],[.08,2.72],[0,2.73]],10);
      k.set(0xffe6ad);k.gl=1;k.lathe(...F.xz(u,v),[[0,2.44],[.12,2.49],[.15,2.55]],10);
    }
  }
  B(1.45,4.32,-8.68,-8.57,2,3.26,metal);
  plate(F,marks,'@lg/menu',2.88,-8.55,2.63,2.8,1.19,metal);
  k.floodFn=null;
}

function passage(F,marks) {
  const k=F.k,B=fittings(F);
  k.set(0x95877c,K.paving); paving(k,F,-1.73,1.18,-10.64,.11,.18);
  for(const v of [-.3,-3,-5.7,-8.4,-10.25]){
    B(-1.68,1.1,v-.1,v+.1,3.08,3.33,0x573b29,K.wood);
    B(-.82,.33,v-.08,v+.08,3.02,3.1,0xfff1cc,K.metal,false,.95);
  }
  for(const side of [-1,1]){
    const u=side===1?.7:-1.3;
    for(const y of [.22,1.63,2.16]) B(u-.04,u+.04,-1.46,0,y,y+.055,metal);
    for(let i=0;i<9;i++){
      const v=-.055-i*.17;
      B(u-.018,u+.018,v-.018,v+.018,.2,2.3,metal);
      k.set(metal);F.pyramid(u-.055,u+.055,v-.055,v+.055,2.3,2.46);
    }
    B(u-.05,u+.05,-.08,.04,.08,2.67,metal);
  }
  B(-1.96,1.23,-.17,.075,2.73,ceiling,stone,K.stone);
  plate(F,marks,'@lg/roture',-.31,.092,3.1,1.21,.41,0x173550);
}

// Cage aux Lions, seen from Rue Roture. The narrow timber-framed bridge
// has a single window over the alley, unlike the stone bays on the shop side.
function roture(F) {
  const k=F.k,B=fittings(F),timber=0x5a4032;
  for(const u of [-1.47,-.77,.77,1.47])
    B(u-.078,u+.078,0,.112,3.21,10.43,timber,K.wood);
  for(const y of [3.23,4.2,5.94,6.65,7.44,9.21,10.33])
    B(-1.55,1.55,0,.14,y,y+.16,timber,K.wood);
  for(const y of [4.34,7.58]){
    B(-.71,.71,.01,.095,y,y+1.62,oak,K.wood);
    B(-.62,.62,.094,.103,y+.08,y+1.54,0x495767,K.metal,false,.48);
    B(-.03,.03,.095,.145,y+.08,y+1.54,cream,K.wood);
    B(-.81,.81,.02,.22,y-.09,y+.04,oak,K.wood);
    k.set(timber,K.wood);
    for(const s of [-1,1]) {
      F.slab([[s*.8,y+.06],[s*1.38,y+1.34],[s*1.38,y+1.58],[s*.8,y+.34]],0,.11);
    }
  }
  B(-1.5,-.87,.1,.2,4.86,4.92,metal);
  B(-.94,-.89,.12,.17,4.58,4.9,metal);
  const p=F.xz(-.915,.146);
  k.set(metal);k.lathe(...p,[[.28,4.48],[.09,4.61],[0,4.62]],4);
  k.set(0xffde9b);k.gl=.95;
  k.lathe(...p,[[.12,4.15],[.235,4.48]],4);
  k.set(metal);k.lathe(...p,[[0,4.04],[.155,4.12],[.15,4.16]],4);
}

function front(F,marks) {
  const k=F.k,B=fittings(F);
  B(1.26,7.6,-.21,.13,2.68,ceiling,0x77746b,K.metal);
  B(1.25,7.65,-.04,.47,3.36,3.5,stone,K.stone);
  B(1.27,7.66,.08,.28,2.66,2.77,cream);
  B(1.42,4.62,.27,.51,2.74,3.57,purple);
  plate(F,marks,'@lg/oval',3.02,.528,3.155,3.16,.81,purple);
  for(const u of [2.01,2.94,4.47,5.94,7.28]) B(u-.04,u+.04,.07,.155,.49,2.73,0x393435);
  for(const y of [.49,2.28]) B(4.49,7.31,.07,.15,y,y+.065,metal);
  B(2,7.34,.04,.09,2.31,2.66,0xa49477,K.slats);
  for(const u of [2.18,4,5.8,7.07]) B(u-.09,u+.09,.22,.38,3.31,3.36,0xffefbf,K.metal,false,1);
  // Recessed, open door with a printed menu beside it.
  B(2.9,3.02,-1.26,0,.02,2.33,oak,K.wood);
  plate(F,marks,'@lg/poster',1.64,.06,1.53,.61,.87,metal);
  plate(F,marks,'42',1.64,.07,2.26,.36,.19,metal);
  for(let i=0;i<2;i++){
    const u=5.1+i*1.5;
    B(u-.44,u+.44,.04,.35,.47,.68,0x9c5235,K.wood);
    for(let j=0;j<6;j++){
      const x=u-.36+j*.14;
      B(x-.09,x+.09,.05,.31,.66,.82+.045*(j%3),0x46602a,K.plaster);
      B(x-.063,x+.063,.17,.29,.8,.91,j%2?0xc43941:0xf2cec1);
    }
  }
  // The purple perpendicular lightbox reads from either approach.
  for(const y of [3.99,6.13]) B(1.56,1.62,0,1.53,y,y+.063,metal);
  B(1.48,1.7,.32,1.55,3.78,6.36,purple);
  for(const side of [-1,1]){
    const G=F.sub(1.59,.935,0,side*Math.PI/2);
    plate(G,marks,'@lg/blade',0,.129,5.07,1.21,2.55,purple);
  }
  B(1.44,1.75,.28,1.6,6.36,6.43,cream,K.metal,false,.7);
}

function upper(F,a,b,columns,wing) {
  const k=F.k,B=fittings(F);
  k.set(0x804d3f,K.brick);
  F.box(a,b,-10.47,.025,ceiling,top,{f:{
    cols:columns,inset:.12,rows:[.56,3.89].map(y=>({y,w:1.55,h:2.36,rev:.17,kind:K.metal,hex:0x758a99,glow:.55}))
  }},true,true);
  const bay=(b-a-.24)/columns;
  for(const y of [4.1,7.43]){
    for(let j=0;j<=columns;j++){
      const u=a+.12+j*bay;
      B(u-.114,u+.114,.02,.13,y-.36,y+2.55,stone,K.stone);
    }
    for(let j=0;j<columns;j++){
      const u=a+.12+(j+.5)*bay;
      B(u-.04,u+.04,-.15,-.065,y,y+2.36,0xb7aa96,K.wood);
      B(u-.79,u+.79,-.15,-.06,y+1.62,y+1.71,0xc0b29c,K.wood);
      B(u-.79,u+.79,-.12,-.06,y+.67,y+.7,0xb9ae9e);
      B(u-.88,u+.88,.014,.19,y-.11,y+.02,stone,K.stone);
    }
    B(a,b,.02,.14,y+2.36,y+2.55,stone,K.stone);
  }
  B(a,b,.024,.17,3.55,3.86,stone,K.stone);
  B(a,b,.025,.32,10.38,10.65,cream,K.wood);
  for(let u=a+.1;u<b;u+=.34) B(u,u+.089,.04,.27,10.22,10.39,stone);
  B(a,b,.19,.41,10.61,10.8,metal);
  if(wing) B(b-.11,b,.13,.24,0,10.66,metal);
  k.set(0x484448,K.slate);
  F.roof(a,b,-10.47,0,top,13.43,{gableHex:stone});
}

function site(wing) {
  return {
    id:wing?'vitez-salle':'vitez',region:'liege',at:wing?[3395.12,-145615.25]:[3398.05,-145611.53],
    area:wing?30.17:66.41,r:1,tol:.08,top,wordmarks:true,
    build(k,f,l,ctx){
      const F=vitezFrame(k);
      // Warm spill from the dining-room lamps reaches the serving counter,
      // banquette and paintings in both halves of the ground floor.
      k.floodFn=()=>.86;
      groundFloor(F,wing);
      k.floodFn=null;
      if(wing) upper(F,4.24,7.64,2,true);
      else {
        upper(F,-1.98,4.24,3,false);
        passage(F,ctx?.marks);
        roture(F.sub(-.275,-10.47,0,Math.PI));
        diningRoom(F,ctx?.marks);
        front(F,ctx?.marks);
      }
    },
    solids(f){
      const out=[{ring:f.o,bot:ceiling,top}];
      groundFloor(vitezFrame(null),wing,out);
      return out;
    }
  };
}
export const VITEZ_MODELS=[site(false),site(true)];
