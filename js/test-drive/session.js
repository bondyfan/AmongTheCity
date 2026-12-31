import { SITE, START, LapClock, atSite, inBounds, grade, GATE, junction } from './course.js';
import { mountCircuit } from './world.js';
import { driveHud } from './hud.js';
import { holdCircuit } from './load.js';
import { fill } from '../fuel.js';
import { parkMotion } from '../carcontrol.js';
import { PRICE } from '../prices.js';
import { region, regionId } from '../regions.js';
import * as wanted from '../wanted.js';

// One public course, also there for a driver arriving from Brno. Its apron
// reaches the road graded by the tile bake, so don't freeze a guessed join.
export function streamCircuit(scene,world,focus) {
  if(!region().czech || !atSite(focus.x,focus.z,900)) {
    if(world.circuit) {
      world.circuit.dispose();
      world.circuit=null;
    }
    return;
  }
  const t=world.terrain;
  if(!t.ready(SITE.x,SITE.z))return;
  const join=t.heightAt(SITE.x+GATE,SITE.z+junction(GATE));
  if(world.circuit && Math.abs(world.circuit.join-join)<.01)return;
  const next=mountCircuit(scene,world);
  world.circuit?.dispose();
  world.circuit=next;
  next.join=join;
}

export class TestDrive {
  constructor(host,makeHud=driveHud) {
    this.h=host;
    this.makeHud=makeHud;
  }

  start(kind,color,look,valid) {
    const h=this.h,{world,player:p,game}=h;
    if(!Object.hasOwn(PRICE.showroom,kind) || !valid())return 'Vyber jiný vůz.';
    if(this.car || this.loading || world._streamHold || !h.ready() || game.car || p.inCar)
      return 'Jízdu můžeš zahájit mimo mise a policejní pátrání.';
    const origin={region:regionId(),x:p.pos.x,z:p.pos.z,heading:p.heading,y:p.y};
    if(!region().czech) {
      let checkpoint;
      try { checkpoint=h.checkpoint(); }
      catch { return 'Uložená hra se změnila. Načti ji znovu před zkušební jízdou.'; }
      const transfer={kind,color,look,origin,checkpoint};
      return h.cross('cz',START,transfer) ? '' : 'Přesun se nepodařil. Zůstaň u prodejce a zkus to znovu.';
    }
    return this.begin({kind,color,look,origin});
  }

  begin({kind,color,look,origin,checkpoint}) {
    const h=this.h,{world,game,player:p}=h;
    const {x,z,heading}=START;
    if(!region().czech || !Object.hasOwn(PRICE.showroom,kind) ||
        !world.city.tileAt?.(Math.floor(x/world.city.tile),Math.floor(z/world.city.tile)))
      return 'Českou mapu se nepodařilo načíst.';
    const car=h.vehicles.add(kind,x,z,heading,color,look);
    if(!car)return 'Vůz se nepodařilo připravit.';
    this.car=car;
    this.origin=origin;
    this.checkpoint=checkpoint;
    Object.assign(car,{testDrive:'loan',loan:true,unlocked:true});
    try {
      this.hold=holdCircuit(world);
      this.loading=h.cover(START,false,()=>this.returnToStore());
      world.terrain.ensure(x,z,1200,{prefetch:true});
      fill(car,Infinity);
      car.ignition='running';
      game.car=car;
      p.setInCar(car);
      this.position();
      h.camera(heading);
      h.enter(car);
      return '';
    } catch(e) {
      this.closeCover();
      if(this.active()) {
        h.leave(car);
        if(origin.region===regionId())this.placeAtStore();
      }
      this.remove();
      throw e;
    }
  }

  position() {
    const {player:p,world}=this.h,c=this.car;
    const {x,z,heading}=START;
    const y=world.circuit ? world.surfaceY(x,z).y : grade(x-SITE.x,z-SITE.z)+.2;
    Object.assign(c,{x,z,heading,y,_grounded:true,air:0});
    c.mesh.position.set(x,y,z);
    c.mesh.rotation.set(0,heading,0);
    Object.assign(p.pos,{x,z});
    p.y=y;
    p.heading=heading;
  }

  restart() {
    const c=this.car;
    if(this.loading || !this.active() || !inBounds(c.x,c.z) || wanted.stars())return;
    parkMotion(c);
    this.h.repair(c);
    fill(c,Infinity);
    if(c.ignition!=='running') {
      c.ignition='running';
      this.h.restartEngine(c);
    }
    this.clock.reset();
    this.position();
    this.h.camera(START.heading);
  }

  active() {
    return this.car?.testDrive==='loan' && this.h.game.car===this.car;
  }

  closeCover() {
    this.loading?.dispose();
    this.loading=null;
  }

  ready(visible) {
    if(!this.loading)return;
    const {world,scene}=this.h;
    const complete=this.loading.back || this.hold.ready();
    this.loading.update(world,scene.userData.grass,visible,complete);
  }

  present(graphics,drawn) {
    if(!this.loading?.present(graphics,drawn))return;
    if(!this.loading.back) {
      this.clock=new LapClock(this.h.world.circuit.course);
      this.hud=this.makeHud(this.clock,()=>this.finish(),()=>this.restart());
      this.hud.tick(0,this.car);
    }
    this.closeCover();
  }

  releaseTrack() {
    this.hud?.dispose();
    this.hud=null;
    this.hold?.release();
    this.hold=null;
    this.clock=null;
    this.checkpoint=null;
  }

  // A passenger or a distant garage car never belongs to the loan.
  remove() {
    const c=this.car;
    if(!c)return;
    this.releaseTrack();
    if(!this.loading?.back)this.closeCover();
    this.h.discard(c);
    this.car=null;
  }

  finish() {
    if(!this.active() || this.loading)return;
    const c=this.car;
    if(!inBounds(c.x,c.z))return this.escape();
    if(wanted.stars()) {
      // A reported offence is not a free escape to the dealership.
      this.h.leave(c);
      this.remove();
      return;
    }
    this.returnToStore();
  }

  placeAtStore() {
    const h=this.h,p=h.player,o=this.origin;
    Object.assign(p.pos,{x:o.x,z:o.z});
    Object.assign(p,{y:o.y,heading:o.heading,grounded:true,vy:0,speed:0});
    p.mesh?.position.set(o.x,o.y,o.z);
    h.camera(o.heading);
  }

  returnToStore() {
    const h=this.h,o=this.origin;
    if(o.region!==regionId()) {
      if(!h.cross(o.region,o,{returning:true,origin:o,checkpoint:this.checkpoint}))
        h.toast('Návrat se nepodařil',{sub:'Zkus vrácení vozu znovu.'});
      return;
    }
    this.closeCover();
    this.loading=h.cover(o,true);
    h.leave(this.car);
    this.remove();
    this.placeAtStore();
    h.world.terrain.ensure(o.x,o.z,1200,{prefetch:true});
  }

  arriveAtStore(origin) {
    this.origin=origin;
    this.loading=this.h.cover(origin,true);
    this.placeAtStore();
  }

  escape() {
    if(!this.active())return;
    this.car.testDrive='stolen';
    this.releaseTrack();
    const chase=wanted.testDriveTheft();
    this.h.toast('Krádež předváděcího vozu',{sub:chase?
      '6 hvězd · Policie sleduje polohu auta, dokud nevystoupíš.':
      '6 hvězd · V tomto režimu je policie vypnutá.'});
  }

  update(dt) {
    if(!this.car)return;
    if(this.h.game.car!==this.car) {
      if(this.h.player.inCar!==this.car && this.h.player.exiting?.veh!==this.car && !this.car.sinking)this.remove();
      return;
    }
    if(this.active() && !this.loading) {
      const c=this.car;
      if(!inBounds(c.x,c.z))this.escape();
      else this.hud.tick(dt,c);
    }
  }
}
