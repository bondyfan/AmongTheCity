import { Object3D } from 'three';
import { active, candidates, territory } from './habitat.js';
import { refuge } from './refuges.js';
import { model } from './models.js';
import { carThreat, move, scare, traits } from './motion.js';

const budgets={low:[2,15],medium:[3,18],high:[5,21],ultra:[6,24]};
const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);
const tiny=new Set(['grasshopper','mouse','newt','butterfly','lizard']);
const shade=new Object3D();

// Append after the hunting simulation has written its own contacts.
// The six reserved slots share its texture and draw call.
function contacts(herd,live) {
  const batch=herd?.shadows;
  if(!batch) return;
  let count=herd.herdShadows??0;
  for(const a of live.values()) {
    if(a.y-a.floor>.26 || a.kind==='grasshopper' || a.kind==='snake') continue;
    const scale=a.rig.mesh.scale.x*(a.kind==='cat'?1:.58)/(1+5*Math.max(0,a.y-a.floor));
    shade.position.set(a.x,a.floor+.014,a.z);
    shade.rotation.y=a.path.yaw;
    shade.scale.set(.73*scale,1,.41*scale);
    shade.updateMatrix();
    batch.setMatrixAt(count++,shade.matrix);
  }
  batch.count=count;
  if(count>(herd.herdShadows??0)) batch.instanceMatrix.needsUpdate=true;
}

function release({mesh}) {
  mesh.removeFromParent();
  mesh.skeleton.dispose();
  mesh.geometry.dispose();
  mesh.material.map?.dispose();
  mesh.material.dispose();
}

// Local ambient animals never join Wildlife.live, the hunting hit list,
// territory replication, traffic contacts, luggage or the pedestrian pool.
export class SmallWildlife {
  live=new Map();
  spare=new Map();
  clock=0;
  next=0;
  traffic=0;

  constructor(scene,world,grass,mobile=false,places) {
    Object.assign(this,{scene,world,grass,mobile,places});
  }

  scare(x,z,radius) {
    for(const a of this.live.values()) scare(a,x,z,radius);
  }

  remove(a) {
    this.live.delete(a.id);
    a.rig.mesh.removeFromParent();
    if(this.spare.has(a.kind) || this.spare.size>=(this.mobile?1:3)) release(a.rig);
    else this.spare.set(a.kind,a.rig);
  }

  *populate(origin,radius,limit,trees) {
    const {world}=this;
    for(const a of candidates(origin,radius)) {
      if(this.live.size>=limit) return;
      if(this.live.has(a.id)) continue;
      yield;
      const {x,z,choice,seed}=a;
      const kind=territory(world,x,z,choice,this.places?.());
      if(!kind || tiny.has(kind) && a.d>12 || !active(kind,seed,this.night,this.climate)) continue;
      // Avoid filling a whole clearing with copies of one animal.
      let same=0;
      for(const other of this.live.values()) if(other.kind===kind) same++;
      if(same>=(kind==='cat'?1:kind==='butterfly'?3:2)) continue;
      const y=world.surfaceY(x,z).y;
      if(!Number.isFinite(y) || Math.abs(y-origin.y)>6) continue;
      Object.assign(a,{kind,y,homeX:x,homeZ:z});
      const path=yield* refuge(world,a,this.grass,trees);
      if(!path) continue;
      yield;
      if(!this.valid(path) || distance(this.pos,a)<3.2 || distance(this.pos,a)>radius) continue;
      const rig=this.spare.get(kind)??model(kind);
      this.spare.delete(kind);
      rig.mesh.rotation.y=path.yaw;
      Object.assign(a,{rig,path,state:'forage',dir:1,height:0,at:0,phase:0,alarm:0,target:0,wait:seed});
      this.live.set(a.id,a);
      this.scene.add(rig.mesh);
      yield;
    }
  }

  valid(path) {
    if(path.end.piece?.broken) return false;
    if(path.end.lot && this.world.gardens?.fences.active.get(path.end.lotId)!==path.end.lot) return false;
    for(const [key,group] of path.owners) if(this.world.built.get(key)!==group) return false;
    if(path.back && !this.valid(path.back)) path.back=null;
    return true;
  }

  update(dt,pos,driver,cars,settings,climate,night) {
    pos=driver??pos;
    if(!pos || !Number.isFinite(pos.x+pos.z)) return;
    dt=Math.min(.09,dt);
    this.clock+=dt;
    this.pos=pos;
    this.night=night;
    this.climate=climate;
    const preset=this.mobile?'low':settings.preset==='custom'?settings.customBase:settings.preset;
    const [limit,radius]=budgets[preset]??budgets.medium;
    const trees=settings.trees!==false;
    if(this.preset!==preset || this.trees!==trees) {
      this.dispose();
      this.preset=preset;
      this.trees=trees;
    }
    if(this.cuts!==this.world.treeCuts) {
      this.cuts=this.world.treeCuts;
      this.job=null;
      for(const a of this.live.values()) if((a.homePath??a.path).end.type==='tree') this.remove(a);
    }
    const fast=Math.abs(driver?.speed)>15;
    if(this.job && (fast || distance(pos,this.origin)>6)) this.job=null;
    if(!fast && this.live.size<limit && !this.job && this.clock>=this.next) {
      this.origin={x:pos.x,z:pos.z,y:pos.y??this.world.terrain.heightAt(pos.x,pos.z)};
      this.job=this.populate(this.origin,radius,limit,trees);
    }
    // Bound both the survey and skin creation. No terrain probes while
    // cruising or for the motion of an animal on a checked path.
    if(this.job) {
      const until=performance.now()+(this.mobile?.12:.29);
      const old=this.live.size;
      do {
        if(this.job.next().done) {this.job=null;this.next=this.clock+1.25;break;}
      } while(this.live.size===old && performance.now()<until);
    }
    const checkTraffic=this.clock>=this.traffic;
    if(checkTraffic) this.traffic=this.clock+.12;
    for(const a of this.live.values()) {
      if(distance(a,pos)>radius+6 || !this.valid(a.path) || (a.homePath && !this.valid(a.homePath)) ||
         !active(a.kind,a.seed,night,climate)) {
        this.remove(a);
        continue;
      }
      if(!driver && Math.abs((pos.y??a.y)-a.y)<2.6) scare(a,pos.x,pos.z,traits[a.kind][3]);
      if(carThreat(a,driver)) scare(a,driver.x,driver.z,18);
      if(checkTraffic && cars) for(const car of cars) if(carThreat(a,car)) {
        scare(a,car.x,car.z,18);
        break;
      }
      move(a,dt,this.clock);
    }
    contacts(this.world.wildlife,this.live);
  }

  dispose() {
    this.job=null;
    this.next=0;
    const herd=this.world.wildlife;
    if(herd?.shadows) herd.shadows.count=herd.herdShadows??0;
    for(const a of this.live.values()) release(a.rig);
    for(const rig of this.spare.values()) release(rig);
    this.live.clear();
    this.spare.clear();
  }
}
