// Corners of the shipped street walls. The plaques and high, bracketed
// lanterns leave the shop doors and pedestrian passages clear.
import { Frame } from '../landmarksframe.js';
import { K } from '../landmarkskit.js';
import { block, label, rod, round } from '../brno-centrum/detail.js';

const streets=[
  ['CELETNÁ',47.8,-5,.152,.988],
  ['TÝNSKÁ',28.33,-50.82,.389,.921],
  ['ŽELEZNÁ',-15.91,35.9,.733,-.68],
  ['STAROMĚSTSKÉ NÁM.',-18.91,35.78,.642,.767],
];

function bracket(F) {
  const k=F.k, iron=0x383434;
  block(F,0,.09,3.8,.19,.25,1.03,iron,K.metal);
  k.set(iron,K.metal);
  rod(k,F.P(0,.15,4.63),F.P(0,1.18,4.63),.043);
  rod(k,F.P(0,.2,4.05),F.P(0,.83,4.63),.035);
  round(F,0,1.07,[[0,3.53],[.095,3.66],[.205,3.72],[0,3.75]],iron,6,K.metal);
  round(F,0,1.07,[[.169,3.74],[.245,4.18]],0xffe6bc,6,K.metal,.96);
  round(F,0,1.07,[[0,4.17],[.31,4.17],[.21,4.34],[.049,4.4],[.049,4.67],[0,4.7]],iron,6,K.metal);
  k.set(iron,K.metal);
  for(let i=0;i<6;i++){
    const u=Math.cos(i*Math.PI/3),v=Math.sin(i*Math.PI/3);
    rod(k,F.P(.169*u,1.07+.169*v,3.74),F.P(.245*u,1.07+.245*v,4.18),.017,.017,4);
  }
}

function build(k,{key,chunkOf,terrain,marks}){
  if(!terrain)return;
  for(const [text,u,v,nx,nz] of streets){
    const x=u-95620,z=v-6180;
    if(chunkOf(x,z)!==key)continue;
    const F=new Frame(k,x,z,nx,nz,terrain.heightAt(x,z));
    const w=text.length>10?1.97:1.28;
    block(F,0,.125,2.95,w,.31,.485,0xeed8a8,K.metal);
    block(F,0,.278,2.979,w-.055,.035,.43,0x961f20,K.metal);
    label(F,marks,text,0,.316,3.194,w-.13,.325,0x961f20,0xffefd9);
    if(text==='CELETNÁ'||text==='TÝNSKÁ')bracket(F);
  }
}
export const OLD_STREETS={id:'rynek-ulice',region:'praha',box:[-95641,-6233,-95569,-6141],build};
