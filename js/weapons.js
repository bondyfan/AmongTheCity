// ---- weapons.js: the helicopter's rocket pod ----
// V fires. Everything else in this file exists to make the two seconds between
// the trigger and the hole in the wall feel like something.
//
// The rocket is unguided and fast (55 m/s off the rail, 210 m/s on the motor)
// with just enough gravity to droop, so aiming is a real skill: point the nose,
// account for your own velocity, fire. To keep that fair rather than obscure,
// `aimPoint()` runs the exact same ballistic integration ahead of time against
// the world and drops a ring on the predicted impact — the reticle is not a
// guess, it is the simulation.
//
// Impact is resolved by SUB-STEPPING the flight path: at 210 m/s a 60 Hz frame
// covers 3.5 m, which is enough to fly clean through a wall panel, so the
// integrator walks the segment in ~1.2 m bites and tests each one against the
// terrain and the building index. The first hit wins.
//
// A point light illuminates the street as the fireball expands, smoke rises
// and dust spreads along the ground. CityWorld routes the hit to each
// building's structural model.
//
// Multiplayer sees the SAME explosion in every client, so detonate() is written
// to be replayable: `onDetonate` reports a local blast the instant it happens
// (never a frame later — at 210 m/s a frame is 3.5 m of wall) and
// `detonate(..., {remote:true})` replays somebody else's without shaking the
// local camera or shouting into the local headphones.

import * as THREE from 'three';
import { blastVehicles, sweepVehicles } from './rocket-impact.js';
import { plumeTexture, plumeBurst, exhaust } from './blast-fx.js';
import { MISSILE } from './config.js';
import { missileLaunch, explosion, sfx, sfxAt, spatialCue } from './audio.js';
import { cityAcoustics } from './shot-space.js';

const M = MISSILE;
const STEP = 1.2;                 // m — collision sub-step along the path
const POOL = 12;                  // rockets in the air at once
// A blast somebody ELSE set off still lights up the street, but past this it is
// a few pixels on the horizon and would only steal the sprite pool from a hit
// the player can actually see. The light has a 90 m falloff, so its own cut is
// tighter still: past that it contributes literally nothing but a stolen slot.
const REMOTE_FX_R = 700;
const REMOTE_LIGHT_R = 120;

// ---- shared geometry / materials ---------------------------------------
let _geo = null, _mat = null;
function rocketAssets() {
  if (_geo) return [_geo, _mat];
  const body = new THREE.CylinderGeometry(0.085, 0.085, 1.05, 7);
  body.rotateX(-Math.PI / 2);                     // axis y → −z, the nose
  const nose = new THREE.ConeGeometry(0.085, 0.32, 7);
  nose.rotateX(-Math.PI / 2);
  nose.translate(0, 0, -0.66);
  const fins = [];
  for (let i = 0; i < 3; i++) {
    const f = new THREE.BoxGeometry(0.02, 0.22, 0.26);
    f.translate(0, 0.14, 0.44);
    f.rotateZ((i / 3) * Math.PI * 2);
    fins.push(f);
  }
  _geo = { body, nose, fins };
  _mat = {
    skin: new THREE.MeshLambertMaterial({ color: 0x4a4d52 }),
    tip: new THREE.MeshLambertMaterial({ color: 0x8a2b20 }),
    // the motor: overbright + toneMapped:false so the bloom pass bites, the
    // same trick the street lamps and headlights use
    flame: new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 2.4, .75), toneMapped: false }),
  };
  return [_geo, _mat];
}

function makeRocket() {
  const [g, m] = rocketAssets();
  const grp = new THREE.Group();
  grp.add(new THREE.Mesh(g.body, m.skin), new THREE.Mesh(g.nose, m.tip));
  for (const f of g.fins) grp.add(new THREE.Mesh(f, m.skin));
  const flame = new THREE.Mesh(new THREE.ConeGeometry(.115, 1.35, 7), m.flame);
  flame.rotation.x = Math.PI / 2;
  flame.position.z = 1.18;
  grp.add(flame);
  grp.visible = false;
  return { grp, flame };
}

const FLASH = .31;
const PEAK = 375;

export class Weapons {
  /**
   * @param scene  THREE.Scene
   * @param world  CityWorld — needs heightAt, buildingHitAt and applyHit
   *               (damageBuilding is the pre-multiplayer fallback)
   * @param fx     { dust } — the shared dust pool from interiorsim
   */
  constructor(scene, world, fx) {
    this.scene = scene;
    this.world = world;
    this.fx = fx ?? {};
    this.ammo = M.mag;
    this.cool = 0;
    this.reload = 0;
    this.shake = 0;                 // main.js reads this into the camera
    this.live = [];
    this.blastIds = new Set();
    this.previous = new WeakMap();
    this.pool = [];
    for (let i = 0; i < POOL; i++) {
      const r = makeRocket();
      scene.add(r.grp);
      this.pool.push(r);
    }
    // blast sprites. NOT `this.fire` — an own property of that name would
    // shadow the fire() method on the prototype, and the trigger would
    // silently stop being callable.
    const tex = plumeTexture();
    this.balls = [];
    for (let i = 0; i < 32; i++) {
      const m = new THREE.SpriteMaterial({ map: tex, transparent: true,
        depthWrite: false, opacity: 0, toneMapped: false });
      const s = new THREE.Sprite(m);
      s.visible = false;
      scene.add(s);
      this.balls.push({ s, m, t: 0, life: 0, r0: 1, r1: 4, x: 0, y: 0, z: 0 });
    }
    // Three keys every lit program on the visible light count. Keep the
    // slot stable even at rest, otherwise a first impact stalls the whole city.
    this.light = new THREE.PointLight(0xffaf62, 0, 90, 1.7);
    scene.add(this.light);
    // Include the two cold effects in the scene's initial material pass.
    // Each shares the real buffers, covers zero pixels and retires once.
    for (const sample of [this.pool[0].flame.clone(), this.balls[0].s.clone()]) {
      sample.frustumCulled = false;
      sample.scale.setScalar(0);
      sample.visible = true;
      sample.onAfterRender = () => sample.removeFromParent();
      scene.add(sample);
    }
    this._lightT = 0;
    // Detonation subscribers. Multiplayer used to POLL `live` and infer a blast
    // from a missile that had left the array — which is a whole frame late, and
    // at 210 m/s a frame is up to 3.5 m of flight (10 m on a 30 Hz tab). The
    // peer then wrecked the wrong wall. This fires from inside detonate(), at
    // the exact metre the blast happened.
    this._det = [];
  }

  /**
   * onDetonate(fn) — fn({x, y, z, r, id}) on EVERY LOCAL detonation,
   * synchronously, from inside the blast. Remote blasts replayed with
   * {remote:true} do NOT re-fire it, so a relayed explosion cannot bounce back
   * onto the wire. `id` is the city's identity for that blast: put it on the
   * wire and pass it back in on the receiving side (detonate opts.id) and the
   * same hit can be delivered twice — live and again inside a snapshot —
   * without going off twice. Returns an unsubscribe.
   */
  onDetonate(fn) {
    if (typeof fn !== 'function') return () => {};
    this._det.push(fn);
    return () => {
      const i = this._det.indexOf(fn);
      if (i >= 0) this._det.splice(i, 1);
    };
  }

  get ready() { return this.cool <= 0 && this.reload <= 0 && this.ammo > 0; }

  // The reticle looks along the actual next rail. Previewing never switches it.
  pod(src) {
    const h=src.heading, pitch=(src.pitch ?? 0)-.055, cp=Math.cos(pitch);
    const dx=-Math.sin(h)*cp, dz=-Math.cos(h)*cp, dy=Math.sin(pitch);
    const rail=this._side ? -1.05 : 1.05;
    return {
      x:src.x+Math.cos(h)*rail+dx*1.6, y:src.y-.35+dy*1.6, z:src.z-Math.sin(h)*rail+dz*1.6,
      vx:(src.vx??0)+dx*M.v0, vy:(src.vy??0)+dy*M.v0, vz:(src.vz??0)+dz*M.v0,
    };
  }

  /**
   * fire(src) — src = { x, y, z, heading, pitch, vx, vz }.
   * Rockets leave alternate sides of the pod and inherit the machine's own
   * velocity, which is why a fast pass drops them ahead of you and a hover
   * does not.
   */
  fire(src) {
    if (!this.ready) return false;
    const slot = this.pool.find((r) => !r.grp.visible);
    if (!slot) return false;
    this.ammo--;
    this.cool = M.cool;
    if (this.ammo <= 0) this.reload = M.reload;
    const m={...this.pod(src),slot,pilot:src.pilot,t:0,trail:0};
    // Prediction is only a furnishing hint. The live sweep still decides
    // whether anything is hit and the exact coordinates replicated to peers.
    if (this.world.prepareBlast) {
      const forecast = this.aimPoint(src, null, 36);
      if (forecast) this.world.prepareBlast(forecast, M.blast);
    }
    this._side=!this._side;
    slot.grp.position.set(m.x,m.y,m.z);
    slot.grp.visible = true;
    this.live.push(m);
    missileLaunch?.();
    spatialCue('rocket_launch',.85,1,m.x,m.z,14,450,null,true,m.y,cityAcoustics(this.world,m));
    this.shake = Math.max(this.shake, 0.18);
    return true;
  }

  // The foot armory owns its single shot and reload. The projectile pool,
  // collision sweep, blast, repairs and replication belong to the city.
  launch(origin,dir,owner=null) {
    const slot = this.pool.find(r=>!r.grp.visible);
    if (!slot) return false;
    const {x,y,z}=origin;
    slot.grp.position.set(x,y,z);
    slot.grp.visible=true;
    this.live.push({slot,x,y,z,vx:dir.x*M.v0,vy:dir.y*M.v0,vz:dir.z*M.v0,t:0,trail:0,foot:true,pilot:owner,origin:{x,z}});
    missileLaunch?.();
    this.shake=Math.max(this.shake,.13);
    return true;
  }

  update(dt, ctx) {
    if (this.cool > 0) this.cool -= dt;
    if (this.reload > 0 && (this.reload -= dt) <= 0) this.ammo = M.mag;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.4);
    this._fxStep(dt);

    for (let i = this.live.length - 1; i >= 0; i--) {
      const m = this.live[i];
      m.t += dt;
      // the motor burns all the way: accelerate along the CURRENT heading, so
      // gravity bends the trajectory and the thrust follows the bend
      const sp = Math.hypot(m.vx, m.vy, m.vz) || 1;
      if (sp < M.vmax) {
        const a = M.accel * dt;
        m.vx += (m.vx / sp) * a; m.vy += (m.vy / sp) * a; m.vz += (m.vz / sp) * a;
      }
      m.vy -= M.gravity * dt;
      const nx = m.x + m.vx * dt, ny = m.y + m.vy * dt, nz = m.z + m.vz * dt;
      const owner=m.pilot ?? (m.foot ? null : ctx?.pilot);
      const hit = this._trace(m.x, m.y, m.z, nx, ny, nz, ctx, owner, m.foot, dt);
      exhaust(this.fx.dust, m, hit?.x ?? nx, hit?.y ?? ny, hit?.z ?? nz);
      if (hit) {
        this.detonate(hit.x, hit.y, hit.z, hit.b, ctx, {owner,vehicle:hit.vehicle,origin:m.origin});
        m.slot.grp.visible = false;
        this.live.splice(i, 1);
        continue;
      }
      m.x = nx; m.y = ny; m.z = nz;
      if (m.t > M.life) {                       // fuel out — go off in the air
        this.detonate(m.x, m.y, m.z, null, ctx, {owner,origin:m.origin});
        m.slot.grp.visible = false;
        this.live.splice(i, 1);
        continue;
      }
      const g = m.slot.grp;
      g.position.set(m.x, m.y, m.z);
      // point the airframe down its own velocity
      const flat = Math.hypot(m.vx, m.vz) || 1e-6;
      g.rotation.set(0, 0, 0);
      g.rotation.y = Math.atan2(-m.vx, -m.vz);
      g.rotateX(Math.atan2(m.vy, flat));
      m.slot.flame.scale.y = .8 + Math.random() * .4;
      m.slot.flame.position.z = .5 + .675 * m.slot.flame.scale.y;
    }
    if (this.live.length) {
      for (const c of ctx?.cars??[]) {
        let p=this.previous.get(c);
        if (!p) this.previous.set(c,p={});
        p.x=c.x; p.y=c.y??c.mesh?.position?.y??0; p.z=c.z;
      }
    } else if (this.tracking) this.previous=new WeakMap();
    this.tracking=!!this.live.length;
  }

  // Walk one frame's path in STEP-sized bites; return the first thing hit.
  _trace(x0, y0, z0, x1, y1, z1, ctx, pilot, foot, dt=0) {
    const dx = x1 - x0, dy = y1 - y0, dz = z1 - z0;
    const L = Math.hypot(dx, dy, dz);
    const n = Math.max(1, Math.ceil(L / (foot ? .32 : STEP)));
    const surface=L>0 && this.world.interiors?.traceImpact?.({x:x0,y:y0,z:z0},{x:dx/L,y:dy/L,z:dz/L},L);
    const body=sweepVehicles(ctx?.cars,{x:x0,y:y0,z:z0},{x:x1,y:y1,z:z1},pilot,dt?this.previous:null,dt,this.world);
    for (let i = 1; i <= n; i++) {
      const t = Math.min(i/n,body?.t??1);
      const x = x0 + dx * t, y = y0 + dy * t, z = z0 + dz * t;
      if (surface && surface.distance<=t*L) return {...surface.point,b:null};
      const b = this.world.buildingHitAt?.(x, y, z, true);
      if (b) return { x, y, z, b };
      // A building already made of boxes is no longer in the footprint index —
      // its own panels answer for it. That is what makes the SECOND rocket
      // behave: it hits whatever is still standing and flies clean through the
      // hole the first one made, instead of either passing through the whole
      // wreck or detonating on a footprint that is no longer there.
      if (this.world.solidAt?.(x, y, z, true) || this.world.antiStrike?.solid(x,y,z) ||
          this.world.forest?.solid(x,y,z)) return { x, y, z, b: null };
      if (y <= this.world.heightAt(x, z)) return { x, y: this.world.heightAt(x, z), z, b: null };
      if (body && t===body.t) return {x,y,z,b:null,vehicle:body.vehicle};
    }
    return null;
  }

  /**
   * The blast: FX, sound, the shove on nearby traffic, and the demolition.
   *
   * `opts.remote` marks a blast that happened in SOMEBODY ELSE'S helicopter and
   * arrived over the wire. It is the same explosion in the same world — same
   * fireball, same hole in the wall — but it must not touch the two things that
   * belong to the local player's body: the camera does not shake (a peer three
   * kilometres away was rattling the pilot's teeth) and the report is played
   * POSITIONED via sfxAt instead of the flat mono `sfx`, which used to go off at
   * full volume inside the headphones whatever the distance.
   * `opts.id` is the sender's id for the blast — pass the one that came off the
   * wire so the city can recognise it if it ever arrives a second time.
   */
  detonate(x, y, z, b, ctx, opts) {
    const r = M.blast;
    const remote = opts?.remote === true;
    if (remote && opts.id && this.blastIds.has(opts.id)) return;
    const gy = this.world.heightAt(x, z);
    // How far the local ear/eye is from this blast. interiorsim owns the focus
    // (it is the module that feeds audio's listener), so it is the one honest
    // source available here; without it, treat a remote blast as mid-distance.
    const foc = remote ? this.world.interiors?.focus : null;
    const dist = foc ? Math.hypot(foc.x - x, foc.z - z) : (remote ? 260 : 0);
    if (!remote || dist < REMOTE_FX_R) {
      this._fireball(x, y, z, 5.2, 10, .22);
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4, d = 1.35 + Math.random() * 1.6;
        this._fireball(x + Math.sin(a) * d, y + Math.random() * 3 - 1, z + Math.cos(a) * d,
          2.6 + Math.random(), 5 + Math.random() * 4, .29 + Math.random() * .31);
      }
      // Short-lived incandescent chips. Place the initial scatter in 3D
      // so some are occluded by surviving walls even on the first frame.
      for (let i = 0; i < 19; i++) {
        const a = i * 2.4, d = 2 + Math.random()*2.2;
        const chip = this._fireball(x, y, z, .24, .085, .17 + Math.random()*.32);
        if (!chip) break;
        chip.kick = { x:Math.cos(a)*d, y:(Math.random()-.39)*7, z:Math.sin(a)*d };
        this._heat(chip, 0);
      }
      plumeBurst(this.fx.dust, x, y, z, r, gy, !!opts?.vehicle || opts?.vehicleFx);
    }
    if (!remote || dist < REMOTE_LIGHT_R) {
      this.light.position.set(x, y + .5, z);
      this.light.intensity = PEAK;
      this._lightT = FLASH;
    }
    if (remote) {
      // `explosion()` is the synth blast and has no panner and no fallback in
      // audio.js, so distance has to be baked into its amplitude by hand; the
      // sample rides on top through sfxAt, which does its own attenuation and
      // simply drops out when it is inaudible.
      const k = Math.max(0.05, Math.min(1, 1 - dist / 900));
      explosion?.(k);
      sfxAt?.('explosion_big', 0.95, x, z, 900);
      // NO this.shake — the camera belongs to the local player.
    } else {
      explosion?.(1);
      sfx?.('explosion_big', 0.95); // sample layered over the synth blast; no-ops if absent
      this.shake = Math.min(1.6, this.shake + M.shake);
    }

    // The demolition itself. applyHit() is the multiplayer-safe door: it logs
    // the hit for late joiners and QUEUES it when the region tile it landed on
    // has not streamed in yet (a peer can perfectly well blow up a village
    // 8 km away). damageBuilding stays the fallback for a world that predates
    // it — it never read `b` anyway, the sphere finds its own targets.
    // `hit` comes back carrying its id (minted by the city when we did not pass
    // one), which is what the subscribers below hand to the network.
    const hit = { x, y, z, r, ...(opts?.id ? { id: opts.id } : {}), ...(opts?.born!=null ? {born:opts.born} : {}) };
    // Test cover before the same blast opens a hole in it.
    const vehicleDamaged = blastVehicles(ctx?.cars,hit,remote,this.fx.damage,{...opts,world:this.world,wrecks:this.fx.wrecks});
    // Keep the shooter's position and damage verdict out of replicated blast records.
    const outcome = {};
    if (this.world.applyHit) this.world.applyHit(hit, false, outcome);
    else outcome.damaged = this.world.damageBuilding?.(b, x, y, z, r) > 0;
    if (!remote && opts?.origin && (vehicleDamaged || outcome.damaged)) this.reportShotDamage?.(opts.origin);

    if (hit.id) {
      this.blastIds.add(hit.id);
      if (this.blastIds.size>512) this.blastIds.delete(this.blastIds.values().next().value);
    }
    ctx?.peds?.panic?.(x, z, r * 5);
    ctx?.peds?.reactions?.event('blast',x,z,Math.min(48,r*5),y);

    // …and only now, with the world already changed, tell the network. A
    // subscriber that throws is a bug in the subscriber, not a reason for the
    // rocket to half-explode.
    if (!remote && this._det.length)
      for (const fn of this._det) { try { fn(hit,!!opts?.vehicle); } catch (e) { console.error(e); } }
  }

  /**
   * aimPoint(src) → {x,y,z} | null — where a rocket fired right now would land.
   * Same integrator as update(), coarser steps, no side effects. Cheap enough
   * to run a few times a second for the reticle.
   */
  aimPoint(src,ctx,steps = 120) {
    let {x,y,z,vx,vy,vz}=this.pod(src);
    const dt = 1 / 30;
    for (let i = 0; i < steps; i++) {
      const sp = Math.hypot(vx, vy, vz) || 1;
      if (sp < M.vmax) { const a = M.accel * dt; vx += vx / sp * a; vy += vy / sp * a; vz += vz / sp * a; }
      vy -= M.gravity * dt;
      const nx = x + vx * dt, ny = y + vy * dt, nz = z + vz * dt;
      const hit = this._trace(x, y, z, nx, ny, nz, ctx, src.pilot);
      if (hit) return hit;
      x = nx; y = ny; z = nz;
      if (y < -20) return null;
    }
    return null;
  }

  // ---- FX plumbing -------------------------------------------------------
  _fireball(x, y, z, r0, r1, life) {
    const f = this.balls.find((s) => !s.s.visible);
    if (!f) return;
    f.x = x; f.y = y; f.z = z; f.r0 = r0; f.r1 = r1; f.life = life; f.t = 0;
    f.kick = null;
    f.s.visible = true;
    f.m.rotation = Math.random() * Math.PI * 2;
    this._heat(f, 0);
    return f;
  }

  _heat(f, u) {
    const r = f.r0 + (f.r1 - f.r0) * Math.sqrt(u);
    if (f.kick) {
      const k = 1 + 2.2*u;
      f.s.position.set(f.x + f.kick.x*k, f.y + f.kick.y*k - 4.9*f.t*f.t, f.z + f.kick.z*k);
      f.s.scale.set(r, r, 1);
      f.m.color.setRGB(8, 2.1-u, .3);
      f.m.opacity = 1-u;
      return;
    }
    f.s.position.set(f.x, f.y + u * 2.2, f.z);
    f.s.scale.set(r, r, 1);
    const hot = (1-u) ** 3;
    f.m.color.setRGB(1.3 + 5*hot, .15 + 1.65*hot, .025 + .52*hot);
    f.m.opacity = (1-u) ** 1.4;
  }
  _fxStep(dt) {
    for (const f of this.balls) {
      if (!f.s.visible) continue;
      f.t += dt;
      const u = f.t / f.life;
      if (u >= 1) { f.s.visible = false; continue; }
      this._heat(f, u);
    }
    if (this._lightT > 0) {
      this._lightT = Math.max(0, this._lightT - dt);
      this.light.intensity = PEAK * (this._lightT / FLASH) ** 2;
    }
  }
}
