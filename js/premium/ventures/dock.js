import { craft, fits } from '../../boating/motion.js';
import { roomToSail } from '../../boating/navigation.js';
import { types } from '../../boating/models.js';
import { WALK } from '../../config.js';

// Floating wooden pier in public/data/regions/cz/piers/0_-1.json.
// Work along its surveyed axis in metres, away from the access gangway.
export const pier = 'w1065844123';
export const shore = { x: 973, z: -1111.66 };
export const pickup = { x: 1006.7, z: -1196.7 };
export const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const angle = -.852472, dx = Math.cos(angle), dz = Math.sin(angle);
const point = (u, v) => ({ x: 970 + dx*u - dz*v, z: -1120 + dz*u + dx*v });
export const counter = point(-9.45, -.46);
// The outer deck edge is at v = -1.74. Keep the two metre survey
// disc clear of it, within the 4.2 m boarding radius from the planks.
const side = -3.92;
export const berth = point(5.5, side);
export const heading = Math.atan2(-dx, -dz);
export const motorboat = types.find(t => t.id === 'sport');

export function counterContact(world, y) {
  const clear = [-.52, 0, .52].map(offset => {
    const a = point(-9.45+offset, -1.17), b = point(-9.45+offset, .25);
    return world.gardens.contacts.segment(a.x, a.z, b.x, b.z, .21, y, y+2.55, false);
  });
  return () => clear.forEach(fn => fn());
}

export function pierHeight(world) {
  const piers = world.piers;
  if (!piers?.live.has(pier) || piers.settling()) return;
  const y = piers.floor(counter.x, counter.z);
  if (Number.isFinite(y)) return y;
}

export function atPier(ctx) {
  const { player: p, game, world, waterPlay } = ctx;
  if (!p?.grounded || p.inCar || p.swimming || p.bike || p.held != null || p.ragdoll ||
      p.boarding || p.exiting || p.doorAnim || p.vault || p.transitRide || ctx.trains?.riding || game.car ||
      game.heli || game.jet || !waterPlay || waterPlay.active || pierHeight(world) == null) return false;
  const { x, z } = p.pos;
  return Math.hypot(x-970, z+1120) < 12 && Math.abs(world.piers.floor(x, z) - p.y) < .35;
}

// Reload on the dry approach even if the deck hasn't streamed back in yet.
export function dryReturn({ world, waterPlay }) {
  const { x, z } = shore;
  if (!world.terrain.ready(x, z) || waterPlay.waters.at(x, z)) return;
  const y = world.supportY(x, z, world.terrain.heightAt(x, z) + .55);
  const pos = { x, z, y, h: Math.atan2(x-counter.x, z-counter.z) };
  if (!Number.isFinite(y) || waterPlay.waters.entry(x, z, y)) return;
  world.collide(pos, WALK.radius, { interior: true, yLo: y+.19, yHi: y+1.58, aboveY: y+.3 });
  if (distance(pos, shore) < .01) return pos;
}

export function supplier(waters) {
  const { x, z } = pickup, w = waters.at(x, z);
  if (!w || w.pool || !waters.openDisc(w, x, z, 7)) return;
  const y = waters.level(w, x, z);
  if (Number.isFinite(y)) return { x, z, y, w };
}

export function findSlip(play, moving) {
  if (play.room || pierHeight(play.world) == null) return;
  const { waters, boats } = play;
  const others = moving ? boats.filter(b => b !== moving) : boats;
  // Only positions alongside the deck, all within ordinary boarding reach.
  for (const u of [5.5, 8.5, 1, -3.5]) {
    const { x, z } = point(u, side);
    const w = waters.at(x, z);
    if (!w || waters.deck(x, z, Infinity) || !roomToSail(waters, w, x, z)) continue;
    const candidate = craft(motorboat, w, x, z, heading);
    if (!Number.isFinite(waters.level(w, x, z))) continue;
    if (others.some(b => distance(candidate, b) < (b.type.len + motorboat.len)/2 + .75)) continue;
    let clear = true;
    for (let d = 0; d <= 14; d++) {
      if (!fits(waters, candidate, x+dx*d, z+dz*d, heading, others)) { clear = false; break; }
    }
    if (clear) return candidate;
  }
}

export function mooredHere(play, boat) {
  if (!boat || !play.boats.includes(boat) || !boat.moored || play.ride === boat ||
      boat.w !== play.waters.at(boat.x, boat.z) || !fits(play.waters, boat, boat.x, boat.z, boat.heading, play.boats)) return false;
  return distance(boat, berth) < 10 && play.world.piers.blocked(boat.x, boat.z, 5);
}
