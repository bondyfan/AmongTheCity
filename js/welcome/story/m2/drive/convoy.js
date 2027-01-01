import { updateBlink } from '../../../../semitrailer.js';
import { stopped } from '../../../../ignition.js';
import { distance, STATION, toStation } from '../../../kuba/route.js';
import { speedKmh, speedLine, warningSpeed } from '../../../kuba/speed.js';
import { course } from './road.js';
import { held, parking, rejoin, traffic } from './traffic.js';
import { recovery } from './recovery.js';
import { cruise, pedal } from './pace.js';
import { overtake } from './overtake.js';

const approach=(a,b,d)=>a+Math.max(-d,Math.min(d,b-a));
const still=car=>!car.airborne && !car._parkKick && stopped(car);

export function convoy(ctx,mission,voice,lead,car,action) {
  const road=course(lead), flow=traffic(ctx,lead,car,road);
  const avoid=recovery(ctx,lead,car,road,flow);
  const pass=overtake(ctx,lead,car,road,flow);
  // Share the same indicator lenses and clock as traffic. Keep the actual
  // player's drivetrain, steering and ignition under manual control.
  const lamps={mesh:car.mesh,ai:true,blink:0};
  let s=0, v=0, projection, locate=0, waiting=0, gap=0, away=0, jam=0;
  let lost=false, warned=false, slower=0, quiet=0, offer=0, invited=false, blink=0, passed=false;
  let arrival, checkBays=0, parked=false, hold=0, called=false, first=null;
  function place(dt,d,teleport) {
    const p=(avoid.path ?? pass.path ?? road).at(s);
    const delta=lead.heading-p.h;
    const angle=Math.atan2(Math.sin(delta),Math.cos(delta));
    lead.steer=approach(lead.steer,d ? Math.atan(2.5*angle/d) : 0,2*dt);
    lead.heading=p.h;
    lead.x=p.x;
    lead.z=p.z;
    lead.speed=v;
    lead.y=ctx.world.surfaceY(p.x,p.z,teleport?undefined:lead.y).y;
    lead.mesh.position.set(p.x,lead.y,p.z);
    lead.mesh.rotation.y=p.h;
    const turn=road.turns.find(t=>t.s>s-3 && t.s<s+Math.max(v*2.5,12));
    lead.blink=avoid.blink(s) ?? pass.blink(s) ?? (s<23 ? 1 : turn?.side ?? 0);
  }
  function steer(dt) {
    locate-=dt;
    if (locate<=0 || !projection) {
      locate=.1;
      projection=road.project(car);
      const join=rejoin(ctx,road,car,s,projection,jam);
      if (join!=null) {
        s=join;
        jam=0;
        avoid.reset();
        pass.reset();
        v=Math.min(road.at(s).speed,Math.max(0,car.speed));
        place(dt,0,true);
      }
    }
    gap=s-projection.s;
    away=projection.away;
    flow.scan(dt,s,avoid.path ?? pass.path);
    if ((road.length-s<100 || distance(car,STATION)<48) && (checkBays-=dt)<=0 && !parked) {
      checkBays=.25;
      arrival=parking(ctx,road,lead,car,s);
    }
    const left=(arrival?.end ?? road.length)-s;
    const pace=offer>0 && gap>0 ? 53/3.6 : Infinity;
    const room=Math.min(left,gap>45 ? Math.max(0,115-gap) : Infinity,away>55?0:Infinity);
    const desired=cruise(road,s,v,gap,flow);
    if (!avoid.active) pass.step(dt,s,desired,away<6 && gap<30 && !offer);
    let d=pass.path ? null : avoid.step(dt,s,v,away<=55 && gap<100);
    if (d==null) {
      const target=Math.min(flow.limit,desired,pace,avoid.limit,pass.limit,Math.sqrt(Math.max(0,7*room)));
      v=pedal(v,target,dt);
      const path=avoid.path ?? pass.path;
      d=Math.min(left,flow.room,Math.max(0,v*dt)/(path?.at(s).scale ?? 1));
      if (d<.0001) v=0;
    } else v=d && dt>0 ? d/dt : 0;
    s+=d;
    flow.travel(d);
    place(dt,d,false);
    if (arrival && left-d<.12 && v<1.1) {
      parked=true;
      v=lead.speed=lead.blink=0;
    }
    jam=!parked && !avoid.active && Math.abs(v)<.4 && flow.limit<.5 && !flow.red &&
      flow.blocker && flow.blocker!==car && !held(flow.blocker) ? jam+dt:0;
  }
  function signal(side,duration) {
    lamps.blink=side;
    blink=duration;
    updateBlink(lamps);
  }
  function lesson(dt) {
    const kmh=speedKmh(car);
    const limit=ctx.roadLaw?.limit;
    const close=gap>0 && gap<Math.max(8,car.speed*1.35) && away<3 && kmh>20;
    const threshold=warningSpeed(limit);
    const danger=kmh>=threshold && !car.air && !car.airborne;
    // One clip per speeding episode. Ignore sign flicker, brief lifts
    // and a sustained high speed even after the voice cooldown expires.
    slower=limit>0 && kmh<threshold-8 ? slower+dt : 0;
    if (slower>=2) warned=false;
    const behind=gap>91 || away>52;
    quiet-=dt;
    if (behind && !lost && !voice.busy && quiet<=0) {
      voice.say('lost');
      lost=true;
      quiet=10;
    }
    if (!behind && gap<55) lost=false;
    if (!voice.busy && quiet<=0 && !behind && danger && !warned) {
      voice.say('wait', speedLine(limit, {
        tail:close && gap<14 && away<2,
        ahead:gap< -45 && away<6 && car.speed>lead.speed,
      }));
      quiet=50;
      warned=true;
    }
    if (!invited && !voice.busy && !danger && !pass.path && flow.open && gap>18 && gap<64 && away<3 &&
        v>14 && kmh>48 && !close) {
      voice.say('pass');
      invited=true;
      offer=14;
    }
    if (avoid.active) offer=0;
    if (offer>0) {
      offer=Math.max(0,offer-dt);
      if (gap< -12 && !passed) {
        passed=true;
        if (lamps.blink===-1) signal(1,3);
      }
      if (gap< -35 || away>14) offer=0;
    }
    if (blink>0) {
      blink-=dt;
      if (blink<=0 || kmh<4) signal(0,0);
      else updateBlink(lamps);
    }
    if (behind) return 'Kuba čeká · vrať se na trasu podle GPS';
    if (flow.red && gap>0 && gap<65) return 'Červená · zastav za Kubou';
    if (avoid.active) return avoid.path ? 'Kuba objíždí překážku · drž odstup' : 'Nech Kubovi místo na manévr';
    if (jam>6) return 'Kuba čeká na volno · nech mu místo na couvání';
    if (danger) return 'Zvolni na '+limit+' km/h · hlídky sledují rychlost i semafory';
    if (pass.path && gap>0) return 'Kuba předjíždí · nech mu prostor na návrat';
    if (offer>0 && !passed) {
      if (!flow.open && gap>0) return 'Ještě nepředjížděj · drž se vpravo';
      if (gap>0 && !lamps.blink) return 'Pokud je volno, dej levý blinkr · '+action;
      return 'Předjeď jen s volným protisměrem · nech si místo na návrat';
    }
    if (passed && blink>0) return 'Vrať se vpravo, až bude za tebou dost místa';
    if (close) return 'Uber · nech si za Kubou dvě sekundy odstup';
    if (gap< -6) return 'Vedeš · pokračuj podle GPS na pardubický hlavák';
    return 'Drž se za Kubou · nech si dvě sekundy odstup';
  }
  function step(dt) {
    if (!parked) steer(dt);
    const approaching=distance(car,STATION)<65;
    const pin=toStation(car);
    const front=!parked && gap< -4.5 && arrival?.front;
    const stationary=still(car);
    if (first && (!stationary || distance(car,first)>.25)) {
      first=null;
      hold=0;
    }
    if (away>52 && !approaching) mission.target(road.at(projection.s+35),'Návrat na trasu');
    else mission.target(pin===STATION && arrival ? first || front || arrival.bay:pin,'Pardubice · hlavní nádraží');
    let text=first ? 'Počkej na Kubu u Mazdy' : lesson(dt);
    if (jam>65) return 'Kuba se nedostal z kolony. Zkus odvoz znovu.';
    if (approaching && pin===STATION) {
      if (!parked) {
        waiting=stationary?waiting+dt:0;
        const near=front && car.x>=123 && distance(car,front)<3.5;
        const linedUp=near && Math.abs(car.z-front.z)<1.1 && Math.cos(car.heading-front.h)>.93;
        hold=linedUp && stationary && Math.abs(car.y-ctx.world.surfaceY(car.x,car.z).y)<.6 ? hold+dt:0;
        if (!first && hold>=.8) first={x:car.x,z:car.z};
        if (!first) text=linedUp?'Zastav u značky a uvolni ovládání':near?
          'Srovnej Mazdu podél příjezdové cesty':'Zajeď vlevo k pořadateli';
        if (waiting>70) return 'Kuba se nedostal na parkoviště. Zkus odvoz znovu.';
      } else {
        if (!first && !called) {
          called=true;
          voice.say('park');
        }
        const beside=distance(car,arrival.bay)<4.4 && distance(car,lead)>4.4;
        if (!first) text=beside?'Zastav u Kuby':'Zaparkuj u značky vedle Kuby';
        hold=beside && stationary?hold+dt:0;
      }
    } else {
      waiting=hold=0;
      if (approaching) text='Pokračuj po příjezdové cestě na parkoviště';
      else if (distance(car,STATION)<150) text='Z Palackého zahni doprava k nádraží';
    }
    if (!first && car.ignition==='off' && !hold) text='Zastav a nastartuj · podrž '+(action==='E'?'F':'Světla');
    mission.hint(text);
  }
  return {
    step,
    get offering(){return offer>0 && !passed && flow.open && gap>0 && car.speed>=4 && !lamps.blink;},
    use() {
      if (!this.offering) return false;
      signal(-1,10);
      return true;
    },
    get first(){return !!first;},
    get ready(){return parked && hold>=.8 && !voice.busy;},
    get bay(){return arrival?.bay;},
    dispose(){signal(0,0);},
  };
}
