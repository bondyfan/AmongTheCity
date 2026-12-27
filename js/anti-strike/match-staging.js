import { bases, gatePosts, gateX, paths, teamName, teamRole, canEnter,
  laneX, laneZ, passages, openLane, preparing } from './match-route.js';
import { ARMS } from '../armory.js';
import { makeGun } from '../gun-models.js';
import { fittings, shutter } from './match-signs.js';

const {PI}=Math, face=-PI/2;
const steel=0x20323d, trim=0x536874;
const paint=n=>'#'+n.toString(16).padStart(6,'0');

// Also mounted during the transformation in the city, with the same scale,
// orientation, colours and team labels as the walkable gates.
export function createTeamGates(parent,mode) {
  const {root,box,panel,sign,finish,dispose}=fittings(parent);
  for (const post of gatePosts) {
    panel(post,steel);
    box(trim,gateX-.28,2.3,post.z,.04,4.6,post.d*.66);
    for(const y of [.3,1.14,2.3,3.55,4.42])
      box(steel,gateX-.31,y,post.z,.07,.07,post.d*.71);
  }
  sign('01','#ffdf9a','#132835',gateX-.36,1.81,0,1.76,.86,face,'DEAD DUST');
  const locks=paths.map(({entry:r},i)=>{
    const {color,ink}=bases[i];
    box(steel,gateX,3.925,r.z,.53,1.45,r.d);
    box(color,gateX,3.215,r.z,.68,.07,r.d,0,true);
    box(color,gateX,.013,r.z,.68,.026,r.d,0,true);
    for(const s of [-1,1]){
      const z=r.z+s*(r.d/2+.08);
      box(color,gateX,1.6,z,.6,3.2,.15,0,true);
      box(steel,gateX-.33,1.28,z+s*.18,.12,.58,.32);
      box(0xe5ffeb,gateX-.4,1.39,z+s*.18,.03,.052,.21,0,true);
    }
    sign(teamName(mode,i).toUpperCase(),paint(color),ink,gateX-.28,3.91,r.z,
      4.26,1.22,face,teamRole(mode,i));
    const lock=shutter(root,r,color,'VSTUP UZAVŘEN');
    lock.root.visible=false;
    return lock;
  });
  finish();
  return {
    step(g,index){
      if(!g)return;
      for(const [i,lock] of locks.entries())
        lock.root.visible=g.players[index]?.team===i || !canEnter(g,i);
    },
    dispose(){for(const lock of locks)lock.dispose();dispose();},
  };
}

function lanes(kit) {
  const {panel,box,sign}=kit;
  for(const p of passages) {
    panel(p,steel);
    box(trim,p.x,.36,p.z,p.w+.03,.55,p.d+.03);
    box(trim,p.x,p.h-.08,p.z,p.w+.15,.18,p.d+.15);
  }
  box(0x536069,-50,-.08,0,10,.16,14);
  box(0x536069,laneX,-.08,0,7,.16,94);
  for(const [i,{x,color,ink}] of bases.entries()) {
    const s=i?1:-1,z=s*laneZ,turn=i?0:PI;
    box(0x536069,(x+3.4-38)/2,-.08,s*42.5,x+3.4+38,.16,9);
    // Lit strips run from the scanner past the bend to the matching rack.
    for(const e of [-1,1]){
      box(color,laneX+e*2.7,.009,s*23.4,.09,.018,42,0,true);
      box(color,(x+laneX)/2,.009,z+e*2.25,x-laneX,.018,.09,0,true);
      box(color,-47.6,.01,s*3.3+e*1.95,4.7,.02,.08,0,true);
    }
    sign(i?'VÝDEJ   →':'←   VÝDEJ',paint(color),ink,-38.1,1.9,s*3.35,4.6,.97,face);
    sign(i?'←   VÝDEJ':'VÝDEJ   →',paint(color),ink,laneX,2,s*46.75,5,1.1,i?PI:0);
    for(let n=9;n<=39;n+=6){
      box(trim,-44.71,2,n*s,.21,4,.32);
      box(color,-44.59,2.1,n*s,.04,2.8,.09,0,true);
      arrow(box,color,laneX,s*n,turn);
    }
    for(let j=-36;j<x-1;j+=6){
      box(trim,j,2,s*46.7,.32,4,.21);
      box(color,j,2.1,s*46.58,.09,2.8,.04,0,true);
      arrow(box,color,j,z,PI/2);
    }
    // Light trusses leave the rig and projected sky visible above the lane.
    for(let n=10;n<43;n+=10){
      box(steel,laneX,4.17,s*n,7.3,.24,.31);
      box(0xe4f8ff,laneX,4.02,s*n,3.8,.08,.2,0,true);
    }
    for(let j=-36;j<x;j+=10){
      box(steel,j,4.17,z,.31,.24,6.4);
      box(0xe4f8ff,j,4.02,z,.2,.08,3.8,0,true);
    }
  }
}
function arrow(box,color,x,z,angle) {
  for(const edge of [-1,1]){
    box(color,x+edge*Math.cos(angle)*.34,.017,z-edge*Math.sin(angle)*.34,
      .16,.026,1.01,angle-edge*.82,true);
  }
}
function dispenser(parent,i) {
  const kit=fittings(parent),{box,sign}=kit;
  const {rack:r,counter}=paths[i],{color,ink}=bases[i],{x,z}=r;
  kit.panel(counter,steel);
  box(trim,counter.x,.655,z,counter.w,.065,counter.d);
  box(color,counter.x0-.015,.62,z,.03,.046,counter.d,0,true);
  box(steel,x+.21,1.225,z,.38,2.45,r.d);
  for(const y of [.12,.58,1.18,1.78,2.3])
    box(trim,x,y,z,.8,.075,r.d);
  for(const s of [-1,1]){
    box(steel,x,1.225,z+s*2.22,.8,2.45,.16);
    box(color,r.x0-.01,1.26,z+s*2.22,.025,1.95,.055,0,true);
  }
  box(steel,x,2.32,z,.8,.73,4.6);
  sign('VÝDEJ   /   S30',paint(color),ink,r.x0-.015,2.32,z,3.5,.57,face);
  const prompt=sign('E    VZÍT REPLIKU','#12202c','#f0f3db',r.x0-.03,1.79,z,3.34,.33,face);
  const direction=sign(i?'←   START':'START   →',paint(color),ink,r.x0-.03,1.79,z,3.34,.33,face);
  kit.finish();
  // The actual S30 model and its grip, magazine and sight are visible
  // before pickup. Share this geometry across all four pegs in the rack.
  const model=makeGun(ARMS[2]).root;
  const guns=Array.from({length:4},(_,j)=>{
    const gun=j?model.clone():model;
    gun.rotation.y=PI;
    gun.position.set(x-.26,j<2?1.39:.88,z+(j%2?.84:-.84));
    kit.root.add(gun);
    return gun;
  });
  return {
    step(g,index){
      const taken=g.players[index]?.team===i && g.players[index].armed;
      prompt.visible=!taken;
      direction.visible=taken;
      const stock=g.players.reduce((n,p)=>n+Number(p.team===i && !p.armed),0);
      guns[0].position.z=z+(stock===1?-.1:-.84);
      guns.forEach((gun,j)=>{gun.visible=j<stock;});
    },dispose:kit.dispose,
  };
}
function start(parent,i) {
  const {x,z,color,ink}=bases[i],{rails,barrier,line,shutter:r}=paths[i];
  const kit=fittings(parent),{box,sign}=kit;
  const door=shutter(parent,r,color,'START');
  const angle=i?0:PI,s=i?1:-1;
  for(const wall of [...rails,barrier]) {
    kit.panel(wall,steel);
    for(const y of [.23,1.05])box(color,wall.x,y,wall.z,wall.w+.018,.07,wall.d+.018,0,true);
  }
  box(0x233541,x,.01,z,line.w,.02,line.d);
  sign('START',paint(color),ink,x,.033,z,3.88,1.6,angle,'',true);
  for(const e of [-1,1]) {
    box(color,x,.029,z+e*1.13,4.8,.02,.14,0,true);
    box(color,x+e*2.14,.02,s*35,.075,.025,11.6,0,true);
  }
  sign('START','#f5ffff',ink,x,.7,s*26.62,3.55,.47,angle);
  sign('START',paint(color),ink,x,.03,s*39,3.75,1.39,angle,'',true);
  kit.finish();
  return {
    step(g){
      kit.root.visible=preparing(g);
      door.root.visible=!openLane(g,i);
    },
    dispose(){door.dispose();kit.dispose();},
  };
}

export function createStaging(scene,mode) {
  const kit=fittings(scene);
  lanes(kit);
  kit.finish();
  const parts=[createTeamGates(kit.root,mode)];
  for(let i=0;i<2;i++)parts.push(dispenser(kit.root,i),start(kit.root,i));
  return {
    step(g,index){
      for(const part of parts)part.step(g,index);
    },
    dispose(){
      for(const part of parts)part.dispose();
      kit.dispose();
    },
  };
}
