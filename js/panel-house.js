import { nearbyFlat, homeDetails } from './panel-home.js';
import { disposePanel } from './panel-cab.js';
import { advanceTrip } from './panel-motion.js';
import { local } from './panel-plan.js';
import { planToWorld } from './interiors.js';
import { Batch, signage } from './panel-view.js';
import { fittings } from './panel-fittings.js';
import { fixtures } from './panel-fixtures.js';
import { audioGraph, sfxAt, gainAt, panAt } from './audio.js';

const fresh = { hp: 100, open: false, knocks: 0 };
const level = (i) => (i ? i + '. patro' : 'přízemí');
const clamp = (v, l, h) => Math.max(l, Math.min(v, h));
function tones(knock, source) {
  const audio = audioGraph();
  if (!audio) return;
  const { ctx, master } = audio;
  const volume = source ? gainAt(1,source.x,source.z,knock?11:16) : 1;
  if (!volume) return;
  const pan = source && ctx.createStereoPanner?.();
  if (pan) {
    pan.pan.value = panAt(source.x,source.z);
    pan.connect(master);
  }
  for (const [i, hz] of (knock ? [154, 135, 156] : [880, 660]).entries()) {
    const t = ctx.currentTime + i * (knock ? 0.163 : 0.23),
      osc = ctx.createOscillator(),
      gain = ctx.createGain();
    osc.type = knock ? 'triangle' : 'sine';
    osc.frequency.setValueAtTime(hz, t);
    if (knock) osc.frequency.exponentialRampToValueAtTime(74, t + 0.06);
    gain.gain.setValueAtTime(volume * (knock ? 0.52 : 0.1), t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + (knock ? 0.143 : 0.53));
    osc.connect(gain);
    gain.connect(pan || master);
    osc.start(t);
    osc.stop(t + 0.6);
  }
}

// Only small deltas of touched houses survive streaming. Never keep feature,
// citizen, scene or texture references in the session ledger.
export class PanelHouse {
  constructor(model, ledger, lobby = false) {
    this.lobby = lobby;
    this.m = model;
    this.p = model.plan;
    const { block, fr } = this.p;
    this.key = [fr.cx.toFixed(2), fr.cz.toFixed(2), this.p.storeys].join('/');
    this.ledger = ledger;
    this.state = ledger.get(this.key) ?? {};
    this.moves = new Map();
    this.swings = new Map();
    this.cabs = new Map();
    for (const [i, core] of block.lifts.entries()) {
      const saved = this.state['V' + i];
      const at = Number.isInteger(saved) && this.p.floors[saved] ? saved : 0;
      this.cabs.set(core, {
        id: 'V' + i,
        at,
        selected: at,
        y: this.p.floors[at].y,
        gate: 0,
        open: false,
        to: null,
        rider: false,
      });
    }
    ledger.restoreLifts?.(this);
    this.fixed = new Batch(model.group);
    this.moving = new Batch(model.group);
    this.home = new Batch(model.group);
    this.fi = -1;
    this.solids = [];
    this.lights = [];
    this.show(0, false);
  }
  save() {
    this.ledger.set(this.key, this.state);
  }
  read(d) {
    return this.state[d.id] ?? fresh;
  }
  change(d) {
    this.save();
    return (this.state[d.id] ??= { ...fresh });
  }
  street(near) {
    this.lobby = near;
    if (!this.detail && this.fi === 0) this.show(0, false);
  }
  show(fi, detail, inTransit = false, force = false) {
    const preview = !fi && !detail && this.lobby && !this.m.damaged
      ? this.m.interiorBuilt && !this.m.roomsHidden ? 'built' : 'shell'
      : null;
    if (!force && preview === this.preview && this.fi === fi && detail === this.detail && this.inTransit === inTransit) return;
    this.flat = undefined;
    this.home.draw([]);
    this.preview = preview;
    this.fi = fi;
    this.detail = detail;
    this.inTransit = inTransit;
    const floor = this.p.floors[fi];
    this.floor = inTransit
      ? { ...floor, lamps: [], doors: [] }
      : detail || preview
        ? floor
        : { ...floor, lamps: [], doors: floor.doors.filter((d) => d.role === 'entry') };
    this.clearSigns?.();
    this.clearSigns = null;
    const decor = !inTransit && (detail || fi === 0) ? fittings(this.p, fi, !detail && !preview, preview,
      this.m.homeDecor?.unit) : { items: [], solid: [], labels: [] };
    // A missile can remove the floor under a room while it is unloaded.
    // Test against surviving slabs only on a damaged model, never per frame.
    if (this.m.damaged) {
      const supported = ({ x, z }) => this.m.supportY(x, z, floor.y + 0.02) >= floor.y - 0.02;
      const anchored = (d) => supported(planToWorld(this.p.fr, d.u, d.v, {}));
      decor.items = decor.items.filter(supported);
      decor.solid = decor.solid.filter(supported);
      decor.labels = decor.labels.filter(anchored);
      this.floor = {
        ...this.floor,
        doors: this.floor.doors.filter(anchored),
        lamps: this.floor.lamps.filter(anchored),
      };
    }
    this.fixed.draw(decor.items);
    this.static = decor.solid;
    this.clearSigns = signage(this.m.group, this.p, decor.labels);
    this.refresh();
  }
  checkSupports() {
    this.show(this.fi, this.detail, this.inTransit, true);
    this.relight?.();
  }
  blast(x, y, z, r, time) {
    const { u, v } = local(this.p.fr, x, z);
    this.response = null;
    for (const f of this.p.floors) {
      if (y < f.y - r || y > f.y + f.h + r) continue;
      for (const d of f.doors) {
        if (Math.hypot(u - d.u, v - d.v, Math.max(0, Math.abs(y - f.y - 1) - 1)) <= r + d.width * 0.5) {
          this.change(d).hp = 0;
          this.ledger.damaged?.(this,d,time);
          this.moves.delete(d);
          this.swings.delete(d);
        }
      }
      for (const l of f.lamps) {
        if (Math.hypot(u - l.u, v - l.v, y - f.y - f.h + 0.12) <= r + 0.38) {
          this.change(l).hp = 0;
          this.ledger.damaged?.(this,l,time);
        }
      }
    }
    for (const [core, cab] of this.cabs) {
      if (Math.hypot(u - core.liftU, v - core.lift.shaft.v0 - 1) > r + 1) continue;
      if (cab.disabled) continue;
      cab.disabled = true;
      cab.rider = false;
      cab.to = null;
      if (cab === this.ride) this.ride = null;
      this.ledger.damaged?.(this,cab,time);
      this.ledger.lift?.(this,cab);
    }
    this.checkSupports();
  }
  leave() {
    this.relight = null;
    this.response = null;
    this.ride = null;
    this.ttl = 0;
    this.moves.clear();
    this.swings.clear();
    for (const cab of this.cabs.values()) {
      // Do not retain a reflection target for every previously visited block.
      disposePanel(cab);
      cab.rider = false;
      if (this.ledger.lift) continue;
      cab.open = false;
      cab.gate = 0;
      cab.to = null;
      cab.selected = cab.at;
      cab.y = this.p.floors[cab.at].y;
    }
    this.show(0, false);
  }
  refresh() {
    const { items, solid, lights } = fixtures(this);
    this.moving.draw(items);
    this.solids = this.static.concat(solid);
    this.lights = lights;
  }
  opening(d) {
    if (d.core) {
      const car = this.cabs.get(d.core);
      return car.at === this.fi ? car.gate : 0;
    }
    return this.moves.get(d) ?? (this.read(d).open ? 1 : 0);
  }
  support(x, z, maxY) {
    const { u, v } = local(this.p.fr, x, z);
    for (const [core, c] of this.cabs) {
      if (c.disabled) continue;
      const s = core.lift.shaft;
      if (c.y <= maxY && u > s.u0 && u < s.u1 && v >= s.v0 - 0.001 && v < s.v1) return c.y;
    }
    return -Infinity;
  }
  occupied(x, y, z, pad) {
    for (const b of this.solids) {
      if (y < b.bot - pad || y > b.top + pad) continue;
      const dx = x - b.x,
        dz = z - b.z,
        c = Math.cos(b.yaw),
        s = Math.sin(b.yaw);
      if (Math.abs(c * dx - s * dz) < b.hx + pad && Math.abs(s * dx + c * dz) < b.hz + pad) return true;
    }
    return false;
  }
  trace(test) {
    for (const b of this.solids) test(b);
  }
  impact(hit, damage, direction) {
    const { box: b, point } = hit,
      d = b.target?.d;
    if (!d || !this.solids.includes(b) || this.read(d).hp === 0) return { handled: false, destroyed: false };
    const s = this.change(d);
    s.hp = hit.kind === 'light' ? 0 : Math.max(0, s.hp - damage);
    if (this.response?.d === d) this.response = null;
    if (s.hp === 0) {
      this.moves.delete(d);
      this.swings.delete(d);
      for (let i = 0; i < 9; i++) {
        const a = i * 2.4;
        this.m.fx.debris?.spawn(
          { ...b, ...point, hx: 0.053, hy: 0.034 + i * 0.009, hz: 0.025 },
          Math.cos(a) * 1.6 + (direction?.x ?? 0),
          i * 0.32,
          Math.sin(a) * 1.6 + (direction?.z ?? 0),
          6,
        );
      }
      this.m.fx.dust?.puff(point.x, point.y, point.z, 0.08, 0.56, 0.45, 0.43, 0xcfc9b5, 0, 0.2, 0);
      if (d.role === 'flat') this.say(d.name + ' · „Co to děláte?!“');
    }
    this.refresh();
    this.relight?.();
    this.ledger.damaged?.(this,d);
    this.ledger.publish?.(this,d);
    return { handled: true, destroyed: s.hp === 0 };
  }
  toggle(d) {
    const s = this.change(d);
    this.moves.set(d, this.opening(d));
    s.open = !s.open;
    this.ledger.publish?.(this,d,true);
    this.sound(d,s.open);
  }
  sound(d, open) {
    const q = planToWorld(this.p.fr, d.u, d.v, {});
    sfxAt(open ? 'door_open' : 'door_close', 0.65, q.x, q.z, 14);
  }
  hear(d, cue, pos, peer) {
    const q = planToWorld(this.p.fr, d.u, d.v, {});
    if (Math.hypot(q.x-pos.x,q.z-pos.z)>10 || Math.hypot(q.x-peer.x,q.z-peer.z)>12 ||
        Math.abs(peer.y-this.floor.y)>2) return;
    if (cue === 'knock') {
      if (this.read(d).open || this.response) return;
      tones(true,q);
      this.response = { d, t: 0, remote: true };
      this.say('Klepání na byt ' + d.num + '…', 1);
    } else {
      if (this.response?.d === d) this.response = null;
      this.reply(d,cue);
    }
  }
  reply(d, cue) {
    if (cue === 'away') this.say('Byt ' + d.num + ' · Nikdo neodpovídá.');
    if (cue === 'busy') this.say(d.name + ' · „Koho hledáte? Nikoho nečekám.“');
    if (cue === 'welcome') this.say(d.name + ' · „Dobrý den, co potřebujete?“');
  }
  say(text, time = 2.6) {
    this.message = text;
    this.ttl = time;
  }

  // The key hint and action always resolve against the same physical door.
  near(player) {
    const { u, v } = local(this.p.fr, player.pos.x, player.pos.z);
    const ride = this.ride;
    if (ride) return { cab: ride, inside: true };
    if (Math.abs(player.y - this.floor.y) > 1.05) return null;
    let choice = null,
      best = Infinity;
    const yaw = this.viewYaw - this.p.fr.yaw;
    for (const d of this.floor.doors) {
      if (d.core && this.cabs.get(d.core).disabled) continue;
      if (!d.core && this.read(d).hp === 0) continue;
      const dx = u - d.u,
        dz = v - d.v;
      if (d.core && this.cabs.get(d.core).at === this.fi && Math.abs(dx) < 1.02 && dz > 0.22 && dz < 2.1)
        return { d, cab: this.cabs.get(d.core), inside: true };
      const dist = Math.hypot(dx, dz);
      if (dist > 1.94 || (Math.abs(dx) > 1.31 && !d.entry) || (d.core && dz > 0.22)) continue;
      if (d.role === 'flat' && Math.abs(dx) > 0.98) continue;
      // When two doorways are opposite one another, prefer the one in view.
      const behind = Number.isFinite(yaw) && dx * Math.sin(yaw) - dz * Math.cos(yaw) < -0.1;
      const score = dist + (behind ? 0.72 : 0);
      if (score >= best) continue;
      best = score;
      choice = { d, cab: this.cabs.get(d.core), dist, dx, dz };
    }
    return choice;
  }
  hint(player,mobile=false) {
    if (this.ttl > 0) return this.message;
    const a = this.near(player),
      fl = level(this.fi);
    if (!a) return this.detail ? 'Panelový dům · ' + fl + ' · C pohled' : null;
    const { d, cab, inside } = a;
    if (cab) {
      if (cab.to !== null)
        return (
          'Výtah · ' +
          level(clamp(Math.round((cab.y - this.p.y0) / this.p.sH), 0, this.p.storeys - 1)) +
          ' → ' +
          level(cab.to)
        );
      if (inside) return 'Výtah · ↑ ↓ vybrat · E jet → ' + level(cab.selected);
      return cab.open ? 'Výtah · nastoupit' : 'E přivolat výtah · ' + level(cab.at);
    }
    const open = this.read(d).open;
    const part =
      d.role === 'flat'
        ? 'Byt ' + d.num + ' · ' + d.name + (open ? '' : mobile ? ' · Další › Zaklepat' : ' · K zaklepat')
        : (d.name ?? (d.entry ? 'Vchod' : 'Zádveří'));
    if (mobile && d.entry) return part + (open ? ' · zavřít dveře' : ' · otevřít dveře');
    const key=d.entry ? 'F' : (mobile?'Akce':'E');
    return part + ' · '+key+' ' + (open ? 'zavřít' : 'otevřít');
  }
  use(player, action) {
    const a = this.near(player);
    if (!a) return false;
    const { d, cab, inside } = a;
    if (cab) {
      if (cab.to !== null) return true;
      if (inside) {
        if (typeof action === 'number') {
          const selected = clamp(cab.selected + action, 0, this.p.storeys - 1);
          if (selected === cab.selected) return true;
          cab.selected = selected;
          this.ledger.lift?.(this,cab);
          this.refresh();
        } else if (action === 'use' && cab.selected !== cab.at) {
          cab.rider = true;
          this.ride = cab;
          cab.to = cab.selected;
          cab.open = false;
        }
      } else if (action === 'use') {
        if (cab.at === this.fi) cab.open = true;
        else {
          cab.open = false;
          cab.to = this.fi;
        }
      }
      if (action==='use') this.ledger.lift?.(this,cab);
      return true;
    }
    if (action === 'knock' && d.role === 'flat' && !this.read(d).open) {
      if (this.read(d).hp < 100) {
        this.say(d.name + ' · „Běžte pryč!“');
        return true;
      }
      if (this.response) return true;
      tones(true,planToWorld(this.p.fr,d.u,d.v,{}));
      this.change(d).knocks++;
      this.ledger.publish?.(this,d);
      this.ledger.signal?.(this,d,'knock');
      this.response = { d, t: 0 };
      this.say('Klepete na byt ' + d.num + '…', 1);
      return true;
    }
    if (action !== 'use') return false;
    if (a.dist < 0.43 && this.read(d).open) {
      this.say('Ustupte ode dveří', 1);
      return true;
    }
    this.response = null;
    this.ttl = 0;
    this.toggle(d);
    return true;
  }
  step(dt, player, occupants) {
    if (this.ttl > 0) this.ttl -= dt;
    let dirty = false;
    for (const [d, a] of this.moves) {
      const open = this.read(d).open;
      const swing = this.swings.get(d);
      const age = swing ? Math.max(0, this.ledger.clock() - swing.t) / 1000 : dt;
      const b = clamp((swing?.angle ?? a) + (open ? 1 : -1) * age * 3.4, 0, 1);
      if (b === (open ? 1 : 0)) {
        this.moves.delete(d);
        this.swings.delete(d);
      } else this.moves.set(d, b);
      dirty = true;
    }
    for (const [core, cab] of this.cabs) {
      if (this.ledger.lift) {
        if (cab.trip) {
          if (advanceTrip(this,core,cab,player,this.ledger.clock()) && Math.abs(cab.y-player.y)<1.6)
            tones(false,planToWorld(this.p.fr,core.liftU,core.lift.shaft.v0+1,{}));
          dirty = true;
        }
        continue;
      }
      if (cab.to === null && cab.gate === (cab.open ? 1 : 0)) continue;
      const { u, v } = local(this.p.fr, player.pos.x, player.pos.z);
      if (cab.rider) {
        if (
          Math.abs(u - core.liftU) > 1.45 ||
          Math.abs(v - core.lift.shaft.v0 - 1) > 1.65 ||
          Math.abs(cab.y - player.y) > 1.1
        ) {
          cab.rider = false;
          this.ride = null;
        } else {
          const pos = planToWorld(this.p.fr, core.liftU, core.lift.shaft.v0 + 1, {});
          player.pos.x = pos.x;
          player.pos.z = pos.z;
          player.vy = 0;
        }
      }
      if (cab.gate !== (cab.open ? 1 : 0)) {
        cab.gate = clamp(cab.gate + dt * (cab.open ? 1.8 : -1.8), 0, 1);
        dirty = true;
      }
      if (cab.to === null || cab.gate > 0) continue;
      const delta = this.p.floors[cab.to].y - cab.y;
      cab.y += clamp(delta, -dt * 2.65, dt * 2.65);
      if (cab.rider) {
        player.y = cab.y;
        player.grounded = true;
        player.mesh?.position.set(player.pos.x, cab.y, player.pos.z);
      }
      if (Math.abs(delta) <= dt * 2.65) {
        cab.at = cab.to;
        cab.selected = cab.at;
        this.state[cab.id] = cab.at;
        this.save();
        cab.to = null;
        cab.open = true;
        if (cab.rider) {
          this.ride = null;
          cab.rider = false;
        }
        tones(false);
      }
      dirty = true;
    }
    const flat = nearbyFlat(this, player.pos);
    if (this.flat !== flat) {
      this.flat = flat;
      this.home.draw(flat ? homeDetails(this, flat) : []);
    }
    if (dirty) this.refresh();
    const r = this.response;
    if (r) {
      const d = r.d,
        o = occupants.find((o) => o.model === this.m && o.unit?.door === d);
      if (d.fi !== this.fi) {
        this.response = null;
        return;
      }
      if (r.t < 0.85 && r.t + dt >= 0.85) this.say(d.name + ' · „Moment, už jdu!“');
      r.t += dt;
      if (r.remote) {
        if (r.t > 7) this.response = null;
        return;
      }
      if (r.t > 1.5 && (!o || Math.hypot(o.x - o.tx, o.z - o.tz) < 0.26 || r.t > 5)) {
        const n = this.read(d).knocks;
        const cue = !o ? 'away' : n > 2 || (d.num + this.p.block.seed) % 4 === 3 ? 'busy' : 'welcome';
        this.reply(d,cue);
        // A remote knock or an open door never grants the local player access.
        if (cue === 'welcome') this.invitation = { door: d, remaining: 20 };
        this.ledger.signal?.(this,d,cue);
        if (cue === 'welcome' && !this.read(d).open) this.toggle(d);
        if (o) o.wait = 4;
        this.response = null;
      }
    }
  }
  dispose() {
    for (const cab of this.cabs.values()) disposePanel(cab);
    this.fixed.clear();
    this.moving.clear();
    this.home.clear();
    this.clearSigns?.();
    this.relight = null;
  }
}
