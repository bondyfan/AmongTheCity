import * as THREE from 'three';
import { stationKit } from '../stationkit.js';
import { worldT } from '../worldclock.js';
import { makeCitizen } from '../citizen.js';
import { strHash } from '../characters/cast.js';
import { archetypeAt } from '../people.js';
import { groundFor } from '../terrain.js';
import { plinth } from './hall.js';
import { HEADROOM, local } from '../station-layout.js';
import { platforms, section } from './plan.js';
import { datum, floorY, point } from './grounds.js';
import { hallInterior, lettering } from './signs.js';
import { passages } from './passages.js';
import { shelters } from './shelters.js';

// Short pedestrian routes inside the concourse. The ordinary pavement
// traffic and tram queues still come from the game's street simulation.
function passengers(parent,terrain,base){
  const paths=[
    [[4.05,4],[4.05,-5],[1.84,-11],[1.84,-32],[1.84,-33.5],[18,-35],[39,-36]],
    [[-4.1,3],[-4.1,-11],[-5.7,-17],[-5.7,-25.5]],
    [[31,1],[31,-10],[8,-10],[-5,-10]],
    [[33,-4],[33,-12.1],[12,-12.1],[4,-12.1],[4,-24.5]],
    [[14,-57.2],[32,-57.4],[55,-57.25],[78,-56.1],[105,-54]],
    [[13,-72],[28,-74.7],[51,-74.2],[73,-73.2],[95,-71.7]],
  ];
  const people=paths.map((path,i)=>{
    const d=[0];
    for(let n=1;n<path.length;n++)d.push(d.at(-1)+Math.hypot(path[n][0]-path[n-1][0],path[n][1]-path[n-1][1]));
    return {path,d,id:i,body:null};
  });
  return (u,v,night)=>{
    const time=worldT();
    for(const a of people){
      const {path,d,id}=a, speed=1.04+id*.058;
      const len=d.at(-1), t=(time*speed+id*13.4)%(2*len+9);
      const dir=t<len+4.5?1:-1, along=dir===1?Math.min(len,t):Math.max(0,2*len+4.5-t);
      let j=1;
      while(j<d.length-1&&along>d[j])j++;
      const f=(along-d[j-1])/(d[j]-d[j-1]);
      const [x0,z0]=path[j-1], dx=path[j][0]-x0,dz=path[j][1]-z0;
      const x=x0+dx*f,z=z0+dz*f;
      if(Math.hypot(x-u,z-v)>78||(night>.61&&id%2)){
        a.body?.dispose(); a.body=null;continue;
      }
      if(!a.body){
        const seed=strHash('brno-cestujici-'+id);
        a.body=makeCitizen({seed,archetype:archetypeAt(seed/4294967296).key});
        parent.add(a.body.group);
      }
      const y=floorY(terrain,x,z)??terrain.heightAt(...point(x,z))+.08;
      a.body.group.position.set(x,y-base,z);
      a.body.group.rotation.y=Math.atan2(-dx*dir,-dz*dir);
      const move=along>0&&along<len;
      a.body.walk(time*speed*1.6,move?speed/1.4:0,0,move?speed:0);
    }
  };
}

export function brnoStation(s,scene,world) {
  const t=world.terrain,base=datum(t);
  const group=new THREE.Group();
  group.name='Brno hlavní nádraží • hala, podchody a nástupiště';
  group.position.set(s.x,base,s.z);
  group.rotation.y=-s.angle;
  const k=stationKit(group);
  const below=new THREE.Group();
  below.position.y=s.bottom-base;
  group.add(below);
  const subway=stationKit(below,s.rooms);
  passages(s,subway);
  subway.finish();
  hallInterior(k);
  shelters(k,s,world,base);
  k.finish();
  const building=world.city.buildings.find(b=>b.t==='train_station'&&b.o?.some(([x,z])=>Math.hypot(x-s.x,z-s.z)<1));
  const clock=lettering(group,(building?groundFor(building,t)+plinth:base)-base);
  const people=passengers(group,t,base);
  scene.add(group);
  s.box.u1=187;
  const lid=(u,v)=>{
    if(Math.abs(u)<9.3&&v<0&&v>-30.6)return base+15;
    if(u>9&&u<81&&v<-7&&v>-15)return base+4.6;
    if(v<-24)for(const row of platforms){
      const span=section(row,u);
      if(span&&v>=span[0]&&v<=span[1])return base+4.48;
    }
    return null;
  };
  const exit=s.rooms.find(r=>r.openSouth);
  let shown=-1;
  s.dress={
    update(night,x,z){
      const {u,v}=local(s,x,z);
      people(u,v,night);
      clock(night);
      if(Math.abs(shown-night)<.02)return;
      shown=night;
      k.night(night);subway.night(night);
    },
    openEnd:(u,v)=>v<exit.v0||(v<exit.v0+.5&&u>exit.u0+.36&&u<exit.u1-.36),
    sleep:()=>people(Infinity,Infinity,1),
    surface:(u,v)=>floorY(t,u,v),
    threshold(u,v,limit) {
      if(v<exit.v0-1.6||v>exit.v0+.62||u<exit.u0||u>exit.u1||limit>s.bottom+HEADROOM)return null;
      return s.bottom+(v<exit.v0+.12?.32:.16);
    },
    floor(u,v,limit){
      const y=floorY(t,u,v);
      return y!==null&&limit>=s.bottom+HEADROOM&&limit<y+3?y:null;
    },
    cover:(u,v)=>lid(u,v)!==null,
    lid,
  };
  return group;
}
