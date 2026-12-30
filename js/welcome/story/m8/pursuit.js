import { distance, shipment } from './road.js';

const clamp = (x,lo,hi) => Math.min(hi,Math.max(lo,x));
const turn = (a,b) => Math.atan2(Math.sin(b-a),Math.cos(b-a));

export function driver(path) {
  let s=0, speed=0;
  return {
    get left() { return path.length-s; },
    get travelled() { return s; },
    step(dt,limit) {
      // Brake before the tight turn on Chlumecká and the small roundabout.
      let want = Math.min(limit, Math.sqrt(5*(path.length-s))+.15);
      for (const ahead of [0,12,35,65]) {
        const angle = Math.abs(turn(path.heading(s+ahead),path.heading(s+ahead+10)));
        const corner = 26/Math.sqrt(1+angle*32);
        want = Math.min(want,Math.sqrt(corner*corner+5*ahead));
      }
      speed += clamp(want-speed,-4*dt,2.1*dt);
      s = Math.min(path.length,s+dt*speed);
      if (s>=path.length) speed=0;
      const {x,z} = path.at(s), h = path.heading(s);
      return {x,z,h,speed,steer:clamp(turn(h,path.heading(s+3))*1.45,-.48,.48)};
    },
  };
}

export function pursuit(bay) {
  const path = shipment(bay), wheel = driver(path);
  let risk=0, missing=0, cool=0, trailed=0, started=false;
  return {
    step(dt,car,pos,limit) {
      const match = path.locate(pos);
      const gap = wheel.travelled-match.s;
      const range = distance(pos,car);
      const street = wheel.left < 1650;
      const cruise = wheel.travelled < 70 ? 6 : street ? 13 : 24.5;
      const halt = wheel.left < .1;
      const pose = wheel.step(dt, Math.min(limit,cruise * clamp((350-range)/180,.51,1)));
      const moving = wheel.travelled>22;
      if (moving && range<170 && gap>7 && match.d<14) {
        trailed += dt*pose.speed;
        started=true;
      }
      // Distance alone is ambiguous on the hairpin. Also check the order
      // along the asphalt, so cutting through the bend is not a shortcut.
      const close = moving && !halt && (range<11 || (gap < -5 && match.d<14));
      const far = range>225 || (moving && match.d>78);
      risk = clamp(risk + (close ? dt : -dt*2),0,7);
      missing = clamp(missing + (far ? dt : -dt*3),0,16);
      cool -= dt;
      const warn = cool<=0 && (risk>1 ? 'close' : missing>1 ? 'far' : null);
      if (warn) cool=12;
      const failure = risk>6 ? 'Řidič si tě všiml. Nech mu příště víc místa.' :
        missing>15 || range>480 ? 'Kamion se ti ztratil v provozu.' :
        halt && (!started || trailed<path.length*.53) ? 'Ztratil jsi kamion cestou do Prahy.' : null;
      const arrived = halt && range<45;
      const label = halt ? 'Zastav u vjezdu do garáží' : close ? 'Zpomal, všimne si tě' :
        far ? 'Přibliž se ke kamionu' : wheel.left<65 ? 'Odbočuje ke garážím' : 'Sleduj kamion · drž odstup 20–100 m';
      return {pose, failure, arrived, warn, far, hint:label+' · '+Math.round(range)+' m'};
    },
  };
}
