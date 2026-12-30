import { Vector3 } from 'three';
import { soilHeight } from './implements.js';

const tau=Math.PI*2;
const v=(x,y,z)=>new Vector3(x,y,z);
const smooth=u=>{u=Math.max(0,Math.min(1,u));return u*u*(3-2*u);};
const mix=(a,b,t)=>a+(b-a)*t;
const along=v(), grip=v(), forward=v(), across=v(), blade=v();

// Each pair of keys describes a planted foot. At the ends she turns
// in short steps to inspect the plants, then heads the other way.
const route=[];
for (const s of [1,-1]) {
  const start=-s*.56, yaw=-s*Math.PI/2;
  for (const k of [0,0,.44,.84,1]) route.push([start,k*yaw]);
  for (let i=1;i<=5;i++) route.push([start+s*.224*i,yaw]);
  for (const k of [1,.62,.23,0,0,0,0]) route.push([-start,k*yaw]);
}
function step(key,side,advance,lift) {
  const [x,yaw]=route[(key+route.length)%route.length];
  const c=Math.cos(yaw), s=Math.sin(yaw);
  return {x:x+side*c-advance*s,z:.61-side*s-advance*c,yaw,lift};
}
function plant(i,t,side,stick=false) {
  const swing=(i&1)===(side<0 || stick ? 1 : 0);
  const key=swing?i-1:i;
  const a=step(key,side,stick ? .18:0,0);
  if (!swing) return a;
  const b=step(key+2,side,stick ? .18:0,0);
  const k=smooth((t-(stick ? .04:.13))/(stick ? .71:.78));
  const active=a.x!==b.x || a.yaw!==b.yaw;
  return {x:mix(a.x,b.x,k),z:mix(a.z,b.z,k),yaw:mix(a.yaw,b.yaw,k),
    lift:active ? (stick ? .053:.045)*Math.sin(Math.PI*k) : 0};
}

export function stroll(actor,time) {
  const {rig,figure,tool,height,length}=actor;
  const phase=time/.67%route.length, i=Math.floor(phase), t=phase-i;
  const l=plant(i,t,-.117), r=plant(i,t,.117), cane=plant(i,t,.32,true);
  const yaw=(l.yaw+r.yaw)*.5, c=Math.cos(yaw), s=Math.sin(yaw);
  const x=(l.x+r.x)*.5,z=(l.z+r.z)*.5,y=height(x,z);
  figure.position.set(x,y,z);
  figure.rotation.y=yaw;
  const u=p=>(p.x-x)*c-(p.z-z)*s, w=p=>(p.z-z)*c+(p.x-x)*s;
  const h=p=>height(p.x,p.z)+p.lift-y;
  const foot=(p,side)=>rig.foot(side,u(p),h(p),w(p),p.yaw-yaw);
  const sway=.018*Math.sin(phase*Math.PI), look=Math.sin(time*1.48);
  rig.torso(sway+.009,-.038+.006*Math.cos(t*tau),.014,.29+.022*look,
    -.045,.16+.15*Math.cos(yaw),look*.23);
  foot(l,-1);
  foot(r,1);
  tool.position.set(u(cane),h(cane),w(cane));
  tool.rotation.set(-.02-(w(cane)+.18)*.71,0,(u(cane)-.238)*1.12);
  grip.set(0,length,0).applyQuaternion(tool.quaternion).add(tool.position);
  rig.right.hold(grip,forward.set(-.84,-.16,-.54),across.set(-.54,0,.84));
  rig.left.swing(.13*Math.sin(phase*Math.PI));
}

// A short lift, a cut under the surface and a longer pull. The fourth
// stroke ends in a rest with the blade down. Hits move along the open row.
export function cultivate(actor,time) {
  const {rig,figure,tool,kind,height,earth}=actor;
  const rake=kind===2, cycle=rake?2.36:1.9;
  const loop=time%(4*cycle+3), phase=Math.min(4,loop/cycle);
  const t=phase%1, lane=phase*tau/4;
  const rest=smooth((loop-4*cycle)/.83)*smooth((4*cycle+3-loop)/.94);
  const lift=Math.sin(Math.PI*smooth(t/.46)), pull=smooth((t-.44)/.5);
  const reach=smooth(t/.38)-pull;
  const offset=(rake ? .095:.133)*Math.sin(lane);
  const z=.475, y=height(0,z);
  figure.position.set(0,y,z);
  const depth=(rake ? .66:.59)+(rake ? .325:.31)*reach;
  const cut=(rake ? .015:.048)*smooth((t-.36)/.12)*(1-smooth((t-.74)/.26));
  const rise=(rake ? .075:.112)*lift;
  const ground=height(offset,z-depth)-y;
  const angle=(rake ? .34:.326)+.185*reach+.012*lift+.07*rest-.56*ground;
  const bend=(rake ? .46:.52)+.211*reach-.11*lift-.26*rest;
  rig.torso(.04*Math.sin(lane),-.058-.024*reach+.028*rest,.069-.033*reach,bend,
    -.225-offset*.55,.57+.14*reach-.48*rest,-offset*.82+.32*rest*Math.sin(loop*2.7));
  for (const s of [-1,1]) {
    const x=s*.175, dz=s*.115;
    rig.foot(s,x,height(x,z+dz)-y,dz,-s*.075);
  }
  tool.rotation.set(angle,0,.005+offset*.935);
  blade.set(0,0,rake ? .033:.118).applyQuaternion(tool.quaternion);
  const surface=ground+soilHeight;
  tool.position.set(offset,surface+rise-cut,-depth).sub(blade);
  const ridge=smooth((t-.45)/.15)*(1-smooth((t-.82)/.17));
  earth.visible=ridge>.01;
  earth.position.set(offset,surface,-depth+.019);
  earth.scale.y=ridge;
  along.set(0,1,0).applyQuaternion(tool.quaternion);
  forward.set(0,0,-1).applyQuaternion(tool.quaternion);
  const hold=(hand,d)=>hand.hold(grip.copy(tool.position).addScaledVector(along,d),forward,along);
  hold(rig.left,(rake ? .88:.847)+.061*reach+.041*rest-.035*lift-.58*ground);
  hold(rig.right,(rake?1.09:1.051)-.045*lift-.58*ground);
}
