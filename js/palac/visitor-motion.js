import { BASE,H,worldAt } from './plan.js';
import { circuits } from './visitor-routes.js';
import { hash32 } from '../seeded.js';
import { approachTime, approachFraction, pacedTime } from '../pedestrian-locomotion.js';

const wrap=(d,length)=>d-Math.floor(d/length)*length;

export function shoppers() {
  const slots=new Map();
  for(const route of circuits)for(let i=0;i<route.count;i++){
    const id=route.key+'-'+i, seed=hash32(id);
    const phase=route.duration*(i+.1+seed/4294967296*.72)/route.count;
    slots.set(id,{id,route,seed,phase,level:route.level,floor:BASE+route.level*H+.018,
      stride:seed%7,offsetU:0,offsetV:0});
  }
  return slots;
}

// The unwrapped distance is shared even if clients stream different shops
// or arrive at different times. Dwell intervals cost time but no footsteps.
function scheduled(s,now) {
  const {length,duration,speed,legs}=s.route;
  const t=now+s.phase+.68*Math.sin(now*.17+s.phase);
  const lap=Math.floor(t/duration), time=t-lap*duration;
  let i=legs.length-1;
  while(i>0 && time<legs[i].arrive)i--;
  const leg=legs[i], next=legs[(i+1)%legs.length];
  const elapsed=pacedTime(time-leg.depart,(leg.end-leg.start)/speed,
    leg.depart>leg.arrive,next.depart>next.arrive);
  return lap*length+leg.start+elapsed*speed;
}

export function alongRoute(route,arc,out={}) {
  const d=wrap(arc,route.length),legs=route.legs;
  let i=0;
  while(i+1<legs.length && d>=legs[i].end)i++;
  const leg=legs[i];
  out.u=leg.u+(d-leg.start)*leg.du;
  out.v=leg.v+(d-leg.start)*leg.dv;
  out.leg=leg;
  out.distance=d;
  return out;
}

// Choose the direction that increases the distance from the noise. Stop
// at a blind end rather than running to a shelf and immediately back out.
export function escape(s,now,u,v) {
  if(s.alarm && now<s.alarm.leave+3)return;
  const arc=s.arc??scheduled(s,now);
  const p=alongRoute(s.route,arc);
  const start=Math.hypot(p.u-u,p.v-v);
  let best=start,delta=0;
  for(const sign of [1,-1]){
    let max=start;
    for(let i=1;i<=12+s.seed%7;i++){
      alongRoute(s.route,arc+sign*i,p);
      const distance=Math.hypot(p.u-u,p.v-v);
      if(distance<max-.65)break;
      max=Math.max(max,distance);
      if(distance>best){best=distance;delta=i*sign;}
    }
  }
  const leave=now+.10+(s.seed%31)*.014;
  const run=3.1+(s.seed%11)*.1;
  const ramp=.22, stop=leave+approachTime(Math.abs(delta)/run,0,ramp);
  const resume=stop+2+s.seed%4;
  // Meet the original schedule on foot. No teleport when panic subsides.
  const end=resume+Math.max(14,Math.abs(scheduled(s,resume)-arc-delta)/1.8);
  s.alarm={arc,leave,stop,resume,end,delta,ramp,join:scheduled(s,end)};
}

export function locate(s,now) {
  const a=s.alarm;
  if(!a || now>=a.end){
    s.alarm=null;
    s.arc=scheduled(s,now);
  }else if(now<a.stop){
    s.arc=a.arc+a.delta*approachFraction(now-a.leave,a.stop-a.leave,a.ramp);
  }else{
    const duration=a.end-a.resume;
    s.arc=a.arc+a.delta+(a.join-a.arc-a.delta)*pacedTime(now-a.resume,duration,true,false)/duration;
  }
  alongRoute(s.route,s.arc,s);
}

// Deflect around the player and other walkers. Deviation is local and small,
// and is tested against the live shelves, rails, glazing and slab openings.
function shift(s,otherU,otherV,space,share,other) {
  const x=s.u-otherU,z=s.v-otherV;
  if(Math.abs(x)>1.65||Math.abs(z)>1.65)return;
  const ahead=-(s.du*x+s.dv*z),side=s.dv*x-s.du*z;
  const clearance=space-Math.abs(side);
  if(clearance<=0||ahead<-.75||ahead>1.6)return;
  // Two people stopping at exactly the same ticket counter need opposite
  // shoulders. Head-on walkers already have opposite local right vectors.
  const aligned=other && s.du*other.du+s.dv*other.dv>0;
  const left=Math.abs(side)<.01 ? aligned && s.id<other.id : side<0;
  const push=(left?-1:1)*share*clearance*Math.min(1,(1.6-ahead)/1.1,(ahead+.75)/.6);
  s.avoidU+=s.dv*push;
  s.avoidV-=s.du*push;
}

export function sidestep(s,visible,u,v,n,dt,solid) {
  s.avoidU=s.avoidV=0;
  if(Math.abs(n-s.level)<.38)shift(s,u,v,.84,1);
  for(const t of visible)if(t!==s && t.level===s.level)shift(s,t.u,t.v,.72,.56,t);
  if(!(s.avoidU||s.avoidV||s.offsetU||s.offsetV))return;
  const k=Math.min(1,dt*9), limit=Math.max(1,Math.hypot(s.avoidU,s.avoidV)/.8);
  let x=s.offsetU+(s.avoidU/limit-s.offsetU)*k,z=s.offsetV+(s.avoidV/limit-s.offsetV)*k;
  if(Math.abs(x)+Math.abs(z)<.005)x=z=0;
  if(solid && (x||z)){
    const pos=worldAt(s.u+x,s.v+z);
    if(solid.push(pos,.38,s.floor+.15,s.floor+1.75)||
       Math.abs(solid.floor(pos.x,pos.z,s.floor+.5)-s.floor)>.04)x=z=0;
  }
  s.offsetU=x;
  s.offsetV=z;
}
