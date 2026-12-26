import { CHUNK } from '../config.js';
import { pointInPolygon, polygonArea } from '../geo.js';
import { brookField, nearest, section, inMappedWater, sat, jitter } from '../water/brook.js';

// Survey a fixed lattice once per streamed cell. A step at a polygon boundary
// becomes a gradual change of perspective over the last few trees.
const STEP = 12;
const meadow = new Set(['meadow','grassland','heath','scrub','village_green','farmland','orchard']);
const sites = new WeakMap();
const fields = new WeakMap();
// Older tiles fold meadows and traffic islands into the same grass tag.
// Match the parcel test in grassmask without constructing a render mask.
function grassy(g) {
  if (g.t !== 'grass') return meadow.has(g.t);
  if (fields.has(g)) return fields.get(g);
  let l=Infinity,r=-Infinity,a=Infinity,b=-Infinity;
  for (const [x,z] of g.o) {
    l=Math.min(l,x); r=Math.max(r,x); a=Math.min(a,z); b=Math.max(b,z);
  }
  let area = Math.abs(polygonArea(g.o));
  for (const hole of g.i ?? []) area -= Math.abs(polygonArea(hole));
  const wide = area>5500 && area>19*Math.hypot(r-l,b-a);
  fields.set(g,wide);
  return wide;
}

function patch(cell, i, j) {
  const green = cell?.green;
  if (!green?.length) return;
  let cache = sites.get(cell);
  if (!cache || green !== cache.green || green.length !== cache.count) {
    cache = { green, count: green.length, points: new Map() };
    sites.set(cell, cache);
  }
  const key = i + ',' + j;
  if (cache.points.has(key)) return cache.points.get(key);
  const x = (i + .2 + .6 * jitter(i,j,1)) * STEP;
  const z = (j + .2 + .6 * jitter(i,j,2)) * STEP;
  let kind;
  for (const g of green) {
    const forest = g.t === 'forest' || g.t === 'wood';
    if (!forest && !grassy(g)) continue;
    const b = g._sbb;
    if (b && (b[0]>x || b[2]<x || b[1]>z || b[3]<z)) continue;
    if (!pointInPolygon(x,z,g.o) || g.i?.some(h => pointInPolygon(x,z,h))) continue;
    kind = forest ? 'wood' : 'field';
    if (forest) break;
  }
  const pt = kind && { x, z, kind };
  cache.points.set(key,pt);
  return pt;
}

export function habitat(index,x,z) {
  const field = [], wood = [];
  let grass = 0, trees = 0, total = 0, houses = 0;
  const u = Math.floor(x/STEP), v = Math.floor(z/STEP);
  for (let i=u-2; i<=u+2; i++) for (let j=v-2; j<=v+2; j++) {
    const d = Math.hypot((i+.5)*STEP-x,(j+.5)*STEP-z);
    if (d>=27) continue;
    const w = (1-d/27)**2;
    total += w;
    const p = patch(index.get(Math.floor(i*STEP/CHUNK)+','+Math.floor(j*STEP/CHUNK)),i,j);
    if (p?.kind === 'wood') { trees += w; wood.push(p); }
    else if (p) { grass += w; field.push(p); }
  }
  const cx = Math.floor(x/CHUNK), cz = Math.floor(z/CHUNK);
  for (let i=cx-1; i<=cx+1; i++) for (let j=cz-1; j<=cz+1; j++) {
    const n = index.get(i+','+j)?.buildings?.length;
    if (n) houses += n * sat(1-Math.hypot(i+.5-x/CHUNK,j+.5-z/CHUNK)/1.5);
  }
  trees /= total;
  grass /= total;
  const city = sat((houses-1)/14) * (1-sat(1.45*trees+grass));
  return { city, grass, trees, field, wood };
}

// The renderer's metre-scale course includes bends, excludes culverts
// and is indexed up to 10 m beyond each leg. Stay within that margin.
export function stream(world,x,y,z) {
  const cell = world.city.chunkIndex.get(Math.floor(x/CHUNK)+','+Math.floor(z/CHUNK));
  if (!cell?.brooks?.length) return;
  const q = nearest(brookField(cell,x,z),x,z,9);
  if (!q || inMappedWater(cell.water,q.cx,q.cz)) return;
  const { water, grade } = section(q,q.cx,q.cz,world.terrain,0);
  const d = Math.hypot(q.d, Math.max(0, y-water-1));
  if (d >= 9) return;
  const close = sat(1-Math.max(0,d-q.w)/(9-q.w));
  return { x:q.cx, z:q.cz, gain:close**1.45*(.88+.34*grade),
    hz:1600+13400*close**1.5, rate:.91+.14*grade-.04*q.pool };
}

export function ecology(climate,hour,t,x=0,z=0) {
  const { rain, flakes, bare, snow, autumn, spring, wind:strength=1 } = climate;
  const light = sat(Math.min(hour-4.3,21.5-hour)/1.7);
  const mild = bare ? 0 : (1-snow)*(1-.83*autumn)*(1-.58*spring);
  const calm = (1-rain)**2*(1-flakes);
  // Sample the gust moving through the canopy in treeshader.js, on
  // the same folded world clock, without depending on graphics quality.
  const gust = strength*(.55+.45*Math.sin(t*.31907+x*.071+z*.113));
  // The recordings already contain a swell. Taper the whole loop towards
  // silence in still air, independently of birds, insects and the brook.
  const wind = .006 + (.56*strength+.46*gust)*Math.sqrt(strength);
  // Long, asynchronous waves of activity, continuous across the 512 s wrap.
  const phase = t*(2*Math.PI/512);
  const activity = .96+.21*Math.sin(phase*17+x*.027)+.15*Math.sin(phase*9-z*.018);
  const midday = sat(Math.min(hour-8,18-hour)/2);
  return {
    gust, activity,
    grass:wind*(.3+.7*mild)*(1-.67*rain),
    trees:wind*(bare ? .36 : 1)*(1-.53*rain),
    insects:calm*mild*sat(Math.min(hour-7.5,22-hour)/3)*(1-.09*gust),
    birds:calm*light*(bare ? .12 : 1)*(1-.41*midday)*(1-.12*gust),
  };
}
