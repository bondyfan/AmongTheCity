import { CHUNK } from '../config.js';
import { chunkKey } from '../geo.js';
import { pond } from './wetland-sites.js';
import { JumpingFish } from './fish.js';
import { MarshLife } from './marsh-life/index.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const between = (lo,hi) => lo+(hi-lo)*Math.random();
const pick = points => points[Math.floor(Math.random()*points.length)];
const duration=.6, lead=.05, span=duration*1.95;

function openWater(play,w,x,z) {
  const {waters,boats}=play,{world}=waters;
  return world.terrain.ready(x,z) && (!world.built || world.built.has(chunkKey(x,z))) &&
    waters.clear(x,z,w,.45) && !waters.deck(x,z,waters.level(w,x,z)+6) &&
    !boats.some(b=>Math.hypot(b.x-x,b.z-z)<5);
}

// Keep the launch, the entire arc and the splash over the same still
// water. A concave bank or an island can interrupt even a short jump.
function arc(play,w,point,dx,dz,scale) {
  const x=point.x-dx*span,z=point.z-dz*span;
  for (let i=-1;i<=5;i++) {
    const r=span*i/4;
    if (!openWater(play,w,x+dx*r,z+dz*r)) return;
  }
  const y=play.waters.level(w,x,z);
  return {x,z,dx,dz,y,vy:4.905*duration,w,point,scale,t:-lead};
}

// Use the boating survey, including island banks and the current, even with
// the reed renderer disabled. Do not query long coastlines on dry ground.
export function pondSites(waters,pos,y) {
  const {world} = waters, {terrain,city} = world;
  if (waters.sea || !terrain.ready(pos.x,pos.z)) return;
  const reach=24;
  let near=false;
  for (let i=Math.floor((pos.x-reach)/CHUNK); i<=Math.floor((pos.x+reach)/CHUNK); i++)
    for (let j=Math.floor((pos.z-reach)/CHUNK); j<=Math.floor((pos.z+reach)/CHUNK); j++)
      if (city.chunkIndex.get(i+','+j)?.water?.some(pond)) near=true;
  if (!near) return;
  const bank=waters.bank(pos.x,pos.z,reach);
  if (!bank) return;
  const {x,z,nx,nz,w}=bank;
  if (!pond(w)) return;
  const current=waters.flow(w,x+nx*1.6,z+nz*1.6);
  if (current.fx || current.fz) return;
  const level=waters.level(w,x,z);
  if (Math.abs(level-y)>5 || waters.deck(x,z,level+6)) return;
  const edge=[], open=[];
  // Sample the tangent in both directions. Project the caller back to
  // the actual reed margin on bends. Keep the centre of a rise in water.
  for (const along of [0,-5,5,-11,11,-17,17]) {
    const at = d => ({x:x+nx*d-nz*along,z:z+nz*d+nx*along});
    const wet = p => waters.at(p.x,p.z)===w;
    let a=-6,b=6;
    if (wet(at(a)) || !wet(at(b))) continue;
    for (let i=0;i<5;i++) {
      const m=(a+b)*.5;
      if (wet(at(m))) b=m; else a=m;
    }
    const rim=at(b+.35);
    if (!wet(rim) || waters.deck(rim.x,rim.z,level+6)) continue;
    edge.push(rim);
    for (const d of [4,8,13]) {
      const p=at(b+d);
      if (distance(p,pos)>23 || !terrain.ready(p.x,p.z) || !waters.clear(p.x,p.z,w,2) ||
          waters.deck(p.x,p.z,level+6)) continue;
      if (world.built && !world.built.has(chunkKey(p.x,p.z))) continue;
      open.push(p);
    }
  }
  if (edge.length) return {w,edge,open,nx,nz};
}

// One local event drives the water normal, ballistic spray and stereo cue.
// The simulation also runs with the volume turned all the way down.
export class PondLife {
  marsh = new MarshLife();

  // A detached camera may be nowhere near the avatar. Compose across
  // its view on actual loaded water. Do not move the player or the bank.
  jumpOnce(play,camera,climate) {
    if (!camera || this.shot || play.waters.sea || climate.bare ||
        climate.snow>.1 || climate.flakes>.1 || climate.rain>.64) return false;
    const eye=camera.position;
    const forward=camera.getWorldDirection(eye.clone());
    const len=Math.hypot(forward.x,forward.z);
    if (len<.2) return false;
    const dx=-forward.z/len,dz=forward.x/len;
    for (const range of [4.8,5.6,6.6,7.8,9.5]) for (const u of [-.4,-.23,-.55,0,.26,.43]) {
      const side=u*range/camera.projectionMatrix.elements[0]+span*.5;
      const x=eye.x+dz*range+dx*side,z=eye.z-dx*range+dz*side;
      const w=play.waters.at(x,z);
      if (!w || !pond(w)) continue;
      const flow=play.waters.flow(w,x,z);
      if (flow.fx || flow.fz) continue;
      const jump=arc(play,w,{x,z},dx,dz,1.12);
      if (!jump) continue;
      const ndc=eye.clone();
      const visible=(t,h)=>Math.abs(ndc.set(jump.x+dx*t,jump.y+h,jump.z+dz*t).project(camera).y)<.82 &&
        Math.abs(ndc.x)<.8 && Math.abs(ndc.z)<1;
      if (!visible(0,0) || !visible(span,0) || !visible(span*.5,.6)) continue;
      // The single requested breach takes priority over an ambient rise
      // by the player, which can be a different stretch of shore.
      this.shot={eye,remaining:2.4};
      this.launch(play,jump);
      return true;
    }
    return false;
  }

  launch(play,jump) {
    this.fish??=new JumpingFish(play.fx.scene);
    this.fish.mesh.visible=false;
    this.jump=jump;
    this.wait=0; // Reserve a voice until the impact.
  }

  advance(play,dt) {
    const j=this.jump, {fx}=play;
    const prev=j.t;
    j.t+=dt;
    const {w,x,y,z,point}=j;
    if (play.waters.at(point.x,point.z)!==w || (!this.shot && distance(play.p.pos,point)>25) ||
        (this.shot && distance(this.shot.eye,point)>16) || j.t>duration+.12) {
      this.jump=null;
      this.fish.mesh.visible=false;
      return;
    }
    this.fish.show(j,j.t);
    if (prev<0 && j.t>=0) fx.burst(x,y,z,.075,true,false);
    if (prev<duration && j.t>=duration) {
      this.wait=between(25,55);
      this.rise={point,strong:true,listener:this.shot?.eye};
      fx.burst(point.x,play.waters.level(w,point.x,point.z),point.z,.28,true,false);
    }
  }

  step(play,dt,climate) {
    const {p,waters,fx}=play, pos=p.pos;
    this.rise=null;
    if (this.shot && (this.shot.remaining-=dt)<=0) this.shot=null;
    if (this.jump && this.shot) return this.advance(play,dt);
    if (climate.bare || climate.snow>.1 || climate.flakes>.1 || play.active || p.inCar) {
      if (this.jump) {
        this.fish.mesh.visible=false;
        this.jump=null;
      }
      this.origin=this.sites=null;
      return;
    }
    if (this.jump) return this.advance(play,dt);
    if (!this.origin || (this.scan-=dt)<=0 || distance(pos,this.origin)>6 || Math.abs(p.y-this.origin.y)>3) {
      const previous=this.sites;
      this.scan=4;
      this.origin={x:pos.x,y:p.y,z:pos.z};
      this.sites=pondSites(waters,pos,p.y);
      if (!previous || previous.w!==this.sites?.w) this.wait=between(5,14);
    }
    const sites=this.sites;
    if (!sites?.open.length || climate.rain>.64 || fx.age<2.4 || (this.wait-=dt)>0) return;
    const point=pick(sites.open.filter(q=>{
      const d=distance(pos,q);
      return d>=3 && d<21 && !play.boats.some(b=>distance(b,q)<5);
    }));
    this.wait=between(3,6);
    if (!point || waters.at(point.x,point.z)!==sites.w) return;
    const {x,z}=point;
    const strong=Math.random()<.54;
    // Most feeding rises only show a dimple. A full breach is rarer.
    if (strong && Math.random()<.45) {
      const a=between(0,Math.PI*2);
      const jump=arc(play,sites.w,point,Math.cos(a),Math.sin(a),between(.71,1));
      if (jump) return this.launch(play,jump);
    }
    this.rise={point,strong};
    this.wait=between(17,44);
    fx.burst(x,waters.level(sites.w,x,z),z,strong ? .28 : .15,true,false);
  }
}
