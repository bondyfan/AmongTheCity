import { aroundCar, coverPlan, coverPose, coverHit, crossesCar } from './police-cover.js';
import { startFall, carBlow } from './npc-impact.js';
import { pedestrianContact, groundSpeed } from './pedestrian-impact.js';
import { VEHICLE_RANGE } from './patrol-recognition.js';
// ==========================================================================
// Policecops: the officers who get out of a stopped patrol car.
//
// WHEN. js/police.js parks a unit once it has caught up with a player who has
// stopped (or who was on foot to begin with) and calls deploy(). The driver
// gets out on the left, a partner on the right from two stars up.
//
// WHAT THEY DO, in order, and every step is something the player can see:
//
//   exit    roadside crews step out from their own seat. Other units
//           spend 0.6 s beside the door, turning towards you.
//   enter   roadside crews cross the sill and pull the door shut.
//   cover   round the car, crouch on the far side, peek over a low wing
//           or step past a corner. Return after each burst and when hit.
//   aim     the pistol comes up over 0.35 s (aimPose). Nothing is fired until
//           it is raised. Only the second tier adds a warning and reaction delay.
//   fire    bursts of two or three rounds, then a pause scaled by the tier's
//           rate. Only with a clear line (police.js's building test) and only
//           inside FIRE_R. Every round is a js/copfire.js trace.
//   chase   a player on foot who walks away from the car is followed on foot
//           and shot at on the move (with the moving scatter penalty).
//   back    you drove off, or got too far: they run back, get in, and the
//           unit drives again.
//   seize   at one star or on compliance at two or three, they approach the
//           player on foot or move to the driver's
//           door if you sit in a car. A man on foot who keeps moving with one
//           of them on him is brought down (onTackle); hold still for a second
//           with one beside you, or sit in a stopped car with one at the door,
//           and you are under arrest (onArrest).
//   down    run one over and he goes down for good (ragdoll pose, flat on the
//           road), and that is the crime of running down a person.
//   fists   punch one (js/combat.js through js/copfists.js) and he reels, is
//           knocked flat and gets up again, or dies of it: copFistStep owns
//           his body while that lasts, and his duty above waits.
//
// BODIES. Real citizen bodies from js/citizen.js in the Czech police uniform
// (wardrobe.js ROLES.police: navy fatigues, the yellow reflective vest, the
// peaked cap), each with a small pistol in the right hand. They are POOLED:
// at most POOL_N bodies are ever built (a body is a few milliseconds of
// geometry), and an officer who gets back in the car only hides his.
//
// Local, like the whole pursuit. Math.random is fine; tests inject `rnd`.
// ==========================================================================

import * as THREE from 'three';
import { makeCitizen } from './citizen.js';
import { avatarForRole } from './characters/cast.js';
import { clearWounds } from './characters/wounds.js';
import { AIR_CREW, FIRE_R, MAX_OFFICERS, FOOT_CY, CAR_CY } from './policetune.js';
import { fleeing, validTarget } from './police-orders.js';
import { equipOfficer } from './police-gear.js';
import { fitPatrol } from './police-surface.js';
import { sameLevel } from './levelsep.js';
import { hullPushOut } from './carhull.js';
import { ARRIVE_V } from './police-arrival.js';
import { COP_HP, copFistStep, copFistClear } from './copfists.js';
import { PatrolCrew } from './patrol-crew.js';

const POOL_N = MAX_OFFICERS;
const EXIT_T = 0.6;
const WALK_V = 2.4;             // m/s to cover
const RUN_V = 4.6;              // m/s back to the car, or after you
const TURN = 6;                 // 1/s heading smoothing
const AIM_IN = 1 / 0.35;        // aim blend per second
const COVER_DT = 0.28;           // s between cover re-picks
const SIGHT_DT = 0.3;           // s between line tests per officer
const CHASE_START = 24;         // m from the car past which a player on foot is followed
const CHASE_SHOOT = 30;         // m: inside this, with sight, a chasing officer stands and fires
const CHASE_HOLD = 9;           // m an officer on foot keeps off you
const LEASH = 150;              // m from the car past which they give up and go back
const RECALL_R = 22;            // m before boarding to resume a car chase
const RUNOVER_V = 4;            // m/s into the officer, measured at contact
const SEIZE_V = 6.3;            // m/s: after a man they mean to catch (a jog is 5.6)
const SEIZE_R = 1.5;            // m: close enough to lay hands on him
const CUFF_T = 1.0;             // s of him holding still beside an officer
const CUFF_CAR_T = 1.8;         // …or of his car standing with one at the door
const TACKLE_CD = 4;            // s before the same officer brings him down again
const GUN_Y = 1.42;             // m: muzzle height of a raised pistol
const GUN_FWD = 0.55;

const dist = (dx, dz) => Math.sqrt(dx * dx + dz * dz);
const angWrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

let _gunGeo = null, _gunMat = null;
function gunMesh() {
  if (!_gunGeo) {
    // A compact service pistol: slide and grip. Built along the hand bone's −y
    // (down the forearm), so a raised arm points it at the target.
    const slide = new THREE.BoxGeometry(0.032, 0.19, 0.045);
    slide.translate(0, -0.12, 0.03);
    const grip = new THREE.BoxGeometry(0.03, 0.05, 0.11);
    grip.translate(0, -0.05, -0.015);
    const pos = [], idx = [];
    for (const g of [slide, grip]) {
      const base = pos.length / 3;
      const p = g.attributes.position.array;
      for (let i = 0; i < p.length; i++) pos.push(p[i]);
      const ix = g.index.array;
      for (let i = 0; i < ix.length; i++) idx.push(ix[i] + base);
      g.dispose();
    }
    _gunGeo = new THREE.BufferGeometry();
    _gunGeo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    _gunGeo.setIndex(idx);
    _gunGeo.computeVertexNormals();
    _gunMat = new THREE.MeshStandardMaterial({ color: 0x17181a, roughness: 0.45, metalness: 0.6 });
  }
  const m = new THREE.Mesh(_gunGeo, _gunMat);
  m.castShadow = true;
  return m;
}

function defaultBody(avoid) {
  const look = { archetype: Math.random() < 0.2 ? 'f30' : 'm30', role: 'police' };
  if (avoid) {
    look.seed = Math.floor(Math.random()*0x100000000);
    if (avatarForRole('police',look.seed,look.archetype[0])===avoid.id)
      look.archetype = avoid.sex==='f' ? 'm30' : 'f30';
  }
  const c = makeCitizen(look);
  if (c.parts?.handR) {
    c.servicePistol = gunMesh();
    c.servicePistol.visible = false;
    c.parts.handR.add(c.servicePistol);
  }
  return c;
}

export class Officers {
  /**
   * { scene, gunfire, groundAt(x, z), los(ax, az, bx, bz), blocked(x, z),
   *   makeBody(), wanted, rnd }. All optional; a test passes stubs.
   */
  constructor(opts = {}) {
    this.scene = opts.scene ?? null;
    this.gunfire = opts.gunfire ?? null;
    this.groundAt = opts.groundAt ?? null;
    this.los = opts.los ?? null;
    this.blocked = opts.blocked ?? null;
    this._solid = (x,z) => this._blocked(x,z);
    this.makeBody = opts.makeBody ?? (this.scene ? defaultBody : null);
    this.onArrest = opts.onArrest ?? null;   // fn(officer): hands laid on a still player
    this.onTackle = opts.onTackle ?? null;   // fn(officer): a runner brought down
    this.wanted = opts.wanted ?? null;
    this.rnd = typeof opts.rnd === 'function' ? opts.rnd : Math.random;
    this._t = 0;
    this._rec = [];
    for (let i = 0; i < POOL_N; i++) this._rec.push(this._blank());
    this._bodies = [];            // built bodies not in use
    /** How many men each unit's car carries (the most it ever put out). A man
     *  down stays a record until the unit is dropped; the rest of the crew is
     *  this number less the dead, in the car or out of it. */
    this._crew = new Map();
    /** Officers currently out of their cars (read only, rebuilt per update). */
    this.out = [];
    this.stats = { deployed: 0, downs: 0 };
  }

  _blank() {
    return {
      free: true, unit: null, body: null, slot: 0, x: 0, z: 0, y: 0, heading: 0,
      state: '', stAt: 0, aimK: 0, nextShot: 0, burst: 0, walkT: 0, speed: 0,
      plan: null, phase: '', duck: 0, lean: 0, kick: 0, coverAt: 0, useEdge: false, restUntil: 0,
      sightAt: 0, sees: false, cuffT: 0, tackleAt: 0,
      hp: COP_HP, fist: null, gen: 0,
    };
  }

  /** How many officers of unit `u` are out of the car and on their feet. */
  count(u) {
    let n = 0;
    for (const r of this._rec) if (!r.free && r.unit === u && r.state !== 'down' && r.state !== 'aboard') n++;
    return n;
  }

  /** How many of unit `u`'s officers are down for good (their records stay). */
  dead(u) {
    let n = 0;
    for (const r of this._rec) if (!r.free && r.unit === u && r.state === 'down') n++;
    return n;
  }

  /** True when every officer of `u` who can still walk is back in the car. */
  allIn(u) {
    return this.count(u) === 0;
  }

  /**
   * True when nobody of `u`'s crew is left to drive: every man it ever put
   * out is down. Not "every record still held is down": a partner who walked
   * back to the car is freed from the records, and that read a car with a
   * live man at the wheel as a hearse (review, 25 Nov 2026).
   */
  allDown(u) {
    const crew = this._crew.get(u) ?? 0;
    return crew > 0 && this.dead(u) >= crew;
  }

  staffPatrol(u) {
    const car=u.car;
    if (!this.scene || !car.mesh?.userData?.carState || car.patrolCrew) return;
    const members=[];
    for (let i=0; i<POOL_N-AIR_CREW && members.length<2; i++) {
      const r=this._rec[i];
      if (!r.free) continue;
      const body=this._takeBody(members[0]?.body.avatar);
      if (!body) break;
      const slot=members.length;
      Object.assign(r,this._blank(),{free:false,unit:u,slot,body,gen:r.gen+1,
        hp:slot ? COP_HP : car.driver?.hp ?? COP_HP,
        casualty:slot ? {} : car.driver?.casualty ?? car.driver ?? {}});
      equipOfficer(body,'patrol');
      if (this.makeBody===defaultBody && body.patrol===undefined) body.patrol=fitPatrol(body);
      body.patrol?.assign(car);
      members.push(r);
    }
    if (!members.length) return false;
    this._crew.set(u,members.length);
    return new PatrolCrew(car,members,this.scene);
  }

  /**
   * Out of the car: `n` officers from unit `u` (whose `.car` is parked), or
   * as many of its crew as are still alive. Returns how many got out: 0 when
   * some are out already or nobody is left.
   */
  deploy(u, n, doors = null) {
    const car = u?.car;
    if (!car || this.count(u) > 0) return 0;
    if (car.patrolCrew) {
      const made=car.patrolCrew.deploy(n,doors);
      this.stats.deployed+=made;
      return made;
    }
    // a car that has lost nobody carries as many as the stars ask for (the
    // partner rode along at one star too); once a man is down, the crew is
    // what it was and the dead stay where they fell
    const dead = this.dead(u), known = this._crew.get(u) ?? 0;
    const crew = dead > 0 ? known : Math.max(known, n | 0);
    const want = Math.min(n, crew - dead, doors?.length ?? n);
    if (!(want > 0)) return 0;
    let made = 0;
    for (let k = 0; k < want; k++) {
      const r = this._rec.find((q, i) => i < POOL_N - AIR_CREW && q.free);
      if (!r) break;
      const h = car.heading ?? 0;
      const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
      r.door = doors?.[k] ?? {along:.35, across:(k ? 1 : -1)*((car.wid ?? 1.8)/2+.45)};
      r.free = false; r.unit = u; r.slot = k;
      r.x = car.x + rx*r.door.across + fx*r.door.along;
      r.z = car.z + rz*r.door.across + fz*r.door.along;
      r.y = this._ground(r.x, r.z, car.y ?? 0);
      r.heading = h; r.state = 'exit'; r.stAt = this._t + EXIT_T + k * 0.25;
      r.aimK = 0; r.nextShot = 0; r.burst = 0; r.speed = 0; r.walkT = this.rnd() * 6;
      r.plan = null; r.phase = ''; r.useEdge = false;
      r.duck = r.lean = r.kick = r.restUntil = 0;
      r.coverAt = 0; r.sightAt = 0; r.sees = false; r.cuffT = 0; r.tackleAt = 0;
      // Identity survives boarding and redeployment, but not reuse of
      // the pooled officer record by a different patrol.
      const crewIds = car.crewIds ??= [car.driver?.casualty ?? car.driver ?? {}, {}];
      r.casualty = crewIds.find(id => !this._rec.some(o => !o.free && o !== r && o.casualty === id));
      r.hp = COP_HP; r.fist = null; r.gen++;     // a new man in a pooled record
      r.body = this._takeBody();
      if (r.body) equipOfficer(r.body, u.kind ?? 'patrol');
      r.body?.patrol?.assign(car);
      this._pose(r, 0);
      made++;
    }
    this.stats.deployed += made;
    if (made > 0) this._crew.set(u, Math.max(crew, made + dead));
    return made;
  }

  // The ropes own dedicated slots. The same record, body and health transfer
  // to foot pursuit when the flight controller releases the rope.
  rappel(unit, slot, line) {
    const r = this._rec[POOL_N - AIR_CREW + slot];
    if (!r || (!r.free && (r.unit !== unit || r.state !== 'aboard'))) return null;
    if (r.free) {
      Object.assign(r, this._blank(), {
        free: false, unit, slot, casualty: {}, gen: r.gen + 1, body: this._takeBody(),
      });
      if (r.body) equipOfficer(r.body, 'tactical');
      this.stats.deployed++;
    }
    Object.assign(r, { state: 'rappel', heading: line.heading, landingY: line.ground });
    if (r.body) r.body.group.visible = true;
    if (r.body?.servicePistol) r.body.servicePistol.visible = false;
    return r;
  }

  /** Everyone of `u` back to the car. */
  recall(u) {
    for (const r of this._rec) {
      if (r.free || r.unit !== u || r.state === 'down' || r.state === 'back') continue;
      if (u.car?.patrolCrew) u.car.patrolCrew.recall(r);
      else r.state = 'back';
    }
  }

  cancelRappel(r) {
    if (r.state !== 'rappel') return;
    // Keep the wounded crew aboard for a second approach. Invalidate old
    // target handles while their bodies are inside the helicopter.
    r.state = 'aboard';
    r.gen++;
    copFistClear(r);
    if (r.body) r.body.group.visible = false;
  }

  // The patrol slot can be reused immediately. Its dismounted officers
  // keep their own bodies, health and identity and have no car to recall.
  leaveVehicle(u) {
    for (const r of this._rec) {
      if (r.free || r.unit !== u) continue;
      r.unit = {
        kind:u.kind, dismounted:true, hull:u.car,
        clearTarget:(x,z,ctx) => {
          const d = dist(ctx.px-x,ctx.pz-z);
          return d < FIRE_R + 10 && (ctx.roadView ? ctx.roadView({x,y:r.y,z},d) : !this.los || this.los(x,z,ctx.px,ctx.pz,d));
        },
      };
      if (r.state === 'back') r.state = 'chase';
      r.plan = null;
      r.body?.patrol?.assign(null);
    }
  }

  /** Gone this instant (the unit's car is being deleted). */
  dropUnit(u) {
    u.car?.patrolCrew?.dispose();
    for (const r of this._rec) if (!r.free && r.unit === u) this._free(r);
    for (let i = this.out.length - 1; i >= 0; i--) {
      if (this.out[i].free) this.out.splice(i, 1);
    }
    this._crew.delete(u);
  }

  reset() {
    for (const u of this._crew.keys()) u.car?.patrolCrew?.dispose();
    for (const r of this._rec) if (!r.free) this._free(r);
    this._crew.clear();
    this.out.length = 0;
  }

  _free(r) {
    r.fall = null;
    r.body?.releaseFall?.();
    copFistClear(r);
    if (r.body) {
      clearWounds(r.body.group);
      r.body.patrol?.assign(null);
      r.body.group.visible = false;
      r.body.standPose?.();
      r.body.group.rotation.set(0, 0, 0);
      this._bodies.push(r.body);
    }
    r.body = null; r.unit = null; r.free = true; r.state = '';
    r.landingY = null;
  }

  _takeBody(avoid) {
    const pool=this._bodies;
    let i=pool.length-1;
    if (avoid && pool[i]?.avatar?.id===avoid.id) {
      // Prefer different faces without exceeding the shared body pool.
      const other=pool.findLastIndex(b=>b.avatar?.id!==avoid.id);
      if (other>=0) i=other;
      else if (pool.length<this._rec.filter(r=>r.free).length) i=-1;
    }
    if (i>=0) {
      const b = i===pool.length-1 ? pool.pop() : pool.splice(i,1)[0];
      b.group.visible = true;
      return b;
    }
    if (!this.makeBody) return null;
    let b = null;
    try { b = this.makeBody===defaultBody ? defaultBody(avoid) : this.makeBody(); }
    catch (err) { console.warn('[policecops] body:', err); }
    if (b && this.scene && b.group && !b.group.parent) this.scene.add(b.group);
    return b;
  }

  _ground(x, z, fb) {
    if (!this.groundAt) return fb;
    try {
      const y = this.groundAt(x, z);
      return Number.isFinite(y) ? y : fb;
    } catch (e) { return fb; }
  }

  /**
   * ctx = { t, px, pz, py, pcar, onFoot, pspeed, tier, down }.
   * `t` is police.js's clock (absolute deadlines), `down` whether the player is
   * dead (nobody shoots a body).
   */
  update(dt, ctx) {
    this._t = ctx.t;
    this.out.length = 0;
    const tier = ctx.tier;
    for (const r of this._rec) {
      if (r.free) continue;
      const u = r.unit, car = u?.car;
      if (u?.dismounted) {
        if (dist(r.x-ctx.px,r.z-ctx.pz) > LEASH) { this._free(r); continue; }
        if ((!tier || ctx.down) && r.state !== 'down') {
          this._runOver(r,ctx,dt);
          if (r.state==='down') { this.out.push(r); continue; }
          if (u.hull?.mesh?.parent && sameLevel(r.y,u.hull.y)) hullPushOut(r,.34,u.hull);
          r.sees = false;
          r.aimK = r.speed = 0;
          this._pose(r,dt);
          this.out.push(r);
          continue;
        }
      } else if (!car && (u?.kind !== 'transport' || tier?.stars !== 5 || ctx.down)) { this._free(r); continue; }
      const patrol=car?.patrolCrew;
      if (patrol && (r.state==='exit' || r.state==='enter')) {
        patrol.advance(r,dt,this);
        continue;
      }
      if (r.state === 'aboard') {
        if (!patrol && u?.damage>=1) this._free(r);
        continue;
      }
      // Creating three.js resources consumes random UUIDs. Wait until
      // deployment has picked the whole crew and their starting strides.
      if (this.makeBody === defaultBody && r.body && r.body.patrol === undefined &&
          (u.kind ?? 'patrol') === 'patrol') {
        r.body.patrol = fitPatrol(r.body);
        r.body.patrol?.assign(car);
      }
      this.out.push(r);
      if (r.state === 'rappel') continue;
      if (tier?.stars >= 4) {
        r.cuffT = 0;
        if (r.state === 'seize') r.state = 'chase';
      }
      if (r.fall) {
        const done=r.fall(dt);
        r.x=r.body.group.position.x; r.z=r.body.group.position.z;
        if (done) r.fall=null;
        continue;
      }
      // a man the player's fists put down falls and is laid out by copfists.js
      if (r.fist?.dead) { copFistStep(r, this._t, dt, ctx); continue; }
      if (r.state === 'down') continue;
      this._runOver(r, ctx, dt);
      if (r.state === 'down') { copFistClear(r); continue; }   // the car wins over a fist
      if (r.fist) {
        const recoil = r.fist.mode === 'stun' && r.plan;
        r.phase = 'return';
        r.kick = 0;
        r.lean = recoil ? r.lean * Math.max(0, 1-dt*12) : 0;
        r.duck = recoil ? Math.max(r.duck, Math.min(.78, r.duck + dt*2.8)) : 0;
        if (copFistStep(r, this._t, dt, ctx, (x, z) => this._blocked(x, z))) {
          // The hit clip owns the upper body. Keep the bent knees under
          // it instead of standing up for the duration of the flinch.
          if (recoil && r.body) coverPose(r.body, r);
          continue;
        }
      }
      this._step(r, dt, ctx, tier, car);
      if (r.state==='enter') this.out.pop();
    }
  }

  _runOver(r, ctx, dt = 0) {
    const c = ctx.pcar;
    if (!c || groundSpeed(c) < RUNOVER_V || !sameLevel(c.y,r.y)) return;
    const hit = pedestrianContact(c,r,Math.min(dt,.1));
    if (!hit || hit.impact < RUNOVER_V) return;
    r.state = 'down'; r.aimK = r.hp = 0;
    this.stats.downs++;
    r.fall=startFall(r,carBlow(c),this.world,r.y);
    if (r.body && !r.fall) {
      r.body.ragdollPose?.();
      r.body.group.rotation.set(-Math.PI / 2 * 0.96, c.heading ?? 0, 0, 'YXZ');
      r.body.group.position.y = r.y + 0.18;
    }
    // run down for good: killing a policeman, three stars (js/wanted.js), and
    // the police are their own witness (js/crimelaw.js `always`)
    try { this.wanted?.add?.('zabiti_policisty', undefined, r.casualty); } catch (e) { /* the HUD is not the street */ }
  }

  _step(r, dt, ctx, tier, car) {
    const t = this._t;
    // The parked crew's view is sampled by Police. A dismounted air crew
    // can also establish its own line of sight from the ground.
    const lost = ctx.seen === false && (!!car || ctx.unidentified || !r.unit.clearTarget(r.x,r.z,ctx));
    const px = lost ? ctx.fix?.x ?? r.x : ctx.px, pz = lost ? ctx.fix?.z ?? r.z : ctx.pz;
    const dP = dist(px - r.x, pz - r.z);
    const dCarP = car ? dist(px - car.x, pz - car.z) : 0;
    const pcar = lost ? null : ctx.pcar;

    // ---- leaving? -------------------------------------------------------
    const duty = r.unit.cordon;
    if (!duty && r.state === 'cordon') r.state = 'cover';
    if (car && !duty && r.state !== 'back' && r.state !== 'exit') {
      const leaving = (pcar && Math.abs(pcar.speed ?? 0) >= ARRIVE_V && dCarP > RECALL_R)
        || dCarP > LEASH || ctx.down || !tier || (!lost && !ctx.onFoot && !pcar);
      if (leaving) r.state = 'back';
    }

    let goX = r.x, goZ = r.z, v = 0;
    let wantAim = false, low = 0, lean = 0;
    if (r.state === 'exit') {
      if (t >= r.stAt) r.state = 'cover';
    } else if (r.state === 'back') {
      const h = car.heading ?? 0;
      const fx = -Math.sin(h), fz = -Math.cos(h), rx = -fz, rz = fx;
      goX = car.x + rx*r.door.across + fx*r.door.along;
      goZ = car.z + rz*r.door.across + fz*r.door.along;
      v = RUN_V;
      if (car.patrolCrew) {
        if (dist(goX-r.x,goZ-r.z)<.10) {
          v=0;
          if (!car.patrolCrew.motion && Math.abs(car.speed)<.35) {
            car.patrolCrew.begin(r,false);
            return;
          }
        }
      } else if (dist(goX - r.x, goZ - r.z) < 0.6) {
        // A surviving partner takes the driver's seat on the way back.
        if (this.dead(r.unit) && car.crewIds?.[1] === r.casualty) {
          car.crewIds.reverse();
          if (car.driver) car.driver.casualty = r.casualty;
        }
        this._free(r);
        return;
      }
    } else if (duty) {
      r.state = 'cordon';
      const post = duty.post(r, dt);
      goX = post.x; goZ = post.z; v = post.speed;
    } else if (ctx.unidentified || lost) {
      // The patrol already checked this driver. Hold position without
      // approaching the driver's door, aiming or starting an arrest.
      r.state = 'cover';
      r.cuffT = 0;
    } else if (tier?.stars === 1 || (tier?.stars <= 3 && !fleeing(ctx) && !ctx.shooting)) {
      // ---- they want him alive: straight at him, hands free ----
      r.state = 'seize';
      let tx = px, tz = pz;
      if (pcar) {
        // the driver's door: left of the nose, right of dir(h) being (cos h, -sin h)
        const h = pcar.heading ?? 0, off = (pcar.wid ?? 1.8) / 2 + 0.75;
        tx = pcar.x - Math.cos(h) * off; tz = pcar.z + Math.sin(h) * off;
      }
      // the partner comes up beside the first man, not through him
      if (r.slot) { const a = Math.atan2(tx - r.x, tz - r.z) + Math.PI / 2; tx += Math.sin(a) * 0.8; tz += Math.cos(a) * 0.8; }
      const dT = dist(tx - r.x, tz - r.z);
      // (the last metres at a walk only if he is standing: a man walking away
      // is still caught up with)
      if (dT > SEIZE_R * 0.6) {
        goX = tx; goZ = tz;
        v = dT > 4 ? SEIZE_V : Math.min(SEIZE_V, Math.max(WALK_V, pcar ? 0 : (ctx.pspeed || 0) + 1.6));
      }
      const still = !fleeing(ctx) && !ctx.shooting;
      if (dT < SEIZE_R && !ctx.down && sameLevel(r.y, ctx.py) &&
          (ctx.roadView ? ctx.roadView(r,dP) : !this.los || this.los(r.x,r.z,px,pz,dP))) {
        if (!still && !pcar && this.onTackle && t >= r.tackleAt) { r.tackleAt = t + TACKLE_CD; this.onTackle(r); }
        r.cuffT = still ? r.cuffT + dt : Math.max(0, r.cuffT - dt * 2);
        if (r.cuffT >= (pcar ? CUFF_CAR_T : CUFF_T)) { r.cuffT = 0; this.onArrest?.(r); }
      } else r.cuffT = Math.max(0, r.cuffT - dt);
    } else {
      r.cuffT = 0;
      if (r.state === 'seize') r.state = 'cover';
      // cover, or on foot after you
      if (!car || ((ctx.onFoot || ctx.pspeed < ARRIVE_V) && dCarP > CHASE_START) || dCarP < 3.5 ||
          (tier.stars >= 3 && dP < 4)) r.state = 'chase';
      else if (r.state === 'chase' && dCarP >= 4 && dCarP < CHASE_START - 6) r.state = 'cover';
      const spot = r.state === 'cover' ? this._cover(r, car, px, pz) : null;
      if (!spot) {
        // If a wall rules out both positions, keep pursuing in the open.
        // Run to get in range, then STOP and shoot: a policeman firing on the
        // run hits nothing and looks like it. Out of range the gun stays down.
        const behindCar = car && crossesCar(car,r,{x:px,z:pz});
        if ((behindCar || !r.sees || dP >= CHASE_SHOOT) && (dP > CHASE_HOLD || behindCar)) {
          goX = px; goZ = pz; v = dP > CHASE_SHOOT + 10 ? RUN_V : WALK_V;
        }
        wantAim = v < RUN_V && !behindCar;
      } else {
        goX = spot.x; goZ = spot.z;
        const remaining = dist(goX-r.x,goZ-r.z);
        const peeking = r.phase === 'peek';
        if (remaining > .08) v = remaining > 1.6 ? RUN_V : WALK_V;
        if (v !== RUN_V) low = peeking ? Math.min(1,.17+remaining) : Math.max(.68,1-remaining*.38);
        if (peeking) {
          wantAim = remaining < .46;
          lean = r.plan.lean*.14*r.aimK;
        }
      }
      wantAim = wantAim && dP < FIRE_R + 10;
    }

    // ---- feet ----------------------------------------------------------
    if (r.state !== 'cover') {
      r.plan = null; r.phase = ''; r.coverAt = 0; r.useEdge = false;
    }
    const hull=car ?? (r.unit.dismounted && r.unit.hull?.mesh?.parent && sameLevel(r.y,r.unit.hull.y) ? r.unit.hull : null);
    if (!car && hull) hullPushOut(r,.34,hull);
    if (hull && v > 0) {
      const waypoint = aroundCar(hull,r,{x:goX,z:goZ},this._solid);
      goX = waypoint.x; goZ = waypoint.z;
    }
    const mx = goX - r.x, mz = goZ - r.z, md = dist(mx, mz);
    let moved = 0;
    if (v > 0 && md > 0.05) {
      const step = Math.min(md, v * dt);
      let nx = r.x + mx / md * step, nz = r.z + mz / md * step;
      // Give a crowd of officers room to form a ring instead of stacking
      // every body on the same spot in front of the driver.
      if (r.state === 'seize') {
        for (const o of this._rec) {
          if (o.free || o === r || o.state === 'down' || o.state==='aboard' || !sameLevel(r.y, o.y)) continue;
          const dx = nx - o.x, dz = nz - o.z;
          if (dx * dx + dz * dz >= 0.64) continue;
          const gap = dist(dx, dz) || 0.01;
          const push = Math.min(step, 0.8 - gap) / gap;
          nx += dx * push; nz += dz * push;
        }
      }
      const to = { x: nx, z: nz };
      if (!this._blocked(nx, nz) && (!hull || !crossesCar(hull,to,to,.2) || crossesCar(hull,r,r,.2))) {
        moved = dist(nx - r.x, nz - r.z);
        r.x = nx; r.z = nz;
      }
    }
    r.speed = dt > 0 ? moved / dt : 0;
    r.walkT += moved * 1.6;
    r.y = this._ground(r.x, r.z, r.y);

    // ---- facing: towards you while aiming, else where the feet go ---------
    let want = r.heading;
    if (duty && !moved) want = duty.heading(r);
    else if (wantAim || (r.plan && v < RUN_V) || r.state === 'exit' || (r.state === 'seize' && dP < 3)) want = Math.atan2(-(px - r.x), -(pz - r.z));
    else if (moved > 0) want = Math.atan2(-mx, -mz);
    r.heading = angWrap(r.heading + angWrap(want - r.heading) * Math.min(1, TURN * dt));

    // ---- sight and the gun ----------------------------------------------
    // (an officer running you down has you in sight as much as one aiming)
    r.duck += Math.max(-dt*3.2, Math.min(dt*4, low-r.duck));
    r.lean += (lean-r.lean)*Math.min(1,dt*10);
    r.kick = Math.max(0,r.kick-dt*6);
    const look = wantAim || r.state === 'seize';
    if (!look) { r.sees = false; r.sightAt = 0; }
    else if (t >= r.sightAt || (car && dP <= VEHICLE_RANGE)) {
      r.sightAt = t + SIGHT_DT;
      r.sees = sameLevel(r.y,ctx.py,dP) && (car
        ? (ctx.roadView ? ctx.roadView(r,dP) : !this.los || this.los(r.x,r.z,px,pz,dP))
        : r.unit.clearTarget(r.x, r.z, ctx));
      if (r.sees) r.observedAt = t;
    }
    const aimNow = wantAim && ctx.canFire === true && validTarget(ctx) && r.sees && sameLevel(r.y, ctx.py, dP);
    r.aimK += (aimNow ? AIM_IN : -AIM_IN) * dt;
    if (r.aimK < 0) r.aimK = 0; else if (r.aimK > 1) r.aimK = 1;
    if (!aimNow) {
      r.nextShot = 0;
      if (wantAim && r.plan && !r.sees) r.phase = 'return';
    } else if (r.aimK >= 0.95) {
      if (r.nextShot === 0) {
        // THE TELEGRAPH: the gun is up and has been seen before anything flies
        r.nextShot = t + (tier.stars >= 4 ? 0 : tier.react + this.rnd() * 0.4);
        r.burst = 2 + (this.rnd() < 0.4 ? 1 : 0);
      } else if (t >= r.nextShot && dP < FIRE_R && (!r.plan || (r.duck < .3 && !v))) {
        this._fire(r, ctx, tier);
      }
    }
    this._pose(r, dt);
    if (r.state === 'cordon') duty.pose(r);
  }

  _fire(r, ctx, tier) {
    const g = this.gunfire;
    const h = r.heading;
    const fx = -Math.sin(h), fz = -Math.cos(h);
    const sx = r.x + fx * GUN_FWD - fz * 0.12, sz = r.z + fz * GUN_FWD + fx * 0.12;
    const origin = _tip.set(sx,r.y+GUN_Y-r.duck*.48,sz);
    // The hand socket tracks the last displayed pose, including the lean.
    if (r.body?.servicePistol?.isObject3D && r.body.servicePistol.visible && !r.body.state?.far) {
      const tip = r.body.servicePistol.localToWorld(_muzzle.set(0,-.215,.03));
      if (tip.distanceToSquared(origin) < .25) origin.copy(tip);
    }
    const centre = ctx.onFoot ? (ctx.py ?? r.y) + FOOT_CY : (ctx.pcar.y ?? r.y) + CAR_CY;
    const dir = _dir.set(ctx.px, centre, ctx.pz).sub(origin);
    const length = dir.length();
    const car = r.unit.car;
    // Check from behind the muzzle too, before a long reach can bypass
    // the edge of a window or the rear pillar.
    dir.normalize();
    const shoulder = _shoulder.copy(origin).addScaledVector(dir,-GUN_FWD);
    if ((car && coverHit(car,shoulder,dir,length+GUN_FWD) < length+GUN_FWD) ||
        (car && this.los && !this.los(origin.x,origin.z,ctx.px,ctx.pz,length)) ||
        (!car && !r.unit.clearTarget(origin.x, origin.z, ctx))) {
      // A low bonnet may work on level ground but not on a slope.
      if (r.plan?.over) r.useEdge = true;
      r.coverAt = r.nextShot = 0; r.phase = 'return';
      return;
    }
    let tgt = null;
    if (ctx.onFoot) { _foot.x = ctx.px; _foot.z = ctx.pz; _foot.y = ctx.py; _foot.speed = ctx.pspeed; tgt = _foot; }
    else if (ctx.pcar) { _carT.car = ctx.pcar; _carT.speed = Math.abs(ctx.pcar.speed ?? 0); tgt = _carT; }
    if (!g || !tgt || g.vitals?.down?.()) return;
    if (g.shoot(origin.x, origin.y, origin.z, tgt, r.speed > 0.3, tier.acc, tier.dmg, false, car, { shoulder }) === 'blocked') {
      r.phase = 'return';
      r.nextShot = this._t + .25;
      return;
    }
    r.kick = 1;
    r.burst--;
    if (r.burst > 0) r.nextShot = this._t + 0.3 + this.rnd() * 0.2;
    else if (r.plan) {
      r.phase = 'return';
      r.restUntil = this._t + (.72 + this.rnd()*.55)/tier.rate;
      r.nextShot = 0;
    } else {
      r.burst = 2 + (this.rnd() < 0.4 ? 1 : 0);
      r.nextShot = this._t + (1.0 + this.rnd() * 0.9) / tier.rate;
    }
  }

  _cover(r, car, px, pz) {
    const t = this._t;
    if (t >= r.coverAt) {
      r.coverAt = t + COVER_DT;
      const plan = coverPlan(car,r,px,pz,this._solid);
      const changed = !!plan !== !!r.plan || (plan && (
        plan.side !== r.plan.side || plan.sign !== r.plan.sign ||
        dist(plan.hide.x-r.plan.hide.x, plan.hide.z-r.plan.hide.z) > .6));
      if (changed) {
        r.phase = plan ? 'return' : '';
        r.nextShot = 0;
      }
      r.plan = plan;
    }
    const plan = r.plan;
    if (!plan) return null;
    if (r.phase === 'return' && dist(plan.hide.x-r.x,plan.hide.z-r.z) < .12) {
      r.phase = 'hide';
      r.restUntil = Math.max(r.restUntil,t+.38+r.slot*.23);
    }
    if (r.phase === 'hide' && t >= r.restUntil) r.phase = 'peek';
    return r.phase === 'peek' ? plan.peek : plan.hide;
  }

  _blocked(x, z) {
    if (!this.blocked) return false;
    try { return !!this.blocked(x, z); } catch (e) { return false; }
  }

  _pose(r, dt) {
    const b = r.body;
    if (!b) return;
    b.group.position.set(r.x, r.y, r.z);
    b.group.rotation.y = r.heading;
    const run = r.speed > 3 ? 1 : 0;
    b.walk?.(r.walkT, Math.min(1.3, r.speed / 1.4), run, r.speed);
    // Keep both hands together at chest height between peeks. Lower the
    // upper arms and fold the elbows, then extend into the normal aim.
    const ready = Math.max(r.aimK, Math.min(1,r.duck*4));
    const guard = r.plan ? Math.max(0,1-r.aimK/.9) : 0;
    if (b.servicePistol) b.servicePistol.visible = ready > 0;
    // A zero blend also releases the shoulder angles left over from aiming.
    b.aimPose?.(ready, .24*r.kick+.44*r.duck-.1-.91*guard);
    if (ready > 0) {
      if (guard && b.parts?.elbowR && b.parts.elbowL) {
        b.parts.elbowR.rotation.x += .69*guard*ready;
        b.parts.elbowL.rotation.x += .69*guard*ready;
      }
      coverPose(b,r);
      b.fist?.(ready);
    }
  }

  dispose() {
    this.reset();
    for (const b of this._bodies) {
      b.patrol?.dispose();
      b.dispose?.();
    }
    this._bodies.length = 0;
  }
}

const _tip = new THREE.Vector3(), _muzzle = new THREE.Vector3();
const _dir = new THREE.Vector3(), _shoulder = new THREE.Vector3();
const _foot = { foot: true, x: 0, y: 0, z: 0, speed: 0 };
const _carT = { foot: false, car: null, speed: 0 };

export default Officers;
