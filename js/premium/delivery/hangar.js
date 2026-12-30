import { pointInPolygon } from '../../geo.js';
import { CHUNK } from '../../config.js';
import { spawnPose } from '../../spawn-space.js';
import { addAircraft, removeSpawn } from '../../spawn-life.js';
import { distance, occupied, stationary } from './safety.js';

export const TYPES = { gripen:'Letadlo Gripen', heli:'Vrtulník R22' };

// Separate from the public aircraft, the commercial stand and the runway.
// The point between the two rows is also the walking destination on the map.
export const FIELDS = [
  { code:'LKPD', name:'Pardubice', x:-2338, z:1656, h:Math.PI,
    gripen:[[-2325,1665], [-2352,1665]], heli:[[-2328,1643], [-2349,1643]] },
  { code:'LKPR', name:'Praha', x:-107227, z:-8293, h:-.6,
    gripen:[[-107214,-8306], [-107231,-8316]], heli:[[-107240,-8289], [-107224,-8279]] },
];

export function nearestAirport(ctx) {
  if (ctx.regionId() !== 'cz') return null;
  const [a,b] = FIELDS;
  return distance(ctx.player.pos,a) < distance(ctx.player.pos,b) ? a : b;
}

function onApron(city, p) {
  const c = Math.cos(p.heading), s = Math.sin(p.heading);
  const key = Math.floor(p.x/CHUNK) + ',' + Math.floor(p.z/CHUNK);
  return city.chunkIndex.get(key)?.paved?.some(area => {
    if (area.t !== 'apron' || !area.o) return false;
    for (const w of [-p.wid/2, p.wid/2]) for (const l of [-p.len/2, p.len/2]) {
      if (!pointInPolygon(p.x + w*c + l*s, p.z - w*s + l*c, area.o)) return false;
    }
    return true;
  });
}

export function aircraftSpot(ctx, kind, field) {
  if (!Object.hasOwn(TYPES,kind) || !field || field !== nearestAirport(ctx) ||
      distance(ctx.player.pos, field) > 45) return null;
  for (const [x,z] of field[kind]) {
    const p = spawnPose(ctx.world, kind, x, z, field.h);
    if (Math.abs(ctx.player.y - p.y) <= 3 && onApron(ctx.city,p) &&
        !ctx.placement.block(p)) return p;
  }
  return null;
}

// One immutable registration per profile and model. A failed read is different
// from an empty slot. Never overwrite an unknown format or infer membership.
function registration(profile, kind) {
  if (!profile || !Object.hasOwn(TYPES,kind)) return null;
  const key = 'atc-hangar:' + profile + ':' + kind;
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return { key, owned:false };
    const data = JSON.parse(raw);
    if (data?.v === 1 && data.kind === kind && FIELDS.some(f => f.code === data.base))
      return { key, owned:true, base:data.base };
  } catch {}
  return null;
}

export function createHangar(ctx, profile, live) {
  const list = kind => kind === 'heli' ? live.helis : live.fighters;
  const airframe = kind => list(kind).find(v => v.hangarOwner === profile && v.spawnKind === kind);
  function status(kind) {
    const entry = registration(profile,kind);
    return entry && { ...entry, vehicle:airframe(kind) };
  }
  function problem(kind, field) {
    if (!field || field !== nearestAirport(ctx) || distance(ctx.player.pos,field) > 45)
      return 'Dojdi k výdejnímu místu na letišti.';
    const entry = status(kind);
    if (!entry || (!entry.owned && entry.vehicle)) return 'Registr stroje se nepodařilo načíst.';
    const v = entry.vehicle;
    if (!v) return '';
    if (occupied(ctx,v) || !stationary(v) || v.proxy || v.mesh.parent !== live.scene)
      return 'Stroj musí být volný, na zemi a se zastaveným motorem.';
    if (v.damage >= 1 || v.rocketWreck) return 'Stroj čeká na opravu.';
    return distance(v,field) < 35 ? 'Tvůj stroj už čeká na ploše.' : '';
  }
  function pickup(kind, field, p) {
    const entry = status(kind);
    if (!entry) return null;
    let v = entry.vehicle;
    if (v) {
      v.x = p.x;
      v.z = p.z;
      v.y = p.y + v.gearHeight;
      v.heading = p.heading;
      v.pitch = v.roll = v.yawRate = 0;
      v._supported = false;
      v.mesh.position.set(v.x, v.y, v.z);
      v.mesh.rotation.y = v.heading;
      return v;
    }
    v = addAircraft(live, kind, p.x, p.z, p.heading);
    v.gearHeight = v.y - p.y;
    v.hangarOwner = profile;
    v.owned = true;
    if (!entry.owned) {
      try {
        localStorage.setItem(entry.key, JSON.stringify({ v:1, kind, base:field.code }));
        if (registration(profile,kind)?.owned) return v;
      } catch {}
      removeSpawn(live,v);
      return null;
    }
    return v;
  }
  function storeParked() {
    for (const kind of Object.keys(TYPES)) {
      const v = airframe(kind);
      if (v && !occupied(ctx,v) && stationary(v)) removeSpawn(live,v);
    }
    return !airframe('heli') && !airframe('gripen');
  }
  return { status, problem, pickup, storeParked };
}
