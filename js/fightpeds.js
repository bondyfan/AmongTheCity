// ==========================================================================
// fightpeds.js: what a punched pedestrian does about it
//
// js/combat.js lands the blow and hands it to pedestrians.js hurt(); this file
// is everything the body does afterwards, as recordings on the modelled people
// (js/characters/human.js act()):
//
// A flinch overlays a walk. A fighter, a guard or a hesitant bystander
// temporarily hands movement over to this module. Only a combatant who
// fights back counts towards self-defence. A knockout remains prone until
// recovery or a handoff to the rescue crew. The crowd owns the final corpse.
//
// THE CROWD MAY TAKE A BODY BACK AT ANY TIME: the sweep drops a ghost nobody
// can see, a car throws a body lying in the road. Every record checks, every
// step, that its body still exists and is still in the state it left it in,
// and lets go otherwise.
// ==========================================================================

import { MOVES, PED_PUNCH, responseOf, fighterOf, readPunch, brawlStep, inWindow, movePose, guardPose } from './fightmoves.js';
import { clearStep, roundVehicle, startSlip, slipStep, slipPose } from './fight-footwork.js';

const FLINCH_FADE = 0.12;   // s: the snap eases out instead of stopping dead
const KO_FROM = 0.08;       // s into Hit_Knockback: its first frame is a crouch
const SLIDE_T = 0.35;       // s the body is carried back by the blow…
const SLIDE_V = 1.7;        // …starting at this many m/s
const LIE_T = [2.4, 4.0];   // s on the ground before getting up
const BRAWL_BACK = 0.9;     // m/s stepping back out of a clinch
const LEASH = 9;            // m from where the fight started: a brawler does not chase you down the street
const AWAY_R = 8;           // m: further than this the player has walked off
const TURN = 9;             // rad/s a brawler turns to face you

const _pose = {};
const smooth = (x) => (x <= 0 ? 0 : x >= 1 ? 1 : x * x * (3 - 2 * x));
const angTo = (fx, fz, tx, tz) => Math.atan2(-(tx - fx), -(tz - fz));   // heading that faces (tx, tz)

export class FightPeds {
  constructor({ peds, combat, sfx, fx, hud } = {}) {
    this.peds = peds ?? null;
    this.combat = combat ?? null;
    this.sfx = sfx ?? null;
    this.fx = fx ?? null;
    this.hud = hud ?? null;
    /** The records of every body a fight is doing something to. */
    this.list = [];
    this._now = 0;
  }

  /** How many pedestrians are fighting the player right now. */
  get brawlers() { let n = 0; for (const r of this.list) if (r.mode === 'brawl' && r.response === 'fight') n++; return n; }

  reset() {
    for (const r of this.list) this._release(r, false);
    this.list.length = 0;
  }

  _find(p) { for (const r of this.list) if (r.p === p) return r; return null; }

  _rec(p) {
    let r = this._find(p);
    if (!r) {
      r = { p, mode: 'flinch', t0: this._now, hitAt: -Infinity, hitRole: 'hitHead', dead: false,
        sx: 0, sz: 0, ox: p.x, oz: p.z, lieUntil: 0, swing: null, nextPunch: 0, away: 0, fought: 0,
        punches: 0, response: responseOf(p.pid, p.arch, p.hp), guardedAt: -Infinity,
        profile: fighterOf(p.pid), reads: 0, defendAt: 0, parryUntil: 0, slip: null };
      this.list.push(r);
    }
    return r;
  }

  // An angry driver has already chosen to confront the player. No fake
  // damage, flinch, witness event or second roll of their temperament.
  challenge(p, player) {
    if (!this._alive(p) || p.state !== 'walk' || p.dead || p.carried || !(p.hp > 30) ||
        !player?.pos || player.inCar || !Number.isFinite(player.pos.x + player.pos.z) ||
        !this.peds?.takeOver?.(p, 'brawl')) return false;
    const r = this._rec(p);
    r.response = 'fight';
    r.hitAt = -Infinity;
    this._brawl(r);
    p.heading = angTo(p.x, p.z, player.pos.x, player.pos.z);
    return true;
  }

  // Read the wind-up, before contact. A rear attack, a timed counter or
  // a punch at somebody already committed to a swing gets a clean opening.
  anticipate(p, player, move) {
    if (move.counter || move.isKick || p.hp <= 30) return;
    let r = this._find(p);
    const opening = !r && p.state === 'walk' && move === MOVES.hook;
    if (!opening && (r?.response !== 'fight' || r.mode !== 'brawl' || p.state !== 'brawl' ||
        r.swing || r.slip || this._now < r.defendAt)) return;
    const dx = player.pos.x - p.x, dz = player.pos.z - p.z;
    const contact = move.open / move.speed;
    const facing = -Math.sin(p.heading)*dx - Math.cos(p.heading)*dz;
    if (!Number.isFinite(facing) || facing < .55*Math.hypot(dx,dz)) return;
    // Only a trained walker can see a wide opening hook coming. Keep
    // them on their normal walk until a real sidestep is possible.
    const profile = r?.profile ?? fighterOf(p.pid);
    if (opening) {
      if (profile.skill !== 'trained' || p.pose === 2 || p.calm > 0 ||
          responseOf(p.pid,p.arch,p.hp) !== 'fight') return;
    } else if (this._now + contact - r.hitAt < profile.recover) return;
    const action = readPunch(p.pid, opening ? 0 : r.reads++, profile, move.key === 'hook');
    if (!action || this.combat?.impacts?.separated?.(player,p)) return;
    if (action === 'parry') {
      r.parryUntil = this._now + move.shut / move.speed + .05;
    } else {
      const slip = startSlip(this.combat?.impacts?.world, p, player, action === 'left' ? -1 : 1, this._now, contact);
      if (!slip) return;
      if (opening) {
        if (!this.challenge(p,player)) return;
        r = this._find(p);
        r.reads = 1;
        // A failed sidestep cannot turn the first blow into self-defence.
        p.brawl = false;
        r.retaliateAt = this._now + move.shut / move.speed;
      }
      r.slip = slip;
    }
    r.defendAt = this._now + r.profile.rest;
    r.nextPunch = this._now + contact + r.profile.recover * .82;
    r.engagedAt = this._now;
  }

  evaded(p, startedAt) {
    const r = this._find(p);
    if (!r?.slip || r.slip.t0 !== startedAt) return false;
    // Physics can cross the whole contact window in one frame.
    return slipStep(this.combat?.impacts?.world, p, r.slip, this._now) &&
      Math.hypot(p.x - r.slip.x, p.z - r.slip.z) > .21;
  }

  /**
   * A blow landed on p (js/combat.js, after hurt()). rx is 'flinch' | 'down'
   * | 'dead'; (ax, az) is where the punch came from.
   */
  react(p, rx, move, ax, az) {
    if (!p || !p.mesh) return;
    if (move?.key === 'kick') {
      const r = this._find(p);
      if (r && p.state === 'ko') {
        r.dead = !!p.dead;
        r.mode = 'lie';
        r.lieUntil = this._now + 3.2;
        r.hitAt = this._now;
      }
      return;
    }
    const body = p.cit;
    const can = typeof body?.act === 'function';
    if (!can && rx !== 'flinch') return;                          // the lofted figure: thrown or flinched by pedestrians.js
    const r = this._rec(p);
    r.slip?.edit?.restore();
    r.slip = null;
    r.parryUntil = 0;
    r.hitAt = this._now;
    r.hitRole = move?.hit ?? 'hitHead';
    if (rx === 'flinch') {
      if (move?.key === 'bullet') {
        if (p.state === 'brawl') this.peds.handBack(p, true);
        p.brawl = false;
        r.mode = 'flinch';
        r.swing = null;
        return;
      }
      if (p.state === 'brawl') {
        r.swing = null;                        // a punch in the face stops theirs
        if (r.response === 'freeze') r.response = 'guard';
        r.nextPunch = this._now + r.profile.recover + .08;
        return;
      }
      if (p.state === 'walk' && r.mode === 'flinch' && r.response !== 'flee' && this.peds?.takeOver?.(p, 'brawl')) {
        this._brawl(r);
        p.heading = angTo(p.x, p.z, ax, az);
      }
      return;
    }
    // down or dead: pedestrians.js handed the body over upright ('ko')
    if (p.state !== 'ko') { this._drop(r); return; }
    p.brawl = false; // The blow that felled a brawler has now been reported.
    r.mode = 'fall';
    r.touchedDown = false;
    r.t0 = this._now;
    r.dead = rx === 'dead';
    r.swing = null;
    // face the punch, so the fall goes away from it
    p.heading = angTo(p.x, p.z, ax, az);
    const dx = p.x - ax, dz = p.z - az, d = Math.hypot(dx, dz) || 1;
    r.sx = dx / d; r.sz = dz / d;
  }

  // A raised guard only works from the front and never during a swing.
  blocks(p, move, ax, az) {
    if (move.counter || move.key === 'hook' || p.state !== 'brawl') return false;
    const r = this._find(p);
    if (!r || !this._guarding(r) || this._now - r.guardedAt < .75) return false;
    const dx = ax - p.x, dz = az - p.z;
    if (-Math.sin(p.heading)*dx - Math.cos(p.heading)*dz < .55*Math.hypot(dx,dz)) return false;
    r.guardedAt = this._now;
    r.engagedAt = this._now;
    r.parryUntil = 0;
    r.nextPunch = this._now + r.profile.recover * .72;
    return true;
  }

  _guarding(r) {
    if (r.swing || r.slip || r.p.hp <= 30) return false;
    if (this._now < r.parryUntil) return true;
    const t = this._now - r.hitAt;
    return t > .46 && (r.response === 'guard' ||
      (r.response === 'fight' && this._now < r.nextPunch && r.nextPunch - this._now < .55));
  }

  _brawl(r) {
    r.mode = 'brawl';
    r.t0 = this._now;
    r.ox = r.p.x; r.oz = r.p.z;
    r.away = 0; r.fought = 0;
    r.swing = null;
    r.engagedAt = this._now;
    r.nextPunch = this._now + r.profile.windup;
    r.p.brawl = r.response === 'fight';                          // self-defence for the wanted rules
  }

  /**
   * One step. `player` is the player record, `able` false when the player
   * cannot be fought (in a car, dead): brawlers give up.
   */
  update(dt, now, player, able) {
    this._now = now;
    const list = this.list;
    for (let i = list.length - 1; i >= 0; i--) {
      const r = list[i], p = r.p;
      r.slip?.edit?.restore();
      // the crowd took the body back (swept, thrown, disposed)
      if (!this._alive(p)) { p.brawl = false; list.splice(i, 1); continue; }
      let keep = true;
      switch (r.mode) {
        case 'flinch': keep = this._flinch(r); break;
        case 'brawl': keep = this._brawlStep(r, dt, player, able); break;
        case 'fall': keep = this._fall(r, dt); break;
        case 'lie': keep = this._lie(r); break;
        case 'getup': keep = this._getUp(r); break;
        default: keep = false;
      }
      // whoever the fight lets go of is no longer fighting: the self-defence
      // flag goes with the record, or a later attack on him reads as a brawl
      if (!keep) { p.brawl = false; list.splice(i, 1); }
    }
  }

  // the recorded snap over whatever the body is doing; true while it runs
  _hitOverlay(r, mask = 'upper') {
    const t = this._now - r.hitAt;
    const body = r.p.cit;
    const dur = Math.min(body?.actDur?.(r.hitRole), r.mode === 'brawl' ? Math.min(.38, r.profile.recover) : Infinity);
    if (!(dur > 0) || t >= dur) return false;
    const w = t > dur - FLINCH_FADE ? smooth((dur - t) / FLINCH_FADE) : 1;
    body.act(r.hitRole, t + .035, w, mask, .025);
    return true;
  }

  _flinch(r) {
    if (r.p.state !== 'walk') return false;
    return this._hitOverlay(r);
  }

  _fall(r, dt) {
    const p = r.p, body = p.cit;
    if (p.state !== 'ko') return false;
    const t = this._now - r.t0;
    const dur = body.actDur('hitBack');
    if (t < SLIDE_T) {
      const v = SLIDE_V * (1 - t / SLIDE_T);
      p.x += r.sx * v * dt; p.z += r.sz * v * dt;
    }
    const ct = KO_FROM + t;
    if (!r.touchedDown && (t >= .42 || ct >= dur)) {
      r.touchedDown = true;
      this.sfx?.fall?.(p.x, p.z);
    }
    // The thud precedes the final grounded frame of the 30 Hz recording.
    p.prone = ct >= dur - 1/30;
    if (ct < dur) { body.act('hitBack', ct, 1, 'full', 0.06); body.fist?.(0); return true; }
    // on the ground
    const back = 0.72 * (p.mesh.scale?.x || 1);
    const hx = p.x + Math.sin(p.heading) * back, hz = p.z + Math.cos(p.heading) * back;
    if (r.dead) {
      body.act('hitBack', dur, 1, 'full', 0.06, true);      // held: a body laid out stays laid out
      this.peds?.corpse?.(p, hx, hz);
      return false;
    }
    this.peds?.bloodAt?.(hx, hz, 0.4);
    r.mode = 'lie';
    r.lieUntil = this._now + LIE_T[0] + Math.random() * (LIE_T[1] - LIE_T[0]);
    body.act('hitBack', dur, 1, 'full', .06, true);
    return true;
  }

  _lie(r) {
    const p = r.p, body = p.cit;
    if (p.state !== 'ko') return false;
    const dur = body.actDur('hitBack');
    const recoil = Math.max(0, 1 - (this._now - r.hitAt) / .32);
    if (!p.carried) body.act('hitBack', dur - recoil * .12, 1, 'full', .06, true);
    if (p.dead) { this.peds.corpse(p); return false; }
    if (p.rescueCase) return true;
    if (this._now >= r.lieUntil) {
      p.prone = false;
      r.mode = 'getup';
      r.t0 = this._now;
      this.sfx?.recover?.(p);
    }
    return true;
  }

  _getUp(r) {
    const p = r.p, body = p.cit;
    if (p.state !== 'ko') return false;
    const t = this._now - r.t0, dur = body.actDur('getUp');
    if (t < dur) { body.act('getUp', t, 1, 'full', 0.15); return true; }
    // on their feet: back at you, or away
    if (r.response === 'fight' && p.hp > 30 && this.peds?.takeOver?.(p, 'brawl')) { this._brawl(r); return true; }
    p.brawl = false;
    this.peds?.handBack?.(p, true);
    return false;
  }

  _brawlStep(r, dt, player, able) {
    const p = r.p, body = p.cit;
    if (p.state !== 'brawl') { p.brawl = false; return false; }
    r.fought += dt;
    const px = player?.pos?.x, pz = player?.pos?.z;
    const gone = !able || !Number.isFinite(px) || !Number.isFinite(pz) ||
      Math.abs((p.mesh.position?.y ?? player.y) - player.y) > 1.4;
    const dx = gone ? 0 : px - p.x, dz = gone ? 0 : pz - p.z;
    const dist = Math.hypot(dx, dz);
    const world = this.combat?.impacts?.world;
    const corner = !gone && r.response === 'fight' && roundVehicle(world, p, player.pos, dist);
    if (!gone && !corner && this.combat?.impacts?.separated?.(player, p)) {
      this.peds?.handBack?.(p, true);
      return false;
    }
    if (!gone && dist > AWAY_R) r.away += dt; else r.away = 0;
    const defending = r.response !== 'fight';
    if (defending && (r.fought > (r.response === 'freeze' ? 1.35 : 2.5) || p.hp <= 40)) {
      this.peds?.handBack?.(p, true);
      return false;
    }
    const ready = !defending && !r.swing && !r.slip && this._now >= r.nextPunch;
    const what = brawlStep({ dist, hp: p.hp, ready, away: r.away, fought: r.fought,
      calm: this._now - Math.max(r.hitAt, r.engagedAt ?? r.t0), gone });
    if (what === 'quit' || what === 'flee') {
      p.brawl = false;
      this.peds?.handBack?.(p, what === 'flee');
      return false;
    }
    // Follow the bumper before turning to face the player. A car moving
    // between a punch and its target also cancels a swing already in motion.
    const target = corner || player.pos;
    if (corner) r.swing = null;
    if (!gone) {
      let d = angTo(p.x, p.z, target.x, target.z) - p.heading;
      d = Math.atan2(Math.sin(d), Math.cos(d));
      const s = TURN * dt;
      p.heading += Math.abs(d) <= s ? d : Math.sign(d) * s;
    }
    // feet: close in, hold, or step back out of a clinch, on a leash
    let v = 0;
    if (r.slip && (this._now >= r.slip.t0 + r.slip.duration || !slipStep(world, p, r.slip, this._now))) r.slip = null;
    if (r.retaliateAt && this._now > r.retaliateAt) {
      p.brawl = true;
      r.retaliateAt = 0;
    }
    if (!r.swing && !r.slip) {
      if (defending) v = r.response === 'guard' && dist < 1.1 && r.fought > .65 ? -.55 : 0;
      else if (corner || what === 'approach') v = r.profile.pace;
      else if (what === 'back') v = -BRAWL_BACK;
    }
    if (v !== 0 && dist > 1e-3) {
      const vx = target.x - p.x, vz = target.z - p.z, len = Math.hypot(vx, vz) || 1;
      const k = Math.min(1, v * dt / len);
      const nx = p.x + vx*k, nz = p.z + vz*k;
      if (Math.hypot(nx - r.ox, nz - r.oz) < LEASH && clearStep(world, p, nx, nz)) {
        p.x = nx; p.z = nz;
      } else v = 0;
    }
    this.hud?.keep?.(p, this._now);            // their health stays in view while they fight
    p.speed = Math.abs(v);
    p.walkT = (p.walkT ?? 0) + Math.abs(v) * dt * 1.6;
    p.animate(p.walkT, Math.min(1.3, Math.abs(v) / 1.4), 0, Math.abs(v));
    if (r.slip) slipPose(p, r.slip);
    body?.fist?.(1);
    if (r.slip) return true;
    const legs = Math.abs(v) > 0.2 ? 0 : 1;

    // Let the recoil finish before starting a new swing's clock.
    if (r.parryUntil <= this._now && this._hitOverlay(r, legs)) return true;
    if (what === 'punch' && !corner && !r.swing) {
      const move = (r.punches++ & 1) ? MOVES.cross : MOVES.jab;
      r.swing = { move, t0: this._now, landed: false, released: false };
      this.sfx?.windup?.(move, p, false);
    }
    if (r.response === 'freeze') return true;
    if (this._guarding(r)) {
      body?.act?.('fightHook', guardPose(this._now - r.guardedAt), 1, legs, .06);
      return true;
    }
    if (r.swing) {
      const sw = r.swing, m = sw.move, sp = PED_PUNCH[m.key].speed * r.profile.speed;
      const t = (this._now - sw.t0) * sp / m.speed;     // the move's own clock at the ped's speed
      if (!sw.released && this._now - sw.t0 >= m.open / sp - .105) {
        sw.released = true;
        this.sfx?.swing?.(m, p, false);
      }
      if (!sw.landed && inWindow(m, t, t - dt * sp / m.speed)) {
        // does it meet the player? reach and a rough facing
        const fx = -Math.sin(p.heading), fz = -Math.cos(p.heading);
        if (!gone && dist <= PED_PUNCH.reach && (dist < 1e-3 || (fx * dx + fz * dz) / dist >= PED_PUNCH.arcCos)) {
          sw.landed = true;
          const hit = this.combat?.takeHit?.(PED_PUNCH[m.key].dmg + r.profile.damage, p.x, p.z, false, m);
          // A clean lead hand lets a trained fighter follow with the right.
          // Keep the gap longer than player stun so a well-timed V can stop it.
          sw.follow = r.profile.skill === 'trained' && m === MOVES.jab && hit && !hit.blocked;
        }
      }
      movePose(m, t, _pose);
      if (sw.follow && t * m.speed >= m.chain + .1) {
        r.swing = null;
        r.nextPunch = this._now + .085;
      } else if (t * m.speed >= m.end) {
        r.swing = null;
        r.nextPunch = this._now + r.profile.gap + Math.random() * .32;
      } else {
        if (body?.act) body.act(_pose.role, _pose.t, 1, legs);
        else body?.punchPose?.(t * m.speed / m.end, m.hand === 'L' ? 0 : 1);
        return true;
      }
    }
    body?.act?.('fightJab', 0, 1, legs, 0.15);     // the guard
    return true;
  }

  // still in the crowd's body list: the sweep removes a body from it before
  // it disposes it, and nothing else ever puts one back
  _alive(p) {
    if (!p || !p.mesh) return false;
    const list = this.peds?.peds;
    return Array.isArray(list) ? list.includes(p) : true;
  }

  _drop(r) {
    r.p.brawl = false;
    const i = this.list.indexOf(r);
    if (i >= 0) this.list.splice(i, 1);
  }

  // a reset: everybody the fight holds goes back to the crowd standing
  _release(r) {
    const p = r.p;
    r.slip?.edit?.restore();
    if (!this._alive(p)) return;
    p.brawl = false;
    if (p.state === 'brawl' || (p.state === 'ko' && !p.dead)) { p.cit?.actStop?.(); this.peds?.handBack?.(p, false); }
  }
}
