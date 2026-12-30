import { SITE, hash32 } from '../crowdsites.js';
import { CALL_ENTRY_ONLY, CALL_EXIT_ONLY } from '../tiledata.js';
import { OutdoorActions } from '../outdoor-actions.js';
import { transitBody, OPEN_TIME, CLOSE_TIME } from '../transitbody.js';
import { platform, platformKey, distance, door, landing, onward, waitingPlace } from './platform.js';
import { passenger, waitPose, activity, walk, board, places, ride, alight, leave } from './passenger-motion.js';

const RANGE=95, KEEP=155, MAX=16;
const lines=[
  {id:'bus_arrival',text:'Už mi jede!',mood:'friendly'},
  {id:'bus_mine',text:'Jo, ten je můj.',mood:'neutral'},
  {id:'bus_finally',text:'Konečně!',mood:'amused'},
  {id:'bus_other',text:'To není můj, já čekám na další.',mood:'neutral'},
  {id:'bus_hurry',text:'Počkejte na mě!',mood:'scared'},
];

function destination(line,i,limit,skip) {
  let first=-1;
  for (let j=i+1;j<limit;j++) {
    if (line.stops[j].f & CALL_ENTRY_ONLY) continue;
    if (first===-1) first=j;
    if (!skip--) return j;
  }
  return first;
}

// One physical visit, indexed in the complete line. A streamed trip may
// begin at call 12, and the same platform may occur twice further along.
function visit(traffic,car,now) {
  const ai=car.ai, spec=ai.fixed, start=spec.startCall ?? 0;
  const local=ai.atStop>=0 ? ai.atStop : ai.stand;
  const stop=ai.stops[local];
  if (!stop) return null;
  const i=start+local, line=spec.tag;
  if (!line.stops[i] || platformKey(stop)!==platformKey(line.stops[i])) return null;
  // standingAt returns shared scratch space. Copy the time before asking
  // about any other service. Walking toward a bus never holds its departure.
  const at=ai.atStop===local && Math.abs(car.speed)<.31 && traffic.standingAt(ai,now);
  const left=at && at.stop===stop ? Math.max(0,at.left) : 0;
  return {key:spec.key,line,i,car,left,stop,platform:platformKey(stop),limit:Math.min(line.stops.length,start+ai.stops.length),
    near:left>0 || (stop.arc-ai.sR<28 && stop.arc-ai.sR>=-3)};
}

function allowed(v) {
  return !(v.line.stops[v.i].f & CALL_EXIT_ONLY) &&
    destination(v.line,v.i,v.limit ?? v.line.stops.length,0)>=0;
}

function availableSeat(people,key) {
  return places.findIndex((_,i)=>!people.some(p=>p.key===key && p.seat===i));
}

// No passenger mutates a traffic schedule. One body and one ticket survive
// waiting, a door crossing, the ride and the walk away from the destination.
export class BusPassengers {
  constructor(buses,peds,world=null) {
    this.buses=buses;
    this.peds=peds;
    this.world=world;
    this.people=[];
    this.actions=new OutdoorActions();
    this.trips=new Map();
    this.visits=new Map();
    this.served=new Map();
    this.vacated=new Map();
    this.arrivals=new WeakSet();
    this.scan=0;
  }

  dispose() {
    this.actions.dispose();
    for (const p of this.people) p.cit.dispose();
    this.people.length=0;
    this.trips.clear();
    this.visits.clear();
    this.served.clear();
    this.vacated.clear();
    this.arrivals=new WeakSet();
    this.scan=0;
  }

  update(dt,pos) {
    const {buses,peds,people}=this;
    const now=buses.now();
    if (!pos || !peds.max || buses.realOnly || Math.abs(now-this.last)>45) this.dispose();
    this.last=now;
    if (!pos || !peds.max || buses.realOnly) return;
    this.focus=pos;
    this.trips.clear();
    this.visits.clear();
    for (const car of buses.traffic.cars) {
      const ai=car.ai, spec=ai?.fixed;
      if (!spec?.tag?.stops || !transitBody(car) || !ai.stops || ai.dead || ai.stolen ||
          ai.car!==car || this.trips.has(spec.key)) continue;
      // The next stop can be hundreds of metres away. Keep the existing
      // rider with the streamed vehicle even outside the crowd radius.
      if (distance(car,pos)>KEEP+20 && !people.some(p=>p.state==='ride' && p.key===spec.key)) continue;
      this.trips.set(spec.key,car);
      const v=visit(buses.traffic,car,now);
      if (v) this.visits.set(v.key,v);
    }
    if ((this.scan-=dt)<=0) {
      this.scan=.45;
      this.populate(now);
    }
    for (let i=0;i<people.length;) {
      const p=people[i];
      p.outdoorEdit?.restore();
      if ((p.state!=='ride' && distance(p,pos)>KEEP) || !this.step(p,now,dt)) {
        if (p.outdoorEdit) this.actions.drop(p,p.outdoorEdit);
        p.cit.dispose();
        people.splice(i,1);
      } else i++;
    }
    this.actions.update(people,pos,0,activity);
  }

  populate(now) {
    const {peds,people,focus}=this;
    const cap=Math.min(MAX,Math.max(3,Math.ceil(peds.max/5)));
    for (const [k,t] of this.served) if (now>t) this.served.delete(k);
    for (const [k,s] of this.vacated) if (distance(s,focus)>KEEP ||
      peds._hidden(s.x,s.z,focus.x,focus.z)) this.vacated.delete(k);
    if (people.length>=cap) return;
    const sites=new Map();
    for (const s of peds.sites.near(focus.x,focus.z,RANGE))
      if (s.kind===SITE.STOP && !s.tram) sites.set(platformKey(s),s);
    for (const v of this.visits.values()) {
      if (distance(v.stop,focus)>RANGE) continue;
      if (!sites.has(v.platform)) sites.set(v.platform,platform(peds,v.stop));
      // A bus which first enters view mid-route can already carry somebody
      // from its previous call. Never invent an exit at the origin or refill
      // a bus we watched board, even if its car mesh was replaced.
      if (!this.arrivals.has(v.car.ai.fixed)) {
        this.arrivals.add(v.car.ai.fixed);
        if (v.i>0 && !(v.line.stops[v.i-1].f & CALL_EXIT_ONLY) &&
            !(v.line.stops[v.i].f & CALL_ENTRY_ONLY) && !people.some(p=>p.key===v.key)) {
          const pid=hash32(v.car.ai.fixed.seed,v.i,0x71de);
          const p=passenger(peds,{key:v.key,line:v.line,i:v.i-1,exit:v.i,pid},sites.get(v.platform).spot,now);
          board(p,v.car,0,true);
          people.push(p);
          return;
        }
      }
    }
    const nearest=[...sites].sort((a,b)=>distance(a[1],focus)-distance(b[1],focus));
    for (const [id,site] of nearest) {
      if (this.vacated.has(id) || (peds.keepOut && distance(site,peds.keepOut)<peds.keepOut.r)) continue;
      const queue=people.filter(p=>p.platform===id && (p.state==='wait'||p.state==='board'||p.state==='return'));
      if (queue.length>=2) continue;
      const calls=[];
      this.buses.eta(site.x,site.z,now,calls);
      // A delayed trip still takes precedence over its timetable successor.
      for (const v of this.visits.values()) if (v.platform===id &&
          (v.left>1.3 || v.car.ai.atStop<0 && v.stop.arc-v.car.ai.sR<190)) {
        calls.unshift({...v,due:now});
      }
      calls.sort((a,b)=>a.due-b.due || a.line.id-b.line.id || a.i-b.i);
      const choices=calls.filter(c=>allowed(c) && c.due-now<=330 &&
        !this.served.has(c.key+'/'+c.i) && !queue.some(p=>p.key===c.key && p.i===c.i));
      const c=choices[0];
      if (!c) continue;
      const place=waitingPlace(peds,site,queue.length===0,people);
      if (!place) continue;
      const pid=hash32(c.line.id,c.i,Number(c.key.split(':').pop()),0xabc);
      const exit=destination(c.line,c.i,c.limit ?? c.line.stops.length,(pid>>>0)%3);
      people.push(passenger(peds,{key:c.key,line:c.line,i:c.i,due:c.due,exit,platform:id,pid},place,now));
      return; // one new character per scan, including at the station
    }
  }

  say(p,index) {
    if (distance(p,this.focus)<23) this.chatter?.remark(p,lines[index]);
  }

  step(p,now,dt) {
    const {people,peds}=this;
    const crossing=this.buses.crossing;
    const reserved=crossing?.key===p.key && !crossing.walk.clear && crossing.walk.name;
    const v=this.visits.get(p.key);
    const mine=v && v.i===p.i && v.platform===p.platform && v.line.id===p.line.id && allowed(v);
    if (p.state==='ride') {
      const car=this.trips.get(p.key);
      if (!car || car.ai.fixed.tag.id!==p.line.id) return false;
      const root=car.mesh.userData.body ?? car.mesh;
      if (p.mesh.parent!==root) root.add(p.mesh);
      if (!v) return false;
      // When the whole kerb was blocked, stay aboard for the next usable
      // call. A rider cannot step out into traffic just to meet a deadline.
      if (v.i>p.exit) {
        p.exit=destination(v.line,v.i-1,v.limit,0);
        if (p.exit<0) return false;
      }
      const out=v.i===p.exit && !(v.line.stops[v.i].f & CALL_ENTRY_ONLY);
      const clear=out && v.near && reserved!=='mid' && !people.some(o=>o!==p && o.key===p.key &&
        ((o.state==='ride' && o.ready) || (o.state==='exit' && distance(o,o.threshold.at)<.83)));
      const ready=ride(p,car,clear,dt);
      if (ready && clear && car.ai.standT>=OPEN_TIME && v.left>CLOSE_TIME+.45 && now>=(p.retryAt ?? 0)) {
        const to=landing(peds,car,v.stop);
        if (to) alight(p,peds,car,to);
        else p.retryAt=now+.4;
      }
      return true;
    }
    if (p.state==='exit') {
      if (walk(p,peds,p.to,1.66,dt,p.threshold)) leave(p,peds,now);
      return true;
    }
    if (p.state==='leave') {
      if (now-p.since>4 && peds._hidden(p.x,p.z,this.focus.x,this.focus.z)) return false;
      if (p.to && walk(p,peds,p.to,1.36,dt)) {
        p.to=onward(peds,p);
        if (!p.to) p.cit.standPose();
      }
      return now-p.since<60;
    }
    if (p.state==='return') {
      if (walk(p,peds,p.place,1.45,dt)) p.state='wait';
      return true;
    }
    if (p.state==='board') {
      if (!mine || !v.left || v.car!==p.car) {
        p.state='return';
        p.place={...p.start,fx:p.place.fx,fz:p.place.fz};
        p.seat=p.car=null;
        return true;
      }
      const at=door(v.car,'front');
      const target=p.front ?? door(v.car,'front',p.inside ? -.34 : .52);
      if (reserved==='front' && !p.inside) { p.cit.standPose(); return true; }
      if (p.inside && v.car.ai.standT<OPEN_TIME) { p.cit.standPose(); return true; }
      if (walk(p,peds,target,p.pace,dt,{at,car:v.car})) {
        if (p.front) p.front=null;
        else if (!p.inside) p.inside=true;
        else {
          this.served.set(p.key+'/'+p.i,now+180);
          this.vacated.set(p.platform,p.place);
          board(p,v.car,p.seat);
          p.car=null;
        }
      }
      return true;
    }

    let look=null;
    if (mine && v.near) {
      look=v.car;
      p.sit=Math.max(0,p.sit-dt*1.55);
      if (p.notice!==v.key) {
        p.notice=v.key;
        this.say(p,distance(p,door(v.car,'front'))>6 && v.left ? 4 : now-p.since>45 ? 2 : p.pid&1);
      }
    } else {
      for (const other of this.visits.values()) {
        if (other.platform!==p.platform || !other.left || other.key===p.key) continue;
        look=other.car;
        if (p.notice!==other.key) { p.notice=other.key; this.say(p,3); }
        break;
      }
    }
    const expired=p.line.shadow || (v && v.i>p.i) || (!mine && now>p.due+85);
    if (expired) p.sit=Math.max(0,p.sit-dt*1.55);
    waitPose(p,peds,now,dt,look);
    if (expired) {
      if (!p.sit) {
        p.direction=Math.atan2(p.place.fz,-p.place.fx);
        leave(p,peds,now);
      }
      return true;
    }
    if (mine && reserved!=='front' && !p.sit && p.pauseAge>.28 && v.left>1 && !people.some(o=>o.state==='board' && o.key===p.key)) {
      const at=door(v.car,'front',.52);
      const start=p.place.front ?? p.place;
      const side=(start.x-at.x)*at.dx+(start.z-at.z)*at.dz;
      const d=distance(p,start)+distance(start,at)+.86;
      const seat=availableSeat(people,p.key);
      if (seat>=0 && side>-.64 && d<Math.min(16,(v.left-CLOSE_TIME-.16)*3.2)) {
        p.state='board';
        p.seat=seat;
        p.exit=Math.min(p.exit,v.limit-1);
        if (v.line.stops[p.exit].f & CALL_ENTRY_ONLY) p.exit=destination(v.line,v.i,v.limit,0);
        p.start=start;
        p.front=p.place.front;
        p.inside=false;
        p.car=v.car;
        p.pace=Math.min(3.2,Math.max(d>6 ? 2.45 : 1.65,d/(v.left-CLOSE_TIME-.16)));
      }
    }
    return true;
  }
}
