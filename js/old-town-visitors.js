import { makeCitizen } from './citizen.js';
import { PLAYER_SCALE } from './config.js';
import { archetypeAt } from './people.js';
import { venueActor } from './npc-impact.js';
import { hash2 } from './landmarkskit.js';
import { visitorWalk, sampleWalk } from './landmarks-tyn-walks.js';
import { worldT } from './worldclock.js';
import { marketGuest } from './staromak/market.js';

// Small parties facing the clock, the church, or one another. Keep the
// existing pedestrian traffic and leave the park, column and memorial clear.
const groups = [
  [-46,21,4],[-43,28,2],[-39,35,3],[-32,26,2],[-34,15,3],[-26,8,2],
  [-31,3,2],[-22,24,4],[-21,18,2],[-14,21,3],[-10,9,2],[-4,13,3],
  [-4,-4,2],[6,-4,3],[12,7,3],[19,3,2],[28,-1,3],[30,-15,2],
  [19,-24,4],[12,-34,3],[-5.7,-25,2],[-9,-23,3],[-24,-14,2],[-23,-28,3],
  [-58,40,4],[-61,44,2],[-52,49,3],[-75,49,3],[-30,33,2],[-52,-23,2],[-39,-13,3],[-43,-19,2],[-13,-34,3],[-24,-4,2],
  [-31,-16,3],[-40,-5,2],[-59,7,3],[-67,9,2],[3,-42,3],[-5,-38,2],
];
// Pairs pace the open walks in the square, turning at the ends of each leg.
const paths=[
  [-45,17,-23,5],[-33,31,-13,15],[-21,9,5,-11],[-3,8,24,-15],
  [21,-42,2,-14],[-30,-23,-33,7],[-52,37,-31,22],[11,-17,22,-4],
];

function visitors(){
  const plan=[];
  for(const [party,[x,z,n]] of groups.entries()){
    const phi=hash2(x,z)*6.28, radius=n===2?.55:.83;
    for(let i=0;i<n;i++) {
      const a=phi+i*2*Math.PI/n;
      plan.push({x:x+radius*Math.sin(a),z:z+radius*Math.cos(a),a,party,member:i,walk:visitorWalk(party,i,n)});
    }
  }
  for(const [i,[x,z,u,v]] of paths.entries()){
    const l=Math.hypot(u-x,v-z),dx=(u-x)/l,dz=(v-z)/l;
    for(const s of [-1,1])plan.push({x:x+.51*s*dz,z:z-.51*s*dx,
      dx,dz,l,phase:i*2.7+.3*s,rate:(.95+.27*hash2(i,22))*2/l});
  }
  return plan;
}

export function squareVisitors(scene,world) {
  const bodies=[], plan=visitors();
  let time=0;
  function add(i,now){
    const b=plan[i], seed=(i*1737157+3134351)>>>0;
    const c=makeCitizen({seed,archetype:archetypeAt(hash2(i,7)).key});
    c.group.scale.setScalar(PLAYER_SCALE);
    c.group.name='Návštěvník náměstí';
    scene.add(c.group);
    if(b.walk)sampleWalk(b.walk,now,b);
    const y=world.heightAt(b.x-95620,b.z-6180,193.5);
    c.group.position.set(b.x-95620,y,b.z-6180);
    venueActor(scene,c,y,world,'old-square:'+seed);
    bodies.push({b,c,y,step:i*1.737});
  }
  return {
    update(night,blend,dt){
      time+=dt;
      if(blend<.2)return;
      const now=worldT();
      for(let j=0;j<2 && bodies.length<plan.length;j++)add(bodies.length,now);
      for(const actor of bodies){
        const {b,c}=actor;
        if(c.casualty.dead)continue;
        if(b.walk){
          sampleWalk(b.walk,now,b);
          const x=b.x-95620,z=b.z-6180;
          actor.y=world.heightAt(x,z,actor.y+.38);
          c.casualty.floor=actor.y;
          c.group.position.set(x,actor.y,z);
          c.group.rotation.y=b.yaw;
          actor.step+=b.speed*dt*1.6;
          c.walk(actor.step,b.speed/1.4,0,b.speed);
        }else if(b.l){
          const t=b.phase+time*b.rate;
          const d=b.l*(.5+.5*Math.sin(t)), speed=b.l*.5*b.rate*Math.cos(t);
          const x=b.x+b.dx*d-95620,z=b.z+b.dz*d-6180;
          c.group.position.set(x,world.heightAt(x,z,actor.y+.38),z);
          c.group.rotation.y=Math.atan2(-b.dx,-b.dz)+Math.PI*Math.min(1,Math.max(0,.5-speed*4));
          actor.step+=Math.abs(speed)*dt*1.6;
          c.walk(actor.step,Math.abs(speed)/1.4,0,Math.abs(speed));
        }else{
          const fair=world.oldSquare?.marketType;
          if(actor.fair!==fair){
            actor.fair=fair;
            const p=marketGuest(fair,b.party,b.member)??b;
            const x=p.x-95620,z=p.z-6180;
            c.group.position.set(x,world.heightAt(x,z,193.5)+(p.lift??0),z);
            c.casualty.floor=c.group.position.y;
            actor.facing=p.a;
          }
          c.group.rotation.y=(actor.facing??b.a)+.22*Math.sin(time*.49+actor.step);
          c.walk(0,0,0,0);
          if(c.parts?.head)c.parts.head.rotation.y=.35*Math.sin(time*1.1+actor.step);
        }
      }
    },
    dispose(){for(const {c} of bodies)c.dispose();},
  };
}
