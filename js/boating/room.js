import { craft, fits } from './motion.js';
import { types } from './models.js';
import { roomToSail } from './navigation.js';

const q=x=>Math.round(x*100)/100;
const boatId=b=>b.bid??=(b.ai?'a':'b')+types.indexOf(b.type)+':'+Math.round(b.x*10)+','+Math.round(b.z*10);
const valid=id=>typeof id==='string' && /^[ab][0-2]:-?\d{1,8},-?\d{1,8}$/.test(id);
const pose=(id,a)=>valid(id) && a.length===3 && a.every(x=>Number.isFinite(x) && Math.abs(x)<1e6) && Math.abs(a[2])<100;
const loc=b=>[q(b.x),q(b.z),q(b.heading)];

// Moorings depend on the bank the player approached. Share the actual
// launches along with traffic, and retain only the ones somebody moved.
export class BoatRoom {
  constructor(game,changes,street) {
    this.game=game;
    this.changes=changes;
    this.street=street;
    this.riders=new Map();
    changes.register('boat',(id,a)=>pose(id,a)&&id[0]==='b',()=>this.dirty=true);
  }
  canLaunch(b) {
    const id=boatId(b);
    return !this.riders.has(id) && !this.changes.rows.has('boat|'+id) &&
      !this.game.boats.some(other=>boatId(other)===id);
  }
  park(b) {
    this.changes.put('boat',boatId(b),loc(b));
  }
  packet() {
    const {boats,ride}=this.game;
    return boats.filter(b=>b!==ride).slice(0,12).map(b=>[boatId(b),...loc(b),b.ai||0,q(b.speed),q(b.life||0)]);
  }
  place(id,x,z,h,ai=0,speed=0,life=0) {
    const g=this.game;
    if (this.riders.has(id) || (g.ride && boatId(g.ride)===id) || Math.hypot(g.p.pos.x-x,g.p.pos.z-z)>330) return;
    const w=g.waters.at(x,z);
    if (!roomToSail(g.waters,w,x,z,!!ai)) return;
    let b=g.boats.find(o=>boatId(o)===id);
    // Both street frames and parked-boat replay arrive here. Test the
    // received pose before adding a mesh or moving an existing boat.
    const candidate=craft(types[+id[1]],w,x,z,h);
    if (!fits(g.waters,candidate,x,z,h,[])) return;
    if (!b) {
      if (g.boats.length>=24) return;
      b=candidate;
      Object.assign(b,{bid:id,ai,stuck:0,turn:0,moored:!ai});
      g.add(b);
    }
    Object.assign(b,{x,z,w,heading:h,speed,life});
    return b;
  }
  tick(time) {
    const g=this.game,net=this.changes.net,f=this.street.frame;
    const taken=new Map();
    for (const [uid,r] of net.remotes) {
      const id=r.state?.water?.bid;
      if (!valid(id) || id[0]!=='b' || r.state.water.id!==types[+id[1]].id) continue;
      if (g.ride && boatId(g.ride)===id) {
        if (net.uid<uid) continue;
        g.reset(true);
      }
      taken.set(id,{uid,x:r.x,z:r.z,heading:r.h});
    }
    for (const [id,last] of this.riders) if (!taken.has(id) && !net.remotes.has(last.uid))
      this.changes.put('boat',id,loc(last));
    this.riders=taken;
    this.follow=Array.isArray(f?.boats) && f.boats.length<=12 &&
      Math.hypot(f.x-g.p.pos.x,f.z-g.p.pos.z)<190;
    if (this.follow && this.frame!==f) {
      this.frame=f;
      const seen=new Set();
      for (const a of f.boats) {
        if (!Array.isArray(a) || a.length!==7) continue;
        const [id,x,z,h,ai,speed,life]=a;
        if (!pose(id,[x,z,h]) || ![-1,0,1].includes(ai) || !!ai!==(id[0]==='a') ||
            !Number.isFinite(speed) || Math.abs(speed)>25 || !Number.isFinite(life) ||
            Math.hypot(f.x-x,f.z-z)>340) continue;
        const b=this.place(...a);
        if (b) seen.add(id);
        if (b && ai) b.sample={x,z,time:f.time};
      }
      for (const b of [...g.boats]) if (b!==g.ride && !seen.has(boatId(b)) &&
          Math.hypot(b.x-f.x,b.z-f.z)<290 && !this.changes.rows.has('boat|'+b.bid)) g.drop(b);
    }
    for (const b of [...g.boats]) {
      const id=boatId(b);
      if (b!==g.ride && taken.has(id)) { g.drop(b); continue; }
      if (this.follow && b.ai && b.sample) {
        const d=b.speed*Math.max(0,Math.min(.4,time-b.sample.time));
        const x=b.sample.x-d*Math.sin(b.heading), z=b.sample.z-d*Math.cos(b.heading);
        if (fits(g.waters,b,x,z,b.heading,[])) { b.x=x; b.z=z; }
      }
    }
    if (this.dirty || !(time<this.next)) {
      this.next=time+.6;
      this.dirty=false;
      for (const [type,id,,,a] of this.changes.rows.values()) if (type==='boat') this.place(id,...a);
    }
  }
}
