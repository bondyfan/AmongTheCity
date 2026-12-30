import { actors, stepActor } from './npc-impact.js';
import * as THREE from 'three';
import { combatEvent, streetShot } from './room-combat.js';
import { relaxed } from './playrules.js';
import { Armory } from './armory.js';
import { Hands } from './handguns.js';
import { coverOrigin, openCover } from './cover-pose.js';
import { ShotFx } from './shot-fx.js';
import { WeaponSounds, actionSound } from './shot-sound.js';
import { WeaponHud } from './weapon-hud.js';
import { trace, shotPath, segment, pointAt, applySurface } from './foot-trace.js';
import { fenceHit } from './fence-ray.js';

const chest = p => ({ x: p.pos.x, y: p.y+(p._cit?.headTop ?? 1.76)*.8, z: p.pos.z });
const aim = new THREE.Vector3(), muzzle = new THREE.Vector3();
const exposed = c => c.blend >= .94 && openCover(c) >= .98;

export class FootCombat {
  constructor({scene, world, combat, traffic, cars, report}) {
    this.world = world;
    this.combat = combat;
    this.traffic = traffic;
    if (combat.peds) combat.peds.world = world;
    this.cars = cars;
    this.report = report;
    this.sounds = new WeaponSounds(world);
    this.arms = new Armory((stage,gun) => this.sounds.mechanism(stage,gun), relaxed);
    this.hands = new Hands();
    this.fx = new ShotFx(scene,world.interiors?.dust);
    this.hud = new WeaponHud();
    this.alertAt = 0;
    this.pitch = 0;
    this.stats = { shots:0, blows:0, last:null, hunted:0 };
    combat.impacts = this;
  }
  get armed() { return !!this.arms.gun; }

  giveWeapon(slot) {
    if (!this.arms.refillSlot(slot)) return false;
    // Wait until gameplay owns the controls again.
    this.pendingWeapon = slot;
    return true;
  }

  restoreWeapons(rows, player) {
    this.pendingWeapon = null;
    this.clearCoverShot(player);
    this.hands.hide();
    this.arms.restore(rows);
    player.aimLock = false;
  }

  select(slot, player, input) {
    if (slot && !this.arms.owns(slot)) return this.hud.feedback('P · Kontakty · Zavolej Romanovi');
    if (slot === this.arms.slot) return;
    this.clearCoverShot(player);
    if (slot && !this.armed) this.pitch = -.048;
    this.hands.hide();
    if (slot) player._cit?.actStop?.();
    const aiming = this.armed && slot && input.mouse.right;
    this.arms.equip(slot,input.attackHeld);
    input.cancelCombat();
    if (aiming) input.mouse.right = true;
    player.aimLock = !!slot && !player.inCar && !player.bike;
    this.hud.feedback(slot ? this.arms.gun.name+' '+this.arms.gun.label : player.inCar ? 'Zbraň schovaná' : 'Pěsti');
    if (slot) this.sounds?.draw(this.arms.gun);
    actionSound('equip');
  }
  reload() {
    this.arms.startReload();
  }

  clearCoverShot(player) {
    if (this.shotCover) this.arms.pending = 0;
    this.shotCover = null;
    this.followThrough = 0;
    player.coverTrigger = false;
  }

  // This boom rotates around the open shoulder and looks parallel to the
  // intended shot. Shorten it along the entire segment, even for thin walls.
  frame(camera, player, yaw, dy, dt, firstPerson=false) {
    const a = this.arms;
    this.pitch = Math.max(-1.22,Math.min(1.33,this.pitch-dy));
    const pitch = this.pitch+a.kick;
    const cover = player.cover;
    const anchor = chest(player);
    anchor.y += .17;
    if (cover) {
      const eye = coverOrigin(player);
      const k = cover.blend;
      anchor.x += (eye.x-anchor.x)*k;
      anchor.y += (eye.y+.16-.1*openCover(cover)-anchor.y)*k;
      anchor.z += (eye.z-anchor.z)*k;
    }
    if (firstPerson) {
      this.world.interiors.visit.frame(camera,player,dt,yaw,.16-pitch);
      if (cover) camera.position.copy(anchor);
      this.boom=undefined;
      return true;
    }
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const reach = 2.26-1.13*a.zoom;
    const shoulder = cover?.side === -1 ? -1 : 1;
    this.shoulder = THREE.MathUtils.lerp(this.shoulder ?? 1,shoulder,1-Math.exp(-dt*20));
    const side = (.54-.18*a.zoom)*this.shoulder*(1-.38*openCover(cover));
    const back = reach*Math.cos(pitch);
    const offset = new THREE.Vector3(s*back+c*side,.06-.10*a.zoom-reach*Math.sin(pitch),c*back-s*side);
    const length = offset.length();
    offset.normalize();
    const wall = this.world.interiors?.traceImpact?.(anchor,offset,length+.15);
    let boom = wall ? Math.max(0,wall.distance-.19) : length;
    for (let t=.14; t<=boom+.14; t+=.18) {
      const q = pointAt(anchor,offset,t);
      if (this.world.buildingHitAt?.(q.x,q.y,q.z) ||
          this.world.antiStrike?.solid(q.x,q.y,q.z) || this.world.interiors?.occupied?.(q.x,q.y,q.z,.085) ||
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
    return !!trace(this.world,origin,dir,length,this.cars()) || fenceHit(this.world,origin,dir,length)!=null;
  }

  // Cast from the right heel's lane at panel height. Use the actual leg
  // length plus hip travel and sole, even when the car centre is metres away.
  carKickContact(player,dx,dz,move,targets) {
    const body = player._cit, joints = body?.parts;
    const scale = body?.group?.scale?.y ?? 1;
    const leg = joints?.kneeR && joints.footR ? -joints.kneeR.position.y-joints.footR.position.y : .835;
    const height = ((joints?.legR?.position?.y ?? .92) - .22) * scale, side = .055 * scale;
    const o = { x:player.pos.x-dz*side, y:(player.y ?? 0)+height, z:player.pos.z+dx*side };
    const dir = { x:dx, y:0, z:dz };
    const reach = Math.min(move.reach, (leg+.20)*scale);
    const hit = trace(this.world,o,dir,reach,this.cars(),targets);
    if (hit?.kind !== 'car' || hit.object.tram || hit.distance < .24*scale ||
        fenceHit(this.world,o,dir,hit.distance) != null) return null;
    return { ...hit.point, forward:hit.distance, height, side, hit };
  }

  melee(player,dx,dz,move,person,foot = null) {
    if (move.key === 'carKick') {
      // Reuse the fresh heel contact. A chest ray could hit a different part.
      if (foot?.hit?.kind !== 'car') return false;
      this.stats.blows++;
      this.surface(foot.hit,'melee',move.dmg);
      return foot.hit;
    }
    const o = chest(player), cars = this.cars();
    if (foot) {
      o.y = player.y + .68;
      const {dir,length} = segment(o,foot);
      const obstruction = trace(this.world,o,dir,length,cars);
      // Garden panels and live gates have their own collision grids. A
      // bystander crossing the line also blocks the kick without taking it.
      if (fenceHit(this.world,o,dir,obstruction?.distance ?? length) != null ||
          obstruction?.source?.local || obstruction?.kind === 'body' || obstruction?.kind === 'head') return true;
      // The dog's neck can poke through a closed gate. Check the centre too.
      if (!obstruction && person?.breed?.key) {
        const mid = segment(o,{x:person.x,y:foot.y,z:person.z});
        if (fenceHit(this.world,o,mid.dir,mid.length) != null ||
            trace(this.world,o,mid.dir,mid.length,cars)) return true;
      }
      if (!obstruction) return false;
      this.stats.blows++;
      this.surface(obstruction,'melee',move.dmg);
      return obstruction;
    }
    let hit = trace(this.world,o,{x:dx,y:0,z:dz},move.reach,cars);
    // At the front bumper a horizontal jab can clear the entire bonnet.
    // Try a downward punch within the same reach, only on a clear miss.
    if (!hit && !person && cars.length) {
      const panel = trace(this.world,o,{x:dx*.8,y:-.6,z:dz*.8},move.reach,cars);
      if (panel?.kind === 'car') hit = panel;
    }
    if (person) {
      const target = { x:person.x, y:(person.mesh?.position.y ?? player.y)+1.35, z:person.z };
      const {dir,length} = segment(o,target);
      const cover = trace(this.world,o,dir,length,cars);
      if (fenceHit(this.world,o,dir,Math.min(length,cover?.distance ?? Infinity,hit?.distance ?? Infinity))!=null) return true;
      if (!cover && (!hit || hit.distance >= length)) return false;
      if (cover && (!hit || cover.distance < hit.distance)) hit = cover;
    }
    if (!hit) return false;
    if (fenceHit(this.world,o,hit.direction,hit.distance)!=null) return true;
    this.stats.blows++;
    this.surface(hit,'melee',move.key === 'hook' ? 42 : 25);
    // ShotFx owns the material impact (including its replicated cue).
    // Only an actual local actor gets the flesh response in Combat.
    return hit;
  }

  surface(hit, kind, damage) {
    const car = hit.kind === 'car' ? hit.object : null;
    const before = car?.damage ?? 0;
    const response = applySurface(this.world,hit,kind,damage);
    this.stats.last = {kind:hit.kind, part:hit.part, index:hit.index, material:hit.material,
      point:hit.point, distance:hit.distance, destroyed:!!response?.destroyed};
    if (hit.source?.local) {
      hit.source.hurt(hit.object,{dmg:damage,by:kind,vx:hit.direction.x,vz:hit.direction.z});
      if (kind === 'melee' && !hit.object.medic) this.report('rvacka',hit.point.x,hit.point.z);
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
    const protest = hit.kind==='car' && kind==='melee' && this.traffic?.driverReactions?.hit(hit.object);
    this.fx.impact(hit,kind === 'melee');
    if (hit.puncture) this.feedback('Prostřelená pneumatika');
    else if (hit.part === 'lamp' && response?.destroyed) this.feedback('Rozbité světlo');
    else if (hit.kind === 'door') this.feedback(response?.destroyed ? 'Dveře vyraženy' : 'Dveře');
    else if (hit.kind === 'light' && response?.destroyed) this.feedback('Světlo zhaslo');
    else if (kind === 'melee') this.feedback(protest || 'Náraz');
    // Solid walls and window frames also return handled without taking damage.
    return !!(response?.destroyed || response?.pane || (hit.kind === 'door' && response?.handled) ||
      car?.damage > before);
  }

  reportShotDamage(origin, human = false) {
    // An injury already has its own charge for this burst.
    if (this.combat.now >= this.alertAt) {
      if (!human) this.report('strelba',origin.x,origin.z);
      this.alertAt = this.combat.now+2.8;
    }
  }

  aimShot(player,camera,spread,driver) {
    const a = this.arms, gun = a.gun, combat = this.combat;
    const cover = !driver && player.cover;
    if (cover && !exposed(cover)) return null;
    const o = driver?.origin ?? (cover ? coverOrigin(player) : chest(player));
    camera.getWorldDirection(aim);
    const yaw = driver ? Math.atan2(-aim.x,-aim.z) : player.heading;
    const publicShot = !driver || driver.passenger;
    if (spread > .001 && (!publicShot || !this.pvp?.steadyAim?.(gun))) {
      const r = spread*.016*(1-.64*a.zoom)*Math.sqrt(Math.random())/a.magnification, t = Math.random()*Math.PI*2;
      aim.x += Math.cos(yaw)*r*Math.cos(t);
      aim.z -= Math.sin(yaw)*r*Math.cos(t);
      aim.y += r*Math.sin(t);
      aim.normalize();
    }
    const targets = this.pvp && publicShot ? [...combat.targets,this.pvp] : combat.targets;
    const cars=this.cars(!!gun.rocket);
    if (cover?.side) {
      // The shifted shoulder must be reachable from our side of the wall.
      const base = {x:player.pos.x,y:o.y,z:player.pos.z};
      const {dir,length} = segment(base,o);
      if (trace(this.world,base,dir,length,cars) || fenceHit(this.world,base,dir,length)!=null) return null;
    }
    const cast = dir => shotPath(this.world,camera.position,dir,o,gun.range,cars,targets,driver ? player : null);
    const path = cast(aim);
    if (cover) {
      const h = path.hit;
      if (!(aim.dot(path.dir)>0) || fenceHit(this.world,o,path.dir,Math.min(1.25,h?.distance ?? Infinity))!=null ||
          (h && h.distance < 1.25 &&
          !['body','head','bird','wildlife','dog'].includes(h.kind))) return null;
    }
    return {o,yaw,cast,path,cover};
  }

  fire(player,camera,spread,driver = null,prepared = null) {
    const shot = prepared ?? this.aimShot(player,camera,spread,driver);
    if (!shot) return;
    const {o,yaw,cast,path,cover} = shot;
    const a = this.arms, gun = a.gun, combat = this.combat;
    // Launch from behind the muzzle so a nearby wall cannot be bypassed.
    // The pod integration takes over from here, never a second bullet hit.
    if (gun.rocket && !this.launch?.(o,path.dir)) {
      a.ammo.rounds++;
      a.cooldown=a.kick=0;
      return;
    }
    const paths=[path];
    if (gun.pellets) {
      const turn=Math.random()*Math.PI*2;
      for(let i=1;i<gun.pellets;i++) {
        const t=turn+i*2.4, r=.055*(1-.31*a.zoom)*Math.sqrt(i/gun.pellets);
        const dir=aim.clone();
        dir.x+=Math.cos(yaw)*r*Math.cos(t);
        dir.z-=Math.sin(yaw)*r*Math.cos(t);
        dir.y+=r*Math.sin(t);
        const pellet = cast(dir.normalize());
        if (!cover || fenceHit(this.world,o,pellet.dir,Math.min(1.25,pellet.hit?.distance ?? Infinity))==null)
          paths.push(pellet);
      }
    }
    const person=h=>h && (h.kind==='head' || h.kind==='body');
    // Keep a single event and trigger sound, and one injury per character.
    const people=new Map(), animals=new Map(), surfaces=[];
    if (!gun.rocket) for (const p of paths) {
      const h=p.hit;
      if(person(h)) {
        const key=h.object.peer ?? h.object;
        const row=people.get(key) ?? {path:p,hits:0};
        if(h.kind==='head') row.path=p;
        row.hits++;
        people.set(key,row);
      } else if(h?.kind==='bird' || h?.kind==='wildlife' || h?.kind==='dog') {
        const row=animals.get(h.object) ?? {hit:h,hits:0};
        if(h.part==='head') row.hit=h;
        row.hits++;
        animals.set(h.object,row);
      } else if(h) surfaces.push(p);
    }
    const primary=[...people.values()].find(r=>r.path.hit.source===this.pvp) ?? people.values().next().value;
    const {hit,dir,end}=primary?.path ?? surfaces[0] ?? path;
    this.stats.shots++;
    this.onShot?.();
    this.stats.last = hit && { kind:hit.kind, point:hit.point, distance:hit.distance };
    // Visuals may start at the actual barrel only while it is in front of
    // the shoulder and behind the impact. Never draw through close cover.
    const tip = driver ? driver.model.tip : this.hands.current?.tip;
    if (cover) {
      // The displayed wrist can still be tucked on this tick. Place the flash
      // on the cleared ray instead of using the previous frame's socket.
      const length = (gun.key===2 ? .48 : .32) - (tip?.position.z ?? -.16);
      muzzle.copy(pointAt(o,dir,Math.min(length,(hit?.distance ?? Infinity)*.5)));
    } else if (tip) tip.getWorldPosition(muzzle);
    if (!cover && (!tip || muzzle.distanceTo(o) > Math.min(1.45,hit?.distance ?? Infinity)))
      muzzle.copy(pointAt(o,dir,Math.min(.6,(hit?.distance ?? 1)*.5)));
    const model=this.world.interiors?.modelAt?.(o.x,o.z);
    const inside=!!model && (!model.plan || o.y>=model.plan.y0 && o.y<model.plan.top);
    this.sounds.fire(gun, muzzle, inside);
    // Keep sound and replication at the avatar. Only the local flash and
    // tracer use the first-person barrel, and only on this side of cover.
    const local = driver || cover ? null : this.viewMuzzle?.();
    const start = local && local.distanceTo(o)<(hit?.distance ?? Infinity) ? local : muzzle;
    if (!gun.rocket) this.fx.fire(start,end,gun.key!==2,yaw,!driver && a.scoped,
      (start===local || !!driver?.car.mesh?.userData.cabin) && gun.key===2);
    this.world.interiors?.palac?.visitors?.panic(o);
    const human=!!primary, peer=human && this.pvp && hit.source===this.pvp;
    for(const {path:p,hits} of people.values()) {
      if(this.pvp && p.hit.source===this.pvp) continue;
      let result;
      this.resolvingShot=true;
      try { result=combat.bullet(p.hit,gun.damage*hits,player); }
      finally { this.resolvingShot=false; }
      this.hud.feedback(result==='down' ? 'Sražen' : p.hit.kind==='head' ? 'Zásah hlavy' : 'Zásah','#ff8268');
    }
    let damaged = false;
    for (const p of surfaces) {
      if (this.surface(p.hit,'bullet',gun.damage)) damaged = true;
    }
    for(const {hit:h,hits} of animals.values()) {
      const row=h.source.hit(h.object,h.direction,gun.damage*hits,h.part);
      if(!row) continue;
      if (h.kind==='dog') {
        damaged = true;
        this.hud.feedback('Zásah','#ff8268');
        continue;
      }
      const name=h.source.name(row.species);
      if(h.kind==='bird' || !row.hp) {
        this.stats.hunted++;
        this.hud.feedback(name+' · '+Math.round(h.distance)+' m · Úlovky '+this.stats.hunted,'#ffe5a7');
      } else this.hud.feedback(name+' · Zásah','#ffe5a7');
      this.emit?.({type:'hunt',kind:h.kind,row});
    }
    const ev=combatEvent(a.slot,muzzle,end,peer || gun.rocket || animals.has(hit?.object) ? null : hit,inside);
    if (human && (hit.object.car || hit.seat || hit.object.peer?.state?.veh)) ev.occupant=true;
    streetShot(ev,this);
    if (this.emit) {
      if (peer) this.pvp.attach(ev,hit,o,primary.hits);
      this.emit(ev);
    }
    // Noise and hunting alone never start a call or consume the cooldown.
    if (human || damaged) this.reportShotDamage(o,human);
  }

  update(dt, player, camera, input, available, pressed, driving = false) {
    this.fx.update(dt);
    for (const p of actors(this.world?.scene) ?? []) if (p.fall) stepActor(p,dt);
    const a = this.arms;
    const driver = player.driverAction;
    if (this.shotCover && (this.shotCover !== player.cover || !available || driver || !a.gun))
      this.clearCoverShot(player);
    if ((available || driving) && this.pendingWeapon) {
      input.cancelCombat();
      pressed = false;
      this.select(this.pendingWeapon, player, input);
      this.pendingWeapon = null;
    }
    // Stow the walking rig while the doors or driver own the shoulders.
    // Preserve the selected slot and its real magazine across that handoff.
    if (driver || player.boarding?.veh?.mesh?.userData?.body || player.exiting?.veh?.mesh?.userData?.body ||
        player.doorAnim?.veh?.mesh?.userData?.body) {
      this.hands.hide();
      this.boom=undefined;
      player.aimLock=false;
      if (!driving && !this.stowed && this.armed) {
        a.cancel(input.attackHeld);
        input.cancelCombat();
      }
      this.stowed=!driving;
      const spread=a.bloom;
      const action=driver?.step(dt,this,camera,input,pressed,driving);
      if (action==='shot') this.fire(player,camera,spread,driver);
      else if (action==='empty') actionSound(action);
      this.hud.update(dt,a,driving,false,driver);
      return;
    }
    this.stowed=false;
    if (!available && this.armed) {
      this.select(0,player,input);
      this.boom = undefined;
    }
    const cover = available && player.cover;
    if (cover) this.hands.coverPose(player,dt,this.armed);
    else if (this.hands.cover?.exit) this.hands.cover.release(player,dt,input,pressed);
    if (this.armed) {
      player.aimLock = true;
      const spread = a.bloom + Math.min(.25,player.speed*.045);
      let prepared;
      const coverShot = cover && (() => {
        if (!exposed(cover)) return false;
        prepared = this.aimShot(player,camera,spread,null);
        // A blocked tap expires here. Moving off the obstacle after release
        // must never discharge it, even if the player keeps aiming.
        if (!prepared) a.pending = 0;
        return !!prepared;
      });
      const aim = input.mouse.right && (!cover || cover.low || !!cover.side);
      const action = a.step(dt,{aim,held:input.attackHeld,pressed,coverShot});
      if (cover) {
        this.shotCover = cover;
        if (!cover.low && !cover.side) a.pending = 0;
        this.followThrough = action === 'shot' ? .105 : Math.max(0,(this.followThrough ?? 0)-dt);
        player.coverTrigger = a.pending > 0 || this.followThrough > 0;
      }
      this.hands.pose(player,a,this.pitch);
      if (action === 'shot') this.fire(player,camera,spread,null,prepared);
      else if (action === 'empty') actionSound(action);
    }
    this.hud.update(dt,a,available,this.combat.stance,null,player.cover);
  }
}
