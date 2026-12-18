import { screening, securityPlan } from './flight-screening.js';
import { scanner } from './flight-scanner.js';
import { advance } from './flight-trip.js';

export function securityLane(home, scene, terminal, passage, say) {
  const plan = securityPlan(home),
    scan = screening(plan);
  let display;
  const gate = plan.lanes[0];
  const gatePoint = plan.point(gate.u, gate.arch + plan.dir * 3.8);
  const atGate = (p) => Math.hypot(p.x - gatePoint.x, p.z - gatePoint.z) < 1.9;
  return {
    reset: scan.reset,
    update(dt, at, night, trip) {
      const d = Math.hypot(at.x - gatePoint.x, at.z - gatePoint.z);
      if (d < 175) {
        const floor = plan.floor ?? terminal?.floor(gatePoint.x, gatePoint.z, Infinity);
        if (floor != null) {
          display ??= scanner(scene, plan, scan);
          display.update(floor, night);
        }
      } else if (display && d > 220) {
        display.dispose();
        display = null;
      }
      if (trip.state === 'ticket') scan.step(dt, at);
    },
    use(at, trip) {
      if (trip.state === 'ticket') {
        const e = scan.use(at);
        if (e === 'scan') {
          say(
            'Bezpečnostní kontrola',
            'Zavazadlo projede rentgenem. Projděte sousedním rámem a na konci pásu si ho vezměte.',
            5,
            true
          );
          return trip;
        }
        if (e === 'security') {
          say('Bezpečnostní kontrola', 'V pořádku. Pokračujte k bráně ' + trip.gate + '.', 4, true);
          return advance(trip, e).trip;
        }
      }
      if (passage && trip.state === 'airside' && atGate(at)) {
        if (passage.through(true)) return advance(trip, 'gate').trip;
        say('Gate ' + trip.gate, 'Čekáme na otevření východu. Zkus to za okamžik.', 3);
        return trip;
      }
      return null;
    },
    guide(trip) {
      if (trip.state === 'ticket') return scan.guide();
      if (passage && trip.state === 'airside')
        return ['Gate ' + trip.gate, 'Naskenuj palubní vstupenku', 'Za rámem u skleněné přepážky'];
    },
    action(at, trip) {
      if (trip.state === 'ticket') return scan.action(at);
      if (passage && trip.state === 'airside' && atGate(at)) return 'Naskenovat palubní vstupenku';
      return '';
    },
    target(at, trip) {
      if (trip.state === 'ticket') {
        // The middle counter is fenced on both sides. Lead the player
        // back out of the queue before turning towards the detector.
        if (passage && !scan.lane) {
          const { u, v } = plan.local(at);
          const edge = gate.arch + 9.1;
          if (u > -6 && u < 6.6) return plan.point(v < edge - 0.6 ? u : gate.u, edge);
        }
        return scan.target(at);
      }
      if (passage && trip.state === 'airside') return gatePoint;
    },
    collide(pos, r, trip) {
      return trip.state === 'ticket' && scan.collide(pos, r);
    },
    dispose() {
      display?.dispose();
    },
  };
}
