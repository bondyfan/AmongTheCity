import { updateBlink } from '../../../../semitrailer.js';
import { distance, STATION, toStation } from '../../../kuba/route.js';
import { course } from './road.js';
import { held, parking, rejoin, traffic } from './traffic.js';
import { recovery } from './recovery.js';

const approach=(a,b,d)=>a+Math.max(-d,Math.min(d,b-a));
const still=car=>!car.air && !car._pivot && Math.hypot(car.speed,car._lat??0)<.24;

export function convoy(ctx,mission,voice,lead,car,action) {
  const road=course(lead), flow=traffic(ctx,lead,car,road);
  const avoid=recovery(ctx,lead,car,road,flow);
  // Share the same indicator lenses and clock as traffic. Keep the actual
  // player's drivetrain, steering and ignition under manual control.
  const lamps={mesh:car.mesh,ai:true,blink:0};
  let s=0, v=0, projection, locate=0, waiting=0, gap=0, away=0, jam=0;
  let lost=false, warned=false, quiet=0, offer=0, invited=false, blink=0, passed=false;
  let arrival, checkBays=0, parked=false, hold=0, called=false;
  function place(dt,d,teleport) {
    const p=(avoid.path ?? road).at(s);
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
    lead.blink=avoid.blink(s) ?? (s<23 ? 1 : turn?.side ?? 0);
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
        v=Math.min(road.at(s).speed,Math.max(0,car.speed));
        place(dt,0,true);
      }
    }
    gap=s-projection.s;
    away=projection.away;
    flow.scan(dt,s,avoid.path);
    if (road.length-s<100 && (checkBays-=dt)<=0 && !parked) {
      checkBays=.25;
      arrival=parking(ctx,road,lead,car,s);
    }
    const left=(arrival?.end ?? road.length)-s;
    const pace=offer>0 && gap>0 ? 53/3.6 : Infinity;
    const room=Math.min(left,Math.max(0,115-gap),flow.room,away>55?0:Infinity);
    const catchUp=1-Math.max(0,Math.min(.8,(gap-45)/85));
    let d=avoid.step(dt,s,v,away<=55 && gap<100);
    if (d==null) {
      const target=Math.min(flow.limit,road.at(s).speed*catchUp,pace,avoid.limit,Math.sqrt(Math.max(0,7*room)));
      v=approach(v,target,(target<v?5.8:3.2)*dt);
      d=Math.min(left,flow.room,Math.max(0,v*dt)/(avoid.path?.at(s).scale ?? 1));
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
      flow.blocker!==car && !held(flow.blocker) ? jam+dt:0;
  }
  function signal(side,duration) {
    lamps.blink=side;
    blink=duration;
    updateBlink(lamps);
  }
  function lesson(dt) {
    const kmh=Math.round(3.6*Math.abs(car.speed));
    const limit=ctx.roadLaw?.limit;
    const close=gap>0 && gap<Math.max(8,car.speed*1.35) && away<3 && kmh>20;
    const danger=limit>0 && kmh>limit+6;
    const behind=gap>91 || away>52;
    quiet-=dt;
    if (behind && !lost && !voice.busy && quiet<=0) {
      voice.say('lost');
      lost=true;
      quiet=10;
    }
    if (!behind && gap<55) lost=false;
    if (!voice.busy && quiet<=0 && !behind && (danger || flow.police && kmh>42 ||
        !warned && s>2750 && s<2960 && kmh>57)) {
      voice.say('wait');
      quiet=50;
      warned=true;
    }
    if (!invited && !voice.busy && !danger && flow.open && gap>18 && gap<64 && away<3 &&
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
    if (flow.police) return 'Pozor na hlídku · sleduj rychlost a semafory';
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
    if (away>52 && !approaching) mission.target(road.at(projection.s+35),'Návrat na trasu');
    else mission.target(pin===STATION && arrival ? arrival.bay:pin,'Pardubice · hlavní nádraží');
    let text=lesson(dt);
    if (jam>65) return 'Kuba se nedostal z kolony. Zkus odvoz znovu.';
    if (approaching && pin===STATION) {
      if (!parked) {
        waiting=still(car)?waiting+dt:0;
        text=arrival && distance(car,arrival.bay)<5?'Počkej, až Kuba zaparkuje':'Zajeď vlevo k pořadateli';
        if (waiting>70) return 'Kuba se nedostal na parkoviště. Zkus odvoz znovu.';
      } else {
        if (!called) {
          called=true;
          voice.say('park');
        }
        const beside=distance(car,arrival.bay)<4.4 && distance(car,lead)>4.4;
        text=beside?'Zastav u Kuby':'Zaparkuj u značky vedle Kuby';
        hold=beside && still(car)?hold+dt:0;
      }
    } else {
      waiting=hold=0;
      if (approaching) text='Pokračuj po příjezdové cestě na parkoviště';
      else if (distance(car,STATION)<150) text='Z Palackého zahni doprava k nádraží';
    }
    if (car.ignition==='off') text='Zastav a nastartuj · podrž '+(action==='E'?'F':'Světla');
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
    get ready(){return called && hold>=.8 && !voice.busy;},
    get bay(){return arrival?.bay;},
    dispose(){signal(0,0);},
  };
}
