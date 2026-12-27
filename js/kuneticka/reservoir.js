// North of the approach the water tanks are buried. Only the intake
// building and rows of small pale vents project from the grass.
import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { block } from './masonry.js';

const hut=k=>new Frame(k,4032.1,-5510.13,-.159,.987);
export const intakeSolids=()=>[block(hut(null),-6.64,6.64,-5.85,5.85,3.35)];
export function intake(k,detail) {
  const F=hut(k);
  k.set(0xbaae90);
  F.box(-6.64,6.64,-5.85,5.85,-3,3.08);
  k.set(0xcfd4d2,K.metal);
  F.box(-6.82,6.82,-6,6,3.06,3.35,null,true);
  if(!detail) return;
  k.set(0x717871,K.metal);
  F.box(-2.2,2.2,5.8,5.95,-1,2.65);
}
const caps=[[4006,-5491],[4018,-5489],[4059,-5502],[4078,-5498],[4096,-5495],
  [4058,-5520],[4079,-5517],[4099,-5513]];
export const ventSolids=()=>caps.map(([x,z])=>block(new Frame(null,x,z,0,1),-.8,.8,-.8,.8,4.05));
export function vents(k) {
  k.set(0xc4caca,K.metal);
  for(const [x,z] of caps) {
    const y=k.terrain?k.rel(x,z):3;
    k.lathe(x,z,[[.68,Math.min(-.3,y-1)],[.68,y+.66],[.92,y+.7],[.92,y+.88],[0,y+1]],8);
  }
}
