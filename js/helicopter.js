// ---- Helicopter: Pardubice from above ----
// The heli is the third way through the city after boots and cars, and it
// deliberately does NOT feel like driveStep. A car is a point that steers; a
// helicopter is a mass hanging under a rotor disc. So the model here is
// thrust-based rather than speed-based: the disc makes an upward acceleration
// proportional to ω², gravity pulls at 9.81 m/s² every single frame, and every
// horizontal meter is bought by TILTING that thrust vector. That one decision
// gives all the behaviour the contract asks for almost for free — you cannot
// leap off the pad (a cold rotor makes no thrust and needs ~3 s to wind up),
// the machine wallows into a bank before it accelerates, it keeps drifting
// after you centre the stick, and it sinks if you bank too hard with a lazy
// collective.
//
// Convention (ARCHITECTURE.md): heading 0 faces −z (north); a mesh authored
// facing −z with mesh.rotation.y = heading travels along (−sin h, −cos h) and
// its right-hand side is (cos h, −sin h). Mesh tilt follows the same signs
// vehicles.js established: +x rotation LIFTS the nose and +z rotation LIFTS
// the right flank — so "nose down to accelerate" is a NEGATIVE pitch angle and
// a right bank is a NEGATIVE roll angle. Steering right decreases heading,
// exactly like ctl.steer on a car.
//
// ctl = { pitch, roll, yaw, lift }, each −1..1 and all optional:
//   pitch +1 = stick forward (nose down → accelerate along heading)
//   roll  +1 = bank right,  yaw +1 = pedal right (heading decreases)
//   lift  +1 = collective up (target +9 m/s climb), −1 = down
// main.js owns the key mapping and drives the chase camera from x/y/z/heading.
//
// Allocation discipline matches the rest of the engine: geometry and materials
// are built once and shared by every airframe, and update() touches only
// scalars plus one module-level scratch point for the collision query.

import { makeHeliMesh } from './airframes/r22.js';
import * as THREE from 'three';
import { LAYER_Y } from './config.js';

const clamp = (v, lo, hi) => v < lo ? lo : v > hi ? hi : v;
const TAU = Math.PI * 2;

// ---- flight tunables ----------------------------------------------------
// Arcade, but weighty: the numbers are chosen so the ROTOR is always the
// bottleneck, never an arbitrary speed cap.
const G = 9.81;
const ROTOR_MAX = 62;              // rad/s at full song (~590 rpm, R22 country)
const ROTOR_IDLE = 7;              // parked, engine ticking over
const SPIN_UP = ROTOR_MAX / 3;     // contract: ~3 s from a cold start to full
const SPIN_DOWN = ROTOR_MAX / 7;   // a disc that big coasts down far slower
// Thrust ceiling at full rotor = 1.73 g. Hover therefore needs (9.81/17) =
// 0.577 of the ceiling, i.e. ω/ROTOR_MAX = √0.577 = 0.76 — which the spin-up
// rate reaches at t ≈ 2.3 s. THAT is what stops the pad-leap, not a timer.
const THRUST_MAX = 17;             // m/s² of lift the disc can make at ω = MAX
const CTRL_FRAC = 0.45;            // rotor fraction where cyclic/pedals bite
const CLIMB = 9;                   // m/s commanded by full collective
const VY_GAIN = 1.6;               // 1/s — collective lag (τ ≈ 0.6 s)
const BANK_MAX = 0.35;             // rad — contract's visible bank limit
const BANK_K = 2.6;                // 1/s — how fast it rolls into that bank
const ACC_TILT = 8.5;              // m/s² of horizontal push at full tilt
const VMAX = 62;                   // m/s the drag curve settles at, ~223 km/h
// Drag is linear + quadratic: the linear term is what actually bleeds a slow
// drift off (pure v² barely decelerates below 10 m/s and the machine would
// creep forever), the quadratic term is what makes VMAX an asymptote. DRAG_Q
// is SOLVED from the other two so ACC_TILT = drag(VMAX) exactly.
const DRAG_LIN = 0.09;                                     // 1/s
const DRAG_Q = (ACC_TILT - DRAG_LIN * VMAX) / (VMAX * VMAX); // 1/m
const SKID_MU = 6;                 // m/s² of skid scrub while sat on the ground
const YAW_MAX = 1.5;               // rad/s from full pedal
const COORD_YAW = 0.75;            // rad/s the bank itself contributes (turns
                                   // coordinate: roll and it comes round)
const YAW_K = 3.2;                 // 1/s — pedal/tail-rotor lag
const GND_YAW = 0.2;               // skids resist a pedal turn on the deck
const TOUCH_H = 0.4;               // m AGL that counts as "touching down"
const HARD_VS = 3;                 // m/s descent above which it's an arrival,
                                   // not a landing (clamp, stay airborne)
const SETTLE = 1.2;                // m/s the last few cm are eased down at
const BODY_R = 2.2;                // fuselage collision radius
const COLLIDE_Y = 40;              // above this we're over the rooftops

// Pad lights are exported the way vehicles.js exports lampMats: one assignment
// from main.js at dusk lights every helipad in the region at once.
export const padLightMat = new THREE.MeshLambertMaterial({
  color: 0xfff6dc, emissive: 0xffe6a8, emissiveIntensity: 3, toneMapped: false,
});

// ---- helipad ------------------------------------------------------------
const PAD_R = 9;                       // apron radius — an R22 needs ~7 m
// Stack the pad on top of the LAYER_Y ladder's paved plane. The steps here
// (5 cm apron, 4 cm paint) are the same order as the ladder's own gaps, which
// the Woods ground taught us is the smallest safe separation at this draw
// distance — anything tighter shimmers once the camera climbs.
const PAD_Y = LAYER_Y.paved + 0.05;
const PAINT_Y = PAD_Y + 0.04;

let _padGeo = null;
function padGeom() {
  if (_padGeo) return _padGeo;
  // CircleGeometry/PlaneGeometry/RingGeometry all face +z; −90° about x lays
  // them flat with the normal up.
  const apron = new THREE.CylinderGeometry(PAD_R, PAD_R + .25, .6, 48);
  apron.translate(0, -.3, 0);
  const ring = new THREE.RingGeometry(PAD_R * 0.84, PAD_R * 0.91, 56);
  ring.rotateX(-Math.PI / 2);
  const bar = new THREE.PlaneGeometry(1.0, 5.2);          // the H's uprights
  bar.rotateX(-Math.PI / 2);
  const cross = new THREE.PlaneGeometry(3.4, 1.0);        // …and its waist
  cross.rotateX(-Math.PI / 2);
  const lamp = new THREE.BoxGeometry(0.42, 0.3, 0.42);
  return (_padGeo = { apron, ring, bar, cross, lamp });
}

// makeHelipad(x, z, y) → a static THREE.Group parked on the local ground.
// Nothing about
// it animates, so it is safe to add once and forget; group.userData carries
// the radius (main.js uses it for the "press F to board" proximity test) and
// the light material for a dusk sweep.
export function makeHelipad(x, z, y = 0) {
  const g = padGeom();
  const group = new THREE.Group();
  group.position.set(x, y, z);

  const apron = new THREE.Mesh(g.apron, new THREE.MeshLambertMaterial({ color: 0x596068 }));
  apron.position.y = PAD_Y;
  apron.receiveShadow = true;                 // the machine's own shadow lands here
  group.add(apron);

  const paint = new THREE.MeshLambertMaterial({ color: 0xe8e9e4 });
  const ring = new THREE.Mesh(g.ring, paint);
  ring.position.y = PAINT_Y;
  group.add(ring);
  for (let i = -1; i <= 1; i += 2) {           // two uprights, 3.4 m apart…
    const b = new THREE.Mesh(g.bar, paint);
    b.position.set(i * 1.7, PAINT_Y, 0);
    b.receiveShadow = true;
    group.add(b);
  }
  const waist = new THREE.Mesh(g.cross, paint); // …joined by the crossbar
  waist.position.y = PAINT_Y;
  waist.receiveShadow = ring.receiveShadow = true;
  group.add(waist);

  // Four corner markers just outside the ring, on the diagonals — the only
  // part of the pad that survives visually once the sun is down.
  for (let i = 0; i < 4; i++) {
    const l = new THREE.Mesh(g.lamp, padLightMat);
    l.position.set((i & 1 ? 1 : -1) * PAD_R * 0.72, 0.15,
      (i & 2 ? 1 : -1) * PAD_R * 0.72);
    group.add(l);
  }
  group.userData.radius = PAD_R;
  group.userData.lightMat = padLightMat;
  return group;
}

// ---- Helicopter ---------------------------------------------------------
const _pt = { x: 0, z: 0 };            // scratch for world.collide, reused forever
const _col = { aboveY: 0 };            // …and its options object

export class Helicopter {
  constructor(scene, x, z, heading = 0, world = null, pad = null) {
    this.scene = scene;
    const m = makeHeliMesh();
    this.model = m;
    this.mesh = m.group;
    this.pad = pad;
    this._padGround = NaN;
    this._body = m.body;
    this._rotor = m.rotor;
    this._blades = m.blades;
    this._disc = m.disc;
    this._tail = m.tail;

    this.x = x;
    // Terrain is stored in absolute metres above sea level. Spawning at the
    // old hard-coded y=0 hid the helicopter under every real Czech height map
    // until a later physics frame happened to rescue it.
    this.y = world?.heightAt?.(x, z) ?? 0;
    this.z = z;
    this.heading = heading;
    this.rotorSpeed = 0;               // cold — the pad-leap guard lives here
    this.len=3.35; this.wid=1.8;       // grounded cabin and skids, excluding the high rotor
    this.airborne = false;
    // velocities are world-frame (the machine can fly sideways and backwards,
    // so a scalar "speed" like the cars carry would be a lie)
    this.vx = 0; this.vy = 0; this.vz = 0;
    this.pitch = 0; this.roll = 0;     // BODY angles in mesh sign convention
    this.yawRate = 0;

    this.mesh.position.set(x, this.y, z);
    this.mesh.rotation.y = heading;
    scene.add(this.mesh);
  }

  // update(dt, ctl, world) — one physics step plus the mesh sync.
  // `world` needs exactly two methods: heightAt(x,z) and collide({x,z}, r),
  // i.e. a CityWorld, which keeps this module testable against a stub.
  update(dt, ctl, world) {
    dt = Math.min(dt, 1 / 20);         // a tab-return dt spike must not teleport us
    const wreck=this.damage>=1;
    if (wreck) ctl=null;
    const previousY=this.y;
    const lift = clamp(ctl?.lift ?? 0, -1, 1);
    const pIn = clamp(ctl?.pitch ?? 0, -1, 1);
    const rIn = clamp(ctl?.roll ?? 0, -1, 1);
    const yIn = clamp(ctl?.yaw ?? 0, -1, 1);

    // ---- rotor -----------------------------------------------------------
    // It winds up while we're flying or asking for collective, and parks back
    // at idle once we're sat on the ground with the lever down. Spin-down is
    // much slower than spin-up because that is what a heavy disc does, and it
    // means a bounced landing doesn't cost a full 3 s restart.
    const want = this.damage>=1 ? 0 : (this.airborne || lift > 0.01) ? ROTOR_MAX : this.seats?.[0] ? ROTOR_IDLE : 0;
    const rate = wreck ? (this.airborne ? 15 : 32) : want > this.rotorSpeed ? SPIN_UP : SPIN_DOWN;
    this.rotorSpeed += clamp(want - this.rotorSpeed, -rate * dt, rate * dt);
    const frac = this.rotorSpeed / ROTOR_MAX;
    const thrust = frac * frac;        // rotor thrust goes with ω², not ω
    // cyclic and pedals are hydraulically useless below a working rotor speed
    const auth = clamp((frac - CTRL_FRAC) / (1 - CTRL_FRAC), 0, 1);

    // ---- bank ------------------------------------------------------------
    // The stick sets a BANK ANGLE, not an acceleration; the acceleration is
    // then whatever that angle does to the thrust vector. Hence the lag: the
    // machine has to roll before it goes anywhere, which is the entire
    // difference in feel between this and a car.
    const kb = Math.min(1, BANK_K * dt);
    this.pitch += ((wreck ? (this.airborne ? -.19 : -.045) : -pIn * BANK_MAX * auth) - this.pitch) * kb;
    this.roll += ((wreck ? (this.airborne ? .28 : .13) : -rIn * BANK_MAX * auth) - this.roll) * kb;
    // normalized tilt: +1 forward / +1 right, clamped to the unit disc so a
    // full-diagonal input can't buy √2 of thrust
    let tf = -this.pitch / BANK_MAX, tr = -this.roll / BANK_MAX;
    const tm = Math.hypot(tf, tr);
    if (tm > 1) { tf /= tm; tr /= tm; }

    // ---- collective ------------------------------------------------------
    // Target a climb rate and let a P-controller ask for the acceleration that
    // would get there; the rotor then delivers as much of it as ω² allows.
    // Banking steals vertical thrust (cos of the tilt), so a hard turn on a
    // lazy collective quietly loses you height — exactly as it should.
    const tilt = Math.hypot(this.pitch, this.roll);
    const upCap = THRUST_MAX * thrust * Math.cos(tilt);
    const aUp = (wreck ? .86*G*thrust*Math.cos(tilt) :
      clamp((lift * CLIMB - this.vy) * VY_GAIN + G, 0, upCap)) - G;
    this.vy += aUp * dt;

    // ---- horizontal ------------------------------------------------------
    const fx = -Math.sin(this.heading), fz = -Math.cos(this.heading);
    const rx = Math.cos(this.heading), rz = -Math.sin(this.heading);
    if (this.airborne) {
      const a = ACC_TILT * thrust;     // no disc, no push — autorotation is a glide
      this.vx += (fx * tf + rx * tr) * a * dt;
      this.vz += (fz * tf + rz * tr) * a * dt;
    }
    // drag pulls the machine back to a hover whenever the stick centres; on
    // the ground the skids add a hard scrub so a landed heli actually stops
    const sp = Math.hypot(this.vx, this.vz);
    if (sp > 1e-5) {
      let d = (DRAG_LIN + DRAG_Q * sp) * sp;
      if (!this.airborne) d += SKID_MU;
      const dv = Math.min(sp, d * dt); // never overshoot through zero
      this.vx -= (this.vx / sp) * dv;
      this.vz -= (this.vz / sp) * dv;
    }

    // ---- yaw -------------------------------------------------------------
    // Pedal plus a coordinated component from the bank: roll right and the
    // nose follows round, so a turn needs one hand, not two. Right = heading
    // DECREASES (the cars' steer sign). Skids resist a pedal turn on the deck.
    const yawT = wreck ? (this.airborne ? .68*frac : 0) : -(yIn * YAW_MAX + tr * COORD_YAW) * auth
      * (this.airborne ? 1 : GND_YAW);
    this.yawRate += (yawT - this.yawRate) * Math.min(1, YAW_K * dt);
    this.heading += this.yawRate * dt;

    this.x += this.vx * dt;
    this.z += this.vz * dt;
    this.y += this.vy * dt;

    // ---- ground ----------------------------------------------------------
    // One query per step, after the move. "Ground" is not the street: it is
    // whatever is under the skids, which on a city flight is usually a ROOF.
    // roofY only returns a building top the machine is already above, so
    // descending onto a block of flats lands on it while flying past its
    // fifteenth floor still leaves the wall in the way (see the collide call
    // below, which now ignores anything shorter than we are).
    // A roof query is ADDITIVE to the ground, never a replacement for it.
    // roofY() intentionally returns 0 when there is no building below us; the
    // old ternary therefore made a freshly spawned helicopter at y≈220 fall
    // all the way to sea level, under the terrain, while its pad stayed put.
    const terrainY = world.heightAt(this.x, this.z);
    const fromY=Math.max(previousY,this.y);
    const roofY = wreck && world.supportY ? world.supportY(this.x,this.z,fromY)
      : world.roofY ? world.roofY(this.x, this.z, fromY) : terrainY;
    let gy = Math.max(terrainY, roofY);
    // Airfields exist before their elevation tile. Re-seat the slab when
    // terrain streams in, allowing for a taxiway crossing the pad edge.
    if (this.pad) {
      const p = this.pad.position;
      const base = world.heightAt(p.x, p.z);
      if (base !== this._padGround) {
        this._padGround = base;
        let highest = base;
        for (let i=0; i<12; i++) {
          const a = i * TAU / 12;
          highest = Math.max(highest, world.heightAt(p.x + Math.cos(a)*PAD_R, p.z + Math.sin(a)*PAD_R));
        }
        p.y = base + Math.min(.38, Math.max(0, highest - base - .085));
      }
      if (Math.hypot(this.x-p.x, this.z-p.z) < PAD_R)
        gy = Math.max(gy, p.y + PAD_Y);
    }
    // Sample the sink rate before the skids clip to the support surface.
    // The pilot sends this once, before either occupied seat is released.
    if (wreck && this.airborne && this.y<=gy+TOUCH_H && this.vy<=0) {
      this.wreckImpact=Math.hypot(this.vy,.84*this.vx,.84*this.vz);
      this.vx*=.16; this.vz*=.16;
      this.yawRate=0;
      this.y=gy; this.vy=0; this.airborne=false;
    }
    if (this.y < gy) { this.y = gy; if (this.vy < 0) this.vy = 0; }
    const agl = this.y - gy;
    if (this.vy > 0.05 && agl > 0.02) {
      this.airborne = true;            // skids clear of the deck: we're flying
    } else if (agl <= TOUCH_H && this.vy <= 0) {
      if (-this.vy < HARD_VS) {
        // gentle arrival inside skid height: ease the last few cm down instead
        // of teleporting, then declare it landed (which parks the rotor)
        this.y = Math.max(gy, this.y - Math.min(agl, SETTLE * dt));
        this.vy = 0;
        this.airborne = false;
      } else {
        this.y = gy; this.vy = 0;      // that was an arrival, not a landing
      }
    }

    // ---- buildings -------------------------------------------------------
    // Only worth asking below the rooftops. world.collide pushes the point out
    // of footprints (and, at river level, out of open water — you can't set
    // down on the Labe either, which is the right answer anyway).
    // Pardubice uses absolute elevations. Its tower cranes reach above the roofs.
    if (this.y < COLLIDE_Y || world.pernerka?.near(this.x, this.z) ||
        (wreck && (this.airborne || sp>.05 || this.y>gy+.1))) {
      _pt.x = this.x; _pt.z = this.z;
      // aboveY: a rooftop we have already cleared is a landing pad, not a wall.
      // The tolerance has to be POSITIVE, or the moment the skids touch down
      // (y === roof height) the building becomes an obstacle again and shoves
      // its own landing pad out from under the machine — which is exactly what
      // "it throws me off the roofs" was.
      _col.aboveY = this.y + 0.3;
      _col.ignoreVehicle=this;
      const pushed=world.collide(_pt, BODY_R, _col);
      _col.ignoreVehicle=null;
      if (pushed) {
        const px = _pt.x - this.x, pz = _pt.z - this.z;
        this.x = _pt.x; this.z = _pt.z;
        const pl = Math.hypot(px, pz);
        if (pl > 1e-6) {
          // kill the velocity going INTO the wall, keep what slides along it,
          // with a little rebound so a hover-nudge feels like a bump
          const nx = px / pl, nz = pz / pl;
          const into = this.vx * nx + this.vz * nz;
          if (into < 0) { this.vx -= nx * into * 1.4; this.vz -= nz * into * 1.4; }
        }
      }
    }

    // ---- mesh ------------------------------------------------------------
    const m = this.mesh;
    m.position.set(this.x, this.y, this.z);
    m.rotation.y = this.heading;
    this._body.rotation.x = this.pitch;   // +x lifts the nose
    this._body.rotation.z = this.roll;    // +z lifts the right flank
    this.model.spin(dt, frac, this);
  }
}

// ---- seatAnchor(heli, i) → LOCAL-space seat point { x, y, z } ------------
// Additive boarding API, the mirror of vehicles.js's seatAnchor(): local
// frame with the origin between the skids on the ground, −z the nose, +x the
// right flank. y is the seat cushion, a hand above the cabin FLOOR. The
// cabin explicitly seats TWO — i = 0 pilot (left, the one whose boarding
// hands over the controls), i = 1 co-pilot/passenger (right). Occupancy
// rides a lazily created `heli.seats = [pilot, passenger]` on the machine
// itself (see player.boardVehicle / the registry note in main.js).
export function seatAnchor(heli, i = 0) {
  return { x: (i % 2 ? 1 : -1) * 1.62 * 0.26, y: 0.72, z: -0.38 };
}

// Remote bodies live under the scene. Rotate their whole hip offset by the
// same cabin transform as a local body parented to _body, even in a bank.
export function cabinPose(h, seat, drop) {
  const a = seatAnchor(h, seat);
  const top = h._body.localToWorld(new THREE.Vector3(a.x, a.y, a.z));
  const feet = h._body.localToWorld(new THREE.Vector3(a.x, a.y - drop, a.z));
  return { x:top.x, y:top.y, z:top.z, heading:h.heading, seat, feet, feetY:feet.y,
    attitude:h._body.getWorldQuaternion(new THREE.Quaternion()) };
}
