// ---- Saab JAS 39 Gripen: the fourth way through the world ----
// Boots, car, helicopter — and now something that crosses the whole 110 km
// world in under four minutes. The airframe is the one the Czech Air Force
// actually flies (14 of them out of Čáslav): a single-engine delta-canard,
// 14.1 m long, 8.4 m span, Mach 2 in clean air. That is 2 470 km/h, which is
// what the brief asked for with room to spare.
//
// The flight model is deliberately NOT the helicopter's. A helicopter is a mass
// hanging under a thrust vector and it can sit still in the air; a fighter is a
// dart that has to keep moving or it falls out of the sky. So velocity here
// simply follows the NOSE, and everything interesting comes from three real
// relationships:
//
//   • Top speed is not a constant, it is where thrust meets drag — and drag
//     scales with air density. At sea level this jet tops out around 1 400 km/h;
//     it takes ~10 km of altitude to see 2 400. Climbing is therefore not
//     decoration, it is how you go fast, which is exactly how the real thing
//     behaves.
//   • The stick commands BODY rates, not world angles. Pull, and the nose goes
//     toward the CANOPY — which upright is a climb and banked is a turn. That
//     is why you roll before you pull, and it is the one thing that makes an
//     aircraft feel like an aircraft rather than a car with altitude.
//   • Control authority scales with airspeed. Parked on the apron the stick
//     does nothing; below rotation speed you cannot lift the nose.
//
// Convention (ARCHITECTURE.md), identical to helicopter.js: heading 0 faces −z
// (north); a mesh authored facing −z and yawed by `heading` travels along
// (−sin h, −cos h). +x rotation lifts the nose, +z rotation lifts the right
// flank, so nose-down is NEGATIVE pitch and a right bank is NEGATIVE roll.
//
// ctl = { pitch, roll, yaw, throttle, brake }, each −1..1 and all optional:
//   pitch +1 = stick back (nose UP — this is an aircraft, not a car)
//   roll  +1 = bank right, yaw +1 = rudder right (nosewheel on the ground)
//   throttle 0..1, past AB_GATE the afterburner lights
//   brake +1 = wheel brakes (ground) / airbrake (in flight)
//
// Allocation discipline matches the rest of the engine: geometry and materials
// are built once and shared by every airframe. Collision probes are reused.

import { fighterImpact } from './aircraft-impact.js';
import { gripen } from './airframes/gripen.js';
import * as THREE from 'three';

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const TAU = Math.PI * 2;
const angWrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

// ---- flight tunables ------------------------------------------------------
// Chosen so the numbers a pilot would recognise fall out of the physics rather
// than being clamped on top of it.
// Thrust is quoted the way a pilot feels it: in g. A light fighter at full
// reheat pulls a little over 1 g down the runway, which is what makes the
// take-off roll a few hundred metres rather than a catapult shot — the first
// cut of these numbers was 4.5 g and rotated after 77 m, which is a cartoon.
const THRUST_DRY = 5.5;        // m/s² (0.56 g) at full military power
const THRUST_AB = 11;          // m/s² (1.12 g) with the afterburner lit
const AB_GATE = 0.86;          // throttle past this opens the burner
const V_MAX = 690;             // m/s hard ceiling (2 484 km/h ≈ Mach 2.01)
const SCALE_H = 8500;          // m — density scale height, drag ∝ exp(−y/H)
// drag constant set from the sea-level top speed: at ρ₀ the jet balances
// THRUST_AB at ~389 m/s (1 400 km/h), which is about right for a clean Gripen
// down low. Everything above that has to be bought with altitude — at 11 km
// the same thrust balances 743 m/s, so the V_MAX cap is what you actually meet.
const DRAG_K = THRUST_AB / (389 * 389);
const V_ROTATE = 70;           // m/s (252 km/h) — nose comes up here
const V_STALL = 52;            // m/s (187 km/h) — below this the wing quits
const G = 9.81;
const PITCH_RATE = 1.15;       // rad/s at full authority (~66°/s)
const ROLL_RATE = 3.6;         // rad/s (~206°/s) — a Gripen is very quick in roll
const YAW_RATE_AIR = 0.35;     // rudder is for trim, not for turning
const GND_STEER = 0.9;         // nosewheel authority, scaled down with speed
const ROLL_FRICTION = 0.9;     // m/s² rolling resistance on the tarmac
const BRAKE_DECEL = 6.5;       // m/s² wheel brakes
const AIRBRAKE = 9;            // m/s² of extra drag with the boards out
const GEAR_H = 1.35;           // m from the ground to the fuselage centreline
const AOA_LIFT = 0.9;          // how hard the wing pulls the velocity to the nose
const SINK_RATE = 14;          // m/s of sag when the wing has nothing to bite
const MACH1 = 340;             // m/s at altitude — near enough for a game
const SHOCK_T = 0.7;           // s the vapour cone lives

const shockGeo = new THREE.ConeGeometry(4.6, 9, 20, 1, true).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
const vapourGeo = new THREE.PlaneGeometry(0.9, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5);
// vapour, not fire: white, thin, lit from nowhere, and visible from inside as
// well as out (the chase camera sits behind the open end of the cone)
const shockMat = new THREE.MeshBasicMaterial({ color: 0xeaf2ff, transparent: true,
  opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
// Wingtip vapour. Same white as the shock cone because it is the same physics —
// air dropped below its dew point by the pressure the wing is making — just
// continuous instead of a single event.
const vapourMat = new THREE.MeshBasicMaterial({ color: 0xf2f6ff, transparent: true,
  opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });

export function makeFighterMesh() {
  const model = gripen();
  const { group, body } = model;
  // The shock cone: a vapour collar that flares off the airframe as it goes
  // through Mach 1. Real ones are a condensation cloud in the low-pressure
  // region behind the shock, which is why this is a cone opening BACKWARDS
  // from the nose and not a ring around it — and why it lasts under a second.
  const shock = new THREE.Mesh(shockGeo, shockMat.clone());
  shock.visible = false;
  body.add(shock);

  // Wingtip vortices: the white ribbons that spill off the tips when a fighter
  // is pulling hard. They are not decoration — they are the visible evidence
  // of the wing working, which is why they belong to the TURN and not to the
  // speed. One per tip, each with its own material so they can fade together
  // without the shared-material trick fighting the shock cone.
  const vapour = [];
  for (const side of [-1, 1]) {
    const v = new THREE.Mesh(vapourGeo, vapourMat.clone());
    v.position.set(side * 4.1, -0.16, 4.6);
    v.visible = false;
    body.add(v);
    vapour.push(v);
  }

  group.userData.kind = 'fighter';
  return { ...model, shock, vapour };
}

// Where the pilot sits, in the airframe's local frame — under the canopy, on
// the centreline. Single-seat: the JAS-39C has one bang seat and index 1 simply
// gets the same place, because there is nowhere else to put a passenger.
// player.js dispatches to this the same way it does the helicopter's.
export function seatAnchor(jet, i = 0) {
  return { x: 0, y: 0.34, z: -3.5 };
}

export class Fighter {
  constructor(scene, x, z, heading = 0, world = null) {
    this.scene = scene;
    const m = makeFighterMesh();
    this.model = m;
    this.mesh = m.group;
    this._body = m.body;
    this._gear = m.gear;
    this._burner = m.burner;
    this._shock = m.shock;
    this._vapour = m.vapour;
    this._previous = {};
    this._supported = false;
    this.impact = null;
    this.shockT = 0;                   // seconds left of the vapour cone
    this.gLoad = 0;                    // how hard the wing is working, 0..1

    this.x = x;
    this.y = (world?.heightAt?.(x, z) ?? 0) + GEAR_H;
    this.z = z;
    this.heading = heading;
    this.pitch = 0; this.roll = 0;     // BODY angles, mesh sign convention
    this.speed = 0;                    // m/s along the nose — a jet does not
                                       // fly sideways, so a scalar is honest
    this.throttle = 0;
    this.airborne = false;
    this.vy = 0;                       // vertical rate, m/s
    this._supersonic = false;
    this.justWentSupersonic = false;
    // player.js walks to a door point offset by half the vehicle's width: the
    // fuselage, not the 8.4 m wingspan, or the pilot would board from out over
    // the wing. `len` is the real one — nothing depends on it but the HUD.
    this.wid = 2.4; this.len = 14.1;
    this.seats = [];                   // the boarding registry, like every vehicle

    this.mesh.position.set(x, this.y, z);
    this.mesh.rotation.y = heading;
    scene.add(this.mesh);
  }

  /** Airspeed in km/h — what the HUD wants. */
  get kmh() { return this.speed * 3.6; }
  /** Is the burner lit? (audio + HUD) */
  get reheat() { return this.throttle > AB_GATE; }

  // update(dt, ctl, world) — `world` needs heightAt(x,z), like the helicopter,
  // which keeps this testable against a stub.
  update(dt, ctl, world) {
    dt = Math.min(dt, 1 / 20);         // a tab-return spike must not teleport us
    this.impact = null;
    const prev = this._previous;
    if (this.damage>=1) ctl=this.speed>0 ? {brake:1} : null;
    prev.x = this.x; prev.y = this.y; prev.z = this.z;
    prev.pitch = this.pitch; prev.roll = this.roll; prev.heading = this.heading;
    const pIn = clamp(ctl?.pitch ?? 0, -1, 1);
    const rIn = clamp(ctl?.roll ?? 0, -1, 1);
    const yIn = clamp(ctl?.yaw ?? 0, -1, 1);
    const brake = clamp(ctl?.brake ?? 0, 0, 1);
    // throttle is a lever, not a button: it takes about a second to swing
    const want = this.damage>=1 ? 0 : clamp(ctl?.throttle ?? 0, 0, 1);
    this.throttle += clamp(want - this.throttle, -dt * 1.6, dt * 1.6);

    const ground = (world?.heightAt?.(this.x, this.z) ?? 0) + GEAR_H;

    // ---- thrust and drag -------------------------------------------------
    // Top speed is where these two meet, and drag thins out with altitude —
    // so the climb IS the throttle. Everything about how this jet feels fast
    // comes from these three lines.
    const rho = Math.exp(-Math.max(0, this.y) / SCALE_H);
    const thrust = (this.reheat ? THRUST_AB : THRUST_DRY) * this.throttle;
    let accel = thrust - DRAG_K * rho * this.speed * this.speed;
    if (!this.airborne) accel -= ROLL_FRICTION + brake * BRAKE_DECEL;
    else accel -= brake * AIRBRAKE;
    this.speed = clamp(this.speed + accel * dt, 0, V_MAX);

    // A jet resting on an obstacle can be exited. Once it moves, gravity
    // resumes and the next sweep finds the surface underneath it again.
    if (this._supported && this.speed > 0) {
      this._supported = false;
      this.airborne = true;
    }

    // ---- control authority ------------------------------------------------
    // Nothing works standing still; everything works at combat speed. Squared
    // ratio because control forces go with dynamic pressure, not with speed.
    const q = clamp(this.speed / 160, 0, 1);
    const auth = q * q * (0.35 + 0.65 * rho);

    if (this.airborne) {
      // ---- attitude, in the AIRCRAFT'S OWN AXES ---------------------------
      // The first cut turned the heading straight from the bank angle (the
      // g·tan φ / V equation) and climbed straight from the pitch angle. Those
      // are the right formulas for an aircraft that is always upright, and they
      // are wrong the moment it is not: rolled 90° left and hauling back, that
      // model climbed vertically instead of carving left, because "pull" meant
      // "toward the sky" rather than "toward the canopy".
      //
      // So the stick now commands BODY rates — p about the nose, q about the
      // wing, r about the fin — and the Euler angles are integrated through the
      // standard kinematic transform:
      //
      //   ḣ = (q·sin φ + r·cos φ) / cos θ
      //   θ̇ =  q·cos φ − r·sin φ
      //   φ̇ =  p + (q·sin φ + r·cos φ)·tan θ
      //
      // Upright (φ=0) that collapses to "pull = climb", exactly as before.
      // Banked, the same pull spends itself on heading instead — which is what
      // a turn IS, and why you roll before you pull.
      // SIGNS. The convention (ARCHITECTURE.md, and helicopter.js follows it)
      // is that a right bank is a NEGATIVE roll angle and turning right
      // DECREASES heading. Stick right must therefore drive roll negative, and
      // rudder right likewise — the first version had both the other way up,
      // so the aeroplane banked left while turning right.
      const p = -rIn * ROLL_RATE * auth;
      const q = pIn * PITCH_RATE * auth;
      const r = -yIn * YAW_RATE_AIR * auth;
      const sf = Math.sin(this.roll), cf = Math.cos(this.roll);
      // cos θ → 0 at the vertical, where heading is undefined (gimbal lock).
      // The floor keeps a hard pull through the vertical finite instead of
      // spinning the aircraft to infinity in one frame.
      const ct = Math.max(0.20, Math.cos(this.pitch));
      const yawTerm = q * sf + r * cf;

      this.pitch += (q * cf - r * sf) * dt;
      this.pitch = clamp(this.pitch, -1.45, 1.45);
      this.roll = angWrap(this.roll + (p + yawTerm * Math.tan(this.pitch)) * dt);
      // roll is a rate command and STAYS where you leave it — a fly-by-wire
      // fighter holds its bank. Only pitch trims itself back toward level, and
      // only gently, so hands-off is a slow recovery rather than a rail.
      if (!pIn) this.pitch -= this.pitch * Math.min(1, dt * 0.35);
      // …and a banked wing lifts less than a level one, so the nose drops on
      // its own unless you hold it up. This is what makes a turn cost you
      // altitude and gives the bank a reason to exist.
      this.pitch -= (1 - Math.abs(cf)) * 0.5 * dt;
      this.heading = angWrap(this.heading + yawTerm / ct * dt);

      // Vertical: the wing turns the velocity toward where the nose points,
      // but only while it has airflow. Below the stall it stops arguing with
      // gravity and the jet mushes down.
      const lift = this.damage>=1 ? 0 : clamp((this.speed - V_STALL) / 60, 0, 1);
      const wantVy = Math.sin(this.pitch) * this.speed;
      this.vy += ((wantVy * lift) - this.vy) * Math.min(1, dt * AOA_LIFT * (0.4 + lift));
      this.vy -= (1 - lift) * SINK_RATE * dt;
    } else {
      // ---- on the ground ---------------------------------------------------
      this.roll -= this.roll * Math.min(1, dt * 4);
      this.vy = 0;
      // nosewheel steering: plenty at taxi speed, almost none at rotation
      this.heading -= yIn * GND_STEER * dt * clamp(1 - this.speed / V_ROTATE, 0.08, 1);
      this.heading = angWrap(this.heading);
      // rotation: pull back past VR and the nose comes up; that is take-off
      if (pIn > 0.15 && this.speed > V_ROTATE) {
        this.pitch = Math.min(this.pitch + PITCH_RATE * 0.5 * dt, 0.28);
        if (this.pitch > 0.10) { this.airborne = true; this.vy = 1.5; }
      } else this.pitch -= this.pitch * Math.min(1, dt * 3);
    }

    // ---- how hard is the wing working -------------------------------------
    // Vapour needs two things at once: a wing pulling enough to drop the local
    // pressure, and air with enough moisture and speed to condense. So the load
    // is the PULL times the airspeed — hauling back at taxi speed makes nothing,
    // and cruising straight and level at Mach 1 makes nothing either. It is the
    // hard turn that streams.
    const pullK = Math.max(0, pIn) * auth;
    const wantG = this.airborne ? clamp(pullK * clamp(this.speed / 220, 0, 1.4), 0, 1) : 0;
    this.gLoad += (wantG - this.gLoad) * Math.min(1, dt * 4);

    // ---- Mach 1 -----------------------------------------------------------
    // Owned here rather than by main.js because "am I supersonic" is a fact
    // about the aircraft, and because the visual and the bang have to be the
    // same event. `justWentSupersonic` is a one-frame flag main.js reads to
    // fire the boom; the rearm hysteresis keeps level flight around the number
    // from machine-gunning it.
    this.justWentSupersonic = false;
    if (!this._supersonic && this.speed > MACH1) {
      this._supersonic = true;
      this.justWentSupersonic = true;
      this.shockT = SHOCK_T;
    } else if (this._supersonic && this.speed < MACH1 - 25) {
      this._supersonic = false;
    }

    // ---- integrate --------------------------------------------------------
    const cp = Math.cos(this.pitch);
    this.x += -Math.sin(this.heading) * cp * this.speed * dt;
    this.z += -Math.cos(this.heading) * cp * this.speed * dt;
    this.y += this.vy * dt;

    // Ignore parked aircraft being re-seated as elevation tiles arrive.
    // Test before touchdown can erase the sink rate or flatten the attitude.
    if (world && (ctl || this.airborne || this.speed) && Math.min(this.y, prev.y) < ground + 600) {
      if (!this.airborne && !this._supported) this.y = ground;
      const hit = fighterImpact(prev, this, world, dt);
      if (hit) {
        const travel = Math.hypot(this.x-prev.x, this.y-prev.y, this.z-prev.z);
        const t = Math.max(0, hit.t - .04 / Math.max(.04, travel));
        this.x = prev.x + (this.x-prev.x)*t;
        this.y = prev.y + (this.y-prev.y)*t;
        this.z = prev.z + (this.z-prev.z)*t;
        this.heading = prev.heading + angWrap(this.heading-prev.heading)*t;
        this.roll = prev.roll + angWrap(this.roll-prev.roll)*t;
        this.pitch = prev.pitch + (this.pitch-prev.pitch)*t;
        const v = hit.car?.speed || 0, h = hit.car?.heading || 0;
        hit.speed = Math.hypot(this.speed * cp - v * Math.cos(h-this.heading),
          v * Math.sin(h-this.heading), this.vy);
        // After the initial strike a stalled jet falls. A second contact
        // directly under it (e.g. a roof) must let the pilot climb out.
        if (this.airborne && this.speed < .1 && this.vy < 0 && this.y > ground) {
          this._supported = true;
          this.airborne = false;
          if (this.damage>=1) this.wreckImpact=hit.speed;
        }
        this.impact = hit;
        this.speed = this.throttle = this.vy = this.shockT = this.gLoad = 0;
        this.justWentSupersonic = this._supersonic = false;
      }
    }

    if (this.airborne) {
      if (this.y <= ground) {          // touchdown (or a very bad landing)
        if (this.damage>=1) {
          this.wreckImpact=Math.hypot(this.speed,this.vy);
          this.speed=0;
        }
        this.y = ground;
        this.vy = 0;
        this.airborne = false;
        this.pitch = Math.max(this.pitch, 0) * 0.3;
        // arriving fast and steep scrubs speed off; a greaser keeps it
        this.speed *= this.speed > V_ROTATE * 1.6 ? 0.72 : 0.94;
      }
    } else if (!this._supported) {
      this.y = ground;
    }

    // ---- mesh sync ---------------------------------------------------------
    this.mesh.position.set(this.x, this.y, this.z);
    this.mesh.rotation.y = this.heading;
    this._body.rotation.x = this.pitch;
    this._body.rotation.z = this.roll;
    this.model.animate(dt, this, this.y - ground, pIn, world);
    // the shock cone blooms and fades over ~0.7 s, growing as it goes
    if (this.shockT > 0) {
      this.shockT = Math.max(0, this.shockT - dt);
      const k = this.shockT / SHOCK_T;               // 1 → 0
      this._shock.visible = true;
      this._shock.material.opacity = 0.55 * Math.sin(Math.PI * k) ** 0.6;
      const grow = 0.65 + (1 - k) * 0.9;
      this._shock.scale.set(grow, grow, 0.8 + (1 - k) * 0.7);
    } else if (this._shock.visible) {
      this._shock.visible = false;
    }
    // wingtip ribbons follow the load, and lengthen with it
    const vg = this.gLoad;
    for (const v of this._vapour) {
      if (vg < 0.06) { if (v.visible) v.visible = false; continue; }
      v.visible = true;
      v.material.opacity = Math.min(0.5, (vg - 0.06) * 0.85);
      v.scale.set(1, 1, 3 + vg * 16);
    }
    const ab = this.reheat;
    this._burner.visible = ab;
    if (ab) {
      const k = 0.7 + (this.throttle - AB_GATE) / (1 - AB_GATE) * 0.5;
      this._burner.scale.set(1, 1, k);
      this._burner.material.opacity = 0.91 + 0.07 * Math.sin(performance.now() * 0.03);
    }
  }

  /** Park it (main.js does this when the player walks away). */
  dispose() {
    this.scene.remove(this.mesh);
    for (const mesh of [this._burner, this._shock, ...this._vapour]) mesh.material.dispose();
  }
}
