import { CHUNK } from './config.js';
import { district, OLD, CITY, ESTATE, VILLAGE, SUBURB } from './czech-districts.js';
import { SITE } from './crowdsites.js';

const detached = /^(house|detached|semidetached_house|bungalow)$/;
const highRise = /^(apartments|flats|panel|dormitory)$/;
const mainRoad = /^(primary|secondary|tertiary)$/;
const square = /(?:^|\s)(?:náves|náměstí|nám\.|náměstíčko|rynek)(?:\s|$)/i;
const destination = s => s.kind === SITE.STOP || s.kind === SITE.WINDOW || s.kind === SITE.FOOD;
const STEP = 36, NEAR = 46;

// Each footprint belongs to one block, even if its outline spans several.
// The map can put a shop on a building instead of in the venue list.
function survey(cell, key) {
  let houses = 0, urban = 0;
  const doors = [];
  for (const b of cell?.buildings ?? []) {
    if ((b._home && b._home !== key) || b.y > 0.5 || b.sealed) continue;
    const zone = district(b);
    if (zone === VILLAGE || zone === SUBURB ||
        (!zone && detached.test(b.t) && (b.lv ?? 2) <= 2 && (b.h ?? 6) <= 10)) houses++;
    else if (zone === ESTATE || zone === OLD || highRise.test(b.t)) urban += 4;
    else if (zone === CITY || b.t === 'office') urban++;
    if (!b.o?.length || !(b.u || b.t === 'retail' || b.t === 'supermarket' || b.t === 'kiosk')) continue;
    let x = 0, z = 0;
    for (const p of b.o) { x += p[0]; z += p[1]; }
    doors.push([x / b.o.length, z / b.o.length]);
  }
  return { houses, urban, doors };
}

export class VillageWalks {
  constructor(index) {
    this.index = index;
    this.blocks = new Map();
    this.areas = new Map();
    this.routes = new WeakMap();
    this.pose = {};
    this.nearby = [];
    this.changed = false;
  }

  // The neighbouring blocks matter too, including a previously empty
  // one. Don't re-evaluate the current street when a distant tile lands.
  invalidate(keys) {
    for (const key of this.blocks.keys()) {
      if (keys?.has && !keys.has(key)) continue;
      this.blocks.clear();
      this.areas.clear();
      this.routes = new WeakMap();
      this.changed = true;
      break;
    }
  }

  area(i, j) {
    const centre = i + ',' + j;
    if (this.areas.has(centre)) return this.areas.get(centre);
    let houses = 0, urban = 0, occupied = 0;
    const doors = [];
    for (let a = i - 1; a <= i + 1; a++) for (let b = j - 1; b <= j + 1; b++) {
      const key = a + ',' + b;
      let block = this.blocks.get(key);
      if (!block) this.blocks.set(key, block = survey(this.index.get(key), key));
      houses += block.houses;
      urban += block.urban;
      occupied += Math.min(1, block.houses / 5);
      for (const point of block.doors) doors.push(point);
    }
    // Demand positive evidence of low-rise housing. A park, a factory
    // or a gap in streaming alone must never empty an urban street.
    // A residential lane enclosed by other blocks keeps about four in
    // five walkers. On the last street facing fields it is closer to half.
    const area = houses >= 4 && houses >= 2 * urban && urban < 24
      ? { share: 0.4 + 0.42 * (occupied / 9) ** 2, doors } : null;
    this.areas.set(centre, area);
    return area;
  }

  // One decision for a complete walk. Sample only its usable interval,
  // including turns. A route serving a local destination keeps its full
  // timetable even when most of the walk is down a quiet side street.
  share(sys, walk) {
    if (!this.index || walk.busy || square.test(walk.path?.n)) return 1;
    const lo = walk.lo ?? 0, length = walk.span - lo;
    const n = Math.ceil(length / STEP), { pose, nearby } = this;
    let sum = 0;
    for (let k = 0; k < n; k++) {
      const arc = lo + length * (k + 0.5) / n;
      if (walk.path) sys._along(walk.path, arc, pose);
      else sys._poseOn(walk.steps, arc, pose);
      const { x, z } = pose;
      const area = this.area(Math.floor(x / CHUNK), Math.floor(z / CHUNK));
      if (!area) { sum++; continue; }
      nearby.length = 0;
      if (sys.sites.near(x, z, NEAR, nearby).some(destination)) return 1;
      for (const [px, pz] of area.doors) if ((x - px) ** 2 + (z - pz) ** 2 <= NEAR ** 2) return 1;
      const road = sys.drive.nearest(x, z, 22, true)?.r;
      if (road?._square || square.test(road?.n)) return 1;
      sum += mainRoad.test(road?.t) ? 0.86 : area.share;
    }
    return sum / n;
  }

  groupShare(sys, route) {
    let share = this.routes.get(route);
    if (share == null) this.routes.set(route, share = this.share(sys, route));
    return share;
  }

  reject(sys, s) {
    const plaza = s.steps.some(({ r, base, len }) => base < s.span && base + len > s.lo &&
      (r.promenade || r._square || r._plazaWalk || square.test(r.n)));
    return sys.forest.reject(s, plaza ? 1 : this.share(sys, s));
  }
}
