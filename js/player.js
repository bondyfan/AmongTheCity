// ---- Player: on-foot movement, and the boarding/riding state machine ----
// GTA-style third-person walking: WASD is CAMERA-relative (W always runs away
// from the camera), the body eases its heading toward wherever you push, and
// the world's collide() keeps you out of buildings. WaterPlay owns the shore.
//
// v6 replaces the old "mesh.visible = false" teleport-into-the-driver-seat
// trick with a visible little state machine:
//
//   walking ──boardVehicle()──▶ boarding:'walk'  (jog to the door point,
//                                │                recomputed every frame off
//                                │                the vehicle's live pose)
//                                ▼
//                               boarding:'slide' (~0.55 s: interpolate door →
//                                │                seat IN THE VEHICLE'S LOCAL
//                                │                FRAME while sitPose() folds
//                                │                the limbs; door sfx cues
//                                │                fire through callbacks)
//                                ▼
//                               seated           (inCar set, mesh PARENTED to
//                                │                the vehicle's body group and
//                                │                riding its transform — still
//                                │                visible, sitting on the seat
//                                │                anchor; control handover —
//                                │                game.car/game.heli — happens
//                                │                only now, via onSeated)
//                                ▼
//               beginExit() ──▶ exiting          (~0.35 s step-out onto the
//                                                 pavement, then standPose and
//                                                 the walker owns itself again)
//
// Any of it can be interrupted: the vehicle despawning, a claimed seat, or a
// remotely-flown machine leaving the ground all cancel back to plain walking.
// Seat OCCUPANCY lives on the vehicle itself (veh.seats = [driver, passenger,
// …], created lazily) so the multiplayer layer can claim seats for remote
// players with the very same registry — see main.js's E-handler comment.
//
// ---- the two combat hooks, and why they are shaped like this -------------
//
// js/combat.js needs exactly two things from the body and is given nothing
// else: a place to hang an arms-only pose, and a switch that makes the walk
// aim. Neither one is a state, neither one imports anything.
//
//   player.combatPose = fn|null   called with (dt) at the very END of
//     update(), AFTER _animate() has written the skeleton. That ordering IS
//     the hook. citizen.js's punch/kick/aim/hands poses are ADDITIVE and
//     arms-only — they overwrite their own joints and leave the rest of the
//     rig to walk(). Call one BEFORE _animate (which is what a hook in
//     main.js's frame loop would amount to, since stepGame runs several times
//     per rendered frame and player.update() is the last writer inside it) and
//     walk() rewrites the arms a microsecond later: the punch is never drawn,
//     nothing throws, nothing logs, the arms simply swing. The boarding
//     machine already applies _sit(k) after writing the transform for the
//     identical reason; this is the same rule at the other end of update().
//
//   player.aimLock = boolean      while true the body faces the CAMERA rather
//     than the direction it is travelling, the stick therefore strafes, and
//     the top speed drops to AIM_SPEED.
//
// aimLock is a MODIFIER on the walk branch, not a fifth state. The obvious
// alternative — 'aiming' alongside walking/boarding/riding/exiting — was
// rejected outright: it would need its own copy of the substepped collide, the
// supportY climb/fall and the animate call (forty lines, duplicated and free
// to drift apart), and every one of the four existing transitions would grow
// an edge into and out of it. As three reads inside the walk branch it
// composes with everything for free, and the early returns at the top of
// update() already make it inert while boarding, seated or stepping out —
// which is most of what "boarding a car cancels it" means. boardVehicle() and
// setInCar() drop the flag as well, so it cannot survive the ride.
//
// The heading SNAPS to camYaw rather than easing toward it, and that is a fix
// rather than laziness. main.js's chase camera eases camYaw toward
// player.heading whenever you are moving and the mouse has been idle a moment
// (main.js:441/458). Two controllers each chasing the other's output is a
// feedback loop; with an eased heading it shows as the camera being dragged
// back a tenth of the way toward wherever the body happened to be pointing,
// every time you swing the mouse. Snapping makes (wantYaw − camYaw)
// identically zero, so the auto-follow term multiplies out to nothing and the
// loop cannot engage at all. What is left is one frame of lag — the camYaw we
// are handed was computed before this frame's mouse delta, so auto-follow can
// still claw back dt·1.6 ≈ 2.7 % of a movement at 60 Hz — which is under the
// mouse smoothing and below the threshold of anybody noticing.
//
// Directions follow the ARCHITECTURE.md convention throughout:
//   dir(h) = (−sin h, −cos h), mesh.rotation.y = heading, h = atan2(−dx, −dz).

import { WALK, PLAYER_SCALE, INTERIOR } from './config.js';

/** 0 while walking, 1 at a full sprint — how much RUN is in the gait. */
const runBlend = (v) => {
  const k = (v - WALK.runFrom) / (WALK.sprint - WALK.runFrom);
  return k < 0 ? 0 : k > 1 ? 1 : k;
};
import { makeCitizen } from './citizen.js';
import { localUid, baseUid, lookForUid } from './identity.js';
import { seatAnchor as carSeatAnchor } from './vehicles.js';
import { seatAnchor as heliSeatAnchor, cabinPose } from './helicopter.js';
import { boardingStatus, skidsDown } from './heli-crew.js';
import { seatAnchor as jetSeatAnchor } from './aircraft.js';
import { SIT_DROP, seatX } from './seating.js';
import { launchBody, stepBody, feetFor } from './ejection.js';
import { collapse } from './player-death.js';
import { entryDoor, entryStep, entryCancel, exitStep, doorStep, exitDoorPose, canStandAtDoor } from './carentry.js';
import { trackExit, followDoor, jumpClear, runOut, rollPose } from './car-exit.js';
import { DOOR_MAX, setDoor, setDriver, setPassenger } from './cardoor.js';
import { leap, vaultStep, airStep } from './leap.js';
import { canCover, leaveCover, moveInCover, finishCoverStep } from './player-cover.js';
import { getUpPose, snapshot, surrenderPose } from './bodymoves.js';
import { planRound, makeRoute, hullPushOut, hullContains, hullReach } from './carhull.js';
import { sameLevel } from './levelsep.js';

const TWO_PI = Math.PI * 2;
// v5: the player now has a y. Buildings have floors, so "the ground" stopped
// being a function of (x,z) alone — it is whatever surface is under your feet
// at or just above your current level, and the walk controller finds it every
// frame. That single change is all a staircase needs: eighteen boxes each
// 175 mm above the last, and STEP_UP quietly carries you up them.
const GRAVITY = 21;          // m/s² — game gravity, snappier than the real thing
const TERMINAL = 42;         // m/s cap so a fall off a tower block can't tunnel
// The protagonist has NO fixed outfit any more. It used to be a hard-coded blue
// jacket "so you always find yourself" — but every other client dressed you
// from identity's palette instead, so the person you saw in blue was nobody the
// others could see. The hero now goes through exactly the same lookForUid() as
// every peer: what you see in the mirror is what the room sees. (The old blue,
// 0x3a63a8, survives as PLAYER_JACKETS[8] — some uid still wears it.)

// ---- boarding tuning -----------------------------------------------------
const BOARD_T = 0.55;        // s — the door-to-seat slide
const EXIT_T = 0.35;         // s — the seat-to-pavement step-out
const DOOR_R = 0.32;         // m — "at the door" arrival radius
const DOOR_OUT = 0.5;        // m — door point past the flank; exit lands wider
// walking round a car to its door (js/carhull.js planRound)
const ROUND_CLEAR = 0.5;     // m the way round keeps off the body (the walker is 0.38)
const ROUND_V = 3.4;         // m/s round the body: a brisk walk, below the run gait
const ROUND_NEAR = 9;        // m of way left under which it is a walk, not a jog
// seat anchors give the CUSHION TOP; the citizen group's origin (its feet)
// goes SIT_DROP below it, and in a car the body sits inboard of the anchor
// so that all of it is inside the shell: js/seating.js has both numbers.
const smooth = (k) => k * k * (3 - 2 * k);

// is a body standing at (x, z), on the level y, inside some car's metal?
// (0.2 m: the trunk of a person, not the 0.38 the walk keeps clear)
function inAHull(world, x, z, y) {
  const hulls = world.carHulls?.();
  if (!hulls) return false;
  for (const c of hulls) {
    if (!sameLevel(y, c.y)) continue;
    const dx = x - c.x, dz = z - c.z, g = hullReach(c) + 0.2;
    if (dx * dx + dz * dz < g * g && hullContains(c, x, z, 0.2)) return true;
  }
  return false;
}
const EXIT_ALONG = [0.9, -0.9, 1.8, -1.8];   // m along our own flank, tried in this order
const _alt = { x: 0, z: 0 };

// At a roof edge the door can hang over the street. Look along the skids,
// then on the other side, before falling back to the supported centre.
function heliExit(world, h, ox, y) {
  const c = Math.cos(h.heading), s = Math.sin(h.heading);
  for (const x of [ox, Math.sign(ox)*1.3, -ox, -Math.sign(ox)*1.3, 0]) {
    for (const z of x ? [-.38, .52, -1.3] : [-2.25, 0]) {
      const p = { x:h.x + x*c + z*s, z:h.z - x*s + z*c };
      const band = { yLo:y, aboveY:y + .3 };
      for (let i=0; i<3 && world.collide(p, WALK.radius, band); i++);
      const floor = world.supportY(p.x, p.z, y + INTERIOR.stepUp);
      if (Math.abs(floor-y) > .8 || inAHull(world, p.x, p.z, y)) continue;
      if (x && Math.abs((p.x-h.x)*c - (p.z-h.z)*s) < 1.17) continue;
      return { ...p, y:floor };
    }
  }
  return { x:h.x, y:world.supportY(h.x,h.z,y+INTERIOR.stepUp), z:h.z };
}

// ---- the gun walk --------------------------------------------------------
// Neither WALK.jog nor WALK.sprint is a speed you move
// at with the sights up. 3.1 is a fast march — roughly twice a real walking
// pace, a little over half the jog — and the number is picked against
// WALK.runFrom (6.5) rather than by feel: runBlend() only starts mixing the RUN
// gait in above that, so at 3.1 the blend is flat zero and the legs cannot slip
// into a sprint cycle underneath a raised pistol, which is the one thing that
// would look wrong from every camera angle at once. Cadence lands at 3.1/5.6 =
// 0.55 of the jog, a stride that reads as deliberate rather than hurried.
//
// Raising the gun at a full sprint does not snap you to it: this is a target
// fed to the same WALK.accel ramp as everything else, so 8.8 to 3.1 is 0.41 s
// of ordinary braking, and dropping the gun accelerates back out the same way.
const AIM_SPEED = 3.1;

const isHeli = (v) => v.rotorSpeed !== undefined;   // ducks, quacks, hovers
const isJet = (v) => v.throttle !== undefined && v.reheat !== undefined;

// seat anchor in the vehicle's LOCAL frame, whichever module owns the shape
export function localSeatAnchor(veh, i = 0) {
  return isJet(veh) ? jetSeatAnchor(veh, i)
    : isHeli(veh) ? heliSeatAnchor(veh, i) : carSeatAnchor(veh, i);
}

// Where the BODY sits on that seat. Cars only: a helicopter's and a jet's
// anchors are already where their open cockpits want the pilot.
function bodySeat(veh, i = 0) {
  const a = localSeatAnchor(veh, i);
  if (!isJet(veh) && !isHeli(veh)) a.x = seatX(a.x);
  return a;
}

// …and in WORLD space, off the vehicle's live pose. Exported for main.js,
// which hangs it on window.__atc.seatAnchor so the net layer can place
// REMOTE riders on the seats it claims in veh.seats. Rotation convention:
// local +x maps to (cos h, −sin h), local −z to dir(h) — see ARCHITECTURE.md.
export function worldSeatAnchor(veh, i = 0) {
  if (isHeli(veh) && veh._body) {
    const { x, y, z } = cabinPose(veh, i, SIT_DROP);
    return { x, y, z };
  }
  const a = localSeatAnchor(veh, i);
  const h = veh.heading ?? 0, c = Math.cos(h), s = Math.sin(h);
  return {
    x: veh.x + a.x * c + a.z * s,
    y: (veh.y ?? veh.mesh?.position.y ?? 0) + a.y,
    z: veh.z - a.x * s + a.z * c,
  };
}

export class Player {
  // uid defaults to this tab's identity, so main.js needs to pass nothing; a
  // caller that already knows the uid (a replay, a test, a second local body)
  // may hand it in. jacketIdx lets an authority override just the jacket later.
  /**
   * Wear the look the uid has NOW (the character creator changed it): a new
   * body where the old one stood, in the same parent, at the same scale.
   * Only on foot and out of every scripted move: callers check `canReskin()`.
   */
  reskin() {
    const old = this._cit, g = old.group;
    this.look = lookForUid(this.baseUid);
    const c = makeCitizen({ ...this.look, uid: this.baseUid }, { faceDetail: true });
    c.group.position.copy(g.position); c.group.rotation.copy(g.rotation);
    c.group.scale.copy(g.scale); c.group.visible = g.visible;
    (g.parent ?? this._scene).add(c.group);
    old.dispose();
    this._cit = c; this.mesh = c.group;
    this._animate = c.walk; this._sit = c.sitPose; this._stand = c.standPose;
    return c;
  }
  canReskin() {
    return !this.transitRide && !this.bike && !this.inCar && !this.boarding && !this.exiting && !this.ragdoll && !this.doorAnim && !this.vault && !this.held && this.grounded;
  }

  constructor(scene, x, z, heading, uid = localUid(), jacketIdx = null) {
    this.uid = uid;                        // 'base:tab' — what goes on the wire
    this.baseUid = baseUid(uid);           // the person: look and name come from here
    this.look = lookForUid(this.baseUid, jacketIdx);
    // the uid rides along: a modelled body (js/characters/) is cast by WHO this
    // is, the lofted one by the look record, and both come from the same uid
    const c = makeCitizen({ ...this.look, uid: this.baseUid }, { faceDetail: true });
    this._cit = c;
    this.mesh = c.group;
    this._animate = c.walk;
    this._sit = c.sitPose;
    this._stand = c.standPose;
    this._scene = scene;     // remembered so exiting can re-parent us to the world
    this.pos = { x, z };
    this.y = 0;              // feet height — floors, stairs, rooftops, falling
    this.vy = 0;
    this.grounded = true;
    this.heading = heading;
    this.speed = 0;          // m/s along _dir
    this.walkT = 0;          // stride phase, advanced by distance
    // breath for the sprint (see _pace): 1 full … 0 spent, and what the HUD reads
    this.stamina = 1;
    this.tired = 0;          // seconds of heavy legs left
    this.sprinting = false;
    this._shiftWas = false; this._shiftAt = -9; this._paceT = 0; this._sprintHeld = false;
    // ---- the two hooks js/combat.js owns; see the header ----
    // Both are plain public fields on purpose: combat.js writes them and this
    // file only ever reads them, so there is no setter to keep in sync and no
    // way for the two modules to disagree about who holds the truth.
    this.aimLock = false;    // heading follows camYaw, the stick strafes
    this.combatPose = null;  // fn(dt), applied AFTER the walk every frame
    this.kickPlant = false;
    this.cover = null;
    this.coverTrigger = false;
    this.inCar = null;       // vehicle object (car or heli) or null — SEATED
    this.seat = 0;           // which veh.seats slot we occupy while inCar
    this.boarding = null;    // { veh, seat, phase:'walk'|'slide', t, … } or null
    this.exiting = null;     // { veh, t, from…, to… } or null
    this.ragdoll = null;     // thrown through a windscreen: js/ejection.js state, or null
    // ---- a car's door, a jump, a vault (js/carentry.js, js/leap.js) ----
    this.doorAnim = null;    // a door swinging shut behind us: { veh, seat, t, T, … }
    this.vault = null;       // going over something: js/leap.js record, or null
    this.airT = 0;           // seconds the feet have been off the ground
    this.jumped = false;     // this flight began with Space
    this.jumpRun = 0;
    this.landT = -1;         // seconds since touchdown, -1 once the knees have recovered
    this.landHard = 0;
    this.onLeap = null;      // fn('jump' | 'vault' | 'land'): main.js's sounds
    this.held = null;        // 0..1 while being arrested: down on the knees, hands on the head
    this._spaceWas = false;
    this._dirX = 0; this._dirZ = -1;  // last move direction — decel glides along it
    this._world = null;      // remembered from update() so beginExit() can collide
    this.mesh.scale.setScalar(PLAYER_SCALE);
    this.mesh.position.set(x, 0, z);
    this.mesh.rotation.y = heading;
    scene.add(this.mesh);
  }

  update(dt, { input, camYaw, world, waterPlay, armed = false }) {
    this._world = world;
    if (this.cover && !canCover(this)) leaveCover(this,input);
    if (this.doorAnim) doorStep(this, dt, input);
    if (this.ragdoll) { this._ragStep(dt, world); return; }
    if (this.vault) { vaultStep(this, dt); return; }
    if (this.exiting) { this._exitStep(dt); return; }
    // Arrested (main.js): nothing the stick says counts any more. The body
    // stays where it stands and goes down on its knees as `held` runs to 1.
    if (this.held != null && !this.boarding && !this.inCar) {
      this.speed = 0; this.aimLock = false;
      const sup = world.supportY(this.pos.x, this.pos.z, this.y + INTERIOR.stepUp);
      if (this.y - sup < INTERIOR.stepUp) { this.y = sup; this.vy = 0; this.grounded = true; }
      this.mesh.position.set(this.pos.x, this.y, this.pos.z);
      this.mesh.rotation.y = this.heading;
      this._stand();
      surrenderPose(this._cit.parts, this.held);
      return;
    }
    if (this.boarding) { this._boardStep(dt, world); return; }
    // The transit passenger follows the live cabin after traffic has moved.
    if (this.transitRide) return;
    if (this.inCar) {
      // seated: the MESH rides the vehicle (parented), but pos/heading mirror
      // it so the streamer, minimap and the exit math keep one source of truth
      this.pos.x = this.inCar.x; this.pos.z = this.inCar.z;
      this.heading = this.inCar.heading;
      // A HELICOPTER HAS NO `.speed`. helicopter.js says so out loud ("a scalar
      // speed like the cars carry would be a lie" — it flies sideways and
      // backwards, so it carries vx/vy/vz instead). Copying it blind therefore
      // left this.speed === undefined for the whole flight, and netcity.js's
      // `s: +p.speed.toFixed(2)` turned the first state packet after take-off
      // into a TypeError — thrown from inside stepGame, i.e. BEFORE the frame
      // was rendered, so co-op froze on the last drawn frame under a red banner
      // and stayed frozen, every frame, for as long as you were in the air.
      // Ground speed is the honest scalar for both machine and HUD.
      this.speed = Number.isFinite(this.inCar.speed) ? this.inCar.speed
        : Math.hypot(this.inCar.vx ?? 0, this.inCar.vz ?? 0);
      this.y = this.inCar.y ?? this.inCar.mesh?.position.y ?? 0;
      this.vy = 0;
      return;
    }

    // --- Space: a jump, or a vault over what stands in the way (js/leap.js) ---
    const load = this.huntLoad;
    const space = !load && (input.keys.has('Space') || !!input.touch?.jump);
    if (input.touch?.jump) input.touch.jump = false;
    if (space && !this._spaceWas && this.grounded && this.landT < 0) {
      this._spaceWas = true;
      leaveCover(this,input);
      if (leap(this, world) === 'vault') return;
    }
    this._spaceWas = space;
    const wasGrounded = this.grounded;
    let fell = 0;

    // --- stick → world direction, relative to the camera yaw ---
    // camera forward f = dir(camYaw); screen-right r = dir(camYaw − π/2) =
    // (cos, −sin) — verified against f × up. moveZ is −1 for W (Woods input).
    const mx = input.moveX, mz = input.moveZ;
    const fX = -Math.sin(camYaw), fZ = -Math.cos(camYaw);
    const rX = Math.cos(camYaw), rZ = -Math.sin(camYaw);
    let wx = fX * -mz + rX * mx, wz = fZ * -mz + rZ * mx;
    // The last step up to a carcass uses the regular collision and floor solver.
    if (load?.plant) { wx = load.dx; wz = load.dz; }
    const covered = this.cover && moveInCover(this,world,dt,wx,wz,input);
    const wl = Math.hypot(wx, wz);
    const moving = !covered && wl > 1e-3;
    if (moving) { wx /= wl; wz /= wl; this._dirX = wx; this._dirZ = wz; }

    // --- speed: snap accel toward jog/sprint, same rate braking to a stop ---
    // With the sights up there is no sprint at all and the jog is replaced by
    // AIM_SPEED. The Shift key is suppressed at the source rather than the
    // result being clamped afterwards, so there is still exactly ONE target
    // speed feeding the accel ramp below and entering or leaving aim is a
    // deceleration through the normal path, never a discontinuity.
    const shift = !covered && !this.aimLock && !load
      && (input.keys.has('ShiftLeft') || input.keys.has('ShiftRight'));
    const pace = this._pace(dt, shift, moving);
    const top = load ? load.pace : this.aimLock ? AIM_SPEED : pace;
    const wade = moving && this.grounded
      ? waterPlay?.brookSpeed ?? world.mappedWetlands?.speed(this.pos.x,this.pos.z,this.y) : null;
    const target = moving ? top * Math.min(1, wl) * (wade ?? 1) : 0;
    const dv = WALK.accel * dt;
    // Keep the planted foot fixed through the downstroke and recovery.
    if (!covered) this.speed = load?.plant ? target : this.kickPlant ? 0 : this.speed < target
      ? Math.min(target, this.speed + dv)
      : Math.max(target, this.speed - dv);

    // --- heading: the camera's bearing while aiming, else eased toward the
    //     move direction, shortest way around ---
    if (covered && !armed) {
      this.heading = Math.atan2(this.cover.nx,this.cover.nz);
    } else if (this.aimLock || covered) {
      // SNAPPED, not eased — the header argues this at length: an eased
      // heading and main.js's auto-follow are two controllers chasing each
      // other's output, and equality here makes the auto-follow term exactly
      // zero instead. Normalised because camYaw is a raw mouse accumulator
      // that grows without bound, and heading is read by the net layer, the
      // minimap and the exit math, all of which expect −π..π.
      //
      // Nothing else has to change for the stick to strafe: (wx, wz) above is
      // ALREADY camera-relative, so once the body sits on the camera's bearing
      // the same vector is sideways and backwards motion relative to the face
      // for free — no second frame conversion, and _dirX/_dirZ keep meaning
      // the true travel direction that the deceleration glide reads.
      this.heading = Math.atan2(Math.sin(camYaw), Math.cos(camYaw));
    } else if (moving) {
      const want = Math.atan2(-wx, -wz);
      let d = want - this.heading;
      d = ((d + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
      const step = WALK.turn * dt;
      this.heading += Math.abs(d) <= step ? d : Math.sign(d) * step;
    }

    // --- move + collide; substep so a dt spike can't tunnel a thin wall ---
    // The collider is now a CAPSULE in spirit: only what overlaps the band
    // between "high enough that I'd have to step over it" and head height can
    // stop you. That is what lets you walk over a doorstep and a fallen slab
    // while a wall panel and a wardrobe still block.
    const cOpts = this._c ??= { interior: true, yLo: 0, yHi: 0, aboveY: 0, waterEntry: true };
    const dist = this.speed * dt;
    if (dist > 0) {
      const steps = Math.max(1, Math.ceil(dist / (WALK.radius * 0.8)));
      const sx = this._dirX * dist / steps, sz = this._dirZ * dist / steps;
      for (let i = 0; i < steps; i++) {
        this.pos.x += sx; this.pos.z += sz;
        cOpts.yLo = this.y + INTERIOR.stepUp - 0.06;
        cOpts.yHi = this.y + INTERIOR.headroom;
        cOpts.aboveY = this.y + 0.3;   // roofs below the feet aren't obstacles
        world.collide(this.pos, WALK.radius, cOpts);
      }
      this.walkT += dist * 1.6; // stride phase rides on distance, not time
    }

    // --- vertical: stand, climb or fall ---
    // supportY answers "highest surface at or below where I could step", so
    // the three cases fall out of one query: it is above me but within a step
    // (climb), it is right under me (stand), or it is further down (fall).
    let support = world.supportY(this.pos.x, this.pos.z, this.y + INTERIOR.stepUp);
    if (waterPlay && this.vy <= 0 && (!this.grounded || support > this.y + .04)) {
      support = waterPlay.fallFloor(this.pos.x, this.pos.z, support);
    }
    // Follow the drawn slope down to the last submerged bank triangle.
    if (this.grounded && this.vy === 0 && Math.abs(support-this.y) <= INTERIOR.stepUp &&
        (world.clubs?.stairs(this.pos.x, this.pos.z, this.y) ||
          (waterPlay && support<this.y-.04 && support===world.wetlandBank?.heightAt(this.pos.x,this.pos.z)))) this.y = support;
    // (a body on its way UP is doing neither of the first two: it left the
    // ground on purpose, and the ground may not take it back until it falls)
    if (this.vy <= 0 && support > this.y + 0.002 && support <= this.y + INTERIOR.stepUp) {
      fell = -this.vy;
      this.y = support; this.vy = 0; this.grounded = true;
    } else if (this.vy <= 0 && this.y <= support + 0.04) {
      this.y = support; this.vy = 0; this.grounded = true;
    } else {
      this.vy = Math.max(-TERMINAL, this.vy - GRAVITY * dt);
      this.y += this.vy * dt;
      if (this.vy <= 0 && this.y <= support) { fell = -this.vy; this.y = support; this.vy = 0; this.grounded = true; }
      else this.grounded = false;
    }

    if (covered) finishCoverStep(this,world,dt,input,armed);
    // --- place + animate ---
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this.mesh.rotation.y = this.heading;
    // Cadence saturates (a faster run is longer strides, not blurred legs) and
    // the RUN blend takes over above WALK.runFrom, so the figure walks at a
    // walk, runs flat out at a sprint, and visibly changes gait between.
    this._animate(this.walkT, Math.min(1.25, this.speed / WALK.jog), runBlend(this.speed), this.speed);
    // Keep the sprint's arm swing on the same recorded cycle as its feet.
    // The air and the landing go over the stride (js/leap.js): a knee driven
    // up and the arms thrown, then the knees taking the ground.
    if (!this.grounded || !wasGrounded || this.landT >= 0) airStep(this, dt, wasGrounded, fell);
    if (this.doorAnim?.outside) exitDoorPose(this);
    // Apply combat last so the stride cannot overwrite an arm or the
    // planted leg of a kick. Only the on-foot path reaches this line.
    if (!this.cover) this.combatPose?.(dt);
  }

  // ---- the three paces ----------------------------------------------------
  // Returns the speed the legs are asked for this step, and keeps the breath:
  // a second press of Shift within WALK.tap of the first, held, is the sprint.
  _pace(dt, shift, moving) {
    this._paceT += dt;
    if (shift && !this._shiftWas) {
      if (this._paceT - this._shiftAt < WALK.tap) this._sprintHeld = true;
      this._shiftAt = this._paceT;
    }
    if (!shift) this._sprintHeld = false;
    this._shiftWas = shift;
    this.sprinting = this._sprintHeld && moving && this.tired <= 0 && this.stamina > 0;
    if (this.sprinting) {
      this.stamina = Math.max(0, this.stamina - dt / WALK.sprintFor);
      if (this.stamina === 0) { this.tired = WALK.tiredFor; this._sprintHeld = false; this.sprinting = false; }
    } else if (this.tired > 0) this.tired = Math.max(0, this.tired - dt);
    else this.stamina = Math.min(1, this.stamina + dt / WALK.recover);
    return this.sprinting ? WALK.sprint : shift ? (this.tired > 0 ? WALK.tired : WALK.jog) : WALK.walk;
  }

  // ---- boarding ----------------------------------------------------------
  // Start walking to `seat` of `veh` (a vehicles.js car or a Helicopter).
  // Claims the seat in the veh.seats occupancy registry IMMEDIATELY (created
  // lazily here), so two claimants can never both slide in; the claim is
  // released again on any cancel. cbs: { onDoor() — the door is reached,
  // play the door_open; onSeated(seat) — the handover moment, set game.car /
  // game.heli here; onCancel() — vehicle vanished / flew off mid-walk }.
  // Returns false when already busy or the seat is taken.
  boardVehicle(veh, seat = 0, cbs = null) {
    if (this.transitRide || this.inCar || this.boarding || this.exiting || veh.damage >= 1) return false;
    if (isHeli(veh) && (!skidsDown(veh) || (veh.proxy ? seat !== 1 || !cbs?.request : seat !== 0))) return false;
    veh.seats ??= [];                    // the occupancy registry, born here
    if (veh.seats[seat]) return false;   // somebody (maybe remote) got it first
    leaveCover(this);
    veh.seats[seat] = this;
    // You need both hands for a door handle. Dropped HERE rather than in
    // _finishBoard because the jog to the door is walking too, and a body that
    // strafed sideways to its own car at 3.1 m/s facing the camera would be
    // the most obviously broken thing in the game.
    this.aimLock = false;
    // door: the car's own door for this seat (js/cardoor.js), or null for the
    // machines that have none, which keep the slide. cbs may add `locked`
    // (the handle will not give: onLocked() and the walk-up is over) and
    // onShut() (the door has come shut behind the seated body).
    this.boarding = { veh, seat, phase: 'walk', t: 0, door: entryDoor(veh, seat), locked: false,
      sx: 0, sy: 0, sz: 0, fromH: this.heading, ...(cbs ?? {}) };
    return true;
  }

  // abort mid-board (second E, or the vehicle stopped existing): release the
  // seat claim, unfold, and hand the body back to the walk controller
  cancelBoarding() {
    const b = this.boarding;
    if (!b) return;
    if (isHeli(b.veh) && b.phase === 'slide' && b.threshold) {
      const {x,y,z} = b.threshold;
      this.pos.x = x; this.pos.z = z; this.y = y;
      this.mesh.position.set(x,y,z);
    }
    if (b.veh.seats?.[b.seat] === this) b.veh.seats[b.seat] = null;
    this.boarding = null;
    this.speed = 0;
    entryCancel(this, b);                // a door already moving falls shut
    this._stand();
    b.onCancel?.();
  }

  _boardStep(dt, world) {
    const b = this.boarding, veh = b.veh;
    // interruption safety: despawned/destroyed vehicle, a seat claimed over
    // us, or a remotely-piloted machine leaving the deck → back to walking
    if (!veh.mesh?.parent || veh.damage >= 1 || veh.seats?.[b.seat] !== this
        || (veh.airborne && b.phase === 'walk')) { this.cancelBoarding(); return; }
    const heli = isHeli(veh);
    if (heli) {
      const status = boardingStatus(b, dt);
      if (status === 'abort') { this.cancelBoarding(); return; }
      if (status === 'wait') { this.speed = 0; this._stand(); return; }
      // A resumed character may still be above the apron. Settle at the
      // START of the walk only, never step across a roof edge on the way.
      if (b.phase === 'walk' && !b.t && !this.grounded) {
        const floor = world.supportY(this.pos.x, this.pos.z, this.y + INTERIOR.stepUp);
        if (Math.abs(floor - veh.y) > .8 || this.jumped) { this.cancelBoarding(); return; }
        this.y = floor; this.vy = 0; this.grounded = true;
      }
    }
    const a = bodySeat(veh, b.seat);
    // a car with a door: everything after the walk is js/carentry.js
    if (b.door && b.phase !== 'walk') { entryStep(this, b, dt, a); return; }
    const vy = veh.y ?? veh.mesh.position.y ?? 0;
    const h = veh.heading, ch = Math.cos(h), sh = Math.sin(h);
    // local → world, ARCHITECTURE.md rotation: +x → (cos h, −sin h), −z → dir(h)
    const wX = (lx, lz) => veh.x + lx * ch + lz * sh;
    const wZ = (lx, lz) => veh.z - lx * sh + lz * ch;
    b.t += dt;

    if (b.phase === 'walk') {
      // the door point is the seat anchor pushed out past its own flank,
      // recomputed EVERY frame so a car still creeping to a stop (or shoved
      // by traffic) keeps its door honest under our feet
      // …or, for a car's door, where you stand to open it: beside the handle
      // and clear of the leaf's swing
      const side = b.door ? b.door.stand.x : Math.sign(a.x || -1) * ((veh.wid ?? 1.62) / 2 + DOOR_OUT);
      const doorZ = b.door ? b.door.stand.z : a.z;
      const dx = wX(side, doorZ) - this.pos.x, dz = wZ(side, doorZ) - this.pos.z;
      const dist = Math.hypot(dx, dz);
      // ROUND THE CAR, NOT THROUGH IT. The door may be on the far side (you
      // came up on the passenger's side and the wheel is on the left). The
      // way there is planned in the car's own frame, every frame, round the
      // nearer end of the body (js/carhull.js planRound), and the body is
      // solid to us the whole walk: only from the handle on are we "in" it.
      // Reuse the walk planner for the skids and cabin. Cross in front,
      // clear of the long tail boom and its rotor.
      const car = (heli || typeof veh.kind === 'string') && veh.len > 0 && veh.wid > 0 ? veh : null;
      const hw = car ? car.wid / 2 : 0, hl = car ? car.len / 2 : 0;
      let tx = dx, tz = dz, left = dist, round = false;
      if (car) {
        const px = this.pos.x - veh.x, pz = this.pos.z - veh.z;
        const R = planRound(hw, hl, ROUND_CLEAR, px * ch - pz * sh, px * sh + pz * ch, side, doorZ,
          b.route ??= makeRoute(), heli ? 12 : b.ban ?? 0);
        left = R.len;
        // (latched: past the last corner the way is straight again, and that
        // is no reason to break into a run along the flank)
        round = b.round = b.round || !R.direct;
        tx = wX(R.x[0], R.z[0]) - this.pos.x; tz = wZ(R.x[0], R.z[0]) - this.pos.z;
        // Blocked by something the plan cannot see (a wall along this end, a
        // car parked nose to tail): no ground gained for a second, so try the
        // other end, once. After that it is the patience below that decides.
        if (left < (b.best ?? Infinity) - 0.05) { b.best = left; b.stall = 0; }
        else if (!R.direct && !b.ban && R.corner >= 0 && (b.stall = (b.stall ?? 0) + dt) > 1.0) {
          b.ban = 1 << R.corner; b.best = Infinity; b.stall = 0;
        }
      }
      // give up when it drove off, we ran out of patience (wedged on a wall),
      // or the door floats a storey away (bridge deck, remote takeoff). The
      // patience is for the way actually asked of us: round a bus is 25 m.
      b.limit ??= 6 + left / 2.2;
      if (dist > 13 + hl || b.t > b.limit || Math.abs(vy - this.y) > 2.5) {
        this.cancelBoarding(); return;
      }
      if (dist >= DOOR_R) {
        // ease the heading toward the next point of the way and go there like
        // the walker does: a jog while it is far, a brisk walk round the body
        const tl = Math.hypot(tx, tz) || 1e-6;
        const want = Math.atan2(-tx, -tz);
        let dh = want - this.heading;
        dh = ((dh + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
        const stepH = WALK.turn * dt;
        this.heading += Math.abs(dh) <= stepH ? dh : Math.sign(dh) * stepH;
        const cap = round && left < ROUND_NEAR ? ROUND_V : WALK.jog;
        const spd = Math.min(cap, 1.2 + left * 2.0);       // slow into the door
        let mv = Math.min(tl, spd * dt);
        this.pos.x += (tx / tl) * mv; this.pos.z += (tz / tl) * mv;
        // a first leg shorter than the stride (stepping off the flank, the
        // last of a corner): spend the rest of the stride on the next one
        if (car && mv < spd * dt - 1e-6 && b.route.n > 1) {
          const R = b.route, ax = wX(R.x[1], R.z[1]) - this.pos.x, az = wZ(R.x[1], R.z[1]) - this.pos.z;
          const al = Math.hypot(ax, az), more = Math.min(al, spd * dt - mv);
          if (al > 1e-6) { this.pos.x += (ax / al) * more; this.pos.z += (az / al) * more; mv += more; }
        }
        // its own hull first (main.js leaves the car being boarded out of
        // world.carHulls, because from the handle on the body goes INTO it),
        // with no more room than the place we stand to open the door leaves
        if (car) hullPushOut(this.pos, Math.max(0.05, Math.min(WALK.radius, Math.abs(side) - hw - 0.04)), car);
        const cOpts = this._c ??= { interior: true, yLo: 0, yHi: 0, aboveY: 0 };
        cOpts.yLo = this.y + INTERIOR.stepUp - 0.06;
        cOpts.yHi = this.y + INTERIOR.headroom;
        cOpts.aboveY = this.y + 0.3;
        world.collide(this.pos, WALK.radius, cOpts);
        const sup = world.supportY(this.pos.x, this.pos.z, this.y + INTERIOR.stepUp);
        if (heli && Math.abs(sup - this.y) > INTERIOR.stepUp) {
          this.pos.x = this.mesh.position.x; this.pos.z = this.mesh.position.z;
          this.cancelBoarding(); return;
        }
        if (Math.abs(sup - this.y) <= INTERIOR.stepUp) this.y = sup;
        this.walkT += mv * 1.6;
        this.speed = mv / Math.max(dt, 1e-4);
        this.mesh.position.set(this.pos.x, this.y, this.pos.z);
        this.mesh.rotation.y = this.heading;
        // Cadence saturates (a faster run is longer strides, not blurred legs) and
    // the RUN blend takes over above WALK.runFrom, so the figure walks at a
    // walk, runs flat out at a sprint, and visibly changes gait between.
    this._animate(this.walkT, Math.min(1.25, this.speed / WALK.jog), runBlend(this.speed), this.speed);
        return;
      }
      // at the door: remember where we stand IN THE VEHICLE'S FRAME so the
      // slide stays glued to the car even while it keeps creeping under us
      b.phase = b.door ? 'reach' : 'slide'; b.t = 0;
      const rx = this.pos.x - veh.x, rz = this.pos.z - veh.z;
      b.sx = rx * ch - rz * sh;          // inverse of the wX/wZ rotation
      b.sz = rx * sh + rz * ch;
      b.sy = this.y - vy;
      if (heli) b.threshold = {x:this.pos.x, y:this.y, z:this.pos.z};
      b.fromH = this.heading;
      this.speed = 0;
      // with a door the handle comes first, and it may not give
      if (b.door) { entryStep(this, b, 0, a); return; }
      b.onDoor?.();                      // sfx('door_open') lives out there
    }

    // phase 'slide': door → seat, eased, in the vehicle's own frame; a small
    // sin() hop sells the climb over the sill while sitPose folds the limbs
    const k = smooth(Math.min(1, b.t / BOARD_T));
    const lx = b.sx + (a.x - b.sx) * k;
    const ly = b.sy + (a.y - SIT_DROP - b.sy) * k + Math.sin(k * Math.PI) * 0.14;
    const lz = b.sz + (a.z - b.sz) * k;
    let dh = h - b.fromH;
    dh = ((dh + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
    this.heading = b.fromH + dh * k;     // turn to face the nose on the way in
    this.pos.x = wX(lx, lz); this.pos.z = wZ(lx, lz);
    this.y = vy + ly;
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this.mesh.rotation.y = this.heading;
    this._sit(k, heli && b.seat === 1 ? .52 : 1);
    if (b.t >= BOARD_T) this._finishBoard(b, veh, a);
  }

  // Seat reached: hand the mesh to the vehicle. PARENTED, not re-posed per
  // frame — traffic.js and driveStep() write car x/z/heading directly and
  // vehicles.update() syncs the meshes AFTER us in the frame, so copying the
  // transform here would always trail by a frame and would miss the
  // suspension roll/pitch and the offroad judder entirely. The inner body
  // group (userData.body on cars, _body on the heli) carries those tilts,
  // so a parented rider leans into corners for free.
  _finishBoard(b, veh, a) {
    this.boarding = null;
    this.inCar = veh;
    this.seat = b.seat;
    const carrier = veh.mesh?.userData?.body ?? veh._body ?? veh.mesh;
    carrier.add(this.mesh);              // three.js detaches from the scene itself
    this.mesh.position.set(a.x, a.y - SIT_DROP, a.z);
    this.mesh.rotation.y = 0;            // face the nose (local −z)
    this._sit(1, isHeli(veh) && b.seat === 1 ? .52 : 1);
    this.pos.x = veh.x; this.pos.z = veh.z;
    this.heading = veh.heading;
    this.speed = 0; this.vy = 0;
    // the glass shows who is at the wheel (js/carglass.js): us, in our jacket
    if (b.seat === 0 && b.door) setDriver(veh, { jacket: this._cit.look.jacket, cit: this._cit });
    else if (b.seat === 1 && !isHeli(veh)) setPassenger(veh, this._cit);
    b.onSeated?.(b.seat);                // ONLY now may game.car/heli be set
  }

  // ---- exiting -----------------------------------------------------------
  // A quick step-out instead of a teleport. The caller drops game.car/heli
  // BEFORE calling (control returns to the street immediately — the camera
  // flips to walk mode and this ~0.35 s just moves the body). Landing point
  // is the seat pushed 0.9 m past its own flank, shoved out of walls by
  // collide() and dropped onto the nearest deck by supportY() — stepping out
  // of a helicopter parked on a roof must NOT fall to the street.
  // cbs: { onOut() — feet on the ground, play the door_close }.
  beginExit(cbs = null) {
    const veh = this.inCar;
    if (!veh || this.exiting) return false;
    if (isHeli(veh) && !veh.gone && veh.airborne) return false;
    if (veh.seats?.[this.seat] === this) veh.seats[this.seat] = null;
    this.inCar = null;
    const a = bodySeat(veh, this.seat);
    const h = veh.heading, ch = Math.cos(h), sh = Math.sin(h);
    const world = this._world;
    let vy = veh.y ?? veh.mesh?.position.y ?? 0;
    if (world && isHeli(veh) && veh.airborne && veh.gone)
      vy = world.supportY(veh.x, veh.z, vy + INTERIOR.stepUp);
    const door = entryDoor(veh, this.seat);
    if (this.doorAnim?.veh === veh) this.doorAnim = null;   // stepping out again before it shut
    if (this.seat === 0 && door) setDriver(veh, null);      // the seat is empty from here on
    else if (this.seat === 1 && !isHeli(veh)) setPassenger(veh, null);
    let ox = Math.sign(a.x || -1) * ((veh.wid ?? 1.62) / 2 + (door ? 0.78 : 0.9)), oz = a.z;
    // Stand just behind the open edge so the closing arc clears the hips.
    // Check this point against the same walls, hulls and ground as any exit.
    if (canStandAtDoor(veh, door, cbs?.voluntary)) {
      const length = door.zB - door.zF;
      const side = Math.max(Math.abs(ox) - door.hingeX, length * Math.sin(DOOR_MAX) - .08);
      ox = door.side * (door.hingeX + side);
      oz = Math.max(oz, door.zF + Math.sqrt(Math.max(0, (length + .24) ** 2 - side ** 2)));
    }
    const t = { x: veh.x + ox * ch + oz * sh, z: veh.z - ox * sh + oz * ch };
    let ty = vy;
    if (world && isHeli(veh)) {
      const landing = heliExit(world, veh, ox, vy);
      t.x = landing.x; t.z = landing.z; ty = landing.y;
    } else if (world) {
      // a couple of passes settle corner cases (door opens into a wall AND
      // the river bank, say); collide() returns false once we sit clean
      const exitBand = { yLo: vy, aboveY: vy + 0.3 };
      for (let i = 0; i < 3 && world.collide(t, WALK.radius, exitBand); i++);
      // NEVER STAND UP INSIDE A CAR. Parked hard against another one, the
      // place beside our door is the neighbour's wing, and two hulls a
      // shoulder apart push a point back and forth without ever letting it
      // go. Then the feet come down further along our own flank instead,
      // the first place that is nobody's metal.
      if (inAHull(world, t.x, t.z, vy)) {
        const hl = veh.len > 0 ? veh.len / 2 : 0;
        for (let k = 0; k < (hl ? 6 : 4); k++) {
          // k 4, 5: boxed in on that whole side, so past the nose, then past the tail
          const lx = k < 4 ? ox : Math.sign(ox) * 0.4, lz = k < 4 ? a.z + EXIT_ALONG[k] : (k === 4 ? -1 : 1) * (hl + 0.9);
          _alt.x = veh.x + lx * ch + lz * sh; _alt.z = veh.z - lx * sh + lz * ch;
          for (let i = 0; i < 3 && world.collide(_alt, WALK.radius, exitBand); i++);
          if (!inAHull(world, _alt.x, _alt.z, vy)) { t.x = _alt.x; t.z = _alt.z; break; }
        }
      }
      ty = world.supportY(t.x, t.z, vy + INTERIOR.stepUp);
    }
    this._scene.add(this.mesh);          // back into world space, still folded
    // door: out through the car's own door (js/carentry.js exitStep), which
    // opens first; cbs.onShut() hears it come shut behind us
    this.exiting = { veh, t: 0, door, seat: this.seat, phase: 'open', ax: a.x, toH: h,
      fx: veh.x + a.x * ch + a.z * sh, fy: vy + a.y - SIT_DROP,
      fz: veh.z - a.x * sh + a.z * ch,
      tx: t.x, ty, tz: t.z, ...(cbs ?? {}) };
    if (cbs?.voluntary && !isHeli(veh) && !isJet(veh)) trackExit(this.exiting, a);
    this.heading = h;
    this.speed = 0;
    this._dirX = -Math.sin(h); this._dirZ = -Math.cos(h);
    this.pos.x = this.exiting.fx; this.pos.z = this.exiting.fz;
    this.mesh.position.set(this.exiting.fx, this.exiting.fy, this.exiting.fz);
    this.mesh.rotation.y = h;
    return true;
  }

  _exitStep(dt) {
    const x = this.exiting;
    if (x.ride) {
      const rate=followDoor(x,this._world);
      if (x.door) dt*=rate;
    }
    if (x.door) {
      if (!x.veh.mesh?.parent) {
        x.door=null; x.t=0;
        x.fx=this.pos.x; x.fy=this.y; x.fz=this.pos.z;
      }
      else {
        const done=exitStep(this, x, dt);
        if (x.ride && jumpClear(this,x)) return;
        if (!done) return;
        this.exiting = null;
        this.y = x.ty; this.vy = 0; this.grounded = true;
        this.mesh.position.y = x.ty;
        this._dirX = -Math.sin(this.heading); this._dirZ = -Math.cos(this.heading);
        if (x.ride) runOut(this,x);
        this._stand();
        x.onOut?.();
        return;
      }
    }
    x.t += dt;
    const k = smooth(Math.min(1, x.t / EXIT_T));
    const px = x.fx + (x.tx - x.fx) * k;
    const pz = x.fz + (x.tz - x.fz) * k;
    const py = x.fy + (x.ty - x.fy) * k + Math.sin(k * Math.PI) * 0.12;
    this.pos.x = px; this.pos.z = pz; this.y = py;
    this.mesh.position.set(px, py, pz);
    this._sit(1 - k, isHeli(x.veh) && x.seat === 1 ? .52 : 1);
    if (x.ride) {
      x.stepProgress=k;
      if (jumpClear(this,x)) return;
    }
    if (x.t >= EXIT_T) {
      this.exiting = null;
      this.y = x.ty; this.vy = 0; this.grounded = true;
      this.mesh.position.y = x.ty;
      this._stand();                     // limbs relaxed the instant we land
      if (x.ride) runOut(this,x);
      x.onOut?.();
    }
  }

  // ---- thrown out through the windscreen ---------------------------------
  // Called by main.js on the step a crash was hard and square enough
  // (js/ejection.js shouldEject). Lets go of the seat the way setInCar(null)
  // does (seat registry, re-parenting out of the car's body group, limbs) but
  // instead of standing the body beside the car it hands it to the ragdoll,
  // which flies it from the seat it was sitting in. While `ragdoll` is set,
  // update() belongs to _ragStep and input does nothing. cbs.onHit(u, what)
  // hears the first ground contact and the first wall, for the bill.
  eject(veh, cbs = null) {
    if (!veh || this.inCar !== veh) return false;
    const seat = this.seat;
    const a = bodySeat(veh, seat);
    if (veh.seats?.[seat] === this) veh.seats[seat] = null;
    this.inCar = null; this.boarding = null; this.exiting = null;
    this.aimLock = false;
    this._dropDoor();
    if (seat === 0 && typeof veh.kind === 'string') setDriver(veh, null);
    else if (seat === 1) setPassenger(veh, null);
    this._scene.add(this.mesh);          // world space again
    const st = launchBody(veh, a, 0.92 * PLAYER_SCALE);
    st.onHit = cbs?.onHit ?? null;
    this.ragdoll = st;
    this.mesh.rotation.order = 'YXZ';    // yaw outermost: the tumble is about the body's own axes
    this._cit.ragdollPose();
    this.mesh.visible = true;
    this._ragPlace();
    return true;
  }

  _ragStep(dt, world) {
    const st = this.ragdoll;
    if (st.stepFall) return st.stepFall(dt);
    const going = stepBody(st, dt, world, st.onHit);
    if (st.exit && st.phase!=='rise' && !st.settled) rollPose(this._cit.parts,st,dt);
    this._ragPlace();
    // Let each limb settle against the slope once a fatal ejection has
    // spent its momentum. Keep a body supported on a bonnet on the metal.
    if (st.fatal && st.phase === 'lie' && !st.settled) {
      st.settled = true;
      if (!st.car || st.gy - world.supportY(st.x,st.z,st.gy+.3) < .3) collapse(this, world);
    }
    // Getting up is a move with hands and knees in it (js/bodymoves.js), out
    // of the shape the body lay in: remembered once, on the first step of it.
    if (st.phase === 'rise') {
      if (!st.lay) { st.lay = snapshot(this._cit.parts); this.onLeap?.('rise'); }
      this._stand();
      getUpPose(this._cit.parts, st.rise ?? 0, st.faceUp, st.lay);
    }
    if (!going) this.endRagdoll();
  }

  /**
   * Thrown to the ground from where the body stands or sits, without a car
   * crash behind it: pulled out of a seat, knocked over. v is the push (m/s,
   * world), up the lift. The same ragdoll as eject(), so it lies and gets up
   * the same way.
   */
  tumble(vx, vz, up = 2.2, cbs = null) {
    if (this.ragdoll) return false;
    leaveCover(this);
    const veh = this.inCar;
    if (veh?.seats?.[this.seat] === this) veh.seats[this.seat] = null;
    this.inCar = null; this.boarding = null; this.exiting = null; this.vault = null;
    this.aimLock = false;
    this._dropDoor();
    this._scene.add(this.mesh);
    const hip = 0.92 * PLAYER_SCALE;
    const st = launchBody({ x: this.pos.x, z: this.pos.z, y: this.y, heading: this.heading,
      impactVx: vx / 0.8, impactVz: vz / 0.8 }, { x: 0, y: hip - 0.35, z: 0 }, hip);
    st.car = null; st.vy = up; st.ap *= 0.6;
    if (!(vx * vx + vz * vz > 0.01)) st.yaw = this.heading;
    st.onHit = cbs?.onHit ?? null;
    this.ragdoll = st;
    this.mesh.rotation.order = 'YXZ';
    this._cit.ragdollPose();
    this._ragPlace();
    return true;
  }

  die(world) {
    leaveCover(this);
    const vehicle = this.inCar;
    this.cancelBoarding();
    if (this.exiting?.door) setDoor(this.exiting.veh, this.exiting.seat, 0);
    this.exiting = this.vault = this.held = null;
    if (vehicle) this.setInCar(null);
    this._dropDoor();
    this.aimLock = this.sprinting = this.jumped = false;
    this.landT = -1;
    this.mesh.visible = true;
    // Damage can be called from inside stepBody. Keep that flight, including
    // its next wall/ground contact, but never let it start a recovery.
    const st = this.ragdoll;
    if (st && st.phase !== 'rise') {
      st.stay = st.fatal = true;
      return;
    }
    collapse(this, world, vehicle);
  }

  // Keep the patient at the same point until the owner ends the incident.
  // Replace a moving ragdoll even if a fatal hit came from its own step.
  lieDown() {
    const y = this.ragdoll?.gy ?? this.y;
    this.ragdoll = null;
    this.tumble(0,0,0);
    Object.assign(this.ragdoll,{ phase:'lie', stay:true, pitch:Math.PI/2,
      roll:0, y:y+.16, gy:y });
    this.mesh.visible = true;
    this._ragPlace();
  }

  // whatever door we had open is let go of (thrown out, torn down)
  _dropDoor() {
    const d = this.doorAnim;
    this.doorAnim = null;
    if (d) setDoor(d.veh, d.seat, 0);
  }

  /** The car whose door we have open or are opening, if any (main.js keeps
   *  its cabin in for exactly that long). */
  get doorCar() {
    return this.doorAnim?.veh ?? (this.boarding?.door ? this.boarding.veh : null)
      ?? (this.exiting?.door ? this.exiting.veh : null);
  }

  // pos/y/heading/speed mirror the flying body, so the chase camera, the
  // streamer, the minimap and the wire all follow it with no code of their
  // own. `grounded` stays true and `vy` 0 on purpose: js/vitals.js bills a
  // grounded false → true edge as a fall, and the ragdoll bills its own.
  _ragPlace() {
    const st = this.ragdoll;
    const f = feetFor(st, this._ragFeet ??= { x: 0, y: 0, z: 0 });
    this.mesh.position.set(f.x, f.y, f.z);
    this.mesh.rotation.set(st.pitch, st.yaw, st.roll);
    this.pos.x = st.x; this.pos.z = st.z;
    this.y = Math.max(st.gy, st.y - st.hip);
    this.vy = 0; this.grounded = true;
    this.heading = st.yaw;
    this.speed = Math.sqrt(st.vx * st.vx + st.vz * st.vz);
  }

  /** Back on two feet where the body lies (also: the hospital respawn). */
  endRagdoll() {
    const st = this.ragdoll;
    if (!st) return;
    if (st.stepFall) this._cit.releaseFall();
    this.ragdoll = null;
    this.mesh.rotation.order = 'XYZ';
    this.mesh.rotation.set(0, this.heading, 0);
    this.y = st.gy; this.vy = 0; this.grounded = true; this.speed = 0;
    this._dirX = -Math.sin(this.heading); this._dirZ = -Math.cos(this.heading);
    this.mesh.position.set(this.pos.x, this.y, this.pos.z);
    this._stand();
    this._animate(this.walkT, 0);
  }

  // ---- instant path (legacy) ---------------------------------------------
  // The old teleport enter/exit, kept for tools, tests and interruption
  // fallbacks — same seat registry, same parenting, zero animation. The
  // game's E key goes through boardVehicle()/beginExit() instead.
  setInCar(car) {
    if (car) {
      leaveCover(this);
      this.aimLock = false;              // same reason as boardVehicle()
      car.seats ??= [];
      if (!car.seats[0]) car.seats[0] = this;
      this.inCar = car;
      this.seat = 0;
      if (typeof car.kind === 'string') setDriver(car, { jacket: this._cit.look.jacket, cit: this._cit });
      const a = bodySeat(car, 0);
      const carrier = car.mesh?.userData?.body ?? car._body ?? car.mesh;
      if (carrier) {
        carrier.add(this.mesh);
        this.mesh.position.set(a.x, a.y - SIT_DROP, a.z);
        this.mesh.rotation.y = 0;
      }
      this._sit(1);
      return;
    }
    const c = this.inCar;
    this.inCar = null;
    if (c) {
      if (c.seats?.[this.seat] === this) c.seats[this.seat] = null;
      if (this.seat === 0 && typeof c.kind === 'string') setDriver(c, null);
      else if (this.seat === 1) setPassenger(c, null);
      this._dropDoor();
      this._scene.add(this.mesh);        // world space again
      // step out 1.4 m to the vehicle's RIGHT — right of dir(h) is
      // dir(h − π/2) = (cos h, −sin h) — then let the world push us clear
      this.pos.x = c.x + Math.cos(c.heading) * 1.4;
      this.pos.z = c.z - Math.sin(c.heading) * 1.4;
      this.heading = c.heading;
      this.speed = 0;
      this._dirX = -Math.sin(c.heading); this._dirZ = -Math.cos(c.heading);
      const world = this._world;
      let y = c.y ?? c.mesh?.position.y ?? 0;
      if (world) {
        const exitBand = { yLo: y, aboveY: y + 0.3 };
        for (let i = 0; i < 3 && world.collide(this.pos, WALK.radius, exitBand); i++);
        // a helicopter parked on a roof: take the surface nearest ITS level
        y = world.supportY(this.pos.x, this.pos.z, y + INTERIOR.stepUp);
      }
      this.y = y; this.vy = 0; this.grounded = true;
      this.mesh.position.set(this.pos.x, y, this.pos.z);
      this.mesh.rotation.y = this.heading;
      this._stand();
      this._animate(this.walkT, 0);      // limbs relaxed the instant we appear
    }
    this.mesh.visible = true;
  }

  // Scene teardown (mode switch, hot reload). Releases the seat first so the
  // vehicle's occupancy registry does not keep a dead body parked in it, then
  // hands the avatar back to citizen.js — which unhooks it from whatever it is
  // parented to, the scene or a car's body group.
  dispose() {
    const veh = this.inCar ?? this.boarding?.veh ?? null;
    const seat = this.inCar ? this.seat : this.boarding?.seat;
    if (veh?.seats && seat != null && veh.seats[seat] === this) veh.seats[seat] = null;
    this.inCar = null; this.boarding = null; this.exiting = null; this.ragdoll = null;
    this._dropDoor();
    this._cit.dispose();
  }
}
