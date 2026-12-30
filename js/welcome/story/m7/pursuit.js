import { puncture } from '../../../flat-tyres.js';
import { advance, beside, drive, escapeRoute } from './route.js';

const clamp = t => Math.max(0, Math.min(1,t));
const ease = t => clamp(t) ** 2 * (3 - 2 * clamp(t));
const approach = (v,goal,step) => v + Math.max(-step, Math.min(goal - v,step));

// In the rear view the passenger judges the closing distance and the
// lateral alignment. Each SUV follows the same bends, including on a miss.
export function pursuit(ctx, bay, car, cars, deck, props, say, hint, fail) {
  const way = escapeRoute(bay);
  const ride = {distance: 0, speed: 0};
  const convoy = cars.map((car,i) => ({
    car, gap: 25 + i * 11, side: 0, brake: 0,
    start: {x:car.x,z:car.z,heading:car.heading}, lost: false,
  }));
  let clock = 0, reload = 0, shake = 0, active = 0, hits = 0;
  let strip = null, warned = false, finish = false, armed = false;
  const line = () => convoy[active];
  const ready = () => armed && line() && line().gap <= 13 && Math.abs(line().side) < .7;
  const rear = () => armed && (!finish || convoy[1].brake < 2.4);

  function drop() {
    if (!armed || finish || reload > 0) return;
    const s = ride.distance - 2.7;
    const go = ready();
    strip = { s, hit: go, age: 0 };
    reload = 2.3;
    props.drop(way.point(s),way.heading(s));
    if (!go && !warned) {
      warned = true;
      say('early');
    }
  }

  function tick(dt) {
    advance(way,ride,dt);
    const s = ride.distance;
    drive(car, ctx.world, way.point(s), way.heading(s), ride.speed, deck);
    if (s >= 395) armed = true;
    if (armed && !finish) clock += dt;
    shake = Math.max(0,shake - dt);
    reload = Math.max(0,reload - dt);
    if (strip) {
      strip.age += dt;
      props.unfold(strip.age);
      if (strip.age > 1.65) strip = null;
    }
    for (const [i,tail] of convoy.entries()) {
      const suv = tail.car;
      if (tail.lost) {
        tail.brake += dt;
        tail.speed = Math.max(0,tail.speed - 10.2 * dt);
        tail.at += tail.speed * dt;
        const skid = (i ? -1 : 1) * ease(tail.brake/1.65);
        const h = way.heading(tail.at);
        drive(suv,ctx.world,beside(way.point(tail.at),skid*5.2,0,h),h-skid*1.12,tail.speed,deck);
        continue;
      }

      const lead = i === active && armed;
      const gap = lead ? 25 - 20.7 * ease((clock - 1.1) / 5.85) : 25 + (i-active)*11;
      const dodging = strip && !strip.hit && strip.age < 1.15;
      const side = !lead ? 0 : (i ? -1 : 1) * (dodging ? 3.2 :
        3.25 * ease(clock / 1.75) * (1 - ease((clock - 2.7) / 2.3)));
      const prev = tail.gap, oldSide = tail.side;
      tail.gap = approach(prev,gap,(gap > prev ? 8 : 10) * dt);
      tail.side = approach(oldSide,side,4.6*dt);
      const at = s - tail.gap, speed = ride.speed + (prev - tail.gap) / dt;
      if (at < way.merge) {
        // They pull off the verge in turn, not through the player's car.
        const t = ease((at - way.merge + 42)/42);
        const a = tail.start, b = way.point(way.merge);
        const bend = 1 - t;
        const p = {x:a.x*bend + b.x*t, z:a.z*bend*bend + (1-bend*bend)*b.z};
        drive(suv,ctx.world,p,a.heading + t*(way.heading(way.merge)-a.heading),speed*t,deck);
        continue;
      }
      const h = way.heading(at);
      const p = beside(way.point(at),tail.side,0,h);
      drive(suv,ctx.world,p,h - Math.atan2(tail.side-oldSide,Math.max(.001,speed*dt)),speed,deck);
      if (!lead) continue;
      if (strip?.hit && at + 1.29 >= strip.s) {
        puncture(suv,0);
        puncture(suv,1);
        Object.assign(tail,{ lost:true, at, speed });
        strip.hit = false;
        props.snap();
        active++;
        clock = 0;
        finish = active === 2;
        say(finish ? 'clear' : 'next');
      } else if (clock >= 7.1) {
        if (++hits >= 3) return fail('Třetí náraz vyřadil Terezino auto. Počkej, až bude SUV přímo za kufrem.');
        clock = 0;
        shake = .55;
        props.ram();
      }
    }

    if (s > 1220 && !finish) return fail('SUV dojela až k farmě. Pás vypusť, až se srovnají za tebou.');
    if (armed && !finish) {
      const go = ready() && !reload;
      props.lock(line().car,go);
      const mode = go ? 'Teď! E / Akce · Vypusť pás' : shake ? 'Náraz!' :
        reload ? 'Další pás se nabíjí' : 'Počkej na zelený terč';
      hint(mode + ' · SUV ' + active + '/2 · Nárazy ' + hits + '/3');
    } else {
      props.lock(null);
      if (finish) hint('Obě SUV vyřazena · Tereza tě veze k Jardovi');
    }
    return s === way.length;
  }

  function camera(camera) {
    // Let the player see the farm and the turn off the track after the
    // last spin. End the tracking shot before reaching the buildings.
    const left = way.length - ride.distance;
    if (finish && left < 350 && left > 110 && !rear()) {
      const t = ease((350-left)/240);
      const p = beside(car, 9 + 6*t, 5 - 16*t);
      camera.position.set(p.x,car.y + 2.8 + 7*t,p.z);
      const b = way.point(ride.distance + 6*t);
      camera.lookAt(b.x,car.y+.9,b.z);
      return true;
    }
    if (!rear()) return false;
    const a = beside(car, .75, 4.7);
    const b = way.point(ride.distance - 10);
    camera.position.set(a.x,car.y + 3.55 + shake * .21 * Math.sin(clock*60),a.z);
    camera.lookAt(b.x,car.y + .52,b.z);
    return true;
  }
  return { tick, drop, camera };
}
