import * as THREE from 'three';
import { INTERIOR } from '../config.js';
import { X,Y,Z,ANGLE,worldXZ,local,plot,inHall,inWing,drive,porch,resolve } from './site.js';
import { makeExterior } from './exterior.js';
import { makeIndoor } from './indoor.js';
import { makePavilon } from './pavilon.js';
import { makeAreal } from './areal.js';

const playerPoint = player => local(player.pos.x,player.pos.z,player.y);
const groups = {
  shell: [makeExterior, 1250, 1550],
  grounds: [makeAreal, 600, 750],
  hall: [makeIndoor, 125, 165],
  wing: [makePavilon, 100, 145],
};

export class Brezuvky {
  constructor(scene,terrain,damage) {
    this.scene=scene;
    this.damage=damage;
    this.terrain=terrain;
    this.parts=new Map();
    this.time=0;
    this.cloudLight=null;
  }
  update(dt,player,night,low=false) {
    this.time+=dt;
    this.cloudLight=null;
    const {x,z}=player.pos;
    const d=Math.hypot(x-X,z-Z);
    if (d>1550 && !this.root) return;
    if (!this.root) {
      if (d>1250 || !this.terrain.ready(X,Z)) return;
      this.root=new THREE.Group();
      this.root.position.set(X,Y,Z);
      this.root.rotation.y=ANGLE;
      this.root.name='Moulin Rouge | Březůvky 81';
      this.scene.add(this.root);
    }
    const p=playerPoint(player);
    for (const [key,[create,load,unload]] of Object.entries(groups)) {
      let part=this.parts.get(key);
      if (d>unload) {
        if (part) {
          part.api.dispose();
          part.group.removeFromParent();
          this.parts.delete(key);
        }
        continue;
      }
      if (!part && d<=load) {
        const group=new THREE.Group();
        this.root.add(group);
        const ground=(x,z)=>this.terrain.heightAt(...worldXZ(x,z))-Y;
        const api=create({THREE,group,ground,width:34,depth:10.9,height:3.15,damage:this.damage});
        part={group,api};
        this.parts.set(key,part);
      }
      if (!part) continue;
      // Keep views through the glazing, including from the neighbouring wing.
      part.group.visible=key==='hall' ? p.x<45 && p.z<55 && p.z> -20 :
        key==='wing' ? p.x>15 && p.z<45 && p.z> -32 : true;
      if (key==='shell') this.cloudLight=part.api.update(dt,p,night,this.time,low);
      else if (part.group.visible) part.api.update(dt,p,night);
    }
    if (!this.parts.size) { this.root.removeFromParent(); this.root=null; }
  }
  inside(x,z,y) {
    if (!this.root || !plot(x,z) || y<Y-.6 || y>Y+8.8) return false;
    const p=local(x,z);
    return inHall(p) || inWing(p);
  }
  hint(player) {
    if (!this.root || !plot(player.pos.x,player.pos.z)) return null;
    const p=playerPoint(player);
    for (const {api} of this.parts.values()) {
      const msg=api.prompt?.(p);
      if (msg) return 'E · '+msg;
    }
    return this.inside(player.pos.x,player.pos.z,player.y) ? 'Moulin Rouge · Březůvky' : null;
  }
  use(player) {
    if (!this.root || !plot(player.pos.x,player.pos.z)) return false;
    const p=playerPoint(player);
    for (const {api} of this.parts.values()) if (api.interact?.(p)) return true;
    return this.inside(player.pos.x,player.pos.z,player.y);
  }
  floor(x,z,maxY) {
    if (!this.root || !plot(x,z)) return;
    const p=local(x,z,maxY-INTERIOR.stepUp);
    p.maxY=maxY-Y;
    const key=inWing(p)?'wing':inHall(p)?'hall':null;
    const y=key ? this.parts.get(key)?.api.floorY?.(p) ?? 0 :
      porch(p) ?? drive(p) ?? this.parts.get('grounds')?.api.floorY?.(p);
    if (y!=null && y<=p.maxY+.001) return Y+y;
  }
  driveY(x,z) {
    if (!this.root || !plot(x,z)) return;
    const y=drive(local(x,z));
    if (y!=null) return Y+y;
  }
  collide(pos,r,opts) {
    if (!this.root || !plot(pos.x,pos.z)) return false;
    const p=local(pos.x,pos.z);
    const lo=(opts?.yLo ?? opts?.y ?? opts?.aboveY ?? Y)-Y;
    const hi=opts?.yHi!=null ? opts.yHi-Y : lo+1.6;
    let hit=false;
    for (const {api} of this.parts.values()) {
      if (resolve(p,r,lo,hi,api.solids)) hit=true;
    }
    if (hit) [pos.x,pos.z]=worldXZ(p.x,p.z);
    return hit;
  }
  occupied(x,y,z,pad) {
    if (!this.root || !plot(x,z)) return false;
    const p=local(x,z,y);
    for (const {api} of this.parts.values())
      if (resolve(p,pad,p.y-pad,p.y+pad,api.solids)) return true;
    return false;
  }
  // When the view switches back outside, both ends of the boom may be in
  // empty space even though it runs through a lintel. Keep the lens on the
  // player's side of the facade, including during the camera's easing.
  clipCamera(x,y,z,eye) {
    if (!this.root || !plot(x,z) || y<Y || y>Y+6.6) return false;
    const p=local(x,z), q=local(eye.x,eye.z);
    let t=1;
    function edge(distance,other,side,otherSide,a,b) {
      if (distance<0 || other>=.3 || other>=distance) return;
      const u=Math.max(.015,(distance-.3)/(distance-other));
      const along=side+(otherSide-side)*u;
      if (along>a && along<b) t=Math.min(t,u);
    }
    edge(-5.45-p.x,-5.45-q.x,p.z,q.z,-11.2,0);
    edge(p.z,q.z,p.x,q.x,-5.45,7.74);
    edge(7.92-p.z,7.92-q.z,p.x,q.x,28.1,40.65);
    if (t===1) return false;
    eye.x=x+(eye.x-x)*t;
    eye.y=y+(eye.y-y)*t;
    eye.z=z+(eye.z-z)*t;
    return Math.hypot(eye.x-x,eye.z-z)<.88;
  }
}
