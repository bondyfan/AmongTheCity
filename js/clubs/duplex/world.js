import * as T from 'three';
import { INTERIOR } from '../../config.js';
import { eat } from '../../vitals.js';
import { DUPLEX as p, push, clamp } from '../plan.js';
import { crowd, dance } from '../crowd.js';
import { entry, shell } from './architecture.js';
import { palettes, room } from './rooms.js';
import { guests } from './people.js';
import { lightFloor } from './light.js';
import { Ride } from './lift.js';
import { tempos, instrumental } from './music.js';
import {
  bounds, names, levels, stage, planFor, DOOR, LIFTS, stair, onSteps,
  polar, guard, support, inRect, level, outdoor
} from './plan.js';

const door=p.at(DOOR,0);
const {abs,hypot}=Math;

export class Duplex {
  constructor(scene,world,clock) {
    this.scene=scene;
    this.world=world;
    this.clock=clock;
    this.p=p;
    this.base=null;
    this.plan={H:35.4};
    this.floors=levels.map((_,i)=>({plan:planFor(i),p:{...p,palette:palettes[i],gate:i?6:9,stage:stage[i]?.[1]??18}}));
  }
  group(y) {
    const g=new T.Group();
    g.position.set(p.x,this.base+y,p.z);g.rotation.y=p.angle;
    g.name=p.label+' '+names[levels.indexOf(y)];
    this.scene.add(g);
    return g;
  }
  update(x,z) {
    const d=hypot(x-p.x,z-p.z);
    if(!this.front) {
      if(d>950||!this.world.terrain.ready(door.x,door.z))return false;
      this.base=this.world.heightAt(door.x,door.z)+.13;
      this.front=this.group(0);
      this.proxy=shell(this.front);
    }
    this.front.visible=d<950;
    this.proxy.visible=true;
    if(d<80&&!this.floors[0].root) {
      const toe=p.at(DOOR,-2.4);
      this.base=this.world.heightAt(door.x,door.z)+.13;
      this.front.position.y=this.base;
      this.rise=this.base-this.world.heightAt(toe.x,toe.z);
      const f=this.floors[0];
      f.root=this.group(0);
      // Queue and stanchions share the pavement height on both sides of the ramp.
      f.plan.rise=this.rise;
      f.plan.streetY=(u,v)=>{
        const pt=p.at(u,v);
        return this.world.heightAt(pt.x,pt.z)-this.base;
      };
      entry(f.root,f.p,this.clock,f.plan,this.rise);
      f.plan.guests=guests(f.plan);
    }
    if(d>=80)this.deactivate();
    return d<80;
  }
  deactivate() {
    this.ride?.close();this.ride=null;
    this.dancing=false;
    for(const f of this.floors) {
      if(f.root)f.root.visible=false;
      f.crowd?.dispose();f.crowd=null;
    }
  }
  distance(x,z,y) {
    // The local origin lies far from both the front door and the decks.
    if(this.ride || this.inside(x,z,y??this.base))return 0;
    return hypot(x-door.x,z-door.z);
  }
  owns(q,y,pad=0) {
    if(this.ride&&abs(q.u-this.ride.u)<1.9&&q.v>3&&q.v<12&&y>=-.7&&y<27)return true;
    const i=level(y);
    if((!i && (y<-.74||y>3.32)) || y>35.38)return false;
    return inRect(q,bounds[i],pad);
  }
  inside(x,z,y) {
    return this.base!==null && this.owns(p.local(x,z),y-this.base);
  }
  terrace(x,z,y) {
    return outdoor(level(y-this.base),p.local(x,z));
  }
  floor(x,z,maxY) {
    const q=p.local(x,z),y=maxY-INTERIOR.stepUp-this.base;
    if(q.v<0 && q.v>=-2.4 && abs(q.u-DOOR)<1.43 && abs(y)<1.6)
      return this.base+this.rise*q.v/2.4;
    if(this.owns(q,y))return this.base+support(q,y);
  }
  stairs(x,z,y) {
    return onSteps(p.local(x,z),y-this.base);
  }
  danceView(player,yaw) {
    const q=p.local(player.pos.x,player.pos.z),dy=player.y-this.base;
    const plan=this.floors[level(dy)].plan;
    const a=yaw-p.angle;
    for(let d=.65;d<2.86;d+=.14){
      const point={u:q.u+d*Math.sin(a),v:q.v+d*Math.cos(a)};
      if(push(plan.blocks,point,.18,.9,2)||polar(point).r<stair.outer+.19)return d-.14;
    }
    return 2.85;
  }
  collide(pos,r,opts) {
    const q=p.local(pos.x,pos.z),y=opts.aboveY-.3-this.base;
    const approach=abs(y)<1.2 && q.v<0 && q.v> -4.65 && abs(q.u-DOOR)<1.98;
    if(!approach&&!this.owns(q,y,r+.09))return null;
    const i=level(y),f=this.floors[i];
    // Stair rails run down the full height of the cutout. An airborne
    // walker must not fall through the aperture or escape over the parapet.
    const hit=push(f.plan.blocks,q,r,0,INTERIOR.headroom);
    const curved=guard(q,y,r+.04);
    if(hit||curved)Object.assign(pos,p.at(q.u,q.v));
    return hit||curved;
  }
  action(q,y) {
    const i=level(y);
    if(!i||i===2) {
      const z=i?9.12:5.82;
      const lift=LIFTS[q.u>DOOR?1:0];
      if(hypot(q.u-lift,q.v-z)<2.13)
        return {lift,label:i?'výtahem na ulici':'výtahem do 6. patra'};
    }
    for(const b of this.floors[i].plan.bars)
      if((b.u-q.u)*b.sign>0 && abs(q.u-b.u)<1.84 && abs(q.v-b.v)<b.d/2+.24)
        return {drink:true,label:'dát si džus'};
    if(stage[i]) {
      const [x,z]=stage[i];
      if(abs(q.u-x)<5.4&&abs(q.v-z)<9.7&&!onSteps(q,y))
        return {dance:true,label:this.dancing?'přestat tančit':'tančit'};
    }
    return null;
  }
  hint({pos,y}) {
    const q=p.local(pos.x,pos.z),dy=y-this.base;
    if(!this.owns(q,dy))return null;
    if(this.ride)return 'DupleX  ·  Výtah '+(this.ride.up?'↑  6. patro':'↓  Přízemí');
    const i=level(dy),a=this.action(q,dy);
    if(this.served>0&&a?.drink)return 'DupleX  ·  Džus';
    const where=outdoor(i,q)?'Terasa  ·  '+names[i]:names[i];
    const hint=a?'   ·   E  '+a.label:!i?'   ·   Výtahy ↑':
      this.stairs(pos.x,pos.z,y)?(polar(q).r<stair.outer?'   ·   Mainstream / EDM / VIP':'   ·   Urban / Mainstream'):'';
    return 'DupleX  ·  '+where+hint;
  }
  use(player) {
    if(this.ride)return true;
    const {pos,y}=player;
    const q=p.local(pos.x,pos.z),dy=y-this.base;
    if(!this.owns(q,dy))return false;
    const a=this.action(q,dy);
    if(a?.lift!=null) {
      this.ride=new Ride(this,player,a.lift,q.v,level(dy)===0);
      return true;
    }
    if(a?.drink && !(this.served>0)) {eat(8);this.served=3;}
    if(a?.dance&&player.grounded)this.dancing=!this.dancing;
    return true;
  }
  carry(dt,player) {
    if(!this.ride)return false;
    if(this.ride.step(dt,player))return true;
    this.ride=null;
    return false;
  }
  track(y) {
    return this.ride?2:Math.min(3,level(y-this.base))||2;
  }
  record(ctx,track) {
    return this.floors[track].buffer??=instrumental(ctx,track);
  }
  transmission(u,v,y,inside) {
    const dy=y-this.base,i=level(dy);
    if(!i||!inside||this.ride){
      const k=clamp(1-hypot(u-DOOR,v)/18);
      return {gain:.079*k*k,hz:90+170*k,space:.05,width:.1,source:5,sourceU:DOOR};
    }
    const [x,z]=stage[Math.min(i,3)],k=clamp(1-hypot(u-x,v-z)/23);
    const terrace=outdoor(i,{u,v}),direct=k*(terrace?.36:1);
    return {gain:(terrace?.18:.44)+.53*direct,hz:770+18500*direct,
      space:.084+.12*k,width:.28+.69*k,source:z,sourceU:x};
  }
  animate(t,dt,player,pulse) {
    const {x,z}=player.pos,q=p.local(x,z),y=player.y-this.base,i=level(y);
    const inside=this.owns(q,y);
    this.served=Math.max(0,(this.served||0)-dt);
    if(!inside||player.speed>.2||!player.grounded||player.ragdoll||!this.action(q,y)?.dance)this.dancing=false;
    const roof=y>13;
    this.proxy.visible=!roof;
    const energy=.23+.12*Math.cos(t*Math.PI*tempos[this.track(player.y)]/30)+.57*pulse;
    this.clock.value.set(t%(Math.PI*200),energy);
    for(const f of this.floors) {
      const j=f.plan.i;
      const seen=!j?y<10:roof&&(j===1?i===1||i===2&&q.u< -6:
        j===2?i!==4:i>=2||!i);
      if(seen&&!f.root) {
        f.root=this.group(levels[j]);
        f.lights=room(f.root,f.p,f.plan,this.clock);
        f.plan.guests=guests(f.plan);
      }
      if(!f.root)continue;
      f.root.visible=seen;
      if(seen)f.lights?.(t,energy);
      const active=!j?y<3.4&&hypot(q.u-DOOR,q.v)<28:
        inside&&(!this.ride||i===2)&&(i===j||i>=3&&j>=3);
      if(!active) {
        if(f.crowd) {
          f.crowd.hide();
          if(!inside||!i||Math.abs(i-j)>1){f.crowd.dispose();f.crowd=null;}
        }
        if(seen)lightFloor(f,t,energy,q);
        continue;
      }
      const beat=t*Math.PI*tempos[Math.min(j,3)||2]/30;
      f.crowd??=crowd(f.root,f.p,f.plan);
      f.crowd.step(t,beat,energy,q);
      lightFloor(f,t,energy,q);
      if(this.dancing&&i===j&&player._cit?.parts?.kneeL) dance(player._cit.parts,0,beat,0,energy);
    }
  }
}
