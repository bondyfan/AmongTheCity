import { WALK } from '../config.js';
import { returnCamera, returnDuration, enterEyes, facingEntrance } from '../hospital-pardubice/return-camera.js';
import { safeFoot } from './transfer.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const moving=input=>Math.hypot(input.moveX,input.moveZ)>.25;

export function standOutside(player,p) {
  player.pos.x=p.x;
  player.pos.z=p.z;
  player.y=p.y;
  player.speed=player.vy=0;
  player.grounded=true;
  player.jumped=false;
  player.landT=-1;
}

// A narrow street may have a high roof just across it. Limit the angle of
// the descent once, so the lens never cuts through that roof or pops back.
function approach(world,p,heading) {
  let ratio=.74;
  for(let i=1;i<=102;i++) {
    const x=p.x-i*Math.sin(heading), z=p.z-i*Math.cos(heading);
    const b=world.buildingAt(x,z);
    if (!b) continue;
    const h=Math.max(world.roofY(x,z,Infinity),world.terrain.heightAt(x,z)+b.h)-p.y;
    if (h>2) ratio=Math.min(ratio,Math.max(0,i-1.6)/(h+3));
  }
  return ratio;
}

function frameOutside(world,camera,player,route,time,ratio) {
  const {outside,heading,compact}=route;
  returnCamera(camera,player,outside,heading,time,compact);
  const c=camera.position;
  const height=c.y-player.y;
  if (height>10) {
    const d=distance(c,outside);
    if (d>height*ratio) {
      const t=height*ratio/d;
      c.x=outside.x+(c.x-outside.x)*t;
      c.z=outside.z+(c.z-outside.z)*t;
      camera.rotation.x=-Math.atan2(height-1.24,d*t);
    }
    return;
  }
  // The normal follow boom already respects walls. Also keep the scripted
  // half-circle on the near side of a wall, parked van or entrance pier.
  const p=player.pos, d=distance(c,p);
  for (let r=.55;r<=d+.24;r+=.24) {
    const t=Math.min(1,r/d), x=p.x+(c.x-p.x)*t, z=p.z+(c.z-p.z)*t;
    const y=player.y+1.48+(height-1.48)*t;
    if (world.buildingHitAt(x,y,z) || world.interiors.occupied(x,y,z,.22) ||
        (height<3 && world.collide({x,z},.21,{interior:true,aboveY:y,yLo:y-.1,yHi:y+.15}))) {
      const scale=Math.max(.35,r-.54)/d;
      c.x=p.x+(c.x-p.x)*scale;
      c.z=p.z+(c.z-p.z)*scale;
      camera.lookAt(p.x,player.y+1.48,p.z);
      break;
    }
  }
}

export function policeReturn(route,player,input,world,firstPerson) {
  const {door,outside,heading}=route;
  const length=distance(door,outside);
  const ratio=approach(world,outside,heading);
  const stick={keys:new Set(),moveX:0,moveZ:0};
  const duration=returnDuration(firstPerson);
  const last={...door};
  const jump=()=>input.keys.has('Space') || !!input.touch.jump;
  let time=0,held=moving(input),jumpHeld=jump(),skip=globalThis.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  // The last step lands during the frontal shot. Shorter paths start later.
  const end=5.94, run=Math.min(5.5,length/1.26+.45);
  const metres=t=>{
    const f=Math.max(0,Math.min(1,1+(t-end)/run));
    return length*f*f*(3-2*f);
  };
  return {
    outside,heading,police:true,
    skip(){skip=true;},
    get waiting(){return time===0;},
    get facingDoor(){return facingEntrance(time);},
    get firstPerson(){return firstPerson && enterEyes(time);},
    step(dt,world,visible) {
      if (time>=duration || player.held!=null || player.inCar || player.ragdoll || player.boarding ||
          player.exiting || player.vault || distance(last,player.pos)>.12) return false;
      skip ||= (!held && moving(input)) || (!jumpHeld && jump());
      held=moving(input);
      jumpHeld=jump();
      if (skip) {
        input.keys.delete('Space');
        input.touch.jump=false;
        const end=safeFoot(world,outside.x,outside.z);
        if (end) standOutside(player,end);
        return false;
      }
      if (!visible || !dt) return true;
      const next=Math.min(duration,time+dt);
      const walked=metres(next);
      stick.moveZ=-(walked-metres(time))/(dt*WALK.walk);
      player.update(dt,{input:stick,camYaw:heading,world});
      // Descending the six shallow treads is a walk, not six little falls.
      const y=world.walkY(player.pos.x,player.pos.z);
      if (Math.abs(player.y-y)<.23) {
        player.mesh.position.y=player.y=y;
        player.vy=0;
        player.grounded=true;
      }
      time=next;
      last.x=door.x+(outside.x-door.x)*walked/length;
      last.z=door.z+(outside.z-door.z)*walked/length;
      if (distance(last,player.pos)>.1) {
        player.speed=0;
        return false;
      }
      return true;
    },
    frame(camera) {frameOutside(world,camera,player,route,time,ratio);},
  };
}
