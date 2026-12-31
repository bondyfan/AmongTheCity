import { Waters } from './waters.js';
import { floatBoat, moorings, passingBoat, pilot, steer, clamp } from './motion.js';
import { boatModel, helm, types } from './models.js';
import { startSwim, swimStep, landing, stand, blockedByBoat } from './swimmer.js';
import { Splashes } from './effects.js';
import { PondLife } from '../water/pond-life.js';
import { warmSounds } from '../audio.js';
import { climate } from '../climate.js';
import { brookAt } from '../water/brook.js';
import { chunkKey } from '../geo.js';
import { waterPacket,waterPose } from './peers.js';
import { makeCitizen } from '../citizen.js';
import { PLAYER_SCALE } from '../config.js';

const distance=(a,b)=>Math.hypot(a.x-b.x,a.z-b.z);

export class WaterPlay {
  constructor(scene,world,sea,p,host) {
    this.scene=scene; this.world=world; this.p=p; this.host=host;
    this.waters=new Waters(world,sea);
    this.fx=new Splashes(scene,world,sea);
    this.pond=new PondLife();
    this.boats=[]; this.sinking=[]; this.spawnIn=0; this.trafficIn=5;
    this.ride=null; this.swim=null; this.escape=null;
    this.trafficCount=0;
  }
  get active() { return !!(this.ride || this.swim || this.escape); }
  jumpFish(camera) {
    if (!this.pond.jumpOnce(this,camera,climate)) return false;
    warmSounds(['scapes/fish-rise'],true);
    return true;
  }
  packet() { return waterPacket(this); }
  pose(r,dt) { return waterPose(r,dt); }
  get level() { return this.ride?.y ?? this.swim?.level ?? this.escape?.level; }

  add(b) {
    b.mesh=boatModel(b.type);
    if(b.ai) {
      b.pilot=makeCitizen({jacket:0x274551,style:{hat:'cap'}});
      b.pilot.group.scale.setScalar(PLAYER_SCALE);
      b.mesh.add(b.pilot.group); helm(b.pilot,b.type);
    }
    this.scene.add(b.mesh); this.boats.push(b);
    floatBoat(b,this.waters,performance.now()*.001,.016,1);
  }
  drop(b) {
    b.pilot?.dispose();
    b.mesh.removeFromParent();
    this.boats.splice(this.boats.indexOf(b),1);
  }

  traffic(dt) {
    const p=this.p, pos=p.pos;
    this.trafficIn-=dt;
    if((this.spawnIn-=dt)>0) return;
    this.spawnIn=1.2;
    if(this.waters.sea && !this.waters.rocks)
      this.waters.indexRocks(this.scene.children.find(o=>o.name==='mahe-granite'));
    for(const b of [...this.boats]) {
      if(b===this.ride) continue;
      const d=distance(pos,b);
      if(d>330 || (b.ai && (b.stuck>4 || b.life>95) && d>38)) this.drop(b);
    }
    if(this.room?.follow || !this.world.terrain.ready(pos.x,pos.z)) return;
    const free=this.boats.filter(b=>!b.ai && !b.canBoard);
    const spawn=!this.ride && free.length<6 && !free.some(b=>distance(pos,b)<92);
    const pass=this.trafficIn<=0 && !this.boats.some(b=>b.ai);
    if(!spawn && !pass) return;
    if(this.world.piers?.settling()) return;
    const bank=this.waters.bank(pos.x,pos.z,85,true);
    if(!bank) return;
    if(spawn) {
      for(const b of moorings(this.waters,bank,this.boats,types)) {
        if(!blockedByBoat([b],pos.x,pos.z) && (!this.room || this.room.canLaunch(b))) this.add(b);
      }
    }
    if(pass) {
      const n=this.trafficCount;
      const b=passingBoat(this.waters,bank,this.boats,types[(n+2)%3],n%2);
      if(b) {
        this.add(b);
        this.trafficCount++;
        this.trafficIn=65+(n*31)%43;
      } else this.trafficIn=9;
    }
  }

  nearest() {
    const p=this.p;
    let best=null,d=Infinity;
    for(const b of this.boats) {
      if(b.ai || Math.abs(p.y-b.y)>4.4) continue;
      const dist=distance(b,p.pos);
      if(dist>=d || dist>=4.2) continue;
      if(b.canBoard && !b.canBoard()) continue;
      if(!this.swim && this.waters.at(p.pos.x,p.pos.z) && this.waters.deck(p.pos.x,p.pos.z,p.y)
          && !Number.isFinite(this.world.piers?.floor(p.pos.x,p.pos.z))) continue;
      best=b; d=dist;
    }
    return best;
  }
  hint() {
    if(this.ride) return '<b>'+this.ride.type.name+'</b> · <kbd>W S</kbd> jízda · <kbd>A D</kbd> směr · <kbd>Mezerník</kbd> brzda · <kbd>E</kbd> ven';
    if(this.escape) return 'Z auta ven na hladinu';
    if(this.swim?.climb || this.swim?.fall) return '';
    const b=this.nearest();
    if(b) return '<kbd>E</kbd> Nastoupit · '+b.type.name;
    if(this.swim && !this.p.swimming) return '<kbd>W A S D</kbd> brodit se · v hlubší vodě začneš plavat';
    if(this.swim) return '<kbd>W A S D</kbd> plavat · <kbd>Shift</kbd> zrychlit · ke břehu doplav a vylezeš';
    return '';
  }

  use() {
    const p=this.p;
    if(this.escape || this.swim?.climb || this.swim?.fall) return true;
    if(this.ride) {
      const b=this.ride;
      if(Math.abs(b.speed)>2.3) { this.host.hint('Před vystoupením zpomal mezerníkem'); return true; }
      const h=b.heading;
      let wet, dry;
      for(const off of [Math.PI/2,-Math.PI/2,Math.PI,0]) {
        const a=h+off, r=(Math.abs(Math.sin(off))>.5 ? b.type.beam : b.type.len)*.5+.7;
        for(const step of [r,r+.75,r+1.6]) {
          dry=landing(this.waters,b.x,b.z,a,b.y,step,false,this.boats);
          if(dry) break;
        }
        if(dry) break;
        const x=b.x-Math.sin(a)*r,z=b.z-Math.cos(a)*r;
        if(!wet && this.waters.clear(x,z,b.w) && !blockedByBoat(this.boats,x,z)) wet={x,z};
      }
      if(!dry && !wet) { this.host.hint('Popojeď k volnému břehu'); return true; }
      this.reset();
      if(dry) stand(p,dry.x,dry.z,dry.y);
      else {
        stand(p,wet.x,wet.z,b.y);
        this.enterWater(b.w);
        this.host.changed();
      }
      return true;
    }
    const b=this.nearest();
    if(!b) return !!this.swim;
    this.swim=null; p.swimming=false;
    this.ride=b;
    p._cit.actStop?.();
    p.aimLock=false; p.sprinting=false;
    b.board={x:p.mesh.position.x,y:p.mesh.position.y,z:p.mesh.position.z,h:p.heading,k:0};
    this.host.changed();
    return true;
  }

  // A scripted relocation, a respawn or getting off the boat hands the
  // complete body back to walking, including rotation after a swim.
  reset(lost=false) {
    if(!this.active) return;
    const p=this.p;
    const retired=this.ride?.retireAfterRide && this.ride;
    if(this.ride) {
      const b=this.ride;
      if (!lost) this.room?.park(b);
      b.speed=b.drift=b.yaw=0; b.moored=true; b.board=null;
    }
    if(this.escape && p.inCar===this.escape.car) p.setInCar(null);
    this.scene.add(p.mesh);
    stand(p,p.pos.x,p.pos.z,p.y);
    this.ride=this.swim=this.escape=null;
    if(retired && this.boats.includes(retired)) this.drop(retired);
    this.fx.sound.engine(null);
    this.host.changed();
  }

  enterWater(w,car=false) {
    const {x,z}=this.p.pos, y=this.waters.level(w,x,z);
    this.swim=startSwim(this.p,w,y,this.fx,car,this.waters.depth(w,x,z,y));
  }

  // A descending walker must reach the water with the actual jump velocity.
  // Ignore the survey grid over open water before it fires a dry landing.
  fallFloor(x,z,support) {
    const w=this.waters.entry(x,z,support);
    if (!w) return support;
    const level=this.waters.level(w,x,z);
    if (!w.pool && (this.world.wetlandBank ?? this.world.naturalBanks)?.dryAt(x,z,level)) return support;
    return Math.min(support,level-.65);
  }

  walkIn() {
    const p=this.p;
    if (p.inCar || p.boarding || p.exiting || p.held!=null || p.ragdoll || p.vault || p.vy>0) return false;
    const {x,z}=p.pos, w=this.waters.entry(x,z,p.y);
    if (!w) return false;
    const y=this.waters.level(w,x,z);
    if (!w.pool && (this.world.wetlandBank ?? this.world.naturalBanks)?.dryAt(x,z,y)) return false;
    if (!p.grounded && p.y>y+.35) return false;
    this.enterWater(w);
    this.host.changed();
    return true;
  }

  driveIn(c) {
    const w=this.waters.entry(c.x,c.z,c.y);
    if(!w || w.pool) return false;
    const level=this.waters.level(w,c.x,c.z);
    if(this.world.naturalBanks?.dryAt(c.x,c.z,level)) return false;
    if(c.air && c.y>level+.48) return false;
    const sign=c.speed<0?-1:1;
    const v=clamp(Math.abs(c.speed),2.6,15);
    const a={car:c,w,level,sign,v,age:0,fall:Math.max(0,c.y-level),vy:Math.min(0,c._vy??0)};
    this.sinking.push(a);
    this.escape=a;
    this.host.release(c);
    c.ctl=null; c.speed=c._lat=c.yaw=0;
    this.host.changed();
    return true;
  }

  // A mission can return the driver before the escape animation ends.
  // Retire that car once, without affecting any other car in the water.
  finishSinking(car) {
    const index=this.sinking.findIndex(a=>a.car===car);
    if(index<0) return false;
    const [entry]=this.sinking.splice(index,1);
    if(this.escape===entry) this.reset();
    this.host.retire(car);
    return true;
  }

  sink(a,dt) {
    const {car:c,w,sign}=a;
    const v=a.v*dt*sign;
    const x=c.x-v*Math.sin(c.heading),z=c.z-v*Math.cos(c.heading);
    if(this.waters.at(x,z)===w) { c.x=x; c.z=z; }
    a.level=this.waters.level(w,c.x,c.z);
    if(a.fall>0) {
      a.vy-=14*dt;
      a.fall=Math.max(0,a.fall+a.vy*dt);
    }
    if(!a.fall) {
      if(!a.age) this.fx.burst(c.x,a.level,c.z,1.44,true);
      a.age+=dt;
      a.v*=Math.exp(-dt*1.95);
    }
    const t=a.age;
    c.y=a.level+a.fall-.45*(1-Math.exp(-5*t))-.34*t*t;
    c.mesh.position.set(c.x,c.y,c.z);
    c.mesh.rotation.set(-sign*(.39*(1-Math.exp(-1.7*t))+.09*Math.sin(t*5)),c.heading,.16*Math.min(1,t),'YXZ');
    if(this.escape===a) {
      const p=this.p;
      p.pos.x=c.x; p.pos.z=c.z; p.y=c.y;
      if(t>=.74) {
        p.setInCar(null);
        this.escape=null;
        // Emerge on the open side, clear of the rolling bodywork.
        for(const side of [-1,1,0]) {
          const x=c.x+Math.cos(c.heading)*1.78*side, z=c.z-Math.sin(c.heading)*1.78*side;
          if(!this.waters.clear(x,z,w,.23,true) || this.world.wetlandBank?.dryAt(x,z,a.level)
            || blockedByBoat(this.boats,x,z)) continue;
          stand(p,x,z,a.level); break;
        }
        this.enterWater(w,true);
        this.fx.burst(p.pos.x,a.level,p.pos.z,.65,true);
        this.host.changed();
      }
    }
    if(t>3.9) { this.host.retire(c); return true; }
    return false;
  }

  step(dt,input,yaw,wind,night,interrupt) {
    const p=this.p,t=performance.now()*.001;
    if (interrupt || this.last && distance(this.last,p.pos)>6) this.reset();
    this.traffic(dt);
    for(let i=this.sinking.length-1;i>=0;i--)
      if(this.sink(this.sinking[i],dt)) this.sinking.splice(i,1);
    let ai=null;
    for (const b of this.boats) {
      if(b===this.ride && !b.board) steer(b,dt,-input.moveZ,-input.moveX,input.keys.has('Space'),this.waters,this.boats);
      if(b.ai) {
        if (!this.room?.follow || !b.sample) pilot(b,dt,this.waters,this.boats,this.swim?p.pos:null);
        ai=b;
      }
      floatBoat(b,this.waters,t,dt,wind,this.fx.wake);
    }
    if(this.ride) {
      const b=this.ride, r=b.board;
      if(r) {
        r.k=Math.min(1,r.k+dt/.6);
        const u=r.k*r.k*(3-2*r.k);
        const [sx,sy,sz]=b.type.seat,s=Math.sin(b.heading),c=Math.cos(b.heading);
        p.mesh.position.set(r.x+u*(b.x+c*sx+s*sz-r.x),
          r.y+u*(b.y+sy-.74-r.y)+.77*Math.sin(Math.PI*u),r.z+u*(b.z-s*sx+c*sz-r.z));
        p.mesh.rotation.set(0,r.h+Math.atan2(Math.sin(b.heading-r.h),Math.cos(b.heading-r.h))*u,0);
        p._cit.sitPose(u,1);
        if(r.k===1) { b.board=null; b.mesh.add(p.mesh); helm(p._cit,b.type); }
      }
      p.pos.x=b.x; p.pos.z=b.z; p.heading=b.heading;
      p.stamina=Math.min(1,p.stamina+.06*dt);
      p.tired=Math.max(0,p.tired-dt);
      p.speed=Math.abs(b.speed); p.y=b.y; p.grounded=false; p.vy=0;
    } else if(this.swim) {
      if(!swimStep(this.swim,p,input,yaw,dt,t,this.waters,this.fx,this.boats)) {
        this.swim=null; this.host.changed();
      }
    }
    // Narrow streams have an explicit walkable bed, outside the polygons
    // used for swimming. Keep the walking controller and its shoe sounds.
    this.brookSpeed=null;
    if(!this.active && !interrupt && !p.inCar && p.grounded && (p.speed>.32 || input.moveX || input.moveZ)) {
      const {x,z}=p.pos,cell=this.world.city?.chunkIndex?.get(chunkKey(x,z));
      const brook=cell?.brooks?.length && brookAt(cell,x,z,this.world.terrain);
      const spray=p.speed>.32 && this.fx.age>.36;
      const q=brook || (spray && this.world.mappedWetlands?.at(x,z));
      if(q && q.depth>.025 && p.y<q.water+.02 && Math.abs(p.y-q.y)<.13) {
        if(brook) this.brookSpeed=1-Math.min(.55,q.depth*.68);
        if(spray) this.fx.burst(x,q.water,z,.085+Math.min(.15,p.speed*.027),true,false);
      }
    }
    this.pond.step(this,dt,climate);
    this.fx.update(dt,this.ride,ai,this.swim,p,night);
    this.last=this.active?{...p.pos}:null;
  }
}
