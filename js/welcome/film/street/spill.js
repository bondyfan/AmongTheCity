import { MathUtils, Quaternion, Vector3 } from 'three';
import { CUP_RADIUS, CUP_RIM } from './props.js';

const gravity = 9.81;
const flight = (height,vy) => (vy+Math.sqrt(vy*vy+2*gravity*Math.max(0,height)))/gravity;

// Sample the tilted lip only at emission. The drink continues across the
// gap even as the hand checks its swing. No simulation to rewind on a seek.
export function spill(placeCup,floor,mobile) {
  const pos = new Vector3(), turn = new Quaternion();
  const count = mobile ? 14 : 26;
  const drops = [];
  for (let i=0;i<count;i++) {
    const u = i/(count-1), phase = i*2.39996;
    const start = 2.155+.113*u;
    placeCup(start,pos,turn);
    const edge = -.28+.18*Math.sin(phase);
    const origin = new Vector3(CUP_RADIUS*Math.sin(edge),CUP_RIM,CUP_RADIUS*Math.cos(edge))
      .applyQuaternion(turn).add(pos);
    const vx = -.29+.16*Math.cos(phase);
    const vy = .24+.13*Math.cos(phase*.47)-.1*u;
    const vz = .86+.24*Math.sin(phase);
    const estimate = flight(origin.y,vy);
    const ground = floor(origin.x+vx*estimate,origin.z+vz*estimate)+.007;
    const duration = flight(origin.y-ground,vy);
    const size = .0035+.0045*Math.sin(Math.PI*u)**2+.0013*Math.sin(phase);
    drops.push({start,origin,vx,vy,vz,duration,size,ground});
  }
  return (positions,colors,indices) => addDrops(drops,positions,colors,indices);
}

// Each six-vertex bead stretches along its trajectory, then spreads against
// the paving. Share the shoe contact buffer and its single transparent draw.
function addDrops(drops,positions,colors,indices) {
  const first = positions.length/3;
  for (let i=0;i<drops.length;i++) {
    const base = first+i*6;
    positions.push(0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0, 0,0,0);
    colors.push(.23,.095,.032,.88, .04,.012,.004,.72);
    for (let j=0;j<4;j++) {
      const side = base+2+j, next = base+2+(j+1)%4;
      colors.push(.081,.025,.008,.76);
      indices.push(base,side,next,base+1,next,side);
    }
  }
  return (t,position,color) => {
    let i = first;
    for (const {start,origin,vx,vy,vz,duration,size,ground} of drops) {
      const age = t-start, s = MathUtils.clamp(age,0,duration);
      const wet = MathUtils.smoothstep(age-duration,0,.07);
      const x = origin.x+vx*s, z = origin.z+vz*s;
      const y = Math.max(ground,origin.y+(vy-.5*gravity*s)*s);
      const r = age<=0 ? 0 : size*(1+3.1*wet);
      const stretch = age<=0 ? 0 : size*(1-wet)*.52;
      const dy = (vy-gravity*s)*stretch;
      position.setXYZ(i,x-vx*stretch,y+stretch-dy,z-vz*stretch);
      position.setXYZ(i+1,x+vx*stretch,Math.max(ground,y-stretch+dy),z+vz*stretch);
      position.setXYZ(i+2,x,y,z+r*1.24);
      position.setXYZ(i+3,x+r,y,z);
      position.setXYZ(i+4,x,y,z-r*1.24);
      position.setXYZ(i+5,x-r,y,z);
      color.setXYZ(i,.23-.19*wet,.095-.082*wet,.032-.027*wet);
      i+=6;
    }
  };
}
