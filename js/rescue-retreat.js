import { setDoor, setDriver } from './cardoor.js';
import { actorSource } from './npc-impact.js';
import { footPath } from './rescue-walk.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const clamp = t => Math.max(0, Math.min(1,t));
const dead = a => a.body.casualty.dead;
export const lostPartner = crew => crew?.actors?.some(dead);

function door(v,side,k=1) {
  const c=Math.cos(v.heading), s=Math.sin(v.heading), dx=side*(.54+1.06*k);
  return {x:v.x+c*dx-.54*s, z:v.z-s*dx-.54*c, heading:v.heading-side*k*1.4};
}

function place(a,at,y) {
  Object.assign(a,at);
  a.body.group.position.set(a.x,y,a.z);
  a.body.group.rotation.y=a.heading;
}

function recoil(a,t) {
  const b=a.body, j=b.parts, k=Math.sin(Math.PI*clamp(t/.52));
  b.sitPose(0,1,true);
  j.torso.rotation.x=-.48*k;
  j.head.rotation.x=-.26*k;
  j.armL.rotation.set(.85*k,0,.42*k);
  j.armR.rotation.set(.85*k,0,-.42*k);
  j.elbowL.rotation.x=j.elbowR.rotation.x=1.48*k;
  j.kneeL.rotation.x=j.kneeR.rotation.x=-.66*k;
  j.legL.rotation.x=j.legR.rotation.x=.33*k;
}

// Prefer a reachable corner with masonry between it and the threat. In an
// open street run away, varying direction to get around a vehicle or wall.
function cover(c,a,threat) {
  const world=c.service.traffic?.world;
  const heading=Math.atan2(a.x-threat.x,a.z-threat.z);
  let open=null;
  for (const turn of [0,.62,-.62,1.22,-1.22,1.84,-1.84,Math.PI]) {
    const h=heading+turn*a.side;
    const goal={x:a.x+Math.sin(h)*18,z:a.z+Math.cos(h)*18,heading:h};
    let hidden=false;
    for (let k=.1;k<1 && world?.buildingHitAt;k+=.09) {
      const x=threat.x+(goal.x-threat.x)*k, z=threat.z+(goal.z-threat.z)*k;
      if (world.buildingHitAt(x,c.ground(x,z)+1,z)) { hidden=true; break; }
    }
    if (open && !hidden) continue;
    const path=footPath(c.service,a,goal,.29,true);
    if (!path) continue;
    if (hidden) return {goal,path,hidden};
    open={goal,path,hidden};
  }
  return open;
}

// A retreat outlives the original ticket and the recyclable vehicle slot.
// The venue registry still owns impact/fall stepping. These bodies never
// become new dispatch tickets (a failed rescue cannot generate a cascade).
export class RescueRetreat {
  constructor(crew,unit) {
    this.crew=crew;
    this.unit=unit;
    this.members=new Set(crew.actors);
    this.time=0;
    this.side=crew.actors[0].side;
    this.driver=crew.actors.find(a=>!dead(a));
    crew.abandon();
    if (unit) {
      unit.escape=this;
      unit.crew=null;
    }
    // Either member can be halfway through getting in or out when hit.
    for (const a of this.members) {
      if (!a.body.group.visible && !dead(a)) {
        const at=door(crew.van,a.side);
        place(a,at,crew.ground(at.x,at.z));
      }
      a.body.group.visible=true;
    }
    crew.u=crew.van=null;
  }

  // Never touch the cab after ownership has passed to the player.
  detach(stolen=false,finished=false) {
    const u=this.unit;
    if (!u) return;
    const v=u.car, a=this.driver;
    u.escape=this.unit=null;
    delete v.rescueDriver;
    if (!stolen && (!u.boarding || v.mesh?.userData?.carState?.driver?.cit===a?.body)) {
      if (!u.boarding && v._door) setDoor(v,0,0);
      setDriver(v,null);
    }
    if (a && !dead(a)) {
      if (finished) this.remove(a);
      else {
        a.route=null;
        if (this.driving || this.crew.phase==='escapeBoard') {
          const at=door(v,this.side);
          place(a,at,this.crew.ground(at.x,at.z));
          a.body.group.visible=true;
          a.body.standPose();
        }
      }
    }
    this.driving=false;
    this.crew.go('cover');
  }

  park() {
    const u=this.unit;
    this.detach();
    this.crew.service.abandon(u);
  }

  drive(dt) {
    const {driver:a,unit:u}=this, v=u.car;
    // Keep an invisible world anchor for hits through an open pane. The
    // named driver in the glass is the only visible copy of this person.
    place(a,door(v,this.side),v.y);
    this.stalled=Math.abs(v.speed)<.5 ? this.stalled+dt : 0;
    if (this.stalled>4 || u.stuckT>4) this.park();
  }

  returnToVan(dt) {
    const {driver:a,unit:u,crew:c}=this, v=u.car;
    const at=door(v,this.side);
    if (c.phase==='startle') {
      c.go('escapeRun');
      a.route=footPath(c.service,a,at,.29,true);
      if (!a.route || !u.edge) { this.park(); return; }
      this.limit=5+distance(a,at)/2;
    }
    if (c.phase==='escapeRun') {
      if (this.time>this.limit) { this.park(); return; }
      if (!c.approach(a,at,dt,4.9,v.heading)) return;
      if (!footPath(c.service,a,at,.29,true)) { this.park(); return; }
      c.go('escapeBoard');
    }
    const t=c.time+=dt;
    setDoor(v,0,clamp(Math.min(t,1-t)*5));
    const k=1-clamp((t-.18)/.62), seat=door(v,this.side,k);
    place(a,seat,v.y+(c.ground(at.x,at.z)-v.y)*k);
    a.body.sitPose(1-k,1);
    if (t<1) return;
    a.body.group.visible=false;
    setDriver(v,{cit:a.body,jacket:a.body.look?.jacket ?? 0xe44522});
    v.rescueDriver={person:a.body.casualty,source:actorSource(c.service.traffic.world ?? {})};
    this.driving=true;
    this.stalled=0;
    c.go('escapeDrive');
    this.drive(0);
    c.service._homeward(u);
  }

  run(a,dt,ctx) {
    const c=this.crew;
    if (c.phase!=='cover') c.go('cover');
    if (distance(a,ctx)>20 && (c.service.peds._hidden?.(a.x,a.z,ctx.x,ctx.z) ?? distance(a,ctx)>150)) {
      this.remove(a);
      return;
    }
    if (!a.cover && !(a.retry>this.time)) {
      a.cover=cover(c,a,ctx);
      a.route=a.cover?.path;
      a.retry=this.time+1;
    }
    if (!a.cover || a.hiding) {
      recoil(a,.26);
      if (a.hiding && distance(a,ctx)<9) { a.hiding=false; a.cover=null; }
      return;
    }
    if (c.approach(a,a.cover.goal,dt,5.1)) {
      if (a.cover.hidden || distance(a,ctx)>65) a.hiding=true;
      else a.cover=null;
    }
  }

  step(dt,ctx) {
    this.time+=dt;
    const u=this.unit;
    if (u) {
      const v=u.car;
      if (v===ctx.car || !v.rescue) this.crew.service._yield(u);
      else if (!this.driver || dead(this.driver) || v.damage>=1 || v._rammedT>0 ||
               v.driver?.dead || u.boarding || !v.mesh?.parent) this.park();
    }
    for (const a of this.members) {
      if (dead(a)) {
        const pos=a.body.group.position;
        a.body.group.visible=true;
        a.fallenAt ??= this.time;
        const far=distance(pos,ctx);
        if (far>360 || (this.time-a.fallenAt>60 && far>20 &&
            (this.crew.service.peds._hidden?.(pos.x,pos.z,ctx.x,ctx.z) ?? far>150))) this.remove(a);
      } else if (this.time<.52) recoil(a,this.time);
      else if (!this.unit) this.run(a,dt,ctx);
      else if (this.driving) this.drive(dt);
      else this.returnToVan(dt);
    }
    return !this.members.size;
  }

  remove(a) {
    if (this.members.delete(a)) a.body.dispose();
  }

  dispose() {
    this.detach();
    for (const a of this.members) this.remove(a);
  }
}
