import { PLAYER_SCALE } from './config.js';
import { seatX, SIT_DROP } from './seating.js';
import { seatAnchor, cabinSpec, detachCabin } from './vehicles.js';
import { setDriver, setPassenger, shutDoors } from './cardoor.js';
import { driverOf } from './shot-driver.js';
import { entryDoor, entryStep, exitStep, doorStep } from './carentry.js';

function anchor(car,slot) {
  const a=seatAnchor(car,slot);
  return {...a,x:seatX(a.x)};
}

function doorPoint(car,slot) {
  const {stand}=entryDoor(car,slot);
  return {across:stand.x,along:-stand.z};
}

// Only a dispatched roadside check reserves its crew from the approach.
// The two records, including their health and bodies, stay with this hull
// through recall, a new assignment and the drive back into traffic.
export class PatrolCrew {
  constructor(car,members,scene) {
    this.car=car;
    this.members=members;
    this.scene=scene;
    this.seats=[null,null];
    this.motion=null;
    car.patrolCrew=this;
    car.crewIds=members.map(r=>r.casualty);
    for (const r of members) this.sit(r);
  }

  sit(r) {
    const {car}=this, body=r.body, a=anchor(car,r.slot);
    // StreetCrew visits seated bodies only with the detailed cabin. At
    // distance the glass uses these same two people's portrait keys.
    body.group.removeFromParent();
    body.group.scale.setScalar(PLAYER_SCALE);
    body.group.rotation.set(0,0,0);
    body.group.position.set(a.x,a.y-SIT_DROP,a.z);
    body.setLod?.('near');
    body.sitPose(1,r.slot ? .52 : 1);
    // The driver's rig fits the cushion at render time. Fit the passenger
    // here and keep exactly this hip height across both door animations.
    if (r.slot && body.human) {
      const hip=SIT_DROP/PLAYER_SCALE-body.parts.legL.position.y;
      const roof=(cabinSpec(car.kind).linerY-.026-a.y+SIT_DROP)/PLAYER_SCALE-body.headTop;
      r.seatLift=Math.min(hip,roof);
      body.parts.body.position.y=r.seatLift;
    }
    if (body.servicePistol) body.servicePistol.visible=false;
    r.state='aboard';
    r.sees=false;
    r.speed=r.aimK=r.cuffT=0;
    this.seats[r.slot]=body;
    if (r.slot) setPassenger(car,body);
    else {
      const driver=driverOf(car);
      if (driver.hp!==r.hp) {
        driver.hp=r.hp;
        car.driver=driver;
      }
      setDriver(car,undefined);
    }
  }

  deploy(count,doors) {
    let n=0;
    for (const r of this.members) {
      if (r.state!=='aboard' || n>=count) continue;
      const door=doorPoint(this.car,r.slot);
      if (doors && !doors.some(d=>d.across*door.across>0)) continue;
      r.door=door;
      r.state='exit';
      r.recalled=false;
      n++;
    }
    return n;
  }

  recall(r) {
    if (r.state==='exit') {
      // The second officer may still be waiting inside. Only finish a
      // step that has actually begun, then walk back through the door.
      if (this.motion?.record===r) r.recalled=true;
      else r.state='aboard';
    } else if (r.state!=='enter' && r.state!=='aboard') r.state='back';
  }

  // If the driver fell after the partner boarded, get out again and walk
  // round the bonnet. Never move a seated passenger across the console.
  coverDriver() {
    const [driver,partner]=this.members;
    if (driver.state!=='down' || !partner || partner.state==='down') return;
    if (partner.state==='aboard') {
      partner.state='exit';
      partner.recalled=true;
    } else if (partner.state==='back' && partner.slot===1) {
      partner.slot=0;
      partner.door=doorPoint(this.car,0);
      this.members.reverse();
      this.car.crewIds.reverse();
      if (this.car.driver) this.car.driver.casualty=partner.casualty;
    }
  }

  // The merged body has one moving door cutout. Keep the other person
  // seated or standing at their own handle until the latch is shut.
  begin(r,leaving) {
    const {car}=this, seat=r.slot, body=r.body;
    const door=entryDoor(car,seat), a=anchor(car,seat);
    const actor={mesh:body.group,_cit:body,_sit:body.sitPose,_stand:body.standPose,pos:{},
      _finishBoard() { this.inCar=car; }};
    const step={veh:car,door,seat,t:0,phase:leaving?'open':'reach'};
    if (seat && body.human) step.seatLift=r.seatLift;
    const c=Math.cos(car.heading), s=Math.sin(car.heading);
    if (leaving) {
      this.seats[seat]=null;
      if (seat) setPassenger(car,null);
      else {
        r.hp=car.driver?.hp ?? r.hp;
        setDriver(car,null);
      }
      this.scene.add(body.group);
      step.ax=a.x;
      step.fx=car.x+c*a.x+s*a.z;
      step.fy=car.y+a.y-SIT_DROP;
      step.fz=car.z-s*a.x+c*a.z;
    } else {
      r.state='enter';
      r.gen++; // Retire handles from combat on foot before crossing the sill.
      step.sx=(r.x-car.x)*c-(r.z-car.z)*s;
      step.sz=(r.z-car.z)*c+(r.x-car.x)*s;
      step.sy=r.y-car.y;
      step.fromH=r.heading;
    }
    r.sees=false;
    r.speed=r.aimK=0;
    this.motion={record:r,actor,step,a,leaving};
  }

  advance(r,dt,officers) {
    const {car}=this;
    if (!this.motion) this.begin(r,true);
    const {record,actor,step,a,leaving}=this.motion;
    if (record!==r) return;
    const elapsed=dt*1.35;
    if (actor.doorAnim) {
      // The collision solver can still nudge a stationary patrol.
      if (!leaving) {
        const c=Math.cos(car.heading), s=Math.sin(car.heading);
        actor.mesh.position.set(car.x+c*a.x+s*a.z,car.y+a.y-SIT_DROP,car.z-s*a.x+c*a.z);
        actor.mesh.rotation.y=car.heading;
      }
      if (doorStep(actor,elapsed)) return;
      this.close();
      if (leaving) {
        r.state=r.recalled ? 'back' : 'cover';
        r.body.standPose();
      } else this.sit(r);
      return;
    }
    if (leaving) {
      const c=Math.cos(car.heading), s=Math.sin(car.heading), {stand}=step.door;
      step.toH=car.heading;
      step.tx=car.x+c*stand.x+s*stand.z;
      step.tz=car.z-s*stand.x+c*stand.z;
      const ground=officers._ground(step.tx,step.tz,car.y);
      step.ty=Math.abs(ground-car.y)<.65 ? ground : car.y;
      exitStep(actor,step,elapsed);
    } else entryStep(actor,step,elapsed,a);
    const p=actor.mesh.position;
    r.x=p.x; r.y=p.y; r.z=p.z; r.heading=actor.heading;
  }

  close() {
    if (!this.motion) return;
    shutDoors(this.car);
    detachCabin(this.car);
    this.motion=null;
  }

  dispose() {
    this.close();
    this.car.patrolCrew=null;
    setPassenger(this.car,null);
    for (const r of this.members) {
      const b=r.body;
      b.setLod?.(null);
      b.group.scale.setScalar(1);
      if (b.group.parent!==this.scene) this.scene.add(b.group);
    }
  }
}
