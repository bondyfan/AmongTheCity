import { LEVEL_GAP, sameLevel } from './levelsep.js';
import { crewPresent, crewWatching, onFoot } from './police-presence.js';
import { groundRay } from './shot-ground.js';
import { CHUNK } from './config.js';

// Check short passes on every simulation step. A corner, a brief stop or
// crossing the edge of the viewing range does not start another encounter.
export const PASS_RANGE = 24;
// Reading a bulletin about a vehicle and identifying a face through
// two windscreens are different tasks, especially on a divided street.
export const VEHICLE_RANGE = 72;
export const PURSUIT_RANGE = 170;
const SEPARATED = 48;
const FACE_CHANCE = .20;
const THEFT_RANGE = 36;
const distance2 = (a,b) => (a.x-b.x)**2 + (a.z-b.z)**2;

// Traffic.steal preserves the trip (including generation) as cid. A local
// vehicle without a persistent ID keeps its own identity through an exit.
function identity(car) {
  return car.cid || (Number.isInteger(car.parkIdx) ? 'p:'+car.parkIdx : car);
}

function trafficCrew(pol,car) {
  return car !== pol.P.car && !car.pursuit && crewPresent(car,car.ai);
}

// Patrols in ordinary traffic or on the way home use the passing range.
// A deployed officer keeps pursuit range even after leaving the aircraft.
function sightRange(unit) {
  return unit && !unit.release ? PURSUIT_RANGE : VEHICLE_RANGE;
}

// Only a pilot already watching the pedestrian can follow the boarding.
// Force the aircraft's own range, heading and obstruction checks at the seat.
function airWitness(pol) {
  const {air,P} = pol;
  if (pol.tier.stars !== 5 || !air.sees) return;
  for (const u of air.units) {
    if (!u.sees || u.dead || u.damage >= 1 || u.away) continue;
    if (!air._clear(u.x,u.z,pol._copCtx,false,u.kind === 'gunship' ? u.y : undefined)) continue;
    u.scan = 0;
    air._scan(u,{px:P.x,py:P.y,pz:P.z,pcar:P.car,pspeed:P.speed,heading:P.heading,t:pol._t},0);
    if (u.sees) return u;
  }
}

// A ray can cut across a corner between two samples. Intersect the
// entire segment with the walls, including those around courtyards.
function crosses(ring, ax, az, dx, dz) {
  for (let i=0,j=ring.length-1; i<ring.length; j=i++) {
    const x=ring[j][0], z=ring[j][1];
    const ex=ring[i][0]-x, ez=ring[i][1]-z;
    const det=dx*ez-dz*ex;
    if (!det) continue;
    const t=((x-ax)*ez-(z-az)*ex)/det;
    if (t<0 || t>1) continue;
    const s=((x-ax)*dz-(z-az)*dx)/det;
    if (s>=0 && s<=1) return true;
  }
  return false;
}

export function clearFootprints(city, ax, az, bx, bz) {
  if (city.buildingAt(ax,az) || city.buildingAt(bx,bz)) return false;
  const index=city.city.chunkIndex;
  const x1=Math.floor(Math.max(ax,bx)/CHUNK), z1=Math.floor(Math.max(az,bz)/CHUNK);
  for (let x=Math.floor(Math.min(ax,bx)/CHUNK); x<=x1; x++) {
    for (let z=Math.floor(Math.min(az,bz)/CHUNK); z<=z1; z++) {
      const cell=index.get(x+','+z);
      if (!cell) continue;
      for (const b of cell.buildings) {
        if (crosses(b.o,ax,az,bx-ax,bz-az)) return false;
        if (b.i) for (const h of b.i) if (crosses(h,ax,az,bx-ax,bz-az)) return false;
      }
    }
  }
  return true;
}

export function roadView(pol, observer, d, P = pol.P) {
  const y = observer.y;
  if (!sameLevel(y, P.y, d)) return false;
  const city = pol.city ?? pol.traffic?.world;
  try {
    // At a distance the slope allowance can include a second deck.
    if (!sameLevel(y, P.y)) {
      const lower = y < P.y ? observer : P;
      if (city?.supportY?.(lower.x,lower.z,lower.y+20) > lower.y+LEVEL_GAP) return false;
    }
    if (!pol._los(observer.x,observer.z,P.x,P.z,d)) return false;
    if (!city || !Number.isFinite(y)) return true;
    // Interior walls, roadside barriers and decks can be thinner than
    // footprint samples. Test the actual segment between the two cabins.
    const dx = P.x-observer.x, dz = P.z-observer.z, dy = P.y-y;
    const length = Math.hypot(d,dy);
    if (length > 0 && (city.interiors?.traceImpact || city.built)) {
      const start = {x:observer.x,y:y+1.25,z:observer.z};
      const dir = {x:dx/length,y:dy/length,z:dz/length};
      if (city.interiors?.traceImpact?.(start,dir,length) || groundRay(city,start,dir,length)) return false;
    }
    if (city.solidAt) {
      const n = Math.ceil(d/.25);
      for (let i=1; i<=n; i++) {
        const f = i/n;
        if (city.solidAt(observer.x+dx*f,y+1.25+dy*f,observer.z+dz*f,true)) return false;
      }
    }
    return true;
  } catch { return false; }
}

export class PatrolRecognition {
  known = new Set();
  passes = new Map();
  walking = new Map();
  foot = {valid:false};
  active = false;
  unknown = false;

  remember(car) {
    this.known.add(identity(car));
  }

  // Dispatch checks run before Police.update, even at zero stars. Read
  // the current car directly instead of the previous frame's pursuit fix.
  // The partners share a draw, including when getting out of their car.
  spotsTheft(pol, car, passes, chance) {
    const spots = (key,observer) => {
      if (key === car) return false;
      const d2 = distance2(observer,car);
      if (passes.has(key)) {
        // Release only after the whole team is clear. A WeakSet avoids
        // retaining retired patrol meshes in a stolen vehicle left parked.
        if (!(distance2(key,car) <= VEHICLE_RANGE ** 2) &&
            !pol.officers.out.some(r => (r.unit?.car ?? r.unit) === key &&
              distance2(r,car) <= VEHICLE_RANGE ** 2)) passes.delete(key);
        return false;
      }
      if (!(d2 <= THEFT_RANGE ** 2) || !roadView(pol,observer,Math.sqrt(d2),car)) return false;
      passes.add(key);
      return pol.rnd() < chance;
    };
    for (const u of pol._pool) {
      if (crewWatching(pol,u) && spots(u.car,u.car)) return true;
    }
    for (const r of pol.officers.out) {
      if (onFoot(r) && r.unit && spots(r.unit.car ?? r.unit,r)) return true;
    }
    if (pol.traffic.patrols) for (const c of pol.traffic.patrols) {
      if (trafficCrew(pol,c) && spots(c,c)) return true;
    }
    return false;
  }

  reset(tr) {
    for (const [car,pass] of this.passes) if (pass.pending) tr?.setSiren?.(car,false);
    this.passes.clear();
    this.known.clear();
    this.walking.clear();
    this.foot.valid = false;
    this.active = this.unknown = false;
    this.pendingSight = this.pendingSiren = null;
    this.target = this.lastVehicle = this.vehicleChange = null;
  }

  begin(pol) {
    const { P, traffic } = pol;
    this.pendingSight = this.pendingSiren = null;
    const id = pol.wanted?.searchId?.();
    if (this.active && (!pol.tier || this.id !== id)) this.reset(traffic);
    if (!pol.tier) return false;
    const key = P.car ? identity(P.car) : null;
    // A locally held car can receive a persistent trip ID later. Learning
    // an ID for the same body is not a switch to an unknown vehicle.
    if (key && key!==P.car && this.known.delete(P.car)) this.known.add(key);
    this.newSearch = !this.active;
    const changed = this.newSearch || key !== this.target;
    this.active = true;
    this.id = id;
    this.target = key;
    if (key && this.newSearch) this.known.add(key);
    this.unknown = !!key && !this.known.has(key);
    if (this.unknown || this.vehicleChange !== P.car) this.vehicleChange = null;
    // The last step through the door joins a pedestrian to a particular
    // vehicle. Neither a stale search fix nor a direct car ID edit does.
    const foot = this.foot;
    if (key && foot.valid && (this.unknown || key !== this.lastVehicle) && sameLevel(P.y,foot.y) &&
        distance2(P,foot) <= ((P.car.len ?? 4.6)/2 + 1)**2) {
      const witness = this.findWitness(pol,true) || airWitness(pol);
      if (witness) this.identify(pol,witness);
    }
    if (key) this.lastVehicle = key;
    if (this.walking.size) this.walking.clear();
    foot.valid = P.onFoot;
    if (P.onFoot) { foot.x=P.x; foot.y=P.y; foot.z=P.z; }
    for (const [car, pass] of this.passes) {
      if (pass.pending && (changed || !crewPresent(car,car.ai) || !traffic.patrols?.has(car) ||
          car.damage >= 1 || pol._t >= pol._coldAt)) {
        traffic.setSiren?.(car,false);
        pass.pending = false;
      } else if (pass.pending && pol._available(car)) {
        pol._takeWitness(car,null,false);
        pass.pending = false;
      } else if (pass.pending) this.pendingSiren = car;
      const separate = pass.yielded ? VEHICLE_RANGE+12 : SEPARATED;
      // Dismounted teams can outlive their vehicle and have no coordinates
      // of their own. Separation then depends on their remaining members.
      if (!pass.pending && !(distance2(car,P) <= separate**2) &&
          !pol.officers.out.some(r => (r.unit?.car ?? r.unit) === car && distance2(r,P) <= SEPARATED**2))
        this.passes.delete(car);
    }
    return changed;
  }

  // Two patrols passing together cannot keep taking the same slot back
  // from one another. A new pass starts once they have separated.
  yieldSlot(car) {
    let pass = this.passes.get(car);
    if (!pass) this.passes.set(car, pass = {});
    pass.yielded = true;
  }

  view(pol,observer,d) {
    if (!roadView(pol,observer,d)) return false;
    if (pol.P.onFoot) this.walking.set(observer,observer.gen);
    return true;
  }

  identify(pol,witness) {
    this.known.add(this.target);
    this.unknown = false;
    this.pendingSight = witness;
    // Latch the confirmed change across the slower radio poll.
    this.vehicleChange = pol.P.car;
  }

  // An actual witness takes precedence over every face draw, even when
  // the first unit in the pool missed the entry. Partners share one draw.
  recognizesDriver(pol,key,observer,boarding,unit) {
    if (boarding) {
      if (!this.walking.has(observer) || this.walking.get(observer) !== observer.gen) return false;
    } else if (this.passes.get(key)?.miss) return false;
    const d2 = distance2(observer,pol.P);
    if (!(d2 <= (boarding ? sightRange(unit) : PASS_RANGE)**2) ||
        !roadView(pol,observer,Math.sqrt(d2))) return false;
    if (boarding || pol.rnd() < FACE_CHANCE) return true;
    let pass = this.passes.get(key);
    if (!pass) this.passes.set(key, pass = {});
    pass.miss = true;
    return false;
  }

  findWitness(pol,boarding) {
    if (boarding && !this.walking.size) return;
    for (const u of pol._pool) {
      if (crewWatching(pol,u) && this.recognizesDriver(pol,u.car,u.car,boarding,u)) return u.car;
    }
    for (const r of pol.officers.out) {
      if (!onFoot(r) || !r.unit) continue;
      if (this.recognizesDriver(pol,r.unit.car ?? r.unit,r,boarding,r.unit)) return r;
    }
    if (pol.traffic.patrols) for (const car of pol.traffic.patrols) {
      if (trafficCrew(pol,car) && this.recognizesDriver(pol,car,car,boarding,null)) return car;
    }
  }

  scan(pol) {
    if (!pol.tier || !(pol.P.onFoot || this.target)) return;
    if (this.unknown) {
      const witness = this.findWitness(pol,false);
      if (!witness) return;
      this.identify(pol,witness);
    }
    // Officer and cabin sight for assigned units runs in Police._sight.
    // These observers can report without occupying a pursuit slot.
    for (const u of pol._pool) {
      if (u.release && crewWatching(pol,u)) this.passing(pol,u.car,u);
    }
    for (const r of pol.officers.out) {
      if (!onFoot(r) || !r.unit || (r.unit.car && !r.unit.release)) continue;
      const d2 = distance2(r,pol.P);
      if (d2 <= sightRange(r.unit)**2 && this.view(pol,r,Math.sqrt(d2))) this.pendingSight = r;
    }
    if (pol.traffic.patrols) for (const car of pol.traffic.patrols) {
      if (trafficCrew(pol,car)) this.passing(pol,car,null);
    }
  }

  passing(pol,car,unit) {
    const d2 = distance2(car,pol.P);
    if (!(d2 <= VEHICLE_RANGE**2) || !this.view(pol,car,Math.sqrt(d2))) return;
    if (!this.target || (unit ? unit.kind !== 'patrol' || unit.mode === 'parked' : !car.ai?.edge?.pts)) {
      this.pendingSight = car;
      return;
    }
    let pass = this.passes.get(car);
    if (!pass) this.passes.set(car, pass = {});
    // Sharing a sighting does not need a free pursuit slot. A third
    // witness must not take the same two slots back every frame.
    if (pass.yielded) {
      this.pendingSight = car;
      return;
    }
    if (!unit && !pol._available(car)) {
      // The traffic driver must finish reversing or passing before handoff.
      if (!pass.pending) pol.traffic.setSiren?.(car,true);
      pass.pending = true;
      this.pendingSight = this.pendingSiren = car;
      return;
    }
    pol._takeWitness(car,unit);
    pass.pending = false;
  }
}
