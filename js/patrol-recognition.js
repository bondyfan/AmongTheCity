import { LEVEL_GAP, sameLevel } from './levelsep.js';
import { crewPresent, onFoot } from './police-presence.js';
import { groundRay } from './shot-ground.js';

// Check short passes on every simulation step. A corner, a brief stop or
// crossing the edge of the viewing range does not start another encounter.
export const PASS_RANGE = 24;
const SEPARATED = 48;
const FACE_CHANCE = .20;
const distance2 = (a,b) => (a.x-b.x)**2 + (a.z-b.z)**2;

// Traffic.steal preserves the trip (including generation) as cid. A local
// vehicle without a persistent ID keeps its own identity through an exit.
function identity(car) {
  return car.cid || (Number.isInteger(car.parkIdx) ? 'p:'+car.parkIdx : car);
}

export function roadView(pol, observer, d) {
  const P = pol.P;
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
    if (d > PASS_RANGE || !city || !Number.isFinite(y)) return true;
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
  active = false;
  unknown = false;

  reset(tr) {
    for (const [car,pass] of this.passes) if (pass.pending) tr?.setSiren?.(car,false);
    this.passes.clear();
    this.known.clear();
    this.active = this.unknown = false;
    this.pendingSight = this.pendingSiren = null;
    this.target = null;
  }

  begin(pol) {
    const { P, traffic } = pol;
    this.pendingSight = this.pendingSiren = null;
    const id = pol.wanted?.searchId?.();
    if (this.active && (!pol.tier || this.id !== id)) this.reset(traffic);
    if (!pol.tier) return false;
    const key = P.car ? identity(P.car) : null;
    this.newSearch = !this.active;
    const changed = this.newSearch || key !== this.target;
    this.active = true;
    this.id = id;
    this.target = key;
    if (key && !this.known.size) this.known.add(key);
    this.unknown = !!key && !this.known.has(key);
    for (const [car, pass] of this.passes) {
      if (pass.pending && (changed || !crewPresent(car,car.ai) || !traffic.patrols?.has(car) ||
          car.damage >= 1 || pol._t >= pol._coldAt)) {
        traffic.setSiren?.(car,false);
        pass.pending = false;
      } else if (pass.pending && pol._available(car)) {
        pol._takeWitness(car,null,false);
        pass.pending = false;
      } else if (pass.pending) this.pendingSiren = car;
      if (!pass.pending && distance2(car,P) > SEPARATED**2 &&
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

  // The key stays with the physical patrol through Traffic.steal, a slot
  // change, a dismount and a return to the car. Partners share one draw.
  recognize(pol, key, observer) {
    const d2 = distance2(observer,pol.P);
    if (!(d2 <= PASS_RANGE**2)) return false;
    let pass = this.passes.get(key);
    if (this.unknown && pass?.miss) return false;
    if (!roadView(pol,observer,Math.sqrt(d2))) return false;
    if (!pass) this.passes.set(key, pass = {});
    if (this.unknown) {
      if (pol.rnd() >= FACE_CHANCE) {
        pass.miss = true;
        return false;
      }
      this.known.add(this.target);
      this.unknown = false;
    }
    return true;
  }

  scan(pol) {
    if (!this.target) return;
    for (const u of pol._pool) {
      if (u.free || u.dead || u.cordon || !crewPresent(u.car,u)) continue;
      if (u.release) {
        if (u.kind === 'patrol' && u.mode !== 'parked') this.passing(pol,u.car,u);
      } else if (this.unknown && u.mode !== 'parked') {
        this.recognize(pol,u.car,u.car);
      }
    }
    if (this.unknown) for (const r of pol.officers.out) {
      if (!onFoot(r) || !r.unit || r.unit.release || r.unit.cordon) continue;
      if (this.recognize(pol,r.unit.car ?? r.unit,r)) break;
    }
    if (pol.traffic.patrols) for (const car of pol.traffic.patrols) {
      if (car.pursuit || car === pol.P.car || !(distance2(car,pol.P) <= PASS_RANGE**2) ||
          !car.ai?.edge?.pts || car.damage >= 1 || !crewPresent(car,car.ai)) continue;
      this.passing(pol,car,null);
    }
  }

  passing(pol,car,unit) {
    if (this.passes.get(car)?.yielded || !this.recognize(pol,car,car)) return;
    const pass = this.passes.get(car);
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
