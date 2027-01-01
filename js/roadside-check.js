import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { eyeAnchor } from './vehicles.js';
import { bodyArch, driverArch } from './driver-voice.js';
import { entryDoor } from './carentry.js';
import { crossesCar, aroundCar } from './police-cover.js';
import { sameLevel } from './levelsep.js';
import { syllables, voiceToMouth } from './characters/mouth.js';

const distance = (a,b) => Math.hypot(a.x-b.x,a.z-b.z);
const ease = MathUtils.smoothstep;
const pulse = (t,a,b,c,d) => ease(t,a,b)*(1-ease(t,c,d));
const at = (car,x,z) => ({
  x:car.x+Math.cos(car.heading)*x+Math.sin(car.heading)*z,
  z:car.z-Math.sin(car.heading)*x+Math.cos(car.heading)*z,
});

// Keep real walking space at the patrol doors and along the checked car.
// Traffic sees deployed officers as blockers. A car already in the way
// (including one parked by the player) takes precedence over this scene.
function blocked(ctx,unit,a,b=a) {
  const {traffic,player,police}=ctx;
  const near = c => c && c!==unit.car && Math.abs(c.x-b.x)<20 && Math.abs(c.z-b.z)<20 &&
    sameLevel(unit.y,c.y) && crossesCar(c,a,b,.30);
  if (police.officers._blocked(b.x,b.z) || near(player.inCar)) return true;
  if (!player.inCar && sameLevel(unit.y,player.pos.y) && distance(b,player.pos)<.58) return true;
  for (const c of traffic.cars) if (near(c)) return true;
  for (const c of traffic.parkedHulls ?? []) if (near(c)) return true;
  return false;
}

export function doorsClear(ctx,unit) {
  return unit.car.patrolCrew?.members.every(r=>{
    const stand=entryDoor(unit.car,r.slot)?.stand;
    return stand && !blocked(ctx,unit,at(unit.car,stand.x,stand.z));
  }) ?? false;
}

// Seconds of the edited takes, including breaths, also used with voices off.
const lengths = {
  request:{m:3.85,f:3.37}, // Dobrý den, silniční kontrola. Váš řidičák, prosím.
  show:{m:2.74,f:3.38},    // Dobrý den. Moment... Tady je.
  return:{m:2.31,f:2.76},  // V pořádku. Můžete jet.
  flat:{m:3.75,f:3.78},    // Máte prázdné kolo. Pomalu ke kraji, prosím.
  bye:{m:2.03,f:2.25},     // Děkuju. Na shledanou.
};

export class RoadsideCheck {
  constructor(event) {
    this.event=event;
    this.ctx=event.ctx;
    const {car,unit}=event;
    this.officer=unit.car.patrolCrew.members[0];
    this.idle=this.officer.body.state;
    if (this.idle) {
      this.calm=this.idle.calm;
      this.idle.calm=true; // No unrelated fidgets during the conversation.
    }
    const officer=bodyArch(this.officer.body,'m30')[0];
    const driver=driverArch(car,event.driver.seed)[0];
    this.lines=['request','show',event.shot ? 'flat' : 'return','bye'].map((key,i)=>{
      const sex=i%2 ? driver : officer;
      return {key,name:'roadside/'+key+'-'+sex,seconds:lengths[key][sex],driver:!!(i%2)};
    });
    this.eye=eyeAnchor(car);
    this.side=Math.sign(this.eye.x);
    this.face=at(car,this.eye.x,this.eye.z);
    const x=this.side*(car.wid/2+.52);
    this.place=at(car,x,this.eye.z-.23);
    this.rear=at(car,x,car.len/2+.59);
    this.partner=at(car,-x,car.len/2+.59);
    this.weight=this.look=this.open=this.show=this.search=this.bend=this.mouth=0;
    this.time=this.approach=this.retreat=0;
    this.position=new Vector3();
    this.rotation=new Quaternion().setFromEuler(new Euler(.15,-this.side*1.22,-this.side*.42,'YXZ'));
    const panes=car.mesh.userData.carState.body.geometry.userData.panes;
    this.pane=panes?.findIndex(p=>p.view==='side');
    const heights=panes?.[this.pane]?.poly.map(p=>p[1]) ?? [];
    this.low=Math.min(...heights);
    this.high=Math.max(...heights);
  }

  dispose() {
    if (this.idle) this.idle.calm=this.calm;
    const r=this.officer;
    if (r.unit===this.event.unit && r.state==='cordon') r.body.mouth?.(0);
  }

  post(r,dt) {
    const {car,unit}=this.event;
    const target=r.slot ? this.partner : this.retreat ? this.rear : this.place;
    const to=aroundCar(car,r,target,this.ctx.police.officers._solid);
    const d=distance(to,r);
    const speed=d<.06 ? 0 : Math.min(2.35,3.8*d);
    if (!speed) return {...to,speed:0};
    const k=Math.min(1,speed*dt/d);
    const step={x:r.x+(to.x-r.x)*k,z:r.z+(to.z-r.z)*k};
    return {...to,speed:blocked(this.ctx,unit,r,step) ? 0 : speed};
  }

  heading(r) {
    return Math.atan2(r.x-this.face.x,r.z-this.face.z);
  }

  get glassTop() { return this.high-(this.high-this.low)*this.open; }

  update(dt,audio) {
    const {car,unit,elapsed}=this.event, r=this.officer;
    if (r.state==='down' || r.fist || r.free || r.unit!==unit || unit.mode!=='parked' ||
        car._door || Math.abs(car.speed)>.35 || distance(this.face,at(car,this.eye.x,this.eye.z))>.3 ||
        car.mesh.userData.carState.injured || elapsed>29) return false;
    const d=distance(r,this.place);
    if (this.retreat) {
      this.retreat+=dt;
      return distance(r,this.rear)>.15 && this.retreat<2.8;
    }
    if (!this.cues) {
      if (elapsed>10) return false;
      if (r.state!=='cordon' || d>2.65) return true;
      this.approach+=dt;
      this.open=ease(this.approach,.16,1.39);
      this.look=ease(this.approach,0,.76);
      if (this.open<1 || d>.14 || r.speed>.15 || Math.cos(this.heading(r)-r.heading)<.96) return true;
      // Allow a cold connection a short grace period. A disabled voice
      // channel or failed download must never hold the traffic queue.
      if (this.approach<4.2 && audio.loading(this.lines)) return true;
      const [ask,reply,permit,bye]=this.lines;
      reply.at=ask.seconds+.12;
      this.inspect=reply.at+reply.seconds;
      permit.at=this.inspect+1.6;
      bye.at=permit.at+permit.seconds+.1;
      this.end=bye.at+bye.seconds;
      ask.at=0;
      this.cues=this.lines.slice();
    }
    if (r.state!=='cordon' || d>.32 || Math.abs(r.y-car.y)>.62) return false;
    // Simulation steps are capped on a slow frame. While a recording
    // plays its clock owns the jaw, the hand and the next speaker's cue.
    const age=this.line && audio.elapsed();
    let t=age==null ? this.time+dt : this.line.at+age;
    if (this.cues.length && t>=this.cues[0].at) {
      this.line=this.cues.shift();
      t=this.line.at;
      audio.say(this.line.name,this.line.driver ? this.face : r,false);
    }
    this.time=t;
    const offset=t-this.line.at;
    this.mouth=offset<this.line.seconds ? voiceToMouth(audio.level() ?? syllables(offset)*.35) : 0;
    const start=this.lines[1].at, inspect=this.inspect;
    this.search=pulse(t,start+.18,start+.83,inspect-1.28,inspect-.54);
    this.show=pulse(t,inspect-1.24,inspect-.32,inspect+1.77,inspect+2.55);
    this.bend=pulse(t,inspect-.55,inspect+.25,inspect+1.12,inspect+1.72);
    this.look=(1-.81*this.search)*(1-ease(t,this.end-.23,this.end+.58));
    this.open=1-ease(t,this.end-.1,this.end+1.07);
    if (t>this.end+1.1) this.retreat=dt;
    return true;
  }

  // Officers._pose lays down the idle or walk first. Give the speaking
  // officer a free hand, then lean in to read the licence at the sill.
  pose(r) {
    if (r!==this.officer || !this.cues || this.retreat || !r.body.parts) return;
    const {head,chest,armL,elbowL,armR,elbowR}=r.body.parts;
    const t=this.time, nod=pulse(t,this.inspect+1.38,this.inspect+1.62,this.inspect+1.68,this.inspect+1.96);
    const gesture=pulse(t,.44,1.04,this.lines[1].at-.38,this.lines[1].at+.21)
      +pulse(t,this.inspect+1.94,this.inspect+2.47,this.lines[3].at-.48,this.lines[3].at+.16);
    const blend=pulse(t,0,.45,this.end-.4,this.end+.5);
    r.body.mouth?.(this.line.driver ? 0 : this.mouth);
    chest.rotation.x-=.09*blend+.2*this.bend;
    head.rotation.x-=.23*blend+.19*this.bend+.14*nod;
    const left=this.side<0;
    (left ? armL : armR).rotation.x+=gesture*(.48+.09*Math.sin(t*5));
    (left ? elbowL : elbowR).rotation.x+=gesture*(1.15+.14*Math.sin(t*4.8));
  }

  // Called before the original seated rig solves both hands. The inside
  // hand stays on the wheel. The outside hand comes up from the lap.
  driverPose(rig) {
    const {cit,spec}=rig, {torso,chest,head}=cit.parts;
    const turn=-this.side*this.look;
    cit.sitPose(1,1);
    torso.rotation.y=.18*turn;
    chest.rotation.y=.16*turn;
    chest.rotation.x-=.11*this.look;
    head.rotation.y=1.04*turn;
    head.rotation.x+=.12*this.look-.58*this.search-.14*this.show;
    if (this.line?.key==='bye') head.rotation.x-=.19*pulse(this.time-this.line.at,0,.22,.33,.61);
    cit.mouth?.(this.line?.driver ? this.mouth : 0);
    this.weight=this.cues ? pulse(this.time,this.lines[1].at+.18,this.lines[1].at+.83,this.inspect+2.02,this.inspect+2.64) : 0;
    this.tuck=.32+.91*this.show;
    this.position.set(this.side*(spec.dw-.17+.19*this.show),
      spec.beltY-.21+.39*this.show,this.eye.z-.13);
    return this;
  }

  transfer(position,rotation) {
    position.lerp(this.position,this.weight);
    rotation.slerp(this.rotation,this.weight);
  }
}
