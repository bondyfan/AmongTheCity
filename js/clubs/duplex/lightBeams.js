import * as T from 'three';
import { DOOR, headroom, stage } from './plan.js';

import { stageSpots, shafts, halos } from '../beams.js';

const {sin,cos}=Math;

// Shared by the volumetric cones and the WebGPU surface lighting.
export function beamColour(floor,i,palette) {
  if(floor===1)return palette.beams[i%3];
  if(floor===3)return i%2 ? 0x3198ff : 0xad45ff;
  return (i>>1)===1 ? 0xff9949 : 0xffbc73;
}

export function danceBeams(rig,h,floor,palette) {
  const {dxSource,dxHit}=stageSpots(rig.parent);
  const [u,v]=stage[floor], draw=shafts(rig,6);
  const edm=floor===3,sign=edm?-1:1;
  const start=new T.Vector3(),end=new T.Vector3();
  return (t,pulse)=>{
    for(let i=0;i<6;i++) {
      const row=i>>1,s=i%2?1:-1;
      const sweep=sin(t*.74+row*1.83), pan=cos(.49*t+row*1.38);
      const height=edm&&row===0?headroom[3]:h;
      start.set(s*(row===0?2.15:4.3),height-.53,-.65-2.53*row);
      end.set(s*(row===0?1.19:1.75)+sweep*1.59,
        0,-4.6-row*2.25+s*pan*1.37);
      const power=.53+.31*sin(.91*t+row*2.1+s*.56)+.61*pulse;
      const radius=1.13+.23*pan+.16*pulse;
      dxSource.value[i].set(u+sign*start.x,start.y,v+sign*start.z,power);
      dxHit.value[i].set(u+sign*end.x,0,v+sign*end.z,radius);
      draw(i,t,start,end,radius,beamColour(floor,i,palette),power);
    }
  };
}

export function entranceBeams(root) {
  const draw=shafts(root,5);
  const start=new T.Vector3(),end=new T.Vector3(),xs=[-2.19,-1.73,0,1.73,2.19];
  const glow=halos(root,10,{value:0});
  for(let i=0;i<8;i++)
    glow(i,DOOR+(i%2?.93:-.93),3.01,.62+(i>>1)*1.35,.96,0xffac49,.8);
  for(let i=0;i<2;i++)glow(8+i,DOOR+(i?1.75:-1.75),1.46,-.72,2.34,0x9647fc,.42);
  return t=>{
    for(let j=0;j<xs.length;j++){
      const side=xs[j],outer=Math.abs(side)>2;
      start.set(DOOR+side,3.38,-.84);
      end.set(start.x-.18*side+.22*sin(t*.71+j),outer?5.83:5.11,-1.52);
      const strength=outer?.84:.19+.07*sin(t+j);
      draw(j,t,start,end,outer?.61:.47,outer?0x6641ff:0x2958ff,strength);
    }
  };
}

export function stageGlow(root) {
  const glow=halos(root,3,{value:0}),[u,v]=stage[2];
  return (t,pulse)=>{
    glow(0,u,1.87,v+1.54,6.35,0xff8a30,.52+.34*pulse);
    for(let i=1;i<=2;i++)
      glow(i,u+(i===1?-2.8:2.8),1.67,v+1.1,3.67,0xffaf68,.49+.22*sin(t*1.2+i*2.3));
  };
}
