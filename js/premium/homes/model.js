import { hasPremium, onPremiumChange } from '../access.js';
import { visitAccess } from '../visits/guest.js';
import { local } from '../../panel-plan.js';
import { matchesEntrance } from './catalog.js';
import { readHomes } from './ledger.js';

export { homeById } from './catalog.js';

let current;
export const activeHome = () => current?.book()?.active ?? null;
export const ownedHomes = () => current?.book()?.owned.slice() ?? [];
export const insideHome = () => current?.inside() ?? null;

function signal(type, home) {
  if (typeof window !== 'undefined') window.dispatchEvent(new CustomEvent(type, { detail: { home } }));
}

// A streamed lobby, a different storey, a neighbouring flat and the roof are
// all outside the home. Use the same threshold as ResidentWatch.
export function containsPlayer(sim, player, home) {
  if (!home || !player?.pos) return false;
  const { x, z } = player.pos;
  const model = sim?.models?.get(home.buildingId);
  if (!Number.isFinite(x) || !Number.isFinite(z) || !model?.plan ||
      !model.interiorBuilt || model.roomsHidden || model.damaged ||
      player.inCar || player.bike || !Number.isFinite(player.y)) return false;
  const plan = model.plan;
  if (plan.id !== home.buildingId || !matchesEntrance(home, plan.entrance) ||
      player.y < plan.y0 - .54 || player.y >= plan.top - .25 ||
      sim.modelAt(x, z) !== model) return false;
  if (!home.flat) return plan.use === 'house' && plan.ordinaryDoor &&
    player.y < plan.floors.at(-1).y + plan.sH - .2;
  const floor = plan.floors[home.floor];
  if (!floor || model.house?.ride || player.y < floor.y - .54 || player.y >= floor.y + 1.55) return false;
  const unit = floor.units?.find(a => a.door.id === home.flat && a.door.num === home.number);
  if (!unit) return false;
  const { u, v } = local(plan.fr, x, z);
  return u > unit.u0 && u < unit.u1 && v > unit.v0 && v < unit.v1 &&
    (v - unit.door.v) * unit.side > .12;
}

export function bindHomes(ctx) {
  const profile = ctx.profileKey(), owner = ctx.account()?.uid;
  const sim = ctx.world.interiors;
  const valid = () => current === session && !ctx.signal?.aborted && !!profile &&
    ctx.profileKey() === profile && ctx.regionId() === 'cz' && ctx.account()?.uid === owner &&
    ctx.graphicsApi === 'webgpu';
  let cache, last, entered = null, resident, previous, elapsed = 0;
  let published = null;
  const visiting = home => visitAccess(ctx.player, home.buildingId,
    home.flat ? 'flats' : 'house', home.floor, home.flat);
  function reserved(model, door) {
    const plan = model.plan;
    const matches = home => home.buildingId === plan.id && home.flat === door?.id &&
      matchesEntrance(home, plan.entrance);
    return (entered && matches(entered)) || published?.owned.some(matches) ||
      visitAccess(ctx.player, plan.id, plan.use, door?.fi, door?.id);
  }
  function book() {
    if (!valid() || !owner || !hasPremium()) return null;
    // The included property is independent of the first career checkpoint.
    const raw = ctx.career?.homeState();
    if (cache === undefined || last !== raw) {
      cache = readHomes(raw);
      last = raw;
    }
    return cache;
  }

  function transition(next) {
    if (next === entered) return;
    const old = entered;
    entered = null;
    if (old) {
      if (ctx.player.home === resident) {
        if (previous === undefined) delete ctx.player.home;
        else ctx.player.home = previous;
      }
      signal('atc:home-leave', old);
    }
    if (!next || !valid()) return;
    previous = ctx.player.home;
    entered = next;
    ctx.player.home = resident = { buildingId: next.buildingId, fi: next.floor, flat: next.flat };
    signal('atc:home-enter', next);
  }

  function check() {
    const active = book();
    if (published !== active) {
      published = active;
      if (active) sim?.refreshHomes?.();
      signal('atc:homes-change', active?.active ?? null);
    }
    const { player, world } = ctx;
    if (!valid() || !player?.pos || ctx.game.car || ctx.game.heli ||
        ctx.game.jet || ctx.vitals?.down() || ctx.trains?.riding) return transition(null);
    // Let an existing stay finish on subscription expiry. It grants no
    // further actions, and the next crossing requires fresh authorisation.
    if (entered && !visiting(entered) && (!active || active.owned.includes(entered)) &&
        containsPlayer(world.interiors, player, entered)) return;
    const model = world.interiors?.visit?.house?.m ?? world.interiors?.visit?.rooms?.model;
    const home = model && active?.owned.find(h => h.buildingId === model.plan.id);
    transition(home && !visiting(home) && containsPlayer(world.interiors, player, home) ? home : null);
  }

  const session = {
    book, valid, check,
    inside: () => valid() ? entered : null,
    step(dt) {
      elapsed += dt;
      if (elapsed < .1) return;
      elapsed = 0;
      check();
    },
    dispose() {
      offAccess();
      if (sim?.homeReserved === reserved) delete sim.homeReserved;
      transition(null);
      if (current === session) {
        current = null;
        if (published) signal('atc:homes-change', null);
      }
    },
  };
  current?.dispose();
  current = session;
  const offAccess = onPremiumChange(check);
  if (sim) sim.homeReserved = reserved;
  check();
  return session;
}
