import { makeCitizen } from '../citizen.js';
import { PLAYER_SCALE } from '../config.js';
import { hash32, rnd01 } from '../crowdsites.js';
import { pickOutfit } from '../wardrobe.js';
import { ARCH_SALT, archetypeAt } from '../people.js';
import { doorsOf, BUS_FLOOR as FLOOR } from '../transitbody.js';
import { distance, door, onward } from './platform.js';

// Low floor seats in saloon.js, leaving the two display passengers and the
// driver's cabin alone. No entry in car.seats or the player's ride system.
export const places=[[.819,-1.56],[.819,1.19],[-.819,.19],[-.819,-.63],[-.819,-1.56],[-.819,2.27]];
const smooth=t=>t<=0 ? 0 : t>=1 ? 1 : t*t*(3-2*t);

export function passenger(peds,ticket,place,now) {
  const pid=ticket.pid;
  const arch=archetypeAt(.92*rnd01(hash32(pid,ARCH_SALT))).key;
  let n=0;
  const outfit=pickOutfit(arch,()=>rnd01(hash32(pid,n++)));
  const cit=makeCitizen({seed:pid,archetype:arch,street:true,outfit});
  const mesh=cit.group;
  mesh.scale.setScalar(PLAYER_SCALE);
  const hip=(cit.parts.legL.position.y*PLAYER_SCALE)-(cit.human ? .145 : .1);
  const p={...ticket,arch,cit,mesh,hip,headTop:cit.headTop,talk:cit.talk,walkT:0,place,state:'wait',
    x:place.x,z:place.z,heading:Math.atan2(-place.fx,-place.fz),since:now,
    sit:place.height ? 1 : 0,notice:null,outside:place};
  peds.scene.add(mesh);
  waitPose(p,peds,now,0);
  return p;
}

function turn(p,h,dt) {
  const a=h-p.heading;
  p.heading+=Math.atan2(Math.sin(a),Math.cos(a))*(1-Math.exp(-dt*10));
  p.mesh.rotation.y=p.heading;
}

export function waitPose(p,peds,now,dt,look=null) {
  const b=p.place;
  const h=Math.atan2(-b.fx,-b.fz);
  const weight=p.sit;
  if (b.height) {
    p.x=b.x+b.fx*.42*(1-weight);
    p.z=b.z+b.fz*.42*(1-weight);
  }
  if (p.lastSit!==weight) {
    if (weight) p.cit.sitPose(weight,0,false,b);
    else p.cit.standPose();
  }
  if (p.groundAt==null || now-p.groundAt>1 || weight!==p.lastSit) {
    p.groundAt=now;
    p.ground=peds._gy(p.x,p.z);
    p.lastSit=weight;
  }
  const y=p.ground;
  p.mesh.position.set(p.x,y+(b.height ? weight*(b.height-p.hip) : 0),p.z);
  const toward=look ? Math.atan2(p.x-look.x,p.z-look.z) : h;
  const angle=Math.atan2(Math.sin(toward-h),Math.cos(toward-h));
  turn(p,h+(1-weight)*angle,dt);
  if (weight) p.cit.parts.head.rotation.y=weight*Math.max(-.72,Math.min(.72,angle));
  p.pauseAge=now-p.since;
  p.pauseWeight=look ? 0 : smooth(p.pauseAge/.62);
  p.outside=p.pauseWeight>0 ? b : null;
}

export function activity(p) {
  if (p.state!=='wait' || p.pauseWeight<=0) return null;
  const phase=(p.pauseAge+(p.pid>>>0)%23)%29;
  return phase<11 ? 'phone' : phase<24 ? 'wait' : 'look';
}

function stride(p,d,speed,dt,heading) {
  p.lastSit=null;
  turn(p,heading,dt);
  p.walkT+=d*1.6;
  p.cit.walk(p.walkT,Math.min(1.3,speed/1.4),speed>2.3 ? .85 : 0,speed);
}

// World space outside, including the step over the threshold.
export function walk(p,peds,to,speed,dt,threshold=null) {
  p.outside=null;
  const d=distance(p,to), step=Math.min(d,speed*dt);
  const dx=to.x-p.x, dz=to.z-p.z, k=step/(d||1);
  p.x+=dx*k; p.z+=dz*k;
  if (step) stride(p,step,speed,dt,Math.atan2(-dx,-dz));
  let y=peds._gy(p.x,p.z);
  if (threshold) {
    const {at,car}=threshold;
    const out=(p.x-at.x)*at.dx+(p.z-at.z)*at.dz;
    p.mesh.userData.transitDeck=out<.58;
    y+=smooth((.58-out)/.9)*(car.y+FLOOR-y);
  } else p.mesh.userData.transitDeck=false;
  p.mesh.position.set(p.x,y,p.z);
  return step>=d;
}

export function board(p,car,seat,alreadySeated=false) {
  p.state='ride';
  p.mesh.userData.transitDeck=true;
  p.seat=seat;
  p.place=p.outside=null;
  p.heading-=car.heading;
  const root=car.mesh.userData.body ?? car.mesh;
  root.add(p.mesh);
  if (alreadySeated) {
    p.sit=1;
    p.heading=p.mesh.rotation.y=0;
    p.mesh.position.set(places[seat][0],1.041-p.hip,places[seat][1]);
    p.cit.sitPose(1,0);
    p.path=[];
    return;
  }
  p.mesh.position.set(car.wid/2-.34,FLOOR,doorsOf(car).front-car.len/2);
  p.mesh.rotation.y=p.heading;
  p.path=[{x:0,z:p.mesh.position.z},{x:0,z:places[seat][1]},seatPoint(seat)];
}

function seatPoint(seat) {
  const [x,z]=places[seat];
  return {x,z};
}

// Local space on the moving chassis. Stay seated through intermediate stops.
// Passengers stand up and head for the exit as the driver pulls in.
export function ride(p,car,goingOut,dt) {
  p.x=car.x; p.z=car.z;
  const pos=p.mesh.position;
  if (goingOut && !p.ready) {
    p.ready=true;
    const mid=doorsOf(car).mid-car.len/2;
    p.path=[{x:0,z:pos.z},{x:0,z:mid},{x:car.wid/2-.34,z:mid}];
  }
  if (p.ready && p.sit>0 || !p.ready && !p.path.length) {
    p.sit=Math.max(0,Math.min(1,p.sit+(p.ready ? -1 : 1)*dt*2));
    pos.y=FLOOR+smooth(p.sit)*(1.041-p.hip-FLOOR);
    turn(p,0,dt);
    p.cit.sitPose(smooth(p.sit),0);
    return false;
  }
  const to=p.path[0];
  if (!to) return true;
  const d=distance(pos,to), speed=1.65, step=Math.min(d,speed*dt);
  const dx=to.x-pos.x, dz=to.z-pos.z;
  pos.x+=dx*step/(d||1); pos.z+=dz*step/(d||1);
  if (step) stride(p,step,speed,dt,Math.atan2(-dx,-dz));
  if (step>=d) p.path.shift();
  return false;
}

export function alight(p,peds,car,target) {
  const at=door(car,'mid');
  peds.scene.add(p.mesh);
  p.x=at.x-.34*at.dx; p.z=at.z-.34*at.dz;
  p.mesh.position.set(p.x,car.y+FLOOR,p.z);
  p.mesh.rotation.y=p.heading=car.heading-Math.PI/2;
  p.state='exit';
  p.to=target;
  p.threshold={at,car};
  p.direction=car.heading+(p.pid&1 ? Math.PI : 0);
  p.seat=null;
}

export function leave(p,peds,now) {
  p.state='leave';
  p.mesh.userData.transitDeck=false;
  p.since=now;
  p.place=p.outside=p.threshold=null;
  p.to=onward(peds,p);
  if (!p.to) p.cit.standPose();
}
