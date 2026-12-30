import { makeCitizen } from './citizen.js';
import { PLAYER_SCALE } from './config.js';
import { archetypeAt } from './people.js';
import { venueActor } from './npc-impact.js';
import { hash2 } from './landmarkskit.js';
import { visitorWalk, sampleWalk } from './landmarks-tyn-walks.js';
import { worldT } from './worldclock.js';
import { peopleReady } from './characters/avatars.js';
import { WalkerBatches } from './pedestrian-batches.js';
import { turnWalker } from './pedestrian-locomotion.js';
import { promenade, sampleCircuit } from './staromak/promenade.js';
import { seatHeight } from './staromak/terraces.js';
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
  const bodies=[], plan=visitors(), original=plan.length;
  plan.push(...promenade());
  const batches=new WalkerBatches(scene);
  let time=0;

  function add(i,now){
    const b=plan[i], seed=(i*1737157+3134351)>>>0;
    const c=makeCitizen({seed,archetype:archetypeAt(hash2(i,7)).key});
    c.group.scale.setScalar(PLAYER_SCALE);
    c.group.name='Návštěvník náměstí';
    scene.add(c.group);
    if(b.walk)sampleWalk(b.walk,now,b);
    if(b.circuit)sampleCircuit(b.circuit,now,b);
    const y=world.heightAt((b.cx??b.x)-95620,(b.cz??b.z)-6180,193.5);
    c.group.position.set(b.x-95620,y,b.z-6180);
    if(b.seated){
      c.group.position.y+=seatHeight-.32-.425;
      c.sitPose(1,0);
    }
    venueActor(scene,c,y,world,'old-square:'+seed);
    bodies.push({b,c,y,step:i*1.737,batched:false});
  }

  function detail(actor,far){
    if(far===actor.batched)return;
    const c=actor.c;
    actor.batched=far;
    c.setLod(far?'far':'near');
    if(far)c.group.removeFromParent();
    else scene.add(c.group);
  }

  function walk(actor,now,dt){
    const {b,c}=actor;
    if(b.walk)sampleWalk(b.walk,now,b);
    else if(b.circuit)sampleCircuit(b.circuit,now,b);
    else {
      const t=b.phase+time*b.rate;
      const d=b.l*(.5+.5*Math.sin(t)), speed=b.l*.5*b.rate*Math.cos(t);
      b.yaw=Math.atan2(-b.dx,-b.dz)+Math.PI*Math.min(1,Math.max(0,.5-speed*4));
      b.speed=Math.abs(speed);
      actor.x=b.x+b.dx*d;
      actor.z=b.z+b.dz*d;
    }
    const x=(actor.x??b.x)-95620,z=(actor.z??b.z)-6180;
    // Sample the height of distant walkers at intervals and blend between
    // samples. Their feet still follow the slope of the square.
    if(!actor.batched || !(actor.refresh>0)){
      actor.target=world.heightAt(x,z,actor.y+.38);
      actor.refresh=.18+actor.step% .08;
    }
    actor.refresh-=dt;
    actor.y=actor.batched ? actor.y+(actor.target-actor.y)*Math.min(1,dt*12) : actor.target;
    c.casualty.floor=actor.y;
    c.group.position.set(x,actor.y,z);
    turnWalker(actor,b.yaw,dt,false,c);
    c.group.rotation.y=actor.heading;
    actor.step+=b.speed*dt*1.6;
    c.walk(actor.step,b.speed/1.4,0,b.speed);
  }

  function converse(actor,now){
    const {b,c}=actor;
    const fair=world.oldSquare?.marketType;
    if(b.party!=null && actor.fair!==fair){
      actor.fair=fair;
      const p=marketGuest(fair,b.party,b.member)??b;
      const x=p.x-95620,z=p.z-6180;
      c.group.position.set(x,world.heightAt(x,z,193.5)+(p.lift??0),z);
      c.casualty.floor=c.group.position.y;
      actor.facing=p.a;
    }
    const beat=now+actor.step;
    c.group.rotation.y=(actor.facing??b.a??b.yaw)+(b.seated?0:.16*Math.sin(beat*.49));
    if(!b.seated)c.walk(0,0,0,0);
    if(!actor.batched){
      const turn=Math.sin(beat*.77);
      if(c.parts?.head)c.parts.head.rotation.y=.31*turn;
      if(!b.seated && c.talk && beat>=(actor.nextTalk??0)){
        actor.nextTalk=beat+6+4*Math.sin(actor.step);
        if(turn>.45)c.talk(1.3);
      }
    }
  }

  function trim(n){
    while(bodies.length>n)bodies.pop().c.dispose();
  }
  return {
    update(night,blend,dt,eye,settings){
      time+=dt;
      const density=settings?.peds??60;
      const extra=density>=60?1:density>=34?.62:.22;
      const count=density>0?original+Math.round((plan.length-original)*extra):0;
      trim(count);
      if(!count){batches.dispose();return;}
      if(blend<.04)return;
      const now=worldT();
      // Keep the original procedural fallback if the model bank is missing.
      const limit=peopleReady()?count:original;
      for(let j=0;j<4 && bodies.length<limit;j++)add(bodies.length,now);
      batches.begin();
      for(const actor of bodies){
        const {b,c}=actor;
        if(c.casualty.dead){
          detail(actor,false);
          continue;
        }
        // Keep the actor and animation clock across the boundary, batching
        // only its draw. Seated guests retain their full pose at the table.
        const far=!!(eye && c.poseRow && !b.seated && !c.state.actOn && c.casualty.hp===100 &&
          c.group.position.distanceToSquared(eye)>(actor.batched?26:32)**2);
        detail(actor,far);
        if(b.walk||b.l||b.circuit)walk(actor,now,dt);
        else converse(actor,now);
        if(far)batches.drawCitizen(c);
      }
      batches.end();
    },
    dispose(){trim(0);batches.dispose();},
  };
}
