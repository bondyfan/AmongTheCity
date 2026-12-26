import { front, worldAt } from '../palac/plan.js';
import { units } from '../palac/units.js';
import { INTERIOR, WALK } from '../config.js';
import { doorAt } from './clothing.js';

export const threshold = 6.65;
const smooth = t => t * t * (3 - 2 * t);
const angle = a => Math.atan2(Math.sin(a), Math.cos(a));

// The map icon is on the pavement, not necessarily in the middle of the opening.
export function frontage(city, shop, pos) {
  if (shop.floor != null) {
    const unit = units.find(t => t.name === shop.name && t.level === shop.floor);
    const { u, v, a, b } = front(unit);
    const p = worldAt(u, v), q = worldAt(u + a, v + b);
    return { ...p, yaw: Math.atan2(q.x - p.x, q.z - p.z), width: 2.4, height: 3.32 };
  }
  const d = doorAt(city, shop);
  const reverse = d.arch && pos.z < d.z;
  return { ...d, yaw: d.yaw + (reverse ? Math.PI : 0), width: d.scale * (d.arch ? 1.89 : 1), height: 2.5 };
}

// Same basis as the street sign. +z points back out to the pavement.
export function passage(door, player) {
  const { x, z, yaw } = door, sin = Math.sin(yaw), cos = Math.cos(yaw);
  const origin = { ...player.pos, y: player.y, h: player.heading };
  const dx = origin.x - x, dz = origin.z - z;
  const startX = dx * cos - dz * sin;
  const startZ = threshold + dx * sin + dz * cos;
  const stand = threshold + 0.88;
  const duration = Math.max(.68, Math.hypot(startX, startZ - stand) / 1.8);
  let progress = 0, slide = 0;
  const path = {
    door, origin, stand,
    landing: 3.42,
    room: {
      hz: 760, gain: .21,
      inside(sx, sy, sz) {
        const side = (sx - x) * cos - (sz - z) * sin;
        const depth = (x - sx) * sin + (z - sz) * cos;
        return Math.abs(side) <= 5.8 && depth >= 0 && depth <= threshold + 7.2 &&
          (sy == null || (sy >= origin.y - .15 && sy <= origin.y + 3.8));
      },
    },
    get blend() { return smooth(progress); },
    get open() { return smooth(slide); },
    clearApproach(world) {
      // Only the doorway cuts through the solid map. Check the pavement
      // up to it with the walker's ordinary capsule before taking control.
      if (startZ < threshold - .04) return false;
      const { y } = origin;
      const band = { interior: true, waterEntry: true, aboveY: y + .3,
        yLo: y + INTERIOR.stepUp - .06, yHi: y + INTERIOR.headroom };
      const steps = Math.max(1, Math.ceil(Math.hypot(startX, startZ - stand) / (WALK.radius * .8)));
      const probe = {};
      for (let i = 1; i <= steps; i++) {
        const k = i / steps;
        const { x, z } = path.point(probe, startX * (1 - k), 0, startZ + (stand - startZ) * k);
        world.collide(probe, WALK.radius, band);
        if (Math.hypot(x - probe.x, z - probe.z) > .02) return false;
      }
      return true;
    },
    point(out, right, y, depth) {
      out.x = x + right * cos + (depth - threshold) * sin;
      out.y = origin.y + y;
      out.z = z - right * sin + (depth - threshold) * cos;
      return out;
    },
    approach(s, dt, entering) {
      if (entering && progress === 1 || !entering && slide > 0) {
        slide = Math.min(1, Math.max(0, slide + (entering ? dt : -dt) / .42));
        if (entering && slide === 1) s.phase = 'enter';
      } else {
        progress = Math.min(1, Math.max(0, progress + (entering ? dt : -dt) / duration));
        const k = path.blend;
        s.x = startX * (1 - k);
        s.z = startZ + (stand - startZ) * k;
        if (!entering && !progress) s.phase = 'outside';
      }
      if (entering) s.yaw = angle(origin.h - yaw) * (1 - path.blend);
    },
    place(s) {
      const p = path.point(player.mesh.position, s.x, 0, s.z);
      player.pos.x = p.x;
      player.pos.z = p.z;
      player.y = p.y;
      player.heading = player.mesh.rotation.y = angle(yaw + s.yaw);
      player.speed = s.speed;
      player.walkT = s.stride;
      player._cit.walk(s.stride, Math.min(1, s.speed / 1.5), 0, s.speed);
    },
    restore() {
      player.pos.x = origin.x;
      player.pos.z = origin.z;
      player.y = origin.y;
      player.speed = 0;
      player.mesh.position.set(origin.x, origin.y, origin.z);
    },
  };
  return path;
}
