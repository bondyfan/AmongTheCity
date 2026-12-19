import { makeCitizen } from './citizen.js';
import { PLAYER_SCALE } from './config.js';
import { AIRLINER, STAIRS, STAIRS_FOOT_X, seatAt } from './airliner-layout.js';
import { cart } from './flight-fittings.js';

// Board rear rows first. These seats are excluded from the instanced crowd.
const seats = ['21D', '19C', '17D', '15C', '12D', '10C', '8D'];
export const reserved = ['14A', '14B', '14C', '6F', ...seats];
const floor = AIRLINER.floorY;
const clamp = (x) => Math.min(1, Math.max(0, x));
const destinations = seats.map((name) => seatAt(parseInt(name), name.at(-1)));
const uniforms = { jacket: 0x183656, pants: 0x162439, style: { top: 'jacket', hat: null } };

function person(parent, i, staff = false) {
  const c = makeCitizen({
    seed: (1972973 + i * 812375107) >>> 0,
    archetype: i % 2 ? 'm30' : 'f30',
    ...(staff ? uniforms : {}),
  });
  c.group.scale.setScalar(PLAYER_SCALE);
  c.group.name = staff ? 'Palubní posádka' : 'Cestující ' + seats[i];
  parent.add(c.group);
  return c;
}

function board(c, i, t) {
  const dest = destinations[i],
    door = STAIRS.zCentre;
  const start = STAIRS_FOOT_X - 0.5 - i * 1.04;
  // Delay each step in the queue, then climb at one tread per stride.
  const walk = Math.max(0, t - i * 0.53);
  let x = Math.min(0, start + walk * 0.94);
  let z = door,
    y = floor * clamp((x - STAIRS_FOOT_X) / (STAIRS.platformOuter - STAIRS_FOOT_X));
  let yaw = -Math.PI / 2,
    sit = 0;
  if (x === 0) {
    const d = (walk + start / 0.94) * 1.24;
    const turn = d - (dest.z - 0.29 - door);
    z += d - Math.max(0, turn);
    yaw = -Math.PI;
    if (turn > 0) {
      x = dest.x * clamp(turn / 0.63);
      sit = clamp((turn - 0.63) / 1.2);
      z += 0.29 * sit;
      yaw = ((-Math.sign(dest.x) * Math.PI) / 2) * (1 - sit);
      y -= 0.28 * sit;
    }
  }
  c.group.position.set(x, y, z);
  c.group.rotation.y = yaw;
  if (sit) c.sitPose(sit, 0);
  else c.walk(walk * 5.7, walk > 0 ? 0.48 : 0, 0, walk > 0 ? 1 : 0);
  return sit === 1;
}

export function boardingQueue(parent) {
  const line = [];
  let time = 0,
    moving = false,
    settled = 0;
  return {
    get ready() {
      return settled === seats.length;
    },
    seatAll() {
      while (line.length < seats.length) line.push(person(parent, line.length));
      for (const [i, c] of line.entries()) c.done = board(c, i, 90);
      settled = line.length;
    },
    update(dt, distance, aboard) {
      if (!moving && distance > 58 && !aboard) return;
      if (line.length < seats.length) line.push(person(parent, line.length));
      if (distance < 19 || aboard) moving = true;
      if (moving) time += dt;
      for (let i = 0; i < line.length; i++) {
        const c = line[i];
        if (!c.done && board(c, i, time)) {
          c.done = true;
          settled++;
        }
      }
    },
    dispose() {
      for (const c of line) c.dispose();
      line.length = 0;
      time = settled = 0;
      moving = false;
    },
  };
}

export function cabinService(parent, number = 14) {
  const trolley = cart(parent);
  const crew = [person(parent, 0, true), person(parent, 1, true)];
  const row = seatAt(number, 'A').z;
  let z = -14,
    walk = 0,
    hold = 0,
    served = false;
  return {
    update(dt, seated, returning, offer) {
      // Service always remains on the forward side of the assigned seat. On getting
      // up there is a clear path to the lavatory, even mid-service.
      const prev = z;
      const back = returning || hold > 12;
      z = back ? Math.max(-14, z - dt * 0.96) : Math.min(row - 0.92, z + dt * 0.72);
      const moving = prev !== z;
      if (!moving && !back) {
        hold += dt;
        if (!served && seated) {
          served = true;
          offer();
        }
      }
      trolley.position.set(0, floor, z);
      walk += Math.abs(z - prev) * 6;
      crew.forEach((c, i) => {
        const s = i === 0 ? 1 : -1;
        c.group.position.set(0, floor, z + s * 0.651);
        c.group.rotation.y = i === 0 ? (!moving && !back ? 1.16 : 0) : Math.PI;
        c.walk(walk + i, moving ? 0.4 : 0, 0, moving ? 0.72 : 0);
        const j = c.parts;
        j.head.rotation.y = !moving && i === 0 ? 0.24 : 0.13 * Math.sin(walk * 0.1);
        for (const arm of ['L', 'R']) {
          j['arm' + arm].rotation.x = 0.64;
          j['elbow' + arm].rotation.x = 0.95;
        }
        if (!moving && !back && !i) {
          j.armL.rotation.z = -0.66;
          j.armL.rotation.x = 1.02;
        }
      });
      return back && z <= -14;
    },
    get limit() {
      return z + 1.07;
    },
    dispose() {
      for (const c of crew) c.dispose();
      trolley.removeFromParent();
      trolley.geometry.dispose();
      trolley.material.dispose();
    },
  };
}
