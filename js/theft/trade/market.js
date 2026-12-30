import { CHUNK } from '../../config.js';
import { PRICE } from '../../prices.js';
import { colorFamily } from '../../carlook.js';
import { validTier } from './tools.js';

const fleet = new Map(PRICE.cars.map(row => [row.kind,row]));
// Regional models and the rare roadster have a showroom price only.
for (const [kind,row] of Object.entries(PRICE.showroom)) {
  if (!fleet.has(kind)) fleet.set(kind,{ name:row.name, price:Math.min(220000,row.price * .12) });
}

const colours = {
  silver:'stříbrná', grey:'šedá', white:'bílá', black:'černá', blue:'modrá',
  red:'červená', brown:'hnědá', beige:'béžová', green:'zelená', gold:'zlatá', pink:'růžová',
};
export function paint(hex) {
  const name = colours[colorFamily(hex)];
  if (name) return name;
  const r = hex >> 16 & 255, g = hex >> 8 & 255, b = hex & 255;
  if (Math.max(r,g,b) - Math.min(r,g,b) < 23) return r < 50 ? 'černá' : r > 210 ? 'bílá' : 'šedá';
  if (g > r && g > b) return g-b < 35 ? 'tyrkysová' : 'zelená';
  if (b > r) return r > g ? 'fialová' : 'modrá';
  if (b > g) return 'růžová';
  return g > r*.73 ? 'žlutá' : g > r*.35 ? 'oranžová' : 'červená';
}

export const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
export const stopped = c => Math.hypot(c.speed ?? 0,c._lat ?? 0) < .35 && !c._parkKick;
export function civilian(c) {
  return c && fleet.has(c.kind) && !c.story && !c.home && !c.owned && !c.securityCopy && !c.loan && c.parkOrigin !== 'loan' &&
    !c.retail && !c._show && !c.spawnLife && !c.rescue && !c.police && !c.service && !c.armourKind &&
    !c.hotwire && !c.scriptedIgnition &&
    !c.armourModel && !c.ai && !c.ghost && !c.rocketWreck && !c.remoteCoast && !c.proxy && !c.sinking && !c.gone && !c._driverIn &&
    (c.damage ?? 0) < 1 && Number.isFinite(c.x + c.z) && Number.isInteger(c.color) && c.color >= 0 && c.color <= 0xffffff;
}

export function eligible(car,host) {
  return civilian(car) && !car.unlocked && !car.theftAccess && !car.roomCopy && !car.seats?.some(Boolean) &&
    stopped(car) && car.mesh?.visible !== false && (!host.isTarget || host.isTarget(car));
}

const rounded = n => Math.round(n / 10) * 10;
export function quote(job,car) {
  const base = job.base;
  const damage = Math.min(1,Math.max(0,car.damage ?? 0));
  const parts = (car.flatTyres ? .12 : 0) + (car.panes ? .08 : 0) + (car.brokenLamps ? .05 : 0);
  const health = Math.round(Math.max(0,1 - damage - parts) * 100);
  // From a 50% discount for a wreck up to a 35% bonus for mint condition.
  const condition = Math.round(base * (.85 * health / 100 - .5));
  const colour = job.paint === paint(car.color) ? Math.round(base * .15) : 0;
  return { base, health, condition, colour, total:base + condition + colour };
}

// One actual car per model. Keep a beginner option even when more lucrative
// jobs are close. Only called when the list is opened or explicitly refreshed.
export function listings(host,tools,used) {
  const byModel = new Map();
  for (const car of host.parked()) {
    if (!eligible(car,host) || used(car)) continue;
    const dist = distance(host.player.pos,car);
    if (dist > 1100) continue;
    const tier = host.tierOf(car);
    if (!validTier(tier)) continue;
    const previous = byModel.get(car.kind);
    if (previous && (previous.tier < tier || (previous.tier === tier && previous.dist <= dist))) continue;
    const model = fleet.get(car.kind);
    const base = rounded(220 + 190 * tier + model.price * .026);
    const ready = !!(tools.toolFor(tier,'lock') && tools.toolFor(tier,'start'));
    const offer = { car, tier, kind:car.kind, name:model.name, base, dist, ready, paint:paint(car.color), color:car.color };
    offer.max = quote(offer,{color:car.color}).total;
    byModel.set(car.kind,offer);
  }
  const all = [...byModel.values()].sort((a,b) => Number(b.ready)-Number(a.ready) ||
    Number(a.tier>2)-Number(b.tier>2) || a.dist-b.dist);
  if (all.length <= 3) return all;
  // Keep the next step visible. Once equipped, always include the highest
  // payable class even if a crowd of cheaper cars is nearer.
  const advanced = all.filter(o => o.tier > 2);
  const upgrade = advanced.filter(o=>o.ready).sort((a,b)=>b.tier-a.tier)[0] ?? advanced[0];
  return upgrade && !all.slice(0,3).includes(upgrade) ? [all[0],all[1],upgrade] : all.slice(0,3);
}

// A named, drivable side street is preferable to a point on empty terrain.
// Only inspect nearby streamed cells, once on accepting a contract. Pin the
// street itself so the normal route planner can reach it from either side.
export function handoffPlace(world,car,parked,trust) {
  const idx = world?.city?.chunkIndex;
  const x = Math.floor(car.x/CHUNK), z = Math.floor(car.z/CHUNK);
  const seen = new Set(), ideal = 190 + (trust % 4)*52;
  let best, score = Infinity;
  for (let i=x-4;i<=x+4;i++) for (let j=z-4;j<=z+4;j++) {
    for (const road of idx?.get(i+','+j)?.roads ?? []) {
      if (seen.has(road)) continue;
      seen.add(road);
      if (!road.d || road.tu || road.br || road.l || !road.p ||
          /motorway|trunk|primary|secondary/.test(road.t)) continue;
      for (let k=1;k<road.p.length;k++) {
        const [ax,az] = road.p[k-1], [bx,bz] = road.p[k];
        const p = {x:(ax+bx)/2,z:(az+bz)/2};
        const d = distance(p,car);
        if (d < 85 || d > 480) continue;
        const cost = Math.abs(d-ideal) + (road.n ? 0 : 55) + (road.t === 'residential' ? 0 : 20);
        if (cost < score) { score = cost; best = { ...p, name:road.n || 'Vedlejší ulice' }; }
      }
    }
  }
  if (best) return best;
  // Sparse tile fringe with no local side streets. An existing public
  // parking spot is still a useful landmark within the delivery radius.
  for (const c of parked) {
    if (!civilian(c) || !stopped(c)) continue;
    const d = distance(car,c);
    if (d >= 65 && d < 550 && Math.abs(ideal-d) < score) {
      score = Math.abs(ideal-d);
      best = { x:c.x, z:c.z, name:'U zaparkovaných aut' };
    }
  }
  return best;
}
