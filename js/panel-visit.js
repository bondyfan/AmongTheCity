import * as THREE from 'three';
import { planToWorld } from './interiors.js';
import { local } from './panel-plan.js';
import { makeCitizen } from './citizen.js';
import { archetypeAt } from './people.js';
import { PLAYER_SCALE } from './config.js';
import { clearSpot } from './resident-route.js';
import { panelSofa } from './resident-life.js';
import { poseResident, seatResident, releaseSeat } from './resident-pose.js';
import { tod } from './worldclock.js';

// Keep the number of shader lights constant, even while driving. Only the
// nearest two working fixtures on the visited floor have a live point light.
export class PanelVisit {
  constructor(scene) {
    this.ledger = new Map();
    this.lights = [0, 1].map(() => {
      const lamp = new THREE.PointLight(0xffedcd, 0, 5.6, 2);
      scene.add(lamp);
      return lamp;
    });
  }
  leave() {
    if (!this.house) return;
    this.house.invitation=null;
    this.arrivalFloor=null;
    this.house.leave();
    this.house = null;
    this.inside = false;
    this.eyeY = null;
    for (const light of this.lights) light.intensity = 0;
  }
  frame(camera, player, dt, yaw, pitch) {
    if (this.house?.ride || this.eyeY == null || Math.abs(this.eyeY - player.y) > 0.48) this.eyeY = player.y;
    this.eyeY += (player.y - this.eyeY) * (1 - Math.exp(-dt * 17));
    camera.position.set(player.pos.x, this.eyeY + 1.55, player.pos.z);
    camera.rotation.set(0.16 - pitch, yaw, 0, 'YXZ');
  }
  illuminate() {
    const h = this.house;
    if (!h) return;
    const pos = this.pos;
    const score = (b) => (pos.x - b.x) ** 2 + (pos.z - b.z) ** 2;
    // Keep the same light relative to the passenger across storey changes.
    // The landing lights must never shine through a closed metal door.
    const rider = h.ride || h.lights.find(l => l.target.d.cab && score(l) < 0.79)?.target.d.cab;
    let a = null,
      b = null;
    for (const lamp of h.lights) {
      const cab = lamp.target.d.cab;
      if (rider && cab !== rider) continue;
      if (cab && ((!cab.open && !cab.rider) || (Math.abs(cab.y - h.floor.y) > 1.65 && !cab.rider))) continue;
      if (score(lamp) > 36) continue;
      if (!a || score(lamp) < score(a)) {
        b = a;
        a = lamp;
      } else if (!b || score(lamp) < score(b)) b = lamp;
    }
    for (const [i, lamp] of [a, b].entries()) {
      const point = this.lights[i];
      if (!lamp) {
        point.intensity = 0;
        continue;
      }
      point.position.set(lamp.x, lamp.y - 0.14, lamp.z);
      point.color.setHex(lamp.target.d.room ? 0xffd69a : h.p.block.type === 'tower' ? 0xeaf5ff : 0xfff0cc);
      if (lamp.target.d.cab) point.color.setHex(0xfff2dc);
      point.intensity = lamp.target.d.cab ? 1.42 : (1 - score(lamp) / 36) * (lamp.target.d.room ? 5.2 : 7);
    }
  }
  step(dt, player, sim, yaw) {
    const pos = player?.pos;
    let m = null,
      inside = false;
    if (pos) {
      const inModel = sim.modelAt(pos.x, pos.z);
      if (inModel?.house && player.y < inModel.plan.top && player.y >= inModel.plan.y0 - 1.6) m = inModel;
      inside = !!m;
      if (!inModel) m = sim.nearestEntrance(pos.x, pos.z, 7);
    }
    const h = m?.house;
    if (h !== this.house) {
      this.leave();
      if (h) {
        this.house = h;
        if (this.ledger.restoreLifts) {
          this.ledger.restoreLifts(h);
          h.refresh();
        }
        h.relight = () => this.illuminate();
      }
    }
    this.inside = inside;
    if (!h) return;
    this.pos = pos;
    const fi = Math.max(0, Math.min(h.p.storeys - 1, Math.round((player.y - h.p.y0) / h.p.sH)));
    h.viewYaw = yaw;
    // Closed cabin doors hide the intermediate floors. No labels, furniture
    // or residents need to be created there while passing through.
    const transit = h.ride && h.ride.gate === 0 && h.ride.to !== fi;
    h.show(fi, !!m.interiorBuilt, !!transit);
    if (!m.interiorBuilt) sim._wantFull(m.f, true);
    h.step(dt, player, sim.occupants);
    this.illuminate();
    if (fi && h.detail && !h.ride && !m.damaged && !m.quiet) {
      if (this.arrivalFloor!==h.floor) {
        this.arrivalFloor=h.floor;
        this.arrivalHour=tod()*24;
      }
      this.populate(h, sim);
    }
  }
  populate(h, sim) {
    const { u,v } = local(h.p.fr, this.pos.x, this.pos.z);
    const distance=({door:d})=>(d.u-u)**2+(d.v-v)**2;
    const nearby = h.floor.units
      .filter((unit) => Math.abs(unit.door.u - u) < 12)
      .sort((a,b)=>distance(a)-distance(b))
      .slice(0, 6);
    for (const unit of nearby) {
      if (sim.homeReserved?.(h.m, unit.door)) continue;
      if (sim.occupants.some((o) => o.unit === unit)) continue;
      const d = unit.door,
        seed = (h.p.block.seed + Math.imul(d.num, 2654435761)) >>> 0;
      const hour=this.arrivalHour;
      if ((hour<6 || hour>=23) ? seed%3!==0 : hour>=8 && hour<17 && seed%4===0) continue;
      const roomId=sim.sharedResidents && h.m.f._id+':'+d.id;
      const hp=sim.sharedResidents?.health(roomId)??100;
      if (!hp) continue;
      const arch = archetypeAt(seed / 4294967296).key;
      const archetype = /á$/.test(d.name) ? 'f30' : /ovi$|í$/.test(d.name) ? arch : 'm30';
      const y = h.floor.y;
      const start=[unit.depth*.57,1.02,unit.depth-.96]
        .map(t=>planToWorld(h.p.fr,d.u,d.v+d.side*t,{}))
        .find(q=>clearSpot(h.m,q.x,q.z,y,.295));
      if (!start) continue;
      const {x,z}=start;
      const c = makeCitizen({ seed, indoors: true, archetype, style: { hat: null, top: 'hoodie' } });
      c.group.scale.setScalar(PLAYER_SCALE);
      c.group.position.set(x, y, z);
      sim.scene.add(c.group);
      const o={
        model: h.m,
        mesh: c.group, cit:c, hp, roomId, state:'walk',
        animate: c.walk,
        dispose: c.dispose,
        unit,
        fi: h.fi,
        x,
        y,
        z,
        vy: 0,
        heading: h.p.fr.yaw,
        walkT: 0,
        wait: seed % 4,
        tx: x,
        tz: z,
        speed: 0.88,
        flee: 0,
        stage: 0,
      };
      const seat=panelSofa(h,unit,seed);
      if (seat) {
        const edge=local(h.p.fr,seat.x,seat.z).u-.7;
        const aisle=planToWorld(h.p.fr,Math.max(d.u,edge),d.v+d.side*(unit.depth-1.41),{});
        if (clearSpot(h.m,aisle.x,aisle.z,y,.295)) {
          o.sofa={...seat,aisle};
          seatResident(o,o.sofa);
        }
      }
      sim.occupants.push(o);
      break; // dress at most one per frame
    }
  }
  // Alternate walks to the window and kitchen with pauses. On a knock,
  // walk to the inside of the correct door before answering the visitor.
  resident(o, dt) {
    const h = this.house,
      { door: d, depth } = o.unit;
    if (!h || h.m !== o.model || o.fi !== h.fi || h.ride) return false;
    const at = local(h.p.fr, this.pos.x, this.pos.z);
    if (Math.abs(d.u - at.u) > 13) return false;
    const door = h.read(d), responding = h.response?.d === d;
    if (o.seat) {
      if (responding) o.rising=true;
      const k=o.fold=Math.max(0,Math.min(1,(o.fold??1)+dt*(o.rising?-1:1)));
      const a=o.sofa.aisle, t=k*k*(3-2*k);
      o.x=a.x+(o.sofa.x-a.x)*t;
      o.z=a.z+(o.sofa.z-a.z)*t;
      poseResident(o,dt,k);
      if (k>0) return true;
      releaseSeat(o);
      o.rising=false;
      o.cit.standPose();
      o.tx=o.x; o.tz=o.z;
      o.wait=2;
    }
    if (o.attention && !responding) {
      const delta=Math.atan2(o.x-o.attention.x,o.z-o.attention.z)-o.heading;
      o.heading+=Math.atan2(Math.sin(delta),Math.cos(delta))*Math.min(1,dt*7);
      o.mesh.rotation.y=o.heading;
      o.cit.standPose();
      o.activity='alert';
      return true;
    }
    if (door.hp < 100 && !o.alarmed) {
      o.alarmed = true;
      o.wait = 10;
      const q = planToWorld(h.p.fr, d.u, d.v + (depth - 0.88) * d.side, {});
      o.tx = q.x;
      o.tz = q.z;
    }
    // Once the visitor crosses the threshold, leave the clear aisle in
    // front of them. Do not keep walking into the first-person camera.
    const visitor = (at.v - d.v) * d.side;
    const welcome = !o.alarmed && (responding || (door.open && Math.abs(at.u-d.u)<1.55 &&
      visitor > -2.5 && visitor < Math.min(2.5,depth)));
    if (o.sofa && !responding && !welcome && h.flat!==o.unit && !o.alarmed) {
      const a=o.sofa.aisle;
      if (Math.hypot(o.x-a.x,o.z-a.z)<.06) {
        seatResident(o,o.sofa,0);
        return true;
      }
      o.tx=a.x; o.tz=a.z;
    } else if (!responding && visitor > 0 && visitor < depth && Math.abs(at.u - d.u) < 1.08) {
      const current = (local(h.p.fr, o.x, o.z).v - d.v) * d.side;
      const back = visitor < 1.02 || (current > visitor && visitor < depth - 1.02);
      const q = planToWorld(h.p.fr, d.u, d.v + (back ? depth - 0.79 : 0.78) * d.side, {});
      o.tx = q.x;
      o.tz = q.z;
      o.wait = 2;
    } else if (responding || ((o.wait -= dt) <= 0 && Math.hypot(o.x - o.tx, o.z - o.tz) < 0.05)) {
      const target = responding ? 0.81 : ++o.stage % 2 ? depth - 0.86 : 1.04;
      const q = planToWorld(h.p.fr, d.u, d.v + target * d.side, {});
      o.tx = q.x;
      o.tz = q.z;
      o.wait = 2 + ((d.num + o.stage) % 6);
    }
    const dx = o.tx - o.x,
      dz = o.tz - o.z,
      dist = Math.hypot(dx, dz);
    const speed = o.alarmed ? 2.45 : responding ? 1.52 : o.speed;
    let step = Math.min(dist, dt * speed,.16);
    // Keep eye contact while clearing the threshold. In particular a
    // camera cut into the hall must not find the greeter walking away.
    const backstep = welcome && dx*(o.x-this.pos.x)+dz*(o.z-this.pos.z)>0;
    if (dist > 0.01) {
      const x=o.x+dx*step/dist,z=o.z+dz*step/dist;
      if (clearSpot(h.m,x,z,o.y,.285)) {
        o.x=x;
        o.z=z;
      } else {
        o.tx=o.x;
        o.tz=o.z;
        o.wait=1.6;
        step=0;
      }
      o.walkT += step * (backstep ? -1.6 : 1.6);
    }
    const moving=step>0 && dist>.01;
    const atWindow=(local(h.p.fr,o.x,o.z).v-d.v)*d.side>depth*.55;
    o.activity=responding?'answer':moving?'walking':atWindow?'window':'kitchen';
    const target =
      moving && !welcome
        ? Math.atan2(-dx, -dz)
        : responding || door.open
          ? Math.atan2(o.x - this.pos.x, o.z - this.pos.z)
          : atWindow ? Math.atan2(-d.side*h.p.fr.vx,-d.side*h.p.fr.vz) :
            Math.atan2(-h.p.fr.ux,-h.p.fr.uz);
    o.heading += Math.atan2(Math.sin(target - o.heading), Math.cos(target - o.heading)) * Math.min(1, dt * 7);
    o.mesh.position.set(o.x, o.y, o.z);
    o.mesh.rotation.y = o.heading;
    o.animate(o.walkT, moving ? 0.6 : 0, 0, moving ? speed : 0, backstep);
    return true;
  }
  dispose() {
    for (const light of this.lights) {
      light.removeFromParent();
      light.dispose();
    }
    this.ledger.clear();
  }
}
