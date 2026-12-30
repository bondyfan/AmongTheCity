import { ease } from '../brook.js';
import { course, distance } from './sites.js';
import { trace } from './ripples.js';

const mix=(a,b,k)=>a+(b-a)*k;
const heading=(a,b)=>Math.atan2(a.z-b.z,b.x-a.x);
const turn=(a,b,k)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*k;
const incline=(p,yaw)=>p.sx*Math.cos(yaw)-p.sz*Math.sin(yaw);
const roll=(p,yaw)=>-p.sx*Math.sin(yaw)-p.sz*Math.cos(yaw);

// Share one phase even if a quality change adds the second bird halfway
// through a turn. A wader ahead can turn the pair back along the safe path.
export function advance(site,t,dt,activity,player,birds) {
  site.angle??=site.seed*6.28;
  site.direction??=1;
  site.spacing=2.16+.15*Math.sin(.51*t);
  let pace=activity*(.72+.23*Math.sin(.86*t+site.seed*9)+.05*Math.cos(4.3*t));
  if(player && distance(player,site)<site.a+2.2) {
    const gap=offset=>{
      const a=site.angle+offset;
      const d=distance(player,course(site,a));
      return birds<2?d:Math.min(d,distance(player,course(site,a-site.spacing)));
    };
    const ahead=gap(site.direction*.32/site.a),behind=gap(-site.direction*.32/site.a);
    if(ahead<1.12 && behind>ahead+.12) site.direction*=-1;
    const near=gap(0),escape=gap(site.direction*.12/site.a);
    if(near<1.85) pace=escape>near?Math.max(pace,2.1*ease((1.85-near)/.95)):pace*ease((near-.67)/.52);
  }
  site.pace=pace;
  site.angle+=site.direction*dt*.51*pace/site.a;
}

export function paddle(actor,marsh,site,t,dt,player,hen,eye) {
  const {mesh}=actor;
  const clock=t+29*site.seed+(hen?4.7:0);
  const theta=site.angle-(hen?site.spacing:0);
  const point=course(site,theta),{x,z,dx,dz}=point;
  const q=marsh.at(x,z);
  if(!q || q.depth<.067) {mesh.visible=actor.contact.visible=false;return;}
  const near=player?distance(player,point):Infinity;
  mesh.visible=near>.48;
  if(!mesh.visible) {actor.contact.visible=false;return;}
  const target=Math.atan2(-dz*site.direction,dx*site.direction);
  const yaw=actor.site===site?turn(actor.yaw,target,1-Math.exp(-dt*9)):target;
  actor.site=site;
  actor.yaw=yaw;
  const beat=Math.sin(clock*4.3);
  mesh.position.set(x,q.water+.003*beat,z);
  mesh.rotation.set(roll(q,yaw)+.025*Math.cos(4.3*clock),yaw,incline(q,yaw)+.017*beat,'YZX');
  mesh.scale.setScalar(hen?.92:.99);
  actor.pose(clock,-.19*site.direction);
  if(distance(point,eye)<14) trace(actor.contact,marsh,mesh.position,clock,yaw,Math.min(1,site.pace));
}

function rest(actor,site,step) {
  actor.site=site;
  actor.step=step;
  actor.age=0;
  actor.wait=(step===2?2.55:step===0?2.1:1.04)+site.seed*1.83;
  actor.air=0;
}

// Two hops out, a dive, then a kick up onto the same checked bank.
// The waiting clock responds to light and rain. Flight time always
// advances in physical seconds, including during a change of weather.
export function hop(actor,marsh,site,t,dt,activity,player) {
  const {mesh}=actor;
  if(actor.site!==site) {
    rest(actor,site,0);
    actor.age=actor.wait*site.seed;
    actor.splash=10;
    actor.yaw=heading(site.path[0],site.path[1]);
  }
  const alarm=site.alertUntil>t || player && distance(player,site)<1.9;
  if(alarm && actor.step===3 && !actor.air) rest(actor,site,1);
  const {step}=actor,n=step===3?1:step,next=step===3?0:step===2?1:n+1;
  const a=site.path[n],b=site.path[next];
  actor.splash+=dt;
  actor.age+=dt*activity;
  if(step===2 && alarm && !actor.air) actor.age=Math.min(actor.age,.42);
  if(step<2 && alarm) actor.wait=Math.min(actor.wait,.21);
  const duration=(n===2||next===2?.342:.286)+.032*site.seed;
  if(actor.air || actor.age>=actor.wait) actor.air+=dt;
  const k=Math.min(1,actor.air/duration);
  const target=heading(a,b);
  actor.yaw=turn(actor.yaw,target,k?1:1-Math.exp(-dt*7));
  const yaw=actor.yaw;
  const crouch=ease((actor.age-actor.wait+.2)*5)*(1-ease(k*8));
  const pulse=Math.sin(6*t+site.seed*13);
  const pitch=mix(incline(a,yaw),incline(b,yaw),k)+.29*Math.sin(2*Math.PI*k);
  const height=mix(a.y,b.y,k)+4.905*duration*duration*k*(1-k);
  mesh.scale.set(1,1-.16*crouch+.015*pulse,1).multiplyScalar(.92+.18*site.seed);
  mesh.position.set(mix(a.x,b.x,k),height,mix(a.z,b.z,k));
  mesh.rotation.set(mix(roll(a,yaw),roll(b,yaw),k),yaw,pitch,'YZX');
  const kick=ease(k*5)*ease((1-k)*2.1);
  const reach=ease(k*2.7)*ease((1-k)*5);
  actor.pose(t+site.seed*23,kick,reach);
  if(k===1) {
    rest(actor,site,(step+1)%4);
    if(next===2) actor.splash=0;
  }
  // On contact submerge briefly, then surface with just the eyes clear.
  const diving=actor.step===2 && !actor.air;
  mesh.visible=!(diving && (alarm || (actor.splash>.055 && actor.splash<.51)));
  if(diving) mesh.position.y-=.02*ease(actor.splash*16)*(1-ease((actor.splash-.49)*4));
  trace(actor.contact,marsh,site.path[2],actor.splash);
}
