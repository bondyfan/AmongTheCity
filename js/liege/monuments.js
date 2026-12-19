import { GARLANDS } from './puits.js';
import { forecourt, forecourtY } from './tchantches.js';
import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { fittings, cast, plate } from './atelier.js';

const bronze=0x897968, shadow=0x554738, stone=0xb3ada0, marble=0xc9c4b8;
const iron=0x294351, gold=0xb99144;

// Sculpted in local metres. The sitter's nose, brim and lapels have real
// profiles so that the silhouettes also read from the side of the square.
function face(F) {
  const k=F.k;
  k.set(bronze,K.metal);
  cast(F,[[0,.04,0,.065,.09],[0,.02,.055,.12,.13],[0,0,.19,.155,.16],
    [0,-.01,.31,.16,.17],[0,-.02,.4,.12,.14],[0,0,.45,0]],12);
  cast(F,[[0,.139,.118,.038,.03],[0,.172,.143,.033,.044],[0,.128,.26,.018,.02]]);
  for(const s of [-1,1]){
    k.set(bronze,K.metal);
    cast(F,[[.15*s,0,.11,0],[.155*s,0,.19,.026,.041],[.15*s,0,.24,0]],6);
    k.set(shadow,K.metal);
    cast(F,[[.069*s,.147,.194,0],[.069*s,.152,.21,.04,.019],[.065*s,.14,.227,0]],7);
  }
  cast(F,[[0,.153,.065,0],[0,.16,.078,.055,.012],[0,.153,.087,0]],8);
}

function simenon(F,marks) {
  const k=F.k,B=fittings(F);
  k.set(0xa6a39c,K.stone);
  F.pyramid(-.92,.94,-.83,.8,.58,2.43,.57);
  B(-.59,.56,-.52,.5,2.37,2.47,stone,K.stone);
  B(-.38,.38,.53,.58,1.94,2.085,shadow);
  plate(F,marks,'@lg/simenon',0,.596,2.014,.73,.13,shadow);
  const G=F.sub(0,0,2.46);
  k.set(0x57534a,K.metal);
  cast(G,[[0,0,0,.37,.226],[0,0,.26,.5,.25],[0,-.01,.45,.61,.235],
    [0,0,.54,.42,.23],[0,0,.69,.19,.18],[0,0,.8,.145,.134]],14);
  for(const s of [-1,1]){
    k.set(0x716757,K.metal);
    G.slab([[0,.12],[.42*s,.42],[.28*s,.44],[.36*s,.53],[.17*s,.68]],.15,.237);
  }
  const H=G.sub(0,.026,.61,.2);
  face(H);
  k.set(0x45473c,K.metal);
  cast(H,[[0,0,.31,.195,.214],[0,0,.28,.338,.36],[0,-.02,.315,.336,.36],
    [0,-.02,.36,.225,.25],[0,-.022,.51,.19,.209],[0,-.03,.558,.14,.175],[0,0,.552,0]],16);
  k.set(0x302e28,K.metal);
  cast(H,[[0,-.02,.36,.23,.26],[0,-.02,.4,.223,.25]],16);
}

function bearer(F) {
  const k=F.k;
  k.set(bronze,K.metal);
  // One leg steps forward. The hem folds across both shins.
  for(const s of [-1,1]){
    const x=s*.175,d=-s*.12;
    cast(F,[[x,d+.07,0,.102,.2],[x,d,.09,.09,.125],[x,d,.19,.066,.079],
      [x,d,.43,.115,.104],[x,d,.7,.095,.113],[x,d,.97,.16,.144]]);
  }
  cast(F,[[0,0,.42,.41,.305],[-.045,0,.65,.38,.266],[.054,-.02,1.11,.315,.235],
    [.075,0,1.27,.232,.183],[.03,.02,1.6,.325,.28],[0,0,1.78,.382,.206],
    [0,0,1.865,.154,.128],[0,0,2.03,.108,.11]],12);
  k.set(0x786952,K.metal);
  for(let i=0;i<5;i++){
    const u=(i-2)*.134;
    cast(F,[[u-.064,.255,.44,.038,.045],[u,.25,.68,.054,.03],[u+.09,.19,1.13,.02,.014]],6);
  }
  k.set(bronze,K.metal);
  cast(F,[[.31,.055,1.13,.076],[.35,.067,1.26,.084],[.501,-.04,1.44,.082],
    [.454,-.046,1.65,.097],[.31,0,1.81,.129],[.264,0,1.84,0]]);
  cast(F,[[-.27,0,1.62,.118],[-.34,0,1.8,.14],[-.456,.03,2.09,.091],
    [-.477,.116,2.44,.058],[-.472,.14,2.55,.075],[-.461,.14,2.63,0]]);
  face(F.sub(-.018,.034,1.91,-.25));
  k.set(shadow,K.metal);
  cast(F,[[-.03,-.103,1.98,.16,.105],[-.04,-.078,2.19,.176,.141],
    [-.05,-.015,2.29,.17,.184],[-.064,-.026,2.39,0]]);
  // The small puppet hangs by a rod in the raised hand.
  const P=F.sub(-.395,.285,1.63);
  const B=fittings(P);
  B(-.017,.017,-.142,.016,.65,.955,shadow);
  for(const s of [-1,1]){
    const x=s*.061;
    B(x-.024,x+.024,-.023,.026,.035,.329,shadow);
    B(x-.032,x+.032,-.029,.079,0,.06,bronze);
    k.set(bronze,K.metal);
    cast(P,[[s*.127,0,.28,.021],[s*.14,0,.39,.029],[s*.091,0,.5,.04]],6);
  }
  cast(P,[[0,0,.23,.136,.07],[0,0,.405,.078,.068],[0,0,.51,.109,.066],
    [0,0,.54,.041],[0,.02,.617,.073],[0,0,.69,.043],[0,0,.706,0]]);
  B(-.104,.104,-.067,.095,.64,.663,shadow);
}

function tchantches(F,marks) {
  const k=F.k,B=fittings(F);
  k.ground=0;
  k.set(0xaca59a,K.paving);
  const close=(a,b)=>k.quad(a,b,[b[0],b[1]-.65,b[2]],[a[0],a[1]-.65,a[2]],
    b[2]-a[2],0,a[0]-b[0]);
  for(let i=1;i<forecourt.length;i++){
    const [a,b]=forecourt[i-1], [d,c]=forecourt[i];
    k.quad(a,b,c,d,0,1,0);
    close(d,a);close(b,c);
    if(i===1)close(a,b);
    if(i===forecourt.length-1)close(c,d);
  }
  k.ground=forecourtY(F.ox,F.oz)-.055;
  B(-2.95,2.95,-1.43,2.49,-.41,.2,stone,K.paving);
  B(-2.75,2.75,-1.18,2.32,.19,.31,marble,K.stone);
  B(-2.49,2.49,-.63,.32,.26,1.84,stone,K.stone);
  B(-.68,.68,-.65,.62,.3,3.65,stone,K.stone);
  for (const s of [-1,1]) {
    const u=s*.96;
    B(u-.32,u+.32,-.61,.53,.28,3.82,marble,K.stone);
    B(u-.36,u+.36,-.67,.59,3.81,3.89,stone,K.stone);
    B(2.31*s-.24,2.31*s+.24,-.67,.44,.29,2.1,marble,K.stone);
    B(s*1.78-.48,s*1.78+.48,-.62,.43,1.82,1.91,marble,K.stone);
    const x=1.48*s;
    B(x-.43,x+.43,.53,1.51,.3,.76,stone,K.stone);
    B(x-.46,x+.46,.52,1.55,.73,.84,marble,K.stone);
    B(x-.36,x+.36,.62,1.43,.84,.86,0x577475);
    for(const v of [-.9,.56,2.19]) B(s*2.7-.115,s*2.7+.115,v-.116,v+.116,.2,.91,marble,K.stone);
    for(const y of [.65,.8]) B(2.7*s-.023,2.7*s+.023,-.94,2.23,y,y+.036,iron);
  }
  for(const u of [-.91,.91])B(u-.14,u+.14,2.04,2.34,.2,.95,stone,K.stone);
  for(const y of [.61,.79]) B(-2.7,2.7,2.16,2.22,y,y+.036,iron);
  B(-.72,.72,.44,1.36,.3,.87,marble,K.stone);
  B(-.62,.62,.62,1.26,.87,.9,0x508291);
  B(-.84,.84,-.72,.7,3.58,3.69,marble,K.stone);
  B(-.263,.263,.62,.66,1.13,3.58,gold);
  plate(F,marks,'@lg/tchantches',0,.68,2.355,.5,2.42,gold);
  bearer(F.sub(0,0,3.69));
}

function memorial(F,marks) {
  const k=F.k,B=fittings(F);
  B(-.76,.76,-.04,.18,2.45,4.91,stone,K.stone);
  for(const u of [-.49,0,.49]){
    B(u-.213,u+.213,.18,.232,2.65,4.02,shadow);
    for(let i=0;i<18;i++) B(u-.17,u+.13+(i%3)*.016,.232,.246,2.74+i*.07,2.75+i*.07,gold);
  }
  plate(F,marks,'1914   1918',0,.243,4.22,1.08,.2,shadow);
  k.set(bronze,K.metal);
  F.slab(Array.from({length:16},(_,i)=>[.61*Math.cos(i*Math.PI/8),4.6+.23*Math.sin(i*Math.PI/8)]),.18,.27);
  for(const s of [-1,1]) for(let i=0;i<4;i++) {
    k.set(0x857550,K.metal);
    F.slab([[.05*s,4.51],[(.4+i*.04)*s,4.55+i*.055],[.16*s,4.56+i*.05]],.271,.31);
  }
}

function monument(id,x,z,dx,dz,r,build) {
  return {id,region:'liege',box:[x-r,z-r,x+r,z+r],build(k,ctx) {
    if(ctx.chunkOf(x,z)!==ctx.key) return;
    k.ground=ctx.terrain?.heightAt(x,z)??63;
    k.floodFn=()=>.68;
    build(new Frame(k,x,z,dx,dz),ctx.marks);
  }};
}

export const OUTREMEUSE=[
  GARLANDS,
  monument('tchantches',3330.7,-145687.3,-.48,-.88,4,tchantches),
  monument('georges-simenon',3740,-145778.9,-.76,.65,1.5,simenon),
  monument('outremeuse-1914',3345.2,-145697.1,-.79,.61,1,memorial),
];
