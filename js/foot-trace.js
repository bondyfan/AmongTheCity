import { bodyRay } from './body-ray.js';
import { actors, actorSource } from './npc-impact.js';
// World-space rays. Looking, firing and testing a punch are pure queries.
// Only applySurface can change a piece, and only after all candidates compete.
import { groundRay, surfaceType } from './shot-ground.js';
export const pointAt = (o, d, t) => ({ x: o.x + d.x*t, y: o.y + d.y*t, z: o.z + d.z*t });

export function segment(a, b) {
  const x = b.x-a.x, y = b.y-a.y, z = b.z-a.z;
  const length = Math.hypot(x, y, z);
  return { length, dir: { x: x/length, y: y/length, z: z/length } };
}

// Include the top and bottom caps (stairs, aiming down from a balcony).
function cylinder(o, d, x, z, r, low = -Infinity, high = Infinity) {
  const u = o.x-x, v = o.z-z, a = d.x*d.x+d.z*d.z;
  const b = u*d.x+v*d.z, c = u*u+v*v-r*r;
  const det = b*b-a*c;
  if (det < 0 || (a < 1e-10 && c > 0)) return Infinity;
  let enter = 0, exit = Infinity;
  if (a >= 1e-10) {
    enter = Math.max(0, (-b-Math.sqrt(det))/a);
    exit = (-b+Math.sqrt(det))/a;
  }
  if (Math.abs(d.y) < 1e-9) {
    if (o.y < low || o.y > high) return Infinity;
  } else {
    const t0 = (low-o.y)/d.y, t1 = (high-o.y)/d.y;
    enter = Math.max(enter, Math.min(t0, t1));
    exit = Math.min(exit, Math.max(t0, t1));
  }
  return enter <= exit ? enter : Infinity;
}

function vehicle(o, d, car, limit) {
  const x = o.x-car.x, z = o.z-car.z;
  const l = (car.len ?? 4.5)/2, w = (car.wid ?? 1.85)/2;
  if (Math.abs(x) > limit+l+w || Math.abs(z) > limit+l+w) return Infinity;
  const h = car.heading || 0, s = Math.sin(h), c = Math.cos(h);
  const y = car.mesh?.position?.y ?? car.y ?? 0;
  const height = car.tallY ?? car.height ?? (l > 5 ? 3.2 : l > 2.9 ? 2.5 : 1.52);
  let a = 0, b = limit;
  function slab(p, v, lo, hi) {
    if (Math.abs(v) < 1e-9) return p >= lo && p <= hi;
    const t0 = (lo-p)/v, t1 = (hi-p)/v;
    a = Math.max(a, Math.min(t0,t1));
    b = Math.min(b, Math.max(t0,t1));
    return a <= b;
  }
  return slab(x*c-z*s, d.x*c-d.z*s, -w,w) && slab(z*c+x*s, d.z*c+d.x*s, -l,l)
    && slab(o.y-y, d.y, .12, height) ? a : Infinity;
}

const trunks = [], poles = [];

// Point queries are reserved for terrain and non-activated city footprints.
// The padded legacy interior collider would swallow a door before its leaf.
function masonry(world, o, d, limit) {
  const fallback = !world.interiors?.traceImpact;
  function solid(t) {
    const x = o.x+d.x*t, y = o.y+d.y*t, z = o.z+d.z*t;
    if (world.antiStrike?.solid(x,y,z)) return 'wall';
    const building = world.buildingHitAt?.(x,y,z,!fallback);
    if (building) {
      const store=world.stores?.recs?.get(building._id);
      // The walking hull spans closed and broken glazing alike. The
      // store's live boxes replace it up to the underside of the roof.
      if(!store || y>=store.base+Math.min(store.site.hF,store.site.hB)-.8) return building;
    }
    if (fallback && (world.interiors?.occupied?.(x,y,z,.025) ?? world.solidAt?.(x,y,z))) return 'wall';
    // Where rendered triangles exist, avoid the foot controller's snap-up
    // tolerance (it would intercept shots passing beneath bridges).
    if (world.built && world.mats) return;
    const ground = world.heightAt?.(x,z,y);
    if (y <= ground) return 'ground';
  }
  let prev = 0;
  for (let t = 0; ; t = Math.min(limit, t + (fallback ? .09 : t < 3 ? .12 : .38))) {
    const kind = solid(t);
    if (kind) {
      let hi = t;
      for (let i=0; i<7; i++) {
        const mid = (prev+hi)/2;
        if (solid(mid)) hi = mid;
        else prev = mid;
      }
      return typeof kind === 'string' ? { distance:hi, kind } : {distance:hi, kind:'wall', object:kind};
    }
    if (t >= limit) return null;
    prev = t;
  }
}

export function trace(world, o, d, range, cars = [], targets = [], eye = o, hunting = false, driver = null, sight) {
  if (!(range > 0) || !Number.isFinite(range + d.x + d.y + d.z)) return null;
  let best = null, max = range;
  const offer = (t, kind, object, source) => {
    if (!(t >= 0 && t <= max) || (best && t === max)) return;
    max = t;
    best = { distance: t, kind, object, source };
  };
  const rock=world.forest?.trace(o,d,max);
  if (rock) offer(rock.distance,'rock',rock.object);
  const piece = world.interiors?.traceImpact?.(o, d, max);
  if (piece) offer(piece.distance, piece.kind, piece, 'interiors');
  for (const car of cars) {
    if (car.mesh?.visible === false || car.ghost) continue;
    const test = car.mesh?.userData?.traceCar;
    if (test) {
      const inside=car===driver?.inCar;
      let part = test(car,o,d,max,eye,inside);
      if (inside) part=driver.driverAction?.fascia(o,d,part?.distance ?? max) ?? part;
      if (part && (!best || part.distance < max)) {
        max = part.distance;
        best = part.kind === 'head' || part.kind === 'body' ? part : {...part,kind:'car',object:car};
      }
    } else offer(vehicle(o, d, car, max), 'car', car);
  }
  const locals = actorSource(world);
  const person = (p,src) => {
    if (driver && (p===driver || (p.mesh && p.mesh===driver.mesh) || (p.cit && p.cit===driver._cit))) return;
    if (src?.tracePeer) {
      // The offset shoulder must never acquire a peer beside the reticle.
      // Reuse the exact same animated surface for both rays of this shot.
      if (sight!==undefined && p.peer!==sight?.object?.peer) return;
      const hit=src.tracePeer(p,o,d,max,sight?.object);
      if (hit) offer(hit.distance,hit.kind,p,src);
      return;
    }
    bodyRay(o,d,p,max,(t,zone)=>offer(t,zone,p,src),cylinder);
  };
  for (const p of world.interiors?.occupants ?? []) person(p,locals);
  for (const p of actors(world.scene) ?? []) person(p,locals);

  for (const p of world.poles?.near(o.x,o.z,max+.2,poles) ?? []) {
    const t = cylinder(o,d,p.x,p.z,.115);
    if (t <= max && world.poles.atLevel(p,o.y+t*d.y)) offer(t,'pole',p);
  }
  // Ask the spatial hash at the height of each short section, including slopes.
  if (world.trunksNear) {
    const stride = Math.min(12, 1/(Math.abs(d.y)+.001));
    for (let start=0; start<max; start+=stride) {
      const r = Math.min(stride,max-start)/2, q = pointAt(o,d,start+r);
      const n = world.trunksNear(q.x,q.z,r+.2,q.y,trunks,false);
      for (let i=0; i<n*3; i+=3) offer(cylinder(o,d,trunks[i],trunks[i+1],trunks[i+2]),'tree');
    }
  }

  for (const src of targets) {
    if (src.riders) for (const r of src.riders) person(r,src);
    // All combat sources call want for candidates. Decline the 2-D ranking
    // so the ray entry, including vertical separation, decides the winner.
    src.nearest?.(o.x,o.z,max+2,p => {
      person(p,src);
      return false;
    });
  }
  // Only ranged weapons enable hunting. A walking bird cannot
  // block a punch, a conversation ray or a foot placement.
  if (hunting) for (const kind of ['bird','wildlife','dog']) {
    const source=kind==='bird' ? world.birds : kind==='dog' ? world.dogs : world.wildlife;
    const animal=source?.trace(o,d,max);
    if(animal && animal.distance<max) {
      if (animal.cover) { offer(animal.distance,'wall'); continue; }
      offer(animal.distance,kind,animal.object,source);
      best.part=animal.part;
    }
  }
  const ground = groundRay(world,o,d,max);
  if (ground && (!best || ground.distance < max)) { best = ground; max = ground.distance; }
  const wall = masonry(world,o,d,max);
  if (wall && (!best || wall.distance < max || best.source !== 'interiors')) best = wall;
  if (!best) return null;
  best.point = best.source === 'interiors' ? piece.point : pointAt(o,d,best.distance);
  best.direction = d;
  if (best.source === 'interiors') best.normal = piece.normal;
  best.material = best.source==='interiors' && piece.section===-1 ? 'metal' : surfaceType(best);
  return best;
}

// Resolve the crosshair first, then trace from the torso to that point.
// Starting behind the gun prevents a protruding muzzle bypassing close cover.
export function shotPath(world, eye, view, shoulder, range, cars, targets, driver = null) {
  // The chase camera can be many metres behind the driver. Ignore the
  // interval behind the gun and the shooter's car ONLY on the sight ray.
  let start=eye;
  if (driver) {
    if (cars.includes(driver.inCar)) cars=cars.filter(car=>car!==driver.inCar);
    const advance=(shoulder.x-eye.x)*view.x+(shoulder.y-eye.y)*view.y+(shoulder.z-eye.z)*view.z;
    start=pointAt(eye,view,Math.max(0,advance+.01));
  }
  const sight = trace(world, start, view, range+4, cars, targets, eye, true, driver);
  const goal = sight?.point ?? pointAt(start,view,range+4);
  const { dir, length } = segment(shoulder, goal);
  // The pillion has no car. A helicopter's fallback bounding volume is
  // solid even inside its cockpit, so use its permitted side arc instead.
  const obstacles = driver?.inCar && driver.inCar.rotorSpeed===undefined ? [driver.inCar,...cars] : cars;
  const hit = trace(world,shoulder,dir,Math.min(range,length+.025),obstacles,targets,eye,true,driver,sight);
  if (hit?.source?.tracePeer) hit.sight={eye:start,goal};
  return { hit, dir, end: hit?.point ?? pointAt(shoulder,dir,Math.min(range,length)) };
}

export function applySurface(world, hit, kind, damage) {
  if (hit?.source === 'interiors') {
    return world.interiors?.applyImpact?.(hit.object, { kind, damage, direction: hit.direction });
  }
  if (kind === 'bullet' && hit?.kind === 'car' && !hit.object.tram && !hit.object.ghost) {
    if (hit.apply) {
      const result=hit.apply(hit);
      world.carRepairs?.hit(hit.object);
      return result;
    }
    hit.object.damage = Math.min(1.2,(hit.object.damage ?? 0)+.016);
  }
}
