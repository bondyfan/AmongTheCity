import { SITE, START, LapClock, atSite, inBounds } from './course.js';
import { mountCircuit } from './world.js';
import { driveHud } from './hud.js';
import { fill } from '../fuel.js';
import { parkMotion } from '../carcontrol.js';
import { PRICE } from '../prices.js';
import { chunkKey } from '../geo.js';
import { region } from '../regions.js';
import * as wanted from '../wanted.js';

// Ordinary traffic can visit the same physical circuit. A trip from an overseas
// showroom gets a temporary course in the unused Czech coordinate range.
export function streamCircuit(scene,world,focus) {
  const close=atSite(focus.x,focus.z,900);
  if(world.circuit) {
    if(!close) {
      world.circuit.dispose();
      world.circuit=null;
    }
  } else if(close && region().czech && world.terrain.ready(SITE.x,SITE.z)) {
    world.circuit=mountCircuit(scene,world.terrain);
  }
}

export class TestDrive {
  constructor(host,makeHud=driveHud) {
    this.h=host;
    this.makeHud=makeHud;
  }
  async start(kind,color,look,valid) {
    const h=this.h,{world,player:p,game}=h;
    if(!Object.hasOwn(PRICE.showroom,kind) || !valid()) return 'Vyber jiný vůz.';
    if(!h.ready())return 'Jízdu můžeš zahájit mimo mise a policejní pátrání.';
    const terrain=region().czech?world.terrain:null;
    if(terrain && !terrain.ready(SITE.x,SITE.z)) {
      terrain.ensure(SITE.x,SITE.z,550,{prefetch:true});
      const deadline=performance.now()+12000;
      while(!terrain.ready(SITE.x,SITE.z)) {
        if(!valid())return '';
        if(performance.now()>deadline)return 'Trať se nepodařilo načíst. Zkus to znovu.';
        await new Promise(resolve=>setTimeout(resolve,80));
      }
    }
    if(!valid() || !h.ready() || game.car || p.inCar) return 'Zkušební jízda už není dostupná.';
    world.circuit ??= mountCircuit(h.scene,terrain);
    const {x,z,heading}=START;
    const car=h.vehicles.add(kind,x,z,heading,color,look);
    if(!car)return 'Vůz se nepodařilo připravit.';
    this.car=car;
    this.origin={x:p.pos.x,z:p.pos.z,heading:p.heading,y:p.y};
    this.clock=new LapClock(world.circuit.course);
    Object.assign(car,{testDrive:'loan',loan:true,unlocked:true});
    try {
      this.hud=this.makeHud(this.clock,()=>this.finish(),()=>this.restart());
      fill(car,Infinity);
      car.ignition='running';
      game.car=car;
      p.setInCar(car);
      this.position();
      h.enter(car);
      return '';
    } catch(e) {
      if (this.active()) this.returnToStore();
      else this.remove();
      throw e;
    }
  }
  position() {
    const {player:p,world}=this.h,c=this.car;
    const {x,z,heading}=START;
    Object.assign(c,{x,z,heading,y:world.surfaceY(x,z).y,_grounded:true,air:0});
    c.mesh.position.set(x,c.y,z);
    c.mesh.rotation.set(0,heading,0);
    Object.assign(p.pos,{x,z});
    p.y=c.y;
    p.heading=heading;
    this.h.camera(heading);
  }
  restart() {
    const c=this.car;
    if(!this.active() || !inBounds(c.x,c.z) || wanted.stars())return;
    parkMotion(c);
    this.h.repair(c);
    fill(c,Infinity);
    if(c.ignition!=='running') {
      c.ignition='running';
      this.h.restartEngine(c);
    }
    this.clock.reset();
    this.position();
  }
  active() {
    return this.car?.testDrive==='loan' && this.h.game.car===this.car;
  }
  // Release only the temporary car. A passenger or a distant car belonging
  // to the garage must never be treated as part of this session.
  remove() {
    const c=this.car;
    if(!c)return;
    const h=this.h;
    this.hud?.dispose();
    this.hud=null;
    h.discard(c);
    this.car=null;
  }
  finish() {
    if(!this.active())return;
    const c=this.car;
    if(!inBounds(c.x,c.z))return this.escape();
    if(wanted.stars() && region().czech) {
      // A reported offence is not a free escape to the dealership.
      // Overseas drivers cannot stay in this isolated coordinate frame.
      this.exit();
      return;
    }
    this.returnToStore();
  }
  returnToStore() {
    const h=this.h,p=h.player,o=this.origin;
    this.exit();
    Object.assign(p.pos,{x:o.x,z:o.z});
    Object.assign(p,{y:o.y,heading:o.heading,grounded:true,vy:0,speed:0});
    h.camera(o.heading);
    h.world.terrain.ensure(o.x,o.z,300);
    this.arrival=0;
  }
  settling(dt) {
    if(this.arrival==null)return false;
    const {world,player:p}=this.h,o=this.origin;
    this.arrival+=dt;
    if(this.arrival>10 || p.inCar || p.ragdoll || Math.hypot(p.pos.x-o.x,p.pos.z-o.z)>2 ||
        (world.terrain.ready(o.x,o.z) && world.built.has(chunkKey(o.x,o.z)))) {
      this.arrival=null;
      return false;
    }
    p.y=o.y; p.vy=0; p.speed=0;
    return true;
  }
  exit() {
    this.h.leave(this.car);
    this.remove();
  }
  escape() {
    if(!this.active())return;
    const chase=wanted.testDriveTheft();
    if(!chase || !region().czech) {
      this.returnToStore();
      this.h.toast('Výjezd z areálu',{sub:'Předváděcí vůz byl vrácen do salonu.'});
      return;
    }
    this.car.testDrive='stolen';
    this.hud.dispose();
    this.hud=null;
    this.h.toast('Krádež předváděcího vozu',{sub:'6 hvězd · Policie sleduje polohu auta, dokud nevystoupíš.'});
  }
  update(dt) {
    if(!this.car)return;
    if(this.h.game.car!==this.car) {
      if(this.h.player.inCar!==this.car && this.h.player.exiting?.veh!==this.car && !this.car.sinking)this.remove();
      return;
    }
    if(this.active()) {
      const c=this.car;
      if(!inBounds(c.x,c.z))this.escape();
      else this.hud.tick(dt,c);
    }
  }
}
