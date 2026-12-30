// ==========================================================================
// Combat: the player's fists, and the money that falls out of people
//
// Rebuilt 25 Nov 2026 for Frank ("jak je to v GTA 5... teď když bouchnu
// prostě levým tlačítkem myši, tak ona to tak jako strčí, ale nebouchne to
// jako pěstí"). What changed, and where it lives:
//
//   js/fightmoves.js   the punches as RECORDINGS (jab, cross, hook), their
//                      damage windows measured off the clips, the light chain,
//                      what a blow does to a body, who hits back. Pure.
//   js/combat.js       this file: the player's side. A swing, the stance, the
//                      block, being hit, finding who the fist meets, and the
//                      one door every blow goes through.
//   js/fightpeds.js    the crowd's side: the flinch, the knock-down and getting
//                      up, and the pedestrian who puts their fists up.
//   js/fightpose.js    the player's guard, punches and flinch on the body.
//   js/fightfx.js      a few drops of blood in the air; js/fighthud.js the
//                      health bar over whoever you are fighting;
//                      js/fightsfx.js the sounds; js/pocket.js the money.
//
// ---- THE SWING IS DEADLINES, NEVER A COUNTDOWN ----------------------------
//
// A swing is a move (fightmoves.js MOVES) started at an absolute time on this
// module's own clock. Everything that follows is a comparison against it:
// the damage window [open, shut] of the clip, the moment the next press may
// cut it short (chain), the end. The clock is LOCAL and accumulated from dt,
// clamped to 0.25 s a step, for js/vitals.js's reason: a hidden tab or a
// breakpoint must not come back to a fist that already landed on a world that
// moved on without it. stepGame(dt) runs several times per rendered frame, so
// every comparison is idempotent and a swing spends its ONE victim once
// (`_landed`), however many times it is stepped.
//
// Three presses in rhythm are jab, cross, hook (fightmoves.js nextMove). Z
// throws a hook, as does Q in the open. A press during recovery is buffered for
// BUFFER_T and starts the next punch the moment the current one may be cut
// (its `chain` time), which is what lets a combo flow instead of stutter. A
// HELD button (a phone's attack button is a held flag) repeats with a short
// rest, so tapping and holding throw at the same rate.
//
// ---- THE STANCE ------------------------------------------------------------
//
// Hitting somebody, being hit or holding block puts the fists up for STANCE_T
// seconds: the guard (the first frame of the recorded jab, fists by the face)
// over the walk, the body turned to the camera (player.aimLock, so the stick
// strafes), the walk capped. Standing still the guard takes the recording's
// legs too (feet apart, knees soft); walking, only the arms. Shift drops it at
// once, so you can still run after somebody.
//
// ---- WHERE THE POSE GOES: js/fightpose.js ---------------------------------
//
// ---- THE ARC IS THE SOFT LOCK ----------------------------------------------
//
// The reach is generous (1.45 to 1.75 m centre to centre, the hook steps in)
// and the arc is +-50 degrees around the camera. That generosity is the aim
// assist; turning the body toward the nearest target instead would fight
// player.aimLock, which drives the heading to the camera for as long as it is
// set, and two systems steering one heading is how a character ends up facing
// neither way. The search runs over every TARGET SOURCE handed in (the crowd,
// and since the wanted-rules session, the driver thrown out of a jacked car),
// each with nearest(x, z, r, want) and hurt(p, blow); the nearest valid body
// across all of them wins. `want` is asked about the cone and the height, so
// somebody standing behind you never shields the man you are swinging at.
//
// ---- EVERYTHING GOES THROUGH hurt() -----------------------------------------
//
// Not one line here writes a pedestrian's state, position or health. A blow
// record goes through the source's hurt(), and the ragdoll, the blood stain,
// the panic, onPedHit and onPedKilled are all on the far side of it. A blow on
// a modelled body carries `ko: true`: when it floors them, pedestrians.js
// hands the body upright to js/fightpeds.js, which plays the fall from a
// recording instead of throwing a ragdoll. The old figure is still thrown.
//
// ---- WHAT IS LOCAL, AND WHAT IS SHARED --------------------------------------
//
// WHO you punch is local, as being run over is (js/pedestrians.js): a hit body
// is released from its slot into this tab's ownership. Shared is the pocket
// (a function of the world seed) and the SIGHT of the swing: onSwing tells
// js/netcity.js, which sends the move to the room so the other players see
// your punches, and `stance` rides in the state blob so they see your guard.
//
// The wind-up, release, contact and landing each own one cue in fightsfx.js.
// ==========================================================================

import { pocketOf } from './pocket.js';
import { MOVES, nextMove, reactionFor, inWindow, STANCE_T, playerTakes } from './fightmoves.js';
import { FightPeds } from './fightpeds.js';
import { poseFighter, HURT_T } from './fightpose.js';
import { kickContact } from './kick-contact.js';
import { fightSfx } from './fightsfx.js';

// ---- the swing ----------------------------------------------------------
const BUFFER_T = 0.36;      // a press this long before the swing may be cut is
                            // remembered: mashing the button still combos
const REPEAT_GAP = 0.12;    // extra rest between HELD swings
const MAX_DT = 0.25;        // vitals.js's clamp, for vitals.js's reason
const STUN_T = 0.3;         // a punch in the face: no swing starts for this long

// ---- reach ----------------------------------------------------------------
const ARC_COS = 0.64;                    // cos 50 degrees
// Feet to feet: a kerb is 0.15 m and a storey 3 m, so this separates a walker
// below a bridge deck from one you can reach. A body with no mesh skips it.
const MAX_DY = 1.4;

// what the wallet's ticker says (Czech: it reaches the player's eyes)
const LOOT_LABEL = 'kapsa';

// The crime keys, spelled without diacritics ON PURPOSE: keys crossing into
// the wanted rules, not display text.
const CRIME_FIGHT = 'rvacka';
const CRIME_KILL = 'zabiti';

const NO_CTX = Object.freeze({});

export class Combat {
  /**
   * Every field is optional and may be null:
   *   peds     js/pedestrians.js: nearest(), hurt(), and the fight's handover
   *            (takeOver, handBack, corpse) for js/fightpeds.js
   *   targets  every source a fist can find somebody in, each with nearest()
   *            and hurt(), optionally react(p, rx, move); defaults to [peds]
   *   chatter  leaves room for combat dialogue
   *   wallet   earn() is all we use
   *   audio    game audio or an injected one-shot sink
   *   vitals   damage(n, cause) when somebody hits the player back
   *   fx       blood(x, y, z, dx, dz, k, hit): drops and bullet marks (js/fightfx.js)
   *   hud      foe(p, now): the health bar over whoever you hit (js/fighthud.js)
   */
  constructor({ peds, targets, chatter, wallet, audio, vitals, fx, hud } = {}) {
    this.peds = peds ?? null;
    this.targets = (Array.isArray(targets) && targets.length ? targets : [this.peds]).filter((t) => t);
    this.chatter = chatter ?? null;
    this.wallet = wallet ?? null;
    this.audio = audio ?? null;
    this.vitals = vitals ?? null;
    this.fx = fx ?? null;
    this.hud = hud ?? null;
    this.sfx = fightSfx(this.audio, this.chatter);
    // the crowd's half of every fight: reactions, knock-downs, brawlers
    this.crowd = new FightPeds({ peds: this.peds, combat: this, sfx: this.sfx, fx: this.fx, hud: this.hud });

    /** True from the moment a swing starts until it has recovered. */
    this.busy = false;

    this._now = 0;
    this._move = null;       // the move this swing is
    this._t0 = 0;            // when it started
    this._chainAt = 0;       // a buffered press may cut it from here
    this._endAt = 0;
    this._repeatAt = 0;
    this._live = false;
    this._landed = false;
    this._queued = null;     // 'light' | 'heavy' buffered
    this._queueAt = 0;
    this._step = 0;          // where in the light chain the next press is
    this._lastEnd = -Infinity;

    this._stanceUntil = 0;   // the fists are up until then
    this._blocking = false;
    this._guardAt = -Infinity;
    this._blockedAt = this._contactAt = -Infinity;
    this.counterUntil = 0;
    this.impacts = null; // Optional street geometry and weapon feedback
    this._hurtAt = -Infinity;
    this._hurtRole = 'hitHead';

    this._player = null;
    this._ready = false;
    this._hold = false;      // the hands are the UI's this step (ctx.hold)
    this._camYaw = 0;
    this._hasYaw = false;
    this._lockedAim = false;
    this._speed = 0;

    this._crimeFns = [];
    this._swingFns = [];

    // ONE blow record for the life of the process; hurt() must READ it, never
    // keep it (the next punch rewrites it in place).
    this._blow = { dmg: 0, launch: false, ko: false, down: false, vx: 0, vz: 0, vy: 0, spin: 0,
      cause: 'pěst', move: '', by: 'fist', blood: 0 };
    this._want = (p) => this._inArc(p);
    this._kick = null;
    this._pose = () => this._poseStep();
    this._sx = 0; this._sz = 0; this._sy = 0;
    this._dx = 0; this._dz = -1;
    this._reach2 = 0;
    this._body = null;       // the citizen record whose poses we drive
  }

  /** True while the fists are up (shared with the room: js/netcity.js). */
  get stance() { return this._ready && (this._now < this._stanceUntil || this._blocking || this._live); }
  /** The active punch or kick key, or null. */
  get move() { return this._live ? this._move.key : null; }
  /** The module's own clock, seconds (js/fightpeds.js runs on it). */
  get now() { return this._now; }

  // ---------------------------------------------------------------- frame ----

  /**
   * One physics step. ctx = { player, onFoot, camYaw, input, block, down, hold }.
   * down: the player cannot be fought (SEJMUT, ZATČEN, a story film, the
   * chapter card): no swing, and anybody fighting him lets go. hold: the
   * mouse and keys belong to something else for now (the big map, a panel):
   * no new swing starts and no press is kept for later, but the fight around
   * him goes on, because the city does not pause under the map.
   * MUST be called every step, on foot or not: it is the only thing that
   * advances the clock and what cancels a swing the moment the player can no
   * longer throw one.
   */
  update(dt, ctx) {
    const c = ctx || NO_CTX;
    const step = Number.isFinite(dt) && dt > 0 ? (dt > MAX_DT ? MAX_DT : dt) : 0;
    this._now += step;
    this.crowd._now = this._now;

    const player = c.player ?? null;
    if (Number.isFinite(c.camYaw)) { this._camYaw = c.camYaw; this._hasYaw = true; }
    if (player !== this._player) {
      if (this._player) {
        this._queued = null;
        this.counterUntil = 0;
        this._hurtAt = this._blockedAt = -Infinity;
        this._blocking = false;
        this.sfx.reset();
      }
      this._cancel();
      this._stanceUntil = 0;
      this._player = player;
      this._body = null;
    }

    const onFoot = c.onFoot !== undefined ? !!c.onFoot : !!player && !player.inCar;
    this._ready = this._able(player, onFoot) && !c.down;
    this._hold = !!c.hold || !!c.armed;
    this._speed = Number.isFinite(player?.speed) ? player.speed : 0;
    const guard = this._ready && !this._hold && !!c.block && !this._live;
    if (guard && !this._blocking) {
      this._guardAt = this._now;
      this.sfx.prepare(player);
    }
    this._blocking = guard;
    this.sfx.update(this._ready && !this._hold ? player : null);
    if (this._hold || !this._ready) {
      this._cancel();
      this.counterUntil = 0;
      this._queued = null;
      this._stanceUntil = 0;
      this.crowd.update(step, this._now, player, this._ready);
      return;
    }

    if (this._blocking) this._stanceUntil = Math.max(this._stanceUntil, this._now + STANCE_T);
    // Shift is the sprint: wanting to run drops the guard, so a fleeing man can
    // still be chased
    const keys = c.input?.keys;
    if (!this._live && keys && (keys.has?.('ShiftLeft') || keys.has?.('ShiftRight'))) this._stanceUntil = 0;

    if (this._kick && (player.grounded === false || player.vault)) this._cancel();
    if (this._live) {
      const t = this._now - this._t0;
      if (this._kick && this._move !== MOVES.carKick && t < this._move.open) {
        this._aim(player);
        const foot = this._contact(player, this._kick);
        if (foot) this._kick.foot = foot;
      }
      if (!this._released && t >= this._move.open / this._move.speed - .105) {
        this._released = true;
        this.sfx.swing(this._move, player, true);
      }
      if (!this._landed && inWindow(this._move, t, t - step)) {
        this._resolve(player);
        if (this._landed && !this._evaded) {
          this._contactAt = this._now;
          this._check = this._move.sfx === 'heavy' || this._move.counter ? .042 : .025;
          this._poseStep();
        }
      }
      if (this._now >= this._endAt) this._end(player);
    }

    // A held guard takes priority on recovery. A long step crossing both
    // deadlines must still honour a tap that was valid at the chain point.
    if (c.block || (this._queued && this._now > this._queueAt &&
        (this._now - step > this._queueAt || this._chainAt > this._queueAt))) this._queued = null;
    if (this._queued && (!this._live || this._now >= this._chainAt) && this._now >= this._hurtAt + STUN_T) {
      const kind = this._queued;
      this._queued = null;
      // cutting a swing short is the rhythm itself: it ends here, so the next
      // move continues the chain instead of reading as a cold start
      if (this._live) this._end(player);
      this._begin(player, kind);
    } else if (!this._live && !c.block && c.input?.attackHeld && this._now >= this._repeatAt && this._now >= this._hurtAt + STUN_T) {
      this._begin(player, 'light');
    }

    // the stance: aim and pose hooked while the fists are up
    if (this.stance || this._now < this._hurtAt + HURT_T) this._hook(player);
    else this._unhook(player);

    this.crowd.update(step, this._now, player, true);
  }

  /**
   * Throw one attack: 'light' (left click) or 'heavy' (Q, the hook). Returns
   * true when a swing started on the spot. A press during a swing is buffered
   * and starts the next punch as soon as this one may be cut; a press before
   * update() has ever run is buffered too (the first press of the session is
   * not eaten by the boot frame). A press the player demonstrably cannot throw
   * (at the wheel, mid-door, dead) is refused and remembered by nobody.
   */
  strike(kind = 'light') {
    const k = kind === 'heavy' ? 'heavy' : 'light';
    if (this._hold) return false;
    if (this._live) {
      // a press right at the start of a swing is a double-tap, not a combo
      if (this._now - this._t0 > 0.06) this._queue(k);
      return false;
    }
    if (!this._player) { this._queue(k); return false; }
    if (!this._ready || this._blocking) return false;
    if (this._now < this._hurtAt + STUN_T) { this._queue(k); return false; }
    this._begin(this._player, k);
    return true;
  }

  _queue(k) { this._queued = k; this._queueAt = this._now + BUFFER_T; }

  /** fn(kind, x, z, victim): 'rvacka' on a landed blow, 'zabiti' when one
   *  kills. Exactly one crime per blow: the kill supersedes the fight. */
  onCrime(fn) {
    if (typeof fn === 'function' && this._crimeFns.indexOf(fn) < 0) this._crimeFns.push(fn);
  }

  /** fn(moveKey): every swing the player starts (js/netcity.js shows it to the room). */
  onSwing(fn) {
    if (typeof fn === 'function' && this._swingFns.indexOf(fn) < 0) this._swingFns.push(fn);
  }

  /** New game or a hard reset: drops the swing, the stance and the fights,
   *  KEEPS the listeners (main.js subscribes once at boot). */
  reset() {
    this._cancel();
    this.counterUntil = 0;
    this._blocking = false;
    this._queued = null;
    this._queueAt = 0;
    this._repeatAt = 0;
    this._step = 0;
    this._lastEnd = -Infinity;
    this._stanceUntil = 0;
    this._hurtAt = -Infinity;
    this._blockedAt = this._contactAt = -Infinity;
    this.sfx.reset();
    this.crowd.reset();
  }

  /**
   * A punch thrown AT the player (a pedestrian fighting back). Returns
   * { dmg, blocked } or null when the player cannot be hit by a fist right
   * now. A block facing the punch takes most of it.
   */
  takeHit(dmg, ax, az, heavy = false, move = heavy ? MOVES.hook : MOVES.jab) {
    const pl = this._player;
    if (!pl || !this._ready || !pl.pos) return null;
    const fx = -Math.sin(pl.heading || 0), fz = -Math.cos(pl.heading || 0);
    const dx = ax - pl.pos.x, dz = az - pl.pos.z, d = Math.hypot(dx, dz) || 1;
    const r = playerTakes(dmg, this._blocking, (fx * dx + fz * dz) / d);
    if (r.blocked && this._now - this._guardAt < .22) {
      r.dmg = 0;
      this.counterUntil = this._now + .72;
      this.impacts?.feedback('Kryt! Pusť V a udeř');
    }
    if (r.dmg > 0) this.vitals?.damage?.(r.dmg, 'pěst');
    this._stanceUntil = Math.max(this._stanceUntil, this._now + STANCE_T);
    if (r.blocked) {
      this._blockedAt = this._now;
      this.sfx.block(pl, r.dmg === 0, true);
    } else {
      this._hurtAt = this._now;
      this._hurtRole = move.hit;
      // Interrupt the wind-up or recovery, never undo a landed blow.
      if (this._live) this._cancel();
      this.sfx.hit(move, pl, true);
      const y = (Number.isFinite(pl.y) ? pl.y : 0) + 1.5;
      this.fx?.blood?.(pl.pos.x, y, pl.pos.z, -dx / d, -dz / d, heavy ? 1 : 0.5);
    }
    return r;
  }

  // ---------------------------------------------------------------- swing ----

  _able(player, onFoot) {
    if (!player || !onFoot) return false;
    if (player.inCar || player.boarding || player.exiting) return false;
    return !!player.pos;
  }

  _begin(player, kind) {
    this._kick = this._groundTarget(player) || null;
    let { move, step } = this._kick
      ? { move: this._kick.dogs ? MOVES.pushKick : MOVES.kick, step: 0 }
      : nextMove(kind, this._step, this._now - this._lastEnd);
    // Replace only the second light punch. Keep the third press as a hook.
    if (move === MOVES.cross && this.counterUntil <= this._now) {
      this._kick = this._carTarget(player);
      if (this._kick) move = MOVES.carKick;
    }
    player.kickPlant = !!this._kick;
    this._step = step;
    this._move = !this._kick && this.counterUntil > this._now
      ? { ...move, dmg: move.dmg + 16, react: 'down', counter: true } : move;
    this.counterUntil = 0;
    this._live = true;
    this.busy = true;
    this._landed = false;
    this._evaded = false;
    this._released = false;
    this._contactAt = -Infinity;
    this._t0 = this._now;
    this._chainAt = this._now + move.chain / move.speed;
    this._endAt = this._now + move.end / move.speed;
    this._repeatAt = this._endAt + REPEAT_GAP;
    this._stanceUntil = Math.max(this._stanceUntil, this._endAt + STANCE_T);
    // turn into it: the heading is written outright as well as aimLock, so a
    // punch goes where the camera points even on a frame before aimLock lands
    if (this._hasYaw) player.heading = this._camYaw;
    if (!this._kick && !this._move.counter && (this.crowd.brawlers || move === MOVES.hook)) {
      this._aim(player);
      this._reach2 = move.reach ** 2;
      const { best, bsrc } = this._standingTarget(move.reach);
      if (best && bsrc === this.peds) this.crowd.anticipate(best, player, this._move);
    }
    this._hook(player);
    this.sfx.windup(this._move, player, true);
    for (let i = 0; i < this._swingFns.length; i++) {
      try { this._swingFns[i](move.key); } catch (e) { console.warn('[combat] onSwing:', e); }
    }
  }

  // The swing is over. The pose is applied one last time at its end before the
  // stance takes over, so a lofted figure's arm comes home.
  _end(player) {
    this._poseStep();
    if (this._kick) {
      player.kickPlant = false;
      this._body?.standPose?.();
    }
    this._kick = null;
    this._live = false;
    this.busy = false;
    this._lastEnd = this._now;
  }

  // Cheap on the common path. A cancelled swing still gets its closing pose:
  // the cases that reach here are death and boarding, and an arm left splayed
  // by an interrupted punch would stay splayed. The buffered press is NOT
  // touched: that is intent, and update() is the one place intent is dropped.
  _cancel() {
    this._step = 0;
    if (!this._live && !this._lockedAim) return;
    if (this._live) { this._endAt = this._now; this._end(this._player); this._landed = true; }
    this.busy = false;
    this._unhook(this._player);
  }

  // ----------------------------------------------------------------- pose ----

  // js/player.js keeps its citizen on `_cit`; a test may hand the poses on the
  // player itself. A reskin replaces the rig on the same player object.
  _hook(player) {
    if (!player) return;
    this._body = typeof player.punchPose === 'function' || typeof player.act === 'function'
      ? player
      : (player._cit ?? player.cit ?? player.citizen ?? null);
    player.combatPose = this._pose;
    player.aimLock = true;
    this._lockedAim = true;
  }

  _unhook(player) {
    if (player && player.combatPose === this._pose) player.combatPose = null;
    if (this._lockedAim) {
      this._lockedAim = false;
      if (player) player.aimLock = false;
    }
  }

  // Called by js/player.js AFTER the walk wrote the whole skeleton.
  _poseStep() { poseFighter(this); }

  // ------------------------------------------------------------- the blow ----

  // Punches use the live aim throughout their window. A kick rechecks
  // the original target once when the sole comes down.
  _aim(player) {
    this._sx = player.pos.x;
    this._sz = player.pos.z;
    this._sy = Number.isFinite(player.y) ? player.y : 0;
    // dir(yaw) = (-sin yaw, -cos yaw), ARCHITECTURE.md's convention; the live
    // camYaw, so the arc tracks the camera exactly as aimLock tracks the body
    const yaw = this._hasYaw ? this._camYaw : (player.heading || 0);
    this._dx = -Math.sin(yaw);
    this._dz = -Math.cos(yaw);
  }

  _carTarget(player) {
    if (!this.impacts?.carKickContact || player.grounded === false || player.vault) return null;
    // _groundTarget already set the aim. Keep a standing opponent anywhere
    // inside the normal cross assist, even if a car is right beside them.
    this._reach2 = MOVES.cross.reach ** 2;
    for (const src of this.targets) {
      if (src?.hurt && src.nearest?.(this._sx, this._sz, MOVES.cross.reach, this._want)) return null;
    }
    const foot = this.impacts.carKickContact(player, this._dx, this._dz, MOVES.carKick, this.targets);
    return foot ? { target: foot.hit.object, foot } : null;
  }

  _contact(player, kick) {
    const { src, target, dogs } = kick;
    // The owner can despawn, an officer pool slot can be reused, or the
    // target can stand up between the knee lift and the moment of contact.
    if (player.grounded === false) return null;
    if (this._move === MOVES.carKick) {
      const foot = this.impacts?.carKickContact(player, this._dx, this._dz, this._move, this.targets);
      return foot?.hit.object === target ? foot : null;
    }
    if (dogs) {
      if (this.impacts?.world?.dogs !== dogs || !dogs.visible.includes(target)) return null;
    } else if (!this.targets.includes(src) ||
        src.nearest(this._sx, this._sz, 2.8, p => p === target) !== target) return null;
    return kickContact(this, target, dogs);
  }

  _groundTarget(player) {
    if (player.grounded === false || player.vault) return false;
    this._aim(player);
    // Keep a standing opponent on the aim line. The punch assist is much
    // wider than a body and must not steal a kick aimed past a bystander.
    this._reach2 = MOVES.jab.reach ** 2;
    const across = p => Math.abs((p.z-this._sz)*this._dx - (p.x-this._sx)*this._dz);
    for (const r of this.crowd.list) {
      if (r.mode === 'brawl' && r.response === 'fight' && this._inArc(r.p) && across(r.p) < .28) return false;
    }
    let best = false, standing = Infinity;
    const offer = (target, src, dogs = null) => {
      if (!dogs && this._inArc(target)) {
        if (target.mesh?.visible !== false) standing = Math.min(standing, across(target));
        return;
      }
      const foot = kickContact(this, target, dogs);
      if (foot && (!best || foot.score < best.foot.score)) best = { target, src, dogs, foot };
    };
    for (const src of this.targets) {
      if (!src?.hurt || !src.nearest) continue;
      // Decline the origin-based ranking, just as a shot does in foot-trace.
      src.nearest(this._sx, this._sz, 2.8, p => { offer(p, src); return false; });
    }
    const dogs = this.impacts?.world?.dogs;
    if (dogs?.enabled) for (const d of dogs.visible) offer(d, dogs, dogs);
    if (best && standing < .19 && standing + .08 < Math.abs(best.foot.side)) return false;
    return best;
  }

  // Use the same candidate rules on the wind-up and on contact. A nearer
  // officer or cyclist can shield a walker from having to react.
  _standingTarget(reach) {
    let best = null, bsrc = null, bd = Infinity;
    for (const src of this.targets) {
      if (!src?.nearest || !src.hurt) continue;
      const p = src.nearest(this._sx, this._sz, reach, this._want);
      if (!p) continue;
      const d = (p.x - this._sx) ** 2 + (p.z - this._sz) ** 2;
      if (d < bd) { bd = d; best = p; bsrc = src; }
    }
    return { best, bsrc, bd };
  }

  _resolve(player) {
    const move = this._move, low = move.isKick;
    this._aim(player);
    this._reach2 = move.reach * move.reach;

    let best = null, bsrc = null, bd = Infinity, foot = null;
    if (low) {
      const kick = this._kick;
      if (!kick || kick.tried) return;
      kick.tried = true;
      foot = this._contact(player, kick);
      if (!foot) return;
      kick.foot = foot;
      if (move === MOVES.carKick) {
        this._landed = !!this.impacts.melee(player, this._dx, this._dz, move, null, foot);
        return;
      }
      best = kick.target;
      bsrc = kick.src;
      bd = (foot.x-this._sx)**2 + (foot.z-this._sz)**2;
    } else {
      ({best, bsrc, bd} = this._standingTarget(move.reach));
    }
    const obstacle = this.impacts?.melee(player, this._dx, this._dz, move, best, foot);
    if (obstacle) {
      this._landed = true;
      if (!low && obstacle.source?.local) this.sfx.hit(move, obstacle.object, false, obstacle.object.dead);
      return;
    }
    if (!best) return;

    this._landed = true;
    const p = best;
    if (this._kick?.dogs) {
      if (bsrc.kick(p, this._sx, this._sz)) {
        foot.recoil = p.recoil;
        this.sfx.hit(move, p, false, false, foot);
        this.impacts.feedback('Odstrčení');
      }
      return;
    }
    if (bsrc === this.peds && !low && this.crowd.evaded(p, this._t0)) {
      this._evaded = true;
      this.impacts?.feedback('Úhyb');
      return;
    }
    if (bsrc === this.peds && !low && this.crowd.blocks(p, move, this._sx, this._sz)) {
      this.impacts?.world?.dogs?.ownerHit(p,'fist');
      this.sfx.block(p, false, false);
      this.impacts?.feedback('Vykryto');
      return;
    }
    const hp0 = Number.isFinite(p.hp) ? p.hp : 100;
    const rx = reactionFor(move, hp0);
    // a modelled body falls from a recording; the old figure is thrown
    const human = typeof p.cit?.act === 'function' && (p.cit.actDur?.('hitBack') ?? 0) > 0;
    const b = this._blow;
    b.dmg = move.dmg;
    b.move = move.key;
    b.blood = move.blood;
    b.ko = human;
    b.down = rx !== 'flinch';
    b.launch = !low && !human && rx !== 'flinch';
    const push = b.launch ? 5.6 : 1.2;
    const dist = Math.sqrt(bd);
    const dx = dist > .01 ? ((foot ?? p).x - this._sx) / dist : this._dx;
    const dz = dist > .01 ? ((foot ?? p).z - this._sz) / dist : this._dz;
    b.vx = dx * push;
    b.vz = dz * push;
    b.vy = b.launch ? 3.0 : 0;
    b.spin = b.launch ? 4.5 : 0;
    b.cause = low ? 'kop' : 'pěst';
    b.by = 'fist';
    // main's crime listener already scatters witnesses, once per blow.
    b.panic = 0;

    const wasDead = p.dead === true;
    const x = p.x, z = p.z;                   // read BEFORE hurt() moves them
    if (bsrc.hurt(p, b) === false) return;
    const killed = !wasDead && (p.dead === true || !(p.hp > 0));

    this.sfx.hit(move, p, false, killed, foot);
    this.impacts?.feedback(move.counter ? 'Protiúder' : ({ jab: 'Přímý úder', cross: 'Pravý direkt', hook: 'Hák', kick: 'Kop' })[move.key]);
    const gy = Number.isFinite(p.mesh?.position?.y) ? p.mesh.position.y : this._sy;
    if (low) this.fx?.blood?.(foot.x, foot.y, foot.z, dx, dz, .32);
    else {
      const height = (p.cit?.headTop ?? 1.76) * (move.hit === 'hitHead' ? .86 : .67);
      this.fx?.blood?.(x - dx * .13, gy + height, z - dz * .13, dx, dz, move.blood > 0 ? 1 : 0.5);
    }
    this.hud?.foe?.(p, this._now);

    // the pocket, once, stamped on the body (a Set would pin every corpse);
    // a source can say its people carry none (a policeman: js/copfists.js)
    if (killed && !p._robbed && !bsrc.noPocket) {
      p._robbed = 1;
      const kc = pocketOf(p.pid);
      if (kc > 0) this.wallet?.earn?.(kc, LOOT_LABEL);
    }
    // which crime: the source may name its own (hitting a policeman is not a brawl)
    const kinds = bsrc.crimes;
    this._crime(killed ? (kinds?.kill ?? CRIME_KILL) : (kinds?.fight ?? CRIME_FIGHT), x, z, p);

    // what the body does about it: the crowd's own, or the source's
    if (bsrc === this.peds) this.crowd.react(p, killed ? 'dead' : rx, move, this._sx, this._sz);
    else bsrc.react?.(p, killed ? 'dead' : rx, move, this._sx, this._sz);
  }

  // Called only for a body selected by the final (shoulder) ray.
  bullet(hit, damage, player) {
    const { object: p, source, direction: d, point } = hit;
    const head = hit.kind === 'head', x = p.x, z = p.z;
    const move = { key: 'bullet', hit: head ? 'hitHead' : 'hitChest' };
    if (p.dead || p.carried || !(damage > 0)) return;
    if (head) damage = Number.isFinite(p.hp) && p.hp > 0 ? p.hp : 100;
    const ko = !p.cit?.beginFall && (p.cit?.actDur?.('hitBack') ?? 0) > 0;
    if (source.hurt(p, { dmg: damage, cause: 'postřelení', by: 'bullet', ko, world:this.impacts?.world,
      vx: d.x*2, vy: .6, vz: d.z*2, blood: .25, panic: 0, seat:hit.seat }) === false) return;
    const killed = !!p.dead || p.hp <= 0;
    this.fx?.blood?.(point.x, point.y, point.z, d.x, d.z, 1, hit);
    this.sfx.grunt(p.arch?.[0] !== 'f', x, z, .8);
    this.hud?.foe?.(p, this._now);
    const crime = killed ? source.crimes?.kill ?? CRIME_KILL : source.crimes?.fight ?? 'postreleni';
    this._crime(crime, x, z, p);
    const actor = source === this.peds ? this.crowd : source;
    actor.react?.(p, killed ? 'dead' : 'flinch', move, player.pos.x, player.pos.z);
    return killed ? 'down' : hit.kind;
  }

  // The `want` predicate: "nearest" means "nearest one I can actually hit".
  // Testing the arc AFTERWARDS would let one pedestrian behind the player
  // shield everybody in front of them.
  _inArc(p) {
    if (!p || p.dead || p.carried) return false;
    // 'held' is the mugging grip, 'brawl' somebody fighting you; the rest are
    // on the ground or in the air
    const st = p.state;
    if (st !== 'walk' && st !== 'held' && st !== 'brawl') return false;
    const dx = p.x - this._sx, dz = p.z - this._sz;
    const d2 = dx * dx + dz * dz;
    if (!(d2 <= this._reach2)) return false;  // !(<=) also refuses a NaN position
    if (d2 > 1e-6) {
      const d = Math.sqrt(d2);
      if ((dx * this._dx + dz * this._dz) / d < ARC_COS) return false;
    }
    const my = p.mesh?.position?.y;
    if (Number.isFinite(my) && Math.abs(my - this._sy) > MAX_DY) return false;
    return true;
  }

  // -------------------------------------------------------------- crimes ----

  _crime(kind, x, z, victim) {
    const list = this._crimeFns;
    for (let i = 0; i < list.length; i++) {
      // a listener that throws must not take the fist with it (js/vitals.js:
      // one TypeError inside stepGame froze the game on its last frame)
      try { list[i](kind, x, z, victim); } catch (e) { console.warn('[combat] onCrime:', e); }
    }
  }
}

export { MOVES, pocketOf };
export default Combat;
