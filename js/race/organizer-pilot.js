import { CAR } from '../config.js';
import { sameLevel } from '../levelsep.js';

const clamp=(x,lo,hi)=>Math.min(hi,Math.max(lo,x));
const unit=x=>clamp(x,0,1);
const smooth=t=>t*t*(3-2*t);

// Independent permutations mix fast reflexes, confidence in traffic,
// cornering and straight-line pace. None depends on the other driver's
// progress, balance, previous results, or the time on the clock.
const styles=Array.from({length:20},(_,i)=>{
  const mix=k=>((k*i+7)%20)/19;
  return {
    pace:27+i*.54, throttle:.66+.19*mix(7), delay:.14+.41*mix(13),
    corner:5.2+1.9*mix(3), brake:7.6+2.6*mix(11), attack:mix(17),
    line:.64+.33*mix(9), look:.42+.11*mix(19),
  };
});
let previous=-1;
export function drawDriver(random=Math.random) {
  const index=Math.floor(random()*(styles.length-(previous>=0 ? 1 : 0)));
  previous=previous>=0 && index>=previous ? index+1 : index;
  return styles[previous];
}

function line(p,s,style) {
  // Hold the parallel lane past the station island, then merge at its tip.
  if (s<83) return -5.55*(1-smooth(unit((s-38)/45)));
  return p.lane*style.line+clamp(p.bend*16,-.52,.52);
}

// Braking envelope in m/s calculated backwards from each corner. Reduce
// throttle before the desired entry speed, keeping some grip for steering.
function cornerSpeeds(road,style) {
  const speeds=new Float32Array(road.end+1);
  let next=12;
  for (let i=road.end;i>=0;i--) {
    const p=road.at(i);
    const limit=Math.sqrt(style.corner/Math.max(.0001,Math.abs(p.bend)));
    next=speeds[i]=Math.min(i<125 ? 22 : i>road.end-62 ? 12 : style.pace,
      Math.max(4.5,limit),Math.sqrt(next*next+2*style.brake));
  }
  return speeds;
}

// Locate traffic in road coordinates. Account for the length of a turning
// bus, movement across the junction and cars approaching in the other lane.
function obstacles(road,car,cars,s) {
  const out=[];
  for (const o of cars) {
    if (o===car || !Number.isFinite(o.heading) || !(o.wid>0 && o.len>0)) continue;
    const x=o.x-car.x, z=o.z-car.z;
    if (x*x+z*z>130**2 || !sameLevel(car.y,o.y,Math.hypot(x,z))) continue;
    const q=road.project(o,s-25,s+140);
    const gap=q.s-s;
    if (gap< -15 || Math.abs(q.side)>16) continue;
    const dx=-Math.sin(o.heading), dz=-Math.cos(o.heading);
    const along=q.p.dx*dx+q.p.dz*dz, across=q.p.dx*dz-q.p.dz*dx;
    const w=o.wid*.5, axle=o.len*.5-w;
    const speed=o.speed ?? 0;
    out.push({gap,side:q.side,along:along*speed,across:across*speed,
      width:car.wid*.5+w+axle*Math.abs(across),
      length:car.len*.5+w+axle*Math.abs(along)});
  }
  return out;
}

function chooseLane(near,nominal,room,v,side,prior,attack,desired) {
  const margin=.1+unit(v/16)*(.37-.21*attack);
  let best=-Infinity, goal=nominal, cap=Infinity;
  for (const target of [nominal,-room,room,0,room*.56,-room*.56,-.44,.44]) {
    let speed=Math.max(9,desired+4);
    for (const o of near) {
      const gap=o.gap-o.length;
      const closing=v-o.along;
      if (o.gap< -o.length-1 || (closing<-.5 && gap>2)) continue;
      const eta=clamp(gap/Math.max(5,closing),0,2.4);
      const at=o.side+Math.min(eta,Math.abs(o.across)>4 ? 1.65 : .55)*o.across;
      // Do not change sides through a car alongside us.
      if (gap<1 && (o.side-side)*(o.side-target)<0) { speed=0; break; }
      if (Math.abs(at-target)>o.width+margin) {
        // A lane change cannot get the car out of trouble instantly.
        if (gap<=0 || Math.abs(o.side-side)>o.width+.06) continue;
        const time=Math.sqrt(Math.abs(target-side)*.39);
        if (eta>time) continue;
        speed=Math.min(speed,Math.max(2,o.along+gap/Math.max(.5,time)));
        continue;
      }
      if (o.gap<0 && Math.abs(o.side-side)<o.width) continue;
      const available=gap-2.2-(.38-.16*attack)*v;
      const lead=Math.max(0,o.along);
      const safe=available>0 ? Math.sqrt(lead*lead+18*available) : Math.max(0,lead+available);
      speed=Math.min(speed,safe);
    }
    const score=speed-(.82-.41*attack)*Math.abs(target-nominal)-.38*Math.abs(target-prior);
    if (score>best) { best=score; goal=target; cap=speed; }
  }
  return {goal,cap};
}

// Choose a way out before winding the steering in reverse. At a standstill
// prefer the longest clear strip beside the queue. A car already alongside
// prevents cutting through it, even if its far side looks completely free.
function escapeLine(near,side,room,failed) {
  const edge=room+.7;
  let best=-Infinity, goal=0;
  for (const target of [0,edge,-edge,room*.5,-room*.5]) {
    let clear=14;
    for (const o of near) {
      // The tail of a vehicle we have nearly cleared matters for reversing,
      // but does not occupy the opening ahead when pulling back into lane.
      if (o.gap< -o.length*.55) continue;
      const gap=o.gap-o.length;
      if (gap<1 && (o.side-side)*(o.side-target)<0) { clear=-6; break; }
      if (Math.abs(o.side-target)<o.width+.15) clear=Math.min(clear,gap+Math.min(0,o.along));
    }
    const score=clear-.45*Math.abs(target-side)-(Math.abs(target-side)<1.5 ? 4 : 0)
      -(Math.abs(target-failed)<2 ? 10 : 0);
    if (score>best) { best=score; goal=target; }
  }
  return goal;
}

// Pure pursuit from the rear axle, expressed as the player's analogue
// steering input. Feedback from the actual yaw damps a slide after contact.
function steering(car,point,offset,v) {
  const dx=-Math.sin(car.heading), dz=-Math.cos(car.heading);
  const base=car.len*.6;
  const x=point.x-point.dz*offset-car.x+base*.55*dx;
  const z=point.z+point.dx*offset-car.z+base*.55*dz;
  const side=dx*z-dz*x;
  if (dx*x+dz*z<.3) return Math.sign(side) || 1;
  const k=2*side/Math.max(1,x*x+z*z);
  const wheel=Math.atan(base*k)+.042*(v*k+(car.yaw ?? 0));
  return clamp(wheel*(1+CAR.steerSpeedK*3.6*v)/CAR.steerMax,-1,1);
}

export function racePilot(road,style) {
  const speeds=cornerSpeeds(road,style);
  let s=0, time=0, nextScan=0, goal=-5.55, cap=Infinity;
  let stalled=0, reverse=0, escape=0, direction=1, behind=false, lastTry=-Infinity, exit=0;
  return (car,cars,dt)=>{
    time+=dt;
    if (time<style.delay) return {gas:0,steer:0,brake:true};
    const foot=road.project(car,s-12,s+14);
    s=clamp(foot.s,0,road.end);
    const v=Math.max(0,car.speed);
    const aim=s+3.1+style.look*v;
    const p=road.at(aim);
    const normal=line(p,aim,style);
    const facing=-Math.sin(car.heading)*foot.p.dx-Math.cos(car.heading)*foot.p.dz;
    const speed=speeds[Math.min(road.end,Math.floor(s+.22*v+1))];
    if (time>=nextScan) {
      const near=obstacles(road,car,cars,s);
      const room=Math.max(p.room,s<82 ? Math.abs(normal) : 0);
      const lane=chooseLane(near,normal,room,v,foot.side,goal,style.attack,speed);
      goal=lane.goal;
      cap=lane.cap;
      behind=near.some(o=>o.gap<0 && o.gap> -o.length-1.8 && Math.abs(o.side-foot.side)<o.width);
      nextScan=time+.095-.044*style.attack;
    }
    // Back out under power, then take the other side. Always go through
    // neutral first to release serviceBrake's held-stop latch.
    stalled=v<1 && !reverse ? stalled+dt : 0;
    if (stalled>2.6-style.attack) {
      stalled=0;
      const failed=Math.abs(s-lastTry)<16 ? exit : Infinity;
      exit=escapeLine(obstacles(road,car,cars,s),foot.side,p.room,failed);
      direction=Math.sign(exit-foot.side);
      lastTry=s;
      reverse=behind ? 0 : 1.26;
      escape=2.8;
      return {gas:0,steer:0};
    }
    if (reverse>0) {
      reverse=behind ? 0 : Math.max(0,reverse-dt);
      // If contact left the wheels rolling forwards, holding the negative
      // pedal would keep braking even after zero. Stop and release it first.
      if (car.speed>0 || car._brakeHold) return {gas:0,steer:0,brake:true};
      return {gas:reverse && car.speed> -4 ? -.72 : 0,steer:-direction*.72};
    }
    if (escape>0) {
      escape-=dt;
      goal=clamp(exit,-p.room-.7,p.room+.7);
      cap=4;
    }
    const steer=steering(car,p,goal,v);
    const off=s>85 && Math.abs(foot.side)>foot.p.room+1.6;
    const target=Math.min(cap,speed,facing<.65 || off ? 6 : Infinity);
    const error=target-car.speed;
    const gas=error<-.25 ? -unit(-error*.35) : Math.min(style.throttle,Math.max(.012,error*.66));
    return {steer,gas,brake:target<.1 && v<.4};
  };
}
