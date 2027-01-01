import { Euler, MathUtils, Quaternion, Vector3 } from 'three';
import { crankTime, HOLD_MS } from '../ignition.js';
import { octaviaCabin } from '../octavia-display.js';
import { ignitionModel } from './ignition-model.js';

const { smoothstep, lerp } = MathUtils;
const v = new Vector3(), angles = new Euler(), z = new Vector3(0,0,1), twist = new Quaternion();
const bend = new Quaternion(), x = new Vector3(1,0,0);
const ALIGN = HOLD_MS-95, TURN = HOLD_MS+148, RUN = HOLD_MS+78, RETURN = 515;

export function mechanicalKey(car) {
  return !!car?.ignition && !car.armourKind && !car.armourModel && !car.proxy && !car.ai &&
    !car.hotwire && !car.scriptedIgnition && !car.theftAccess && !car.sinking && !car.gone &&
    !car.rocketWreck && !octaviaCabin(car.kind) && crankTime(car.kind)>0;
}

// Local first-person prop only. The real F hold, starter deadline and engine
// edges own the motion. There is no timer, second input handler or car state.
export class IgnitionHand {
  weight = 0;
  trigger = 0;
  glance = 0;
  pocket = new Vector3();
  flat = new Quaternion();
  axis = new Vector3();

  reset() {
    this.model?.group.removeFromParent();
    this.car = null;
    this.lookAway = false;
    this.weight = this.glance = 0;
  }

  mount(root, car, eye, cabin, now) {
    this.model ??= ignitionModel();
    const {group,housing,key} = this.model;
    root.add(group);
    this.key = key;
    this.car = car;
    this.last = now;
    this.state = car.ignition;
    this.time = this.state==='running' ? RUN : 0;
    this.release = this.time ? RETURN : 0;
    const {steering:wheel,spec} = cabin;
    const side = this.side = eye.x < 0 ? 1 : -1;
    this.elbow = car.kind==='rx7' ? 2.45 : 1.65;
    // Inboard of the rim, under the indicator stalk. Use the actual rim and
    // fascia, including the larger, flatter truck wheel and right-hand drive.
    housing.position.set(wheel.position.x+side*(spec.wheelR+.05),
      spec.beltY-(spec.g ? .177 : .215),spec.dashZ+.156);
    housing.rotation.set(-.26,side*.30,0,'YXZ');
    this.axis.set(0,0,1).applyQuaternion(housing.quaternion);
    // The cab-over rim sweeps backwards above the knee. Pick up the key
    // nearer the pocket opening so even its tip stays behind that sweep.
    this.pocket.set(eye.x+side*.155,eye.y-.426,eye.z-(spec.g ? .237 : .19));
    this.flat.setFromEuler(angles.set(-.59,side*.24,side*.95,'YXZ'));
  }

  update(root, car, eye, action, hold, now, manualLook) {
    const cabin = car?.mesh?.userData.cabin?.userData;
    if (!eye.driver || !cabin?.spec || !mechanicalKey(car)) {
      this.reset();
      return;
    }
    if (car!==this.car) this.mount(root,car,eye,cabin,now);
    const dt = Math.max(0,now-this.last);
    this.last = now;
    const state = car.ignition;
    // A brake pull or a weapon owns the hand until released. Never replay a
    // stale pickup afterwards. A running car still has its key in the lock.
    const busy = action?.weight && !action.phone;
    if (state==='cranking') {
      const elapsed = now - (car.fireAt-crankTime(car.kind));
      this.time = Math.min(TURN,HOLD_MS+Math.max(0,elapsed));
      this.release = 0;
    } else if (state==='running') {
      // The spring backs the key off the START detent before the fingers open.
      const since = now-car.fireAt;
      if (this.state==='cranking') this.release = Math.max(0, since);
      else if (hold>120) this.release = Math.min(this.release,RETURN*(1-smoothstep(hold,120,HOLD_MS)));
      else this.release = Math.min(RETURN,this.release+dt);
      this.time = lerp(TURN,RUN,smoothstep(this.release,0,125));
      if (hold>120 || since>RETURN || !car.fireAt) this.time = RUN;
    } else {
      if (this.state==='running') {
        // Only a deliberate stop has a hand on the key. A remote reset or
        // engine failure must not summon the hand from the wheel.
        this.time = this.release<RETURN ? RUN : 0;
      }
      this.release = 0;
      this.time = Math.max(hold,this.time-dt*1.25);
    }
    this.state = state;
    if (busy) {
      this.time = state==='off' ? 0 : RUN;
      this.release = RETURN;
    }
    this.pose();
    if (action?.phone && this.weight) {
      action.phone.cancel();
      action.phone = null;
      action.weight = 0;
    }
    if (!this.weight) this.lookAway = false;
    else if (manualLook || busy) this.lookAway = true;
    const target = this.lookAway ? 0 : smoothstep(this.time,125,345)*(1-smoothstep(this.release,165,RETURN));
    this.glance = Math.max(this.glance-dt/155,target);
  }

  pose() {
    const {housing,plug,key} = this.model;
    const t = this.time, back = this.release;
    const lift = smoothstep(t,350,ALIGN);
    const insert = smoothstep(t,ALIGN,HOLD_MS);
    const angle = this.side*(1.34-1.14*smoothstep(t,HOLD_MS,TURN));
    plug.position.copy(housing.position);
    plug.quaternion.copy(housing.quaternion).multiply(twist.setFromAxisAngle(z,angle));
    key.position.copy(housing.position).addScaledVector(this.axis,.102*(1-insert));
    key.position.lerp(this.pocket,1-lift);
    // Lift clear of the pocket seam and gear lever before entering the slot
    // on a straight line. The key stays rigidly pinched throughout the turn.
    const arc = Math.sin(Math.PI*lift);
    key.position.y += .094*arc;
    // The RX-7's high lever is beside the pocket. Lift vertically over it
    // before reaching across the tunnel.
    if (this.car.kind!=='rx7') key.position.x += this.side*.061*arc;
    key.quaternion.copy(this.flat).slerp(plug.quaternion,lift);
    this.bend = .53*(1-smoothstep(t,375,ALIGN));
    this.weight = smoothstep(t,135,326)*(1-smoothstep(back,228,RETURN));
    this.grasp = smoothstep(t,275,350)*(1-smoothstep(back,132,242));
    this.pitch = lerp(-.97,-.61,lift);
    this.yaw = -this.side*lerp(.46,.345,lift);
  }

  transfer(position, rotation, size) {
    const {key,side,weight} = this;
    // Pinch centre in the animated palm is (0,34,-47) mm. Keep the pad on
    // the same point of the fob across body sizes and both mirrored hands.
    const open = 1-this.grasp;
    bend.setFromAxisAngle(x,this.bend);
    v.set(0,-.034*size,.047*size).applyQuaternion(bend);
    v.z += .042;
    v.applyQuaternion(key.quaternion).add(key.position);
    v.x += side*.038*open;
    v.y += (this.release ? .026 : .066)*open;
    v.z += (this.release ? .063 : .024)*open;
    position.lerp(v,weight);
    const clear = Math.sin(Math.PI*weight);
    position.z += .058*clear;
    position.x += side*(.059*clear+.034*smoothstep(weight,0,.14)*(1-weight));
    rotation.slerp(bend.premultiply(key.quaternion),weight);
  }
}
