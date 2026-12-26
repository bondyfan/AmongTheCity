import { HOIST_X } from './airframes/gunship.js';
import { GRIP_OFFSET, rappelPose } from './airframes/rappel.js';
import { validTarget } from './police-orders.js';
import { sameLevel } from './levelsep.js';
import { chunkKey } from './geo.js';
import { brookAt, inMappedWater } from './water/brook.js';

const HOVER = 18, STEP_OUT = 0.52, DESCENT = 3.15, LAND = 0.34;
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const smooth = x => { const t = clamp(x, 0, 1); return t * t * (3 - 2 * t); };
const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const poles = [];

// Check the column from the open door down to the actual walking surface.
// A road below a bridge is valid for a patrol car but not for a rope.
function floorAt(air, x, z) {
  const w = air.city;
  const y = air.groundAt?.(x, z) ?? w?.terrain?.heightAt?.(x, z);
  if (!Number.isFinite(y) || w?.terrain?.ready?.(x, z) === false ||
      w?.buildingAt?.(x, z) || w?.solidAt?.(x, y + 0.95, z) ||
      w?.supportY?.(x, z, y + 100) > y + 0.6 || w?.roofY?.(x, z, Infinity) > y + 0.6) return null;
  const index = w?.city?.chunkIndex;
  const cell = index?.get(chunkKey(x, z));
  if ((index && !cell) || inMappedWater(cell?.water, x, z) || inMappedWater(cell?.pools, x, z) ||
      brookAt(cell, x, z, w?.terrain, y)?.shore < 0 || w?.poles?.near?.(x, z, 0.85, poles)?.length) return null;
  let clear = true;
  w?.trunks?.visitTrees?.(x, z, 0.7, (tx, tz, r, base, top, cx, cz, radius) => {
    if (Math.hypot(x - tx, z - tz) < r + 0.7 || Math.hypot(x - cx, z - cz) < radius + 0.5) clear = false;
  });
  return clear ? y : null;
}

function occupied(line, cars, ctx) {
  if (Math.hypot(ctx.px - line.x, ctx.pz - line.z) < (ctx.pcar ? 3.5 : 1.4)) return true;
  return cars?.some(c => !c.ghost && sameLevel(c.y, line.ground) && distance(c, line) < (c.len ?? 4.5) / 2 + 0.85);
}

function site(air, ctx, heading, range, cars) {
  const s = Math.sin(heading), c = Math.cos(heading);
  const x = air.tx + range * s, z = air.tz + range * c;
  const ground = floorAt(air, x, z);
  if (ground == null || !sameLevel(ground, ctx.py, range) || !air._clear(x, z, ctx, true)) return null;
  const lines = [];
  for (const side of [-1, 1]) {
    const off = side * (HOIST_X - GRIP_OFFSET);
    const line = { x: x + off * c, z: z - off * s, heading: heading - side * Math.PI / 2 };
    line.ground = floorAt(air, line.x, line.z);
    line.tip = floorAt(air, x + side * HOIST_X * c, z - side * HOIST_X * s);
    if (line.ground == null || line.tip == null || Math.abs(line.ground - ground) > 0.8 ||
        Math.abs(line.tip - line.ground) > 0.3 || occupied(line, cars, ctx)) return null;
    lines.push(line);
  }
  // The main rotor sweeps a much larger circle than the cabin.
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6;
    if (air._roof(x + 8 * Math.cos(a), z + 8 * Math.sin(a)) > ground + HOVER - 2) return null;
  }
  return { x, z, y: ground + HOVER, heading, lines, open: 0, extension: 0, time: 0, check: 0 };
}

function findSite(air, u, ctx) {
  try {
    // Let a running player see the ropes ahead, offset from the line of travel.
    const bearing = Number.isFinite(ctx.heading) ? ctx.heading + Math.PI - 0.26 : Math.atan2(u.x - air.tx, u.z - air.tz);
    const range = 23 + Math.min(24, Math.abs(ctx.pspeed ?? air.speed) * 4.2);
    const cars = air.gunfire?.cars?.();
    for (const radius of [range, range - 8]) {
      for (const turn of [0, 1, -1, 2, -2, 3, -3, 4]) {
        const drop = site(air, ctx, bearing + turn * Math.PI / 4, radius, cars);
        if (drop) return drop;
      }
    }
  } catch { /* Wait for the next chunk before trying another approach. */ }
  return null;
}

function clearBelow(air, drop, ctx) {
  try {
    const cars = air.gunfire?.cars?.();
    return drop.lines.every(line => {
      if (line.officer && line.officer.state !== 'rappel') return true;
      const y = floorAt(air, line.x, line.z);
      return y != null && Math.abs(y - line.ground) < 0.3 && !occupied(line, cars, ctx);
    });
  } catch { return false; }
}

function lower(air, u, line, slot, time) {
  const t = time - 0.7 - slot * 0.78;
  if (t <= 0) return;
  const r = line.officer ??= air.officers.rappel(u, slot, line);
  if (!r || r.state !== 'rappel') return;
  const walk = smooth(t / STEP_OUT);
  const slide = clamp((t - STEP_OUT) / DESCENT, 0, 1);
  const landing = smooth((t - STEP_OUT - DESCENT) / LAND);
  const retreat = 1.16 * (1 - walk);
  r.x = line.x + retreat * Math.sin(r.heading);
  r.z = line.z + retreat * Math.cos(r.heading);
  r.y = u.y - 0.77 + (line.ground - u.y + 0.77) * smooth(slide);
  rappelPose(r, t, landing);
  if (landing === 1) {
    r.state = 'chase';
    r.landingY = null;
    r.body?.standPose?.();
  }
}

function hover(air, u, dt, ctx, contact) {
  const d = u.drop;
  if (!d.retract) {
    d.check -= dt;
    if (d.check <= 0) {
      d.clear = clearBelow(air, d, ctx);
      d.check = 0.12;
    }
    // Hold on the rope for a passing vehicle. If the area stays blocked,
    // winch back anyone who has not already reached the ground.
    d.wait = d.clear ? 0 : (d.wait ?? 0) + dt;
    if (d.wait > 1.2 || (d.time <= 0.7 && (!contact || !air._clear(u.x, u.z, ctx, true)))) d.abort = true;
    if (d.abort) d.time = Math.max(0, d.time - dt * 1.3);
    else if (d.clear) d.time += dt;
    d.open = smooth(d.time / 0.55);
    d.extension = smooth((d.time - 0.45) / 0.75);
    d.lines.forEach((line, i) => {
      if (!d.abort || line.officer) lower(air, u, line, i, d.time);
      if (d.abort && line.officer?.state === 'rappel' && d.time <= 0.7 + i * 0.78) {
        air.officers.cancelRappel(line.officer);
      }
    });
    if (d.abort && !d.time) {
      u.delivered = d.lines.some(l => l.officer && l.officer.state !== 'aboard');
      u.drop = null;
      u.retry = 2;
    } else if (!d.abort && d.lines.every(l => l.officer && l.officer.state !== 'rappel')) d.retract = true;
    return;
  }
  d.extension = Math.max(0, d.extension - dt / 0.85);
  if (!d.extension) d.open = Math.max(0, d.open - dt / 0.55);
  if (!d.open) {
    u.delivered = true;
    u.drop = null;
    u.away = 2.5;
  }
}

export function flyTransport(air, u, dt, ctx) {
  // A single squad per dispatch. After pickup of the lines the empty
  // transport can still report sightings while circling above the gunship.
  if (u.delivered || !air.officers) return air._fly(u, dt);
  const contact = u.sees && validTarget(ctx) && ctx.canFire === true && !air.gunfire?.vitals?.down?.()
    && Number.isFinite(ctx.py) && Math.abs(ctx.pspeed ?? air.speed) < 9;
  if (u.drop?.hover) return hover(air, u, dt, ctx, contact);
  u.retry -= dt;
  if (u.drop && (!contact || Math.hypot(air.tx - u.drop.x, air.tz - u.drop.z) > 52)) u.drop = null;
  if (!u.drop && contact && u.retry <= 0) {
    u.drop = findSite(air, u, ctx);
    u.retry = 0.8;
  }
  const drop = u.drop;
  const dx = (drop?.x ?? air.tx) - u.x, dz = (drop?.z ?? air.tz) - u.z;
  const d = Math.hypot(dx, dz);
  const speed = Math.min(air.speed + 38, 60, Math.sqrt(23 * d));
  u.speed += clamp(speed - u.speed, -14 * dt, 9 * dt);
  const step = Math.min(d, u.speed * dt);
  const heading = d < 12 && drop ? drop.heading : d > 0.1 ? Math.atan2(-dx, -dz) : u.heading;
  const turn = clamp(wrap(heading - u.heading), -dt, dt);
  u.heading = wrap(u.heading + turn);
  u.x += dx * step / (d || 1);
  u.z += dz * step / (d || 1);
  u.roll += (turn / dt * 0.24 - u.roll) * 4 * dt;
  u.pitch += ((d < 40 ? 0.11 : -0.12) * Math.min(1, u.speed / 12) - u.pitch) * 4 * dt;
  u.checkHeight -= dt;
  if (u.checkHeight <= 0) {
    u.checkHeight = 0.16;
    u.floor = air._roof(u.x, u.z) + 10;
    const lead = Math.min(1, u.speed / (d || 1));
    u.clearance = Math.max(u.floor, air._roof(u.x + dx * lead, u.z + dz * lead) + 10);
  }
  const goal = Math.max(u.clearance, drop ? drop.y + Math.max(0, d - 24) * 0.24 : air.ty + 56);
  u.y = Math.max(u.floor, u.y + clamp(goal - u.y, -9 * dt, 12 * dt));
  if (!drop || d > 0.3 || Math.abs(u.y - drop.y) > 0.2 || Math.abs(wrap(u.heading - drop.heading)) > 0.04) return;
  if (!clearBelow(air, drop, ctx) || !air._clear(u.x, u.z, ctx, true)) {
    u.drop = null;
    u.retry = 0.8;
    return;
  }
  Object.assign(u, { x: drop.x, y: drop.y, z: drop.z, heading: drop.heading, speed: 0, pitch: 0, roll: 0 });
  drop.hover = true;
}
