import * as THREE from 'three';
import { PassingGesture } from './pedestrian-gesture.js';
import { hash32, rnd01 } from './crowdsites.js';
import { PROP } from './pedprops.js';
import { DW } from './dwell.js';
import { fairOutside } from './outdoor-pauses.js';
import { witnessAge } from './theft/witness.js';

const ease = t => t <= 0 ? 0 : t >= 1 ? 1 : t*t*(3-2*t);
const adults = new Set(['m30','f30','m60','f60']);

export function actionFor(p, hour) {
  const spot = p.outside;
  if (!spot || p.state !== 'walk' || p.pose !== 1 || p.calm > 0 || p.fright || p.carried ||
      p.cit?.state?.actOn || p.sidestep || p.passStep || p.pauseWeight <= 0) return null;
  if (p.prop === PROP.PHONE) return 'phone';
  const n = rnd01(hash32(p.pid,p.pauseVisit,0xca11));
  if (p.prop || !adults.has(p.arch) || p.cit?.avatar?.kind === 'child' || !fairOutside(hour)) return 'look';
  if (spot.smoke && n < .24) return 'smoke';
  if (spot.kind === DW.WINDOW) return 'look';
  if (n < (spot.duration ? .66 : .31)) return 'phone';
  return n > .83 ? 'wait' : 'look';
}

function object(geometry,color,options) {
  const m = new THREE.Mesh(geometry,new THREE.MeshStandardMaterial({color,roughness:.65,...options}));
  m.renderOrder = 1;
  return m;
}

function handset() {
  const phone = object(new THREE.BoxGeometry(.012,.153,.075),0x212535);
  const lens = object(new THREE.BoxGeometry(.004,.033,.031),0x62697c);
  lens.position.set(.007,.048,-.018);
  phone.add(lens);
  return phone;
}

function cigarette() {
  const paper = object(new THREE.CylinderGeometry(.005,.005,.089,8),0xf5eddf);
  const tip = object(new THREE.CylinderGeometry(.0053,.005,.009,8),0xff7139,{emissive:0xcf4022});
  const filter = object(new THREE.CylinderGeometry(.0052,.0052,.023,8),0xad713b);
  tip.position.y = .046;
  filter.position.y = -.034;
  paper.add(tip,filter);
  return paper;
}

function watch() {
  const strap = object(new THREE.CylinderGeometry(.036,.035,.023,12),0x2d2627);
  strap.position.y = .022;
  const dial = object(new THREE.CylinderGeometry(.018,.02,.009,12),0xb9c8c9);
  dial.rotation.z = Math.PI/2;
  dial.position.x = -.036;
  strap.add(dial);
  return strap;
}

// Solve for the centre of the grip, using the shoulder, elbow and wrist
// lengths on this rig. Keep the elbow ahead of the ribs. Cache the answer
// for the duration of a call or the repeated lifts of the same hand.
function reach(body, phone) {
  const {armR,elbowR,chest,torso} = body.parts;
  const collar = armR.parent, scale = body.headTop/1.76;
  const l = -elbowR.position.y, fore = -elbowR.children[0].position.y+.09*scale;
  const goal = new THREE.Vector3(phone ? .15 : .042,phone ? 1.59 : 1.523,phone ? -.045 : -.177)
    .multiplyScalar(scale).sub(collar.position);
  goal.y -= torso.position.y + chest.position.y;
  const d = THREE.MathUtils.clamp(goal.length(),Math.abs(l-fore)+.01,l+fore-.01);
  const axis = goal.normalize(), along = (l*l-fore*fore+d*d)/(2*d);
  const upper = new THREE.Vector3(.32,-.53,-1);
  upper.addScaledVector(axis,-upper.dot(axis)).setLength(Math.sqrt(Math.max(0,l*l-along*along)));
  upper.addScaledVector(axis,along);
  const lower = axis.multiplyScalar(d).sub(upper);
  const x = new THREE.Vector3().crossVectors(upper,lower).normalize();
  const elbow = upper.angleTo(lower);
  const y = upper.normalize().negate(), z = new THREE.Vector3().crossVectors(x,y);
  const rotation = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x,y,z));
  rotation.premultiply(collar.quaternion.clone().invert());
  return { arm:new THREE.Euler().setFromQuaternion(rotation), elbow };
}

function hold(edit,w,lift) {
  const {armR,elbowR} = edit.body.parts;
  const {arm,elbow} = edit.reach;
  edit.set(armR,'x',.19+lift*(arm.x-.19),w);
  edit.set(armR,'y',.18+lift*(arm.y-.18),w);
  edit.set(armR,'z',.21+lift*(arm.z-.21),w);
  edit.set(elbowR,'x',.51+lift*(elbow-.51),w);
  const held = edit.held, phone = edit.kind==='phone';
  held.quaternion.copy(armR.parent.quaternion).multiply(armR.quaternion).multiply(elbowR.quaternion).invert();
  held.position.set(phone ? -.019 : .001,phone ? .044 : .018,phone ? .004 : -.032)
    .applyQuaternion(held.quaternion);
  held.position.y -= .09*edit.body.headTop/1.76;
  held.rotateX(phone ? .22 : -1.74);
  if (!phone) held.rotateZ(-.35);
}

function animate(edit,p,kind,callAge) {
  const {head,chest,armR,armL,elbowR,elbowL} = p.cit.parts;
  const t = callAge ?? p.pauseAge, seed = (p.pid >>> 0)%71;
  const w = callAge == null ? p.pauseWeight : ease(t/.64);
  const gaze = Math.tanh(2.4*Math.sin(.82*t+seed)) * Math.sin(.37*t+seed*.8);
  const nod = Math.sin(t*2.7+seed);
  const phone = kind === 'phone', smoke = kind === 'smoke';
  const period = 6.7+(seed%7)*.4, cycle = t % period;
  const lift = ease((cycle-.36)/.96)*ease((3.1-cycle)/.83);
  edit.set(head,'y',gaze*(phone ? .14 : smoke ? .2*(1-lift) : .59),w);
  edit.set(head,'x',.043*nod-(smoke ? .045*lift : .04),w);
  edit.set(chest,'y',gaze*.13,w);
  edit.set(chest,'z',.038*Math.sin(t*.85+seed),w);
  if (phone) {
    edit.set(head,'z',-.086,w);
    if (!p.prop) hold(edit,w,1);
    const talk = Math.max(0,Math.sin(t*1.6+seed));
    edit.set(armL,'x',.12+.31*talk,w);
    edit.set(elbowL,'x',.23+talk*.88,w);
    edit.set(armL,'z',-.15-.19*talk,w);
  } else if (smoke) {
    hold(edit,w,lift);
    const puff = edit.puff;
    if (puff) {
      const u = (cycle-2.85)/1.9;
      puff.visible = u > 0 && u < 1;
      if (puff.visible) {
        puff.position.set(.07*u+.034*Math.sin(6*u),-.03+.24*u,-.15-.23*u);
        puff.scale.set(.026+.087*u,.017+.098*u,.034+.099*u);
        puff.material.opacity = .22*(1-u)*ease(u*6)*w;
      }
    }
  } else if (kind === 'wait') {
    // Look down at the wrist, then back up the street.
    const peek = ease((cycle-1)/.8)*ease((3.4-cycle)/.75);
    edit.set(armR,'x',.27,peek*w);
    edit.set(armR,'z',.26,peek*w);
    edit.set(elbowR,'x',.42,peek*w);
    edit.set(armL,'x',.84,peek*w);
    edit.set(armL,'y',-.76,peek*w);
    edit.set(armL,'z',-.15,peek*w);
    edit.set(elbowL,'x',1.32,peek*w);
    edit.set(head,'x',-.51,peek*w);
  }
  if (edit.held) edit.held.scale.setScalar(ease(w*4)*p.cit.headTop/1.76);
}

// Only detailed rigs have hand sockets. The same schedule still places a
// distant walker in the idle row of the existing batch. Drop every attachment
// on a swap, interruption or departure, including before the next gait call.
export class OutdoorActions {
  constructor() {
    this.active = new Map();
    this.frame = 0;
  }
  update(walkers,focus,hour,choose=actionFor) {
    this.frame++;
    for (const p of walkers) {
      if (!p.cit?.parts || (p.x-focus.x)**2+(p.z-focus.z)**2 > 23**2) continue;
      const callAge = witnessAge(p);
      const kind = callAge != null ? 'phone' : p.outside && choose(p,hour);
      if (!kind) continue;
      let edit = this.active.get(p);
      if (edit && (edit.kind !== kind || edit.body !== p.cit)) {
        this.drop(p,edit);
        edit = null;
      }
      if (!edit) {
        edit = new PassingGesture();
        edit.body = p.cit;
        edit.kind = kind;
        this.active.set(p,edit);
        if (kind === 'wait') {
          edit.held = watch();
          p.cit.parts.handL.add(edit.held);
        }
        if (!p.prop && (kind === 'phone' || kind === 'smoke')) {
          edit.reach = reach(p.cit,kind === 'phone');
          edit.held = kind === 'phone' ? handset() : cigarette();
          p.cit.parts.handR.add(edit.held);
          if (kind === 'smoke' && p.cit.parts.headS) {
            edit.puff = object(new THREE.SphereGeometry(1,8,6),0xc7d1d8,{transparent:true,depthWrite:false});
            p.cit.parts.headS.add(edit.puff);
          }
        }
      }
      edit.restore();
      p.outdoorEdit = edit;
      edit.frame = this.frame;
      animate(edit,p,kind,callAge);
    }
    for (const [p,e] of this.active) if (e.frame !== this.frame) this.drop(p,e);
  }
  drop(p,edit) {
    edit.restore();
    p.outdoorEdit = null;
    for (const m of [edit.held,edit.puff]) if (m) {
      m.removeFromParent();
      m.traverse(o=>{o.geometry.dispose(); o.material.dispose();});
    }
    this.active.delete(p);
  }
  dispose() {
    for (const [p,e] of this.active) this.drop(p,e);
  }
}
