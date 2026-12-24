import { K } from '../landmarkskit.js';
import { Frame } from '../landmarksframe.js';
import { origin, platforms, section, southExit } from './plan.js';

const C=Math.cos(origin.angle), S=Math.sin(origin.angle);
export const point=(u,v)=>[origin.x+u*C-v*S,origin.z+u*S+v*C];
// The pedestrian tunnel meets the street at grade. Keep turf off the
// last tiles and both steps, including the seam with the mapped path.
const {u0,u1,v0}=southExit;
export const paving=[{layer:'ground',ring:[
  point(u0,v0-3),point(u1,v0-3),point(u1,v0+5),point(u0,v0+5)
]}];
export const datum=t=>t.heightAt(origin.x,origin.z)+.55;
export function deckY(t,u,i) {
  const [a,b]=section(platforms[i],u);
  const local=t.heightAt(...point(u,(a+b)*.5));
  // The DEM averages the fourth platform into Dornych below its wall.
  const level=i===3?Math.max(local,datum(t)-.65):local;
  return level+.31;
}
// Bridge the height change between street paving and the crown of the
// tram island. The street mesh drops to terrain at the end of the steps.
const islands=[[14.5,1.66],[27.9,2.1],[41.8,1.66]];
function islandY(t,u,v) {
  const edge=t.heightAt(...point(17,v))+.16;
  const top=Math.max(edge,datum(t)-.12);
  return top+(edge-top)*Math.max(0,(u-10)/7);
}
export function floorY(t,u,v) {
  if(v>12&&u>=-5.2&&u<=17)
    for(const [z,r] of islands)if(Math.abs(z-v)<r)return islandY(t,u,z);
  if((u>=-9.3&&u<=9.3&&v<-.6&&v>=-30.65) ||
    (u>9.3&&u<80.6&&v<-7.4&&v>=-15) ||
    (u>75.4&&u<80.6&&v<-15&&v>=-31))return datum(t);
  if(Math.abs(u)<6.1&&v>=-.6&&v<1.26)return datum(t)-.14*Math.floor((v+.66)/.48);
  if(u>=-8&&u<=187&&v<-22){
    for(let i=0;i<platforms.length;i++){
      const [a,b]=section(platforms[i],u);
      if(v>=a&&v<=b)return deckY(t,u,i);
    }
  }
  return null;
}
export function buildGrounds(k) {
  const F=new Frame(k,origin.x,origin.z,-S,C);
  const t=k.terrain;
  // Same sections for paving, tactile strips and player support. Only the
  // side facing a working track gets an edge strip.
  platforms.forEach((row,i)=>{
    let prev;
    for(let u=-8;u<=187;u=Math.min(187,u+3)){
      const [a,b]=section(row,u),y=deckY(t,u,i)-k.ground;
      const cuts=[a,a+.23,a+.47,b-.47,b-.23,b].map(v=>F.P(u,v,y));
      if(prev){
        for(let j=0;j<5;j++){
          const band=(j===1&&i!==3)||(j===3&&i!==0);
          k.set(band?0xf2cc51:j===0||j===4?0xdbd6c6:0xb5b0a6,band?K.metal:K.paving);
          k.quad(prev[j],cuts[j],cuts[j+1],prev[j+1],0,1,0);
        }
        for(const j of [0,5]){
          const low=p=>[p[0],p[1]-(i===3&&j===0?6:.75),p[2]];
          const [dx,dz]=F.dir(0,j?1:-1);
          k.set(0x877e71,K.stone).quad(prev[j],cuts[j],low(cuts[j]),low(prev[j]),dx,0,dz);
        }
      }
      prev=cuts;
      if(u===187)break;
    }
  });
  const h=datum(t)-k.ground;
  k.set(0xd0c6b5,K.paving);
  F.flat(-9.3,9.3,-30.65,-.6,h);
  F.flat(9.3,80.6,-15,-7.4,h);
  F.flat(75.4,80.6,-31,-15,h);
  for(const [z,r] of islands){
    const y=islandY(t,10,z)-k.ground, end=islandY(t,17,z)-k.ground;
    F.box(-5.2,10,z-r,z+r,y-.94,y);
    k.quad(F.P(10,z-r,y),F.P(17,z-r,end),F.P(17,z+r,end),F.P(10,z+r,y),0,1,0);
    for(const side of [-1,1]){
      const v=z+side*r;
      k.quad(F.P(10,v,y-1),F.P(17,v,end-1),F.P(17,v,end),F.P(10,v,y),-side*S,0,side*C);
    }
  }
  // Shallow steps taper to the actual pavement instead of a wall at the door.
  for(let j=0;j<4;j++)F.box(-6.1,6.1,j*.48-.66,j*.48-.17,h-.8,h-.14*j);
}
