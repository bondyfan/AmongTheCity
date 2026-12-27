import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { arch, archSolids, block, edge, windowAt, band, rubble, stone, shingle, oak } from './masonry.js';

// Footway 4011.3,-5420.8 to 3997.6,-5411.8 turns through the two gates.
const fifth=k=>new Frame(k,4014.25,-5421.1,1,.047);
const sixth=k=>new Frame(k,3996.08,-5406.5,-.285,.959);
const five=[-3.85,8.95,3.04,3.64,4.6,6.65];
const six=[-8.5,5.25,5.48,3.74,5.15,10.48];
// The surveyed ways stop on either side of each vault. Between them the
// generic road batter dips under the paving. Feet and wheels use the same
// surface and the same lateral limits as arch() through those gaps.
const gates=[[fifth(null),five],[sixth(null),six]];
export function gateFloor(terrain,x,z) {
  if(x<3992 || x>4018 || z< -5424 || z> -5399) return null;
  for(const [F,[,,d,w]] of gates) {
    const [u,v]=F.local(x,z);
    if(Math.abs(u)<=w/2 && Math.abs(v)<=d+.6) return terrain.heightAt(x,z)+.09;
  }
  return null;
}
export const fifthSolids=()=>archSolids(fifth(null),five);
export function outerGate(k,detail) {
  const F=fifth(k);
  arch(F,five,detail);
  k.set(shingle,K.slate);
  F.roof(-3.85,8.95,-3.04,3.04,6.63,9.43,{over:.38,hip0:2.86,hip1:2.86});
  if(detail) {
    k.set(oak,K.wood);
    F.flat(-4.23,9.33,-3.42,3.42,6.28,false);
    for(const x of [3.8,6.62]) windowAt(F.sub(0,3.04),x,2.4,.74,1.34,1);
    // Heavy open leaves folded against the vault.
    k.set(oak,K.wood);
    for(const u of [-1.77,1.77]) F.box(u-.08,u+.08,.98,2.99,-.7,2.96);
  }
}
export const sixthSolids=()=>archSolids(sixth(null),six);
export function innerGate(k,detail) {
  const F=sixth(k);
  arch(F,six,detail);
  band(F,-8.5,5.25,-5.48,5.48,10.49,.22,.3,oak,K.wood);
  k.set(shingle,K.slate);
  F.roof(-8.5,5.25,-5.48,5.48,10.5,14.4,{hip0:4.7,hip1:4.7,over:.66});
  if(!detail) return;
  k.set(oak,K.wood);
  F.flat(-9.16,5.91,-6.14,6.14,10.03,false);
  for(const x of [-5.7,-1,3.46]) windowAt(F.sub(0,5.48),x,7.19,1.44,2.02);
  windowAt(F.sub(0,-5.48,0,Math.PI),0,7.23,1.84,1.94);
  k.set(oak,K.wood);
  for(const u of [-1.78,1.78]) F.box(u-.055,u+.055,3.6,5.25,-1,3.75);
}
const ticket=k=>new Frame(k,4019,-5398.3,-.338,.941);
const house=[-18.7,8.4,-5.86,4.9];
const high=[8.38,21,-6.14,5.95];
export function ticketSolids() {
  const F=ticket(null);
  return [block(F,...house,5.85),block(F,...high,12.67)];
}
export function ticketOffice(k,detail) {
  const F=ticket(k);
  k.set(0xd0bb98,rubble);
  F.box(...house,-6,5.85);
  k.set(stone,rubble);
  F.box(...high,-6,12.67);
  k.set(shingle,K.slate);
  F.roof(...house,5.85,9.11,{hip0:3,hip1:2.7,over:.52});
  // Double eaves and short ridge of the square tower by the chapel.
  F.roof(...high,12.72,17.92,{hip0:5.7,hip1:5.7,over:.75});
  band(F,...high,13.69,1.08,-.24,oak,K.wood);
  k.set(0x9d7152,K.slate);
  F.roof(8.66,20.72,-5.87,5.68,13.73,18.05,{hip0:5.4,hip1:5.4,over:.61});
  if(!detail) return;
  for(const x of [-16,-12,-8,-4,0,4]) {
    if (x!==-12 && x!==0) windowAt(F.sub(0,4.9),x,2,1.2,1.7);
    else {
      k.set(0xbeac8c,K.stone);
      F.box(x-.93,x+.93,4.86,5.08,-1,3.98);
      k.set(oak,K.wood);
      F.box(x-.74,x+.74,5.06,5.12,-1,3.76);
      k.set(0x30271f,K.metal);
      for(const y of [1.32,2.77]) F.box(x-.73,x+.73,5.12,5.18,y,y+.11);
    }
  }
  for(const x of [11.77,17.85]) windowAt(F.sub(0,5.95),x,7.5,1.8,2.74);
  windowAt(F.sub(15,-6.14,0,Math.PI),0,7.5,1.8,2.74);
  k.set(oak,K.wood);
  for(let u=-18;u<8;u+=2.65) F.box(u,u+.16,5.84,6,-.5,4.65);
  k.set(shingle,K.slate);
  k.quad(F.P(-18.65,4.87,5.32),F.P(8.4,4.87,5.32),F.P(8.4,6.68,4.27),F.P(-18.65,6.68,4.27),0,1,0);
}
const westFrame=k=>new Frame(k,3977.1,-5397.2,-.234,.972);
export function westSolids() {
  const F=westFrame(null);
  return [block(F,-8.5,8.5,-6.4,6.45,8.85),block(F,-7.65,8.5,6.45,8,3.29)];
}
export function westHouse(k,detail) {
  const F=westFrame(k);
  k.set(0xa89885,rubble);
  F.box(-8.5,8.5,-6.4,6.45,-13,7.72);
  band(F,-8.5,8.5,-6.4,6.45,7.8,.29,.15,0x806d57,K.stone);
  k.set(0x736356,K.metal);
  F.flat(-8.5,8.5,-6.4,6.45,7.87);
  k.set(0xa59985,rubble);
  for(const side of [-1,1]) {
    F.box(-8.5,8.5,side*6.19-.24,side*6.19+.24,7.76,8.85);
    F.box(side*8.2-.3,side*8.2+.3,-6.19,6.19,7.75,8.85);
  }
  if(!detail) return;
  for(const x of [-5.72,-1.7,3.75]) windowAt(F.sub(0,6.45),x,3.52,1.27,2);
  // Jurkovič's wooden gallery and its covered stairs on the courtyard side.
  const A=F.sub(0,6.5);
  k.set(0x78442a,K.wood);
  A.box(-2,8.5,0,1.55,3.05,3.29,null,true,true);
  for(let x=-2;x<8.5;x+=1.46) A.box(x,x+.11,1.28,1.4,0,5.7);
  A.box(-2,8.5,1.24,1.45,4.28,4.44);
  for(let i=0;i<16;i++) A.box(-7.65+i*.37,-7.26+i*.37,0,1.5,-.3,1+i*.15);
  k.set(shingle,K.slate);
  A.roof(-2.2,8.65,-.28,1.93,5.7,6.67,{over:.17,hip0:1,hip1:1});
}

const chapelFrame=k=>new Frame(k,4044.9,-5392.5,-.027,1);
export function chapelSolids() {
  const F=chapelFrame(null);
  return [block(F,-6.3,3.35,-3.38,3.36,7.62),block(F,3.35,6.6,-2.16,2.22,7.62),
    block(F,-6.33,-4.36,3.3,5.05,3.5)];
}
export function chapel(k,detail) {
  const F=chapelFrame(k);
  const chalk=0xf5ebd6;
  k.set(chalk);
  F.box(-6.3,3.35,-3.38,3.36,-5,7.62);
  F.box(3.35,6.6,-2.16,2.22,-4,7.62);
  k.set(0x87674d,K.slate);
  F.roof(-6.3,3.35,-3.38,3.36,7.64,10.97,{hip0:2.67,hip1:2.1,over:.46});
  F.roof(1.3,6.6,-2.16,2.22,7.65,10.91,{hip1:2.9,over:.41,gableHex:chalk});
  k.set(0x553928,K.wood);
  F.box(2.94,4.68,-.92,.88,8.6,12.37);
  F.flat(2.58,5.04,-1.25,1.22,12.32,false);
  F.pyramid(2.58,5.04,-1.25,1.22,12.32,14.97);
  F.flat(-6.76,3.81,-3.84,3.82,7.18,false);
  F.flat(1.3,7.01,-2.57,2.63,7.04,false);
  const [x,z]=F.xz(3.81,0);
  k.set(0x995d25,K.metal).lathe(x,z,[[.068,14.88],[.053,15.92],[0,16]],7);
  F.box(3.46,4.16,-.055,.055,15.53,15.62);
  if(!detail) return;
  k.set(0x322c25,K.wood);
  for(const u of [3.36,4.23]) F.box(u-.104,u+.104,.85,.914,11.06,11.75);
  for(const [u,v,w,y,h] of [[-3.07,3.36,1.64,-.8,4.1],[1.51,3.36,.77,1.72,2.26],[5,2.22,.64,1.93,1.9]]) {
    const G=F.sub(u,v);
    k.set(0xb7a58d,K.stone);
    G.slab([[-w*.67,y],[w*.67,y],[w*.67,y+h-.42],[0,y+h+.32],[-w*.67,y+h-.42]],0,.14);
    k.set(0x37291f,K.wood);
    G.slab([[-w*.5,y],[w*.5,y],[w*.5,y+h-.49],[0,y+h+.11],[-w*.5,y+h-.49]],.13,.16);
  }
  k.set(chalk);
  F.box(-6.33,-4.36,3.3,5.05,-2,3.5);
  k.set(0x402d22,K.wood);
  F.box(-5.92,-4.89,5,5.11,-.5,2.68);
  F.box(-3.41,-2.61,3.35,3.45,5.63,6.51);
  k.set(shingle,K.slate);
  F.roof(-6.33,-4.36,3.3,5.05,3.5,4.65,{over:.2,hip0:.5,hip1:.5});
  k.set(0x83684b,K.stone);
  for(let i=0;i<4;i++) F.box(-4.27,-1.89,3.35,4.79-.32*i,.08,.28+.132*i);
}

const well=k=>new Frame(k,4153,-5435.65,-.68,.74);
export function wellSolids() {
  const F=well(null),s=[block(F,-1.6,1.6,-1.6,1.6,1.46),block(F,-2,2,-4,4,5.56,3.32)];
  for(const u of [-1.72,1.72]) for(const v of [-3.6,0,3.6]) s.push(block(F,u-.16,u+.16,v-.16,v+.16,3.4));
  return s;
}
export function drawWell(k) {
  const F=well(k);
  k.set(stone,rubble).lathe(F.ox,F.oz,[[1.7,-2],[1.7,1.44],[1.3,1.44],[1.3,.4]],12);
  k.set(oak,K.wood);
  for(const u of [-1.72,1.72]) for(const v of [-3.6,0,3.6]) F.box(u-.16,u+.16,v-.16,v+.16,-1.3,3.64);
  F.box(-2,2,-4,4,3.3,3.56,null,true,true);
  k.set(0x6a5341,K.slate);
  F.roof(-2,2,-4,4,3.65,5.78,{over:.56,alongV:true,hip0:2.52,hip1:2.52});
}

// The southern wing survives as roofless rooms and low cross-walls.
const ruins=[
  [[3968,-5393],[3967.5,-5387],[3982,-5373.2],[4004,-5366],[4035,-5359.6],[4063,-5359.8]],
  [[3983,-5382.8],[3998,-5378.9],[4017.7,-5373.8],[4034,-5371.4],[4048,-5369.6],[4048,-5359]],
  [[3985,-5382.4],[3982,-5373.2]],[[4018,-5374],[4015,-5364]],[[4034,-5371.4],[4034,-5359.6]],
  [[4034,-5364.8],[4048,-5364.2]],
];
function ruinsPlan(k,detail=false) {
  const solids=[];
  for(const run of ruins) for(let i=1;i<run.length;i++) {
    const [a,b]=[run[i-1],run[i]],F=edge(k,a,b),L=Math.hypot(a[0]-b[0],a[1]-b[1]);
    const high=run===ruins[0]?9.95:8.54;
    solids.push(block(F,-.25,L+.25,-.64,.64,high));
    if(!k) continue;
    k.set(stone,rubble);
    F.box(-.25,L+.25,-.64,.64,-15,high);
    if(detail) {
      band(F,-.25,L+.25,-.64,.64,high+.11,.15,.07,0x998769,K.stone);
      k.set(0xb5a98e,rubble);
      if(run===ruins[0]&&i>=4) F.merlons('f',0,L,-.64,.64,high+.1,.82,1.19,.67,.95);
    }
  }
  return solids;
}
export const ruinSolids=()=>ruinsPlan(null);
export const drawRuins=ruinsPlan;
