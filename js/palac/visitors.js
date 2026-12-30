import { makeCitizen } from '../citizen.js';
import { PLAYER_SCALE } from '../config.js';
import { archetypeAt } from '../people.js';
import { actorSource,venueActor } from '../npc-impact.js';
import { worldT } from '../worldclock.js';
import { BASE,C,S,H,inside,local,worldAt } from './plan.js';
import { shoppers,locate,escape,sidestep,alongRoute } from './visitor-motion.js';
import { turnWalker } from '../pedestrian-locomotion.js';

const category='palac-npc';
const bags=[0xb54235,0x29659b,0xeee7d9,0xc3a275,0x3c393d];
const heading=(du,dv)=>Math.atan2(S*dv-C*du,S*du+C*dv);

export class Visitors {
  people=new Map();
  slots=shoppers();
  visible=[];

  constructor(world={},solid,clock=worldT) {
    this.world=world;
    this.solid=solid;
    this.clock=clock;
    this.source=actorSource(world);
    this.unsubscribe=world?.repairs?.watch(category,(id,data,pos)=>this.receive(id,data,pos));
  }

  panic({x,y,z}) {
    const {u,v}=local(x,z),now=this.clock();
    if(!(u>-48&&u<217&&v>-39&&v<235&&y>BASE-.5&&y<BASE+H*3))return;
    for(const s of this.slots.values()){
      if(Math.abs(y-s.floor-1.25)>3 || s.hit?.hp===0)continue;
      locate(s,now);
      if((s.u-u)**2+(s.v-v)**2<38**2)escape(s,now,u,v);
    }
  }

  hit(s,p,blow) {
    const pos={x:p.x,z:p.z};
    const data={at:this.clock(),hp:p.hp,arc:s.drawn,vx:blow.vx??0,vz:blow.vz??0};
    this.receive(s.id,data,pos);
    this.world?.repairs?.set(category,s.id,pos,data);
  }

  witnesses(victim,radius) {
    const out=[],origin={x:victim.x,z:victim.z,y:victim.floor+1.35};
    for(const c of this.people.values()){
      const p=c.casualty;
      if(p===victim||p.dead||p.floor!==victim.floor)continue;
      const x=p.x-origin.x,z=p.z-origin.z,d=Math.hypot(x,z);
      if(d<.01||d>radius)continue;
      if(!this.world?.interiors?.traceImpact?.(origin,{x:x/d,y:0,z:z/d},d))out.push(p);
    }
    return out;
  }

  // Only damage travels over the wire. Retain the latest timestamp even
  // after turnover, so a replay cannot hurt the next customer in this slot.
  receive(id,data,pos) {
    const s=this.slots.get(id);
    if(!s)return;
    const p=this.people.get(id)?.casualty;
    if(data===null){
      if(!s.record)return;
      s.record=null;
      s.hit=null;
      s.generation=s.entryUntil=0;
      s.alarm=null;
      s.lastHit=null;
      if(p?.dead)this.remove(s);
      else if(p){p.hp=100;p.cit.actStop?.();}
      return;
    }
    const now=this.clock();
    if(!data || !pos || Object.keys(data).length!==5 ||
       ![pos.x,pos.z,data.at,data.hp,data.arc,data.vx,data.vz].every(Number.isFinite) ||
       data.hp<0 || data.hp>=100 || Math.abs(data.vx)>4 || Math.abs(data.vz)>4 ||
       data.arc<0 || data.arc>=s.route.length || data.at>now+5 || data.at<now-1800)return;
    const point=alongRoute(s.route,data.arc);
    const {u,v}=local(pos.x,pos.z);
    if(Math.hypot(u-point.u,v-point.v)>.85)return;
    const old=s.record;
    if(old && (data.at<old.at || (data.at<s.until && data.hp>=old.hp)))return;
    s.record=s.hit={at:data.at,hp:data.hp};
    s.until=data.at+(data.hp?75:32+s.seed%19);
    if(!data.hp)s.alarm=null;
    if(now>=s.until)return;
    s.lastHit=data.at;
    if(now-data.at>2){
      if(p && !data.hp)this.remove(s);
      else if(p)p.hp=data.hp;
      return;
    }
    if(data.hp){
      const du=C*data.vx-S*data.vz,dv=-S*data.vx-C*data.vz;
      locate(s,now);
      escape(s,now,u-du,v-dv);
    }
    // A joining client sees the absence, never another fall or crime.
    if(!p || p.dead || p.hp<=data.hp)return;
    if(!data.hp){
      // A shooter and a listener may have sidestepped differently.
      const place={x:pos.x,z:pos.z};
      if(this.solid && (this.solid.push(place,.38,s.floor+.15,s.floor+1.75)||
         Math.abs(this.solid.floor(place.x,place.z,s.floor+.5)-s.floor)>.04))Object.assign(place,worldAt(point.u,point.v));
      p.mesh.position.set(place.x,s.floor,place.z);
    }
    this.source.hurt(p,{dmg:p.hp-data.hp,remote:true,by:'bullet',vx:data.vx,vy:.6,vz:data.vz});
  }

  create(s,scene) {
    const seed=s.seed+(s.generation||0);
    const prop=seed%9<3?'bag':seed%9===4?'phone':null;
    const staff=s.route.key.startsWith('dispensary');
    const c=makeCitizen(staff
      ? {seed,archetype:'f30',avatar:s.route.key==='dispensary0'?'mf01':'f05',jacket:0xf9fafb,indoors:true}
      : {seed,archetype:archetypeAt(seed*.618034%1).key,prop,propTint:bags[seed%bags.length]});
    c.group.scale.setScalar(PLAYER_SCALE);
    scene.add(c.group);
    const p=venueActor(scene,c,s.floor,this.world);
    p.hp=s.hit?.hp??100;
    p.onHurt=blow=>this.hit(s,p,blow);
    p.venueWitnesses=radius=>this.witnesses(p,radius);
    this.people.set(s.id,c);
    return c;
  }

  step(dt,scene,u,v,n,quality,light) {
    const now=this.clock(),visible=this.visible;
    visible.length=0;
    for(const s of this.slots.values()){
      let citizen=this.people.get(s.id);
      if(s.hit && now>=s.until){
        if(!s.hit.hp){
          s.generation=1+Math.floor(s.hit.at*1000)%100000;
          s.entryUntil=s.until+7;
        }
        if(citizen?.casualty.dead){this.remove(s);citizen=null;}
        else if(citizen)citizen.casualty.hp=100;
        s.hit=null;
        s.lastHit=null;
      }else if(s.hit?.hp===0){
        if(citizen && (now-s.hit.at>14+s.seed%7 || Math.abs(n-s.level)>1.17 ||
           (s.u-u)**2+(s.v-v)**2>60**2))this.remove(s);
        continue;
      }
      const floorGap=Math.abs(n-s.level);
      if(n<-.6||n>2.65||floorGap>1.17)continue;
      const prev=s.arc;
      locate(s,now);
      const dist=(u-s.u)**2+(v-s.v)**2;
      // Give a replacement time to approach from outside the immediate view.
      if(!citizen && now<s.entryUntil && dist<81)continue;
      const range=floorGap>.62?(quality?30:18):(quality?55:32);
      if(dist>(range+(citizen?3:0))**2)continue;
      s.rank=dist+floorGap*430-(citizen?80:0);
      s.speed=prev!=null && dt>0?Math.min(4.5,Math.abs(s.arc-prev)/dt):s.route.speed;
      const sign=prev!=null && s.arc<prev?-1:1;
      if(s.speed<=.03 && s.leg.face)[s.du,s.dv]=s.leg.face;
      else if(s.speed>.03||!citizen){s.du=sign*s.leg.du;s.dv=sign*s.leg.dv;}
      visible.push(s);
    }
    visible.sort((a,b)=>a.rank-b.rank);
    visible.length=Math.min(visible.length,quality?42:23);
    let made=false;
    for(const s of visible){
      let c=this.people.get(s.id);
      if(!c){
        if(made)continue;
        c=this.create(s,scene);
        made=true;
        s.steering=null;
        s.heading=heading(s.du,s.dv);
      }
      s.visible=true;
      s.drawn=s.distance;
      sidestep(s,visible,u,v,n,dt,this.solid);
      const x=s.u+s.offsetU,z=s.v+s.offsetV,pos=worldAt(x,z);
      // The foyer route goes outside. Materials are shared with street walkers.
      c.group.galleryVisitor=inside(x,z)?light:null;
      turnWalker(s,heading(s.du,s.dv),dt,!!s.alarm,c);
      c.group.position.set(pos.x,s.floor,pos.z);
      c.group.rotation.y=s.heading;
      s.stride+=s.speed*dt*1.6;
      c.walk(s.stride,Math.min(1,s.speed/1.4),0,s.speed);
      if(s.lastHit!=null && now-s.lastHit<.42)c.act?.('hitChest',Math.max(0,now-s.lastHit),1,'upper');
    }
    for(const [id,c] of this.people){
      const s=this.slots.get(id);
      if(!s.visible&&!c.casualty.dead)this.remove(s);
      s.visible=false;
    }
  }

  remove(s) {
    this.people.get(s.id)?.dispose();
    this.people.delete(s.id);
    s.offsetU=s.offsetV=0;
  }
  unload() {
    for(const id of this.people.keys())this.remove(this.slots.get(id));
    this.visible.length=0;
  }
  dispose(){this.unload();this.unsubscribe?.();}
}
