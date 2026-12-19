// Each lane uses metres from the detector, positive towards departures.
// The X-ray and the passenger have to clear the SAME lane before collection.
import { LANES, toWorld, toLocal, FRAME } from './airport-plan.js';
import { PRG, SEZ, LGG } from './airport-halls.js';

export function securityPlan(home) {
  const ped = home === 'LKPD',
    hall = home === 'LKPR' ? PRG : home === 'EBLG' ? LGG : SEZ;
  const dir = ped ? 1 : -1;
  const lanes = ped ? LANES : [{ u: 8.55, belt: 10.83, arch: hall.row - 0.6 }];
  const point = (u, v) => {
    if (ped) return toWorld(u, v);
    const [x, z] = hall.point(u, v);
    return { x, z };
  };
  const local = ({ x, z }) => {
    if (ped) return toLocal(x, z);
    const [u, v] = hall.local(x, z);
    return { u, v };
  };
  return { home, lanes, local, point, dir, yaw: ped ? -FRAME.theta : hall.heading, floor: ped ? null : hall.floor };
}

export const SCAN_TIME = 4;
export function screening(plan) {
  const { local, point, lanes, dir } = plan;
  let active, elapsed, passed, last;
  function reset() {
    active = null;
    elapsed = 0;
    passed = false;
    last = null;
  }
  reset();
  const depth = (p, l) => (p.v - l.arch) * dir;
  const nearest = (p) => lanes.find((l) => Math.abs(p.u - l.u) < 3.2);
  function action(at) {
    const p = local(at),
      l = active ?? nearest(p);
    if (!l || p.u < l.u - 1.1 || p.u > l.belt + 1.1) return '';
    const d = depth(p, l);
    if (!active && d < -0.55 && d > -4.4) return 'Položit zavazadlo na pás';
    if (passed && elapsed >= SCAN_TIME && d > 0.55 && d < 4.4) return 'Vyzvednout zavazadlo';
    return '';
  }
  function target(at) {
    const l = active ?? nearest(local(at)) ?? lanes[0];
    return point(l.u + (passed ? 1.25 : 0), l.arch + dir * (passed ? 2.5 : active ? 1.25 : -3.1));
  }
  return {
    reset,
    action,
    target,
    get lane() {
      return active;
    },
    get progress() {
      return elapsed / SCAN_TIME;
    },
    get passed() {
      return passed;
    },
    use(at) {
      if (!action(at)) return null;
      if (!active) {
        active = nearest(local(at));
        last = local(at);
        return 'scan';
      }
      reset();
      return 'security';
    },
    step(dt, at) {
      if (!active) return;
      elapsed = Math.min(SCAN_TIME, elapsed + dt);
      const p = local(at),
        d = depth(p, active);
      if (depth(last, active) < 0 && d >= 0 && Math.abs(p.u - active.u) < 0.52) passed = true;
      last = p;
    },
    // The officer holds the line until the bag is on the belt. Leave the way back open.
    collide(pos, r) {
      const p = local(pos),
        l = nearest(p);
      if (!l || passed || p.u > l.belt + 1.15 || p.u < l.u - 2.35) return false;
      const d = depth(p, l);
      if (d < -r - 0.15 || d > 0.5 || (l === active && Math.abs(p.u - l.u) <= 0.52)) return false;
      Object.assign(pos, point(p.u, l.arch - dir * (r + 0.15)));
      return true;
    },
    guide() {
      if (!active) return ['Bezpečnostní kontrola', 'Polož zavazadlo na pás', 'Dojdi ke skeneru vpravo od přepážek'];
      if (!passed) return ['Bezpečnostní kontrola', 'Projdi rámem vedle pásu', 'Zavazadlo si vyzvedni na druhé straně'];
      return [
        'Bezpečnostní kontrola',
        elapsed < SCAN_TIME ? 'Probíhá rentgenová kontrola' : 'Vyzvedni zavazadlo',
        'Na konci pásu za rámem',
      ];
    },
  };
}
