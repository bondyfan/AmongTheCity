import { actors, stepActor } from './npc-impact.js';
import * as THREE from 'three';
import { combatEvent } from './room-combat.js';
import { relaxed } from './playrules.js';
import { Armory } from './armory.js';
import { Hands } from './handguns.js';
import { ShotFx } from './shot-fx.js';
import { WeaponSounds, actionSound } from './shot-sound.js';
import { WeaponHud } from './weapon-hud.js';
import { trace, shotPath, segment, pointAt, applySurface } from './foot-trace.js';

const chest = p => ({ x: p.pos.x, y: p.y+(p._cit?.headTop ?? 1.76)*.8, z: p.pos.z });
const aim = new THREE.Vector3(), muzzle = new THREE.Vector3();

export class FootCombat {
  constructor({scene, world, combat, cars, report}) {
    this.world = world;
    this.combat = combat;
    if (combat.peds) combat.peds.world = world;
    this.cars = cars;
    this.report = report;
    this.sounds = new WeaponSounds();
    this.arms = new Armory((stage,gun) => this.sounds.mechanism(stage,gun), relaxed);
    this.hands = new Hands();
    this.fx = new ShotFx(scene,world.interiors?.dust);
    this.hud = new WeaponHud();
    this.alertAt = 0;
    this.pitch = 0;
    this.stats = { shots:0, blows:0, last:null };
    combat.impacts = this;
  }
  get armed() { return !!this.arms.gun; }

  giveWeapon(slot) {
    if (!this.arms.refillSlot(slot)) return false;
    // Settings and vehicles own the controls. Wait for walking input before
    // drawing the gun, otherwise the next blocked frame holsters it again.
    this.pendingWeapon = slot;
    return true;
  }

  restoreWeapons(rows, player) {
    this.pendingWeapon = null;
    this.hands.hide();
    this.arms.restore(rows);
    player.aimLock = false;
  }

  select(slot, player, input) {
    if (slot && !this.arms.owns(slot)) return this.hud.feedback('P · Zavolej prodejci zbraní');
    if (slot === this.arms.slot) return;
    if (slot && !this.armed) this.pitch = -.048;
    this.hands.hide();
    if (slot) player._cit?.actStop?.();
    const aiming = this.armed && slot && input.mouse.right;
    this.arms.equip(slot,input.attackHeld);
    input.cancelCombat();
    if (aiming) input.mouse.right = true;
    player.aimLock = !!slot;
    this.hud.feedback(slot ? this.arms.gun.name : 'Pěsti');
    if (slot) this.sounds?.draw(this.arms.gun);
    actionSound('equip');
  }
  reload() {
    this.arms.startReload();
  }

  // This boom rotates around the right shoulder and looks parallel to the
  // intended shot. Shorten it along the entire segment, even for thin walls.
  frame(camera, player, yaw, dy, dt, firstPerson=false) {
    const a = this.arms;
    this.pitch = Math.max(-1.22,Math.min(1.33,this.pitch-dy));
    const pitch = this.pitch+a.kick;
    if (firstPerson) {
      this.world.interiors.visit.frame(camera,player,dt,yaw,.16-pitch);
      this.boom=undefined;
      return true;
    }
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const anchor = chest(player);
    anchor.y += .17;
    const reach = 2.26-1.13*a.zoom, side = .54-.18*a.zoom;
    const back = reach*Math.cos(pitch);
    const offset = new THREE.Vector3(s*back+c*side,.06-.10*a.zoom-reach*Math.sin(pitch),c*back-s*side);
    const length = offset.length();
    offset.normalize();
    const wall = this.world.interiors?.traceImpact?.(anchor,offset,length+.15);
    let boom = wall ? Math.max(0,wall.distance-.19) : length;
    for (let t=.14; t<=boom+.14; t+=.18) {
      const q = pointAt(anchor,offset,t);
      if (this.world.buildingHitAt?.(q.x,q.y,q.z) ||
          this.world.interiors?.occupied?.(q.x,q.y,q.z,.085) ||
          this.world.terrain.heightAt(q.x,q.z) > q.y-.19) {
        boom = Math.max(0,t-.2);
        break;
      }
    }
    this.boom = Math.min(boom,(this.boom ?? boom)+dt*5);
    camera.position.copy(anchor).addScaledVector(offset,this.boom);
    camera.rotation.set(pitch,yaw,0,'YXZ');
    return this.boom < .58;
  }

  feedback(message) { this.hud.feedback(message,'#ffc17b'); }

  separated(player,p) {
    const origin = chest(player);
    const {dir,length} = segment(origin,{x:p.x,y:(p.mesh?.position.y ?? player.y)+1.35,z:p.z});
    return !!trace(this.world,origin,dir,length,this.cars());
  }

  melee(player,dx,dz,move,person,foot = null) {
    const o = chest(player), cars = this.cars();
    if (foot) {
      o.y = player.y + .68;
      const {dir,length} = segment(o,foot);
      const obstruction = trace(this.world,o,dir,length,cars);
      if (!obstruction) return false;
      this.stats.blows++;
      this.surface(obstruction,'melee',20);
      return true;
    }
    let hit = trace(this.world,o,{x:dx,y:0,z:dz},move.reach,cars);
    if (person) {
      const target = { x:person.x, y:(person.mesh?.position.y ?? player.y)+1.35, z:person.z };
      const {dir,length} = segment(o,target);
      const cover = trace(this.world,o,dir,length,cars);
      if (!cover && (!hit || hit.distance >= length)) return false;
      if (cover && (!hit || cover.distance < hit.distance)) hit = cover;
    }
    if (!hit) return false;
    this.stats.blows++;
    this.surface(hit,'melee',move.key === 'hook' ? 42 : 25);
    this.combat.sfx.punch(move.key === 'hook',hit.point.x,hit.point.z);
    return true;
  }

  surface(hit, kind, damage) {
    const response = applySurface(this.world,hit,kind,damage);
    this.stats.last = {kind:hit.kind, part:hit.part, index:hit.index, material:hit.material,
      point:hit.point, distance:hit.distance, destroyed:!!response?.destroyed};
    if (hit.source?.local) {
      hit.source.hurt(hit.object,{dmg:damage,by:kind,vx:hit.direction.x,vz:hit.direction.z});
      if (kind === 'melee') this.report('rvacka',hit.point.x,hit.point.z);
      this.feedback('Zásah');
      return;
    }
    if (response?.pane) {
      hit.paneStage=response.stage;
      hit.glass=response.glass;
    }
    if (kind==='melee' && this.emit) this.emit(combatEvent(0,
      pointAt(hit.point,hit.direction,-hit.distance),hit.point,hit,false));
    if (hit.kind==='car') this.sharedDamage?.(hit.object,hit.pane);
    this.fx.impact(hit,kind === 'melee');
    if (hit.puncture) this.feedback('Prostřelená pneumatika');
    else if (hit.part === 'lamp' && response?.destroyed) this.feedback('Rozbité světlo');
    else if (hit.kind === 'door') this.feedback(response?.destroyed ? 'Dveře vyraženy' : 'Dveře');
    else if (hit.kind === 'light' && response?.destroyed) this.feedback('Světlo zhaslo');
    else if (kind === 'melee') this.feedback('Náraz');
  }

  fire(player,camera,spread) {
    const a = this.arms, gun = a.gun, o = chest(player), combat = this.combat;
    camera.getWorldDirection(aim);
    if (spread > .001) {
      const r = spread*.016*(1-.64*a.zoom)*Math.sqrt(Math.random()), t = Math.random()*Math.PI*2;
      aim.x += Math.cos(player.heading)*r*Math.cos(t);
      aim.z -= Math.sin(player.heading)*r*Math.cos(t);
      aim.y += r*Math.sin(t);
      aim.normalize();
    }
    const targets = this.pvp ? [...combat.targets,this.pvp] : combat.targets;
    const {hit,dir,end} = shotPath(this.world,camera.position,aim,o,gun.range,this.cars(),targets);
    this.stats.shots++;
    this.stats.last = hit && { kind:hit.kind, point:hit.point, distance:hit.distance };
    // Visuals may start at the actual barrel only while it is in front of
    // the shoulder and behind the impact. Never draw through close cover.
    const tip = this.hands.current?.tip;
    if (tip) tip.getWorldPosition(muzzle);
    if (!tip || muzzle.distanceTo(o) > Math.min(1.45,hit?.distance ?? Infinity))
      muzzle.copy(pointAt(o,dir,Math.min(.6,(hit?.distance ?? 1)*.5)));
    this.sounds.fire(gun, muzzle, !!this.world.interiors?.modelAt?.(o.x,o.z));
    // Keep sound and replication at the avatar. Only the local flash and
    // tracer use the first-person barrel, and only on this side of cover.
    const local = this.viewMuzzle?.();
    const start = local && local.distanceTo(o)<(hit?.distance ?? Infinity) ? local : muzzle;
    this.fx.fire(start,end,gun.auto,player.heading);
    const human = hit && (hit.kind === 'body' || hit.kind === 'head');
    const peer = human && this.pvp && hit.source===this.pvp;
    if (human && !peer) {
      const result = combat.bullet(hit,gun.damage,player);
      this.hud.feedback(result === 'down' ? 'Sražen' : hit.kind === 'head' ? 'Zásah hlavy' : 'Zásah','#ff8268');
    } else if (hit && !human) this.surface(hit,'bullet',gun.damage);
    if (this.emit) {
      const ev = combatEvent(a.slot,muzzle,end,peer ? null : hit,this.world.interiors?.modelAt?.(o.x,o.z));
      if (peer) this.pvp.attach(ev,hit,o);
      this.emit(ev);
    }
    if (combat.now >= this.alertAt) {
      combat.peds?.panic(o.x,o.z,38);
      if (!human) this.report('strelba',o.x,o.z);
      this.alertAt = combat.now+2.8;
    }
  }

  update(dt, player, camera, input, available, pressed) {
    this.fx.update(dt);
    for (const p of actors(this.world?.scene) ?? []) if (p.fall) stepActor(p,dt);
    const a = this.arms;
    if (available && this.pendingWeapon) {
      input.cancelCombat();
      pressed = false;
      this.select(this.pendingWeapon, player, input);
      this.pendingWeapon = null;
    }
    if (!available && this.armed) {
      this.select(0,player,input);
      this.boom = undefined;
    }
    if (this.armed) {
      player.aimLock = true;
      const spread = a.bloom + Math.min(.25,player.speed*.045);
      const action = a.step(dt,{aim:input.mouse.right, held:input.attackHeld, pressed});
      this.hands.pose(player,a,this.pitch);
      if (action === 'shot') this.fire(player,camera,spread);
      else if (action === 'empty') actionSound(action);
    }
    this.hud.update(dt,a,available,this.combat.stance);
  }
}
