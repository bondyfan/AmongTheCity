import * as THREE from 'three';
import { SLOT } from './characters/skeletonmap.js';
import { CoverPose, coverOrigin, tuckGun } from './cover-pose.js';

import { makeGun, animateGun } from './gun-models.js';
export { makeGun, animateGun };

const down = new THREE.Vector3(0,-1,0), shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3(), fore = new THREE.Vector3(), to = new THREE.Vector3();
const upperQ = new THREE.Quaternion(), lowerQ = new THREE.Quaternion(), gripQ = new THREE.Quaternion();
const tilt = new THREE.Euler(), target = new THREE.Vector3();
const handQ = new THREE.Quaternion();
const sight = new THREE.Vector3(), grip = new THREE.Vector3(), support = new THREE.Vector3();
const braced = new THREE.Quaternion();

// Each avatar was bound with a different roll of the palm. Map the line
// from little finger to index to the top of the grip, fingers forward.
function palm(rig, side) {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1,0,0),Math.PI/2);
  if (!rig) return q;
  const h = rig.slotBone[SLOT['hand'+side]], fingers = [];
  let thumb;
  for (let i=0; i<rig.n; i++) {
    if (rig.parent[i] !== h || rig.boneSlot[i] >= 0) continue;
    const point = new THREE.Vector3().fromArray(rig.worldP,i*3);
    if (/thumb|finger0$/i.test(rig.names[i])) thumb = point;
    else fingers.push(point);
  }
  if (!thumb || fingers.length < 2) return q;
  fingers.sort((a,b)=>a.distanceToSquared(thumb)-b.distanceToSquared(thumb));
  const up = fingers[0].clone().sub(fingers.at(-1));
  const center = fingers.reduce((v,p)=>v.add(p),new THREE.Vector3()).divideScalar(fingers.length);
  const back = new THREE.Vector3().fromArray(rig.worldP,h*3).sub(center).normalize();
  const right = new THREE.Vector3().crossVectors(up,back).normalize();
  if (right.lengthSq() < .9) return q;
  up.crossVectors(back,right);
  return q.setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,up,back)).invert()
    .multiply(new THREE.Quaternion().fromArray(rig.worldQ,h*4))
    .multiply(new THREE.Quaternion().fromArray(rig.C,h*4).invert());
}

// Two bone IK in chest space. The elbow pole points down and out, mirrored
// across the body. The invisible driver wrist is distinct from the drawn
// avatar's socket. The same chain also drives the original lofted citizen.
function reach(arm, joint, sign, grip, rotation, tuck=0) {
  const wrist = joint.children[0];
  const u = -joint.position.y, f = -wrist.position.y;
  shoulder.set(arm.parent.position.x,0,0);
  to.copy(grip).sub(shoulder);
  const d = THREE.MathUtils.clamp(to.length(),Math.abs(f-u)+.001,u+f-.001);
  to.normalize();
  const along = (u*u+d*d-f*f)/(2*d);
  elbow.set((.59+.42*tuck)*sign,-1,.16-1.08*tuck);
  elbow.addScaledVector(to,-elbow.dot(to)).normalize().multiplyScalar(Math.sqrt(Math.max(0,u*u-along*along)));
  elbow.addScaledVector(to,along);
  fore.copy(to).multiplyScalar(d).sub(elbow).normalize();
  upperQ.setFromUnitVectors(down,elbow.normalize());
  lowerQ.setFromUnitVectors(down,fore);
  arm.quaternion.copy(arm.parent.quaternion).invert().multiply(upperQ);
  joint.quaternion.copy(upperQ).invert().multiply(lowerQ);
  wrist.quaternion.copy(lowerQ).invert().multiply(rotation);
}

export class Hands {
  models = [];
  saved = [];
  coverPose(player,dt,armed) {
    (this.cover ??= new CoverPose()).apply(player,dt,armed);
  }
  restore() {
    if (this.seated) {
      for (const {bone,q} of this.seated) bone.quaternion.copy(q);
      this.seated=null;
    }
    if (this.posed) for (const {bone,q} of this.saved) bone.quaternion.copy(q);
    this.cover?.restore();
    this.posed = false;
  }
  hide() {
    if (this.cover) this.cover.exit = null;
    if (this.current) this.current.root.scale.z=1;
    this.current?.root.removeFromParent();
    this.current = null;
  }

  model(weapon) {
    return this.models[weapon.slot] ??= makeGun(weapon.gun);
  }

  // The barrel follows the cabin, not the walking animation. Solve just
  // the outside arm in the passenger's chest frame, leaving the head free.
  gripSeat(body,model,side) {
    const j=body.parts, hand=side<0?'L':'R';
    const arm=j['arm'+hand], joint=j['elbow'+hand];
    if (this.gripArm!==arm) {
      this.gripArm=arm;
      this.gripPalm=palm(body.avatar?.rig,hand);
      this.gripBones=[arm,joint,joint.children[0]].map(bone=>({bone,q:bone.quaternion.clone()}));
    }
    this.seated=this.gripBones;
    for (const e of this.seated) e.q.copy(e.bone.quaternion);
    const {root}=model;
    root.getWorldPosition(target);
    j.chest.worldToLocal(target);
    target.y-=arm.parent.position.y;
    j.chest.getWorldQuaternion(handQ).invert().multiply(root.getWorldQuaternion(gripQ));
    target.add(to.set(0,-.015,.065).applyQuaternion(handQ));
    reach(arm,joint,side,target,handQ.multiply(this.gripPalm));
    body.fist?.(.74);
  }

  dispose() {
    this.hide();
    for (const model of this.models) model?.root.traverse(o=>{
      o.geometry?.dispose();
      o.material?.dispose();
    });
    this.models.length=this.saved.length=0;
    this.cover=null;
    this.body=null;
  }

  pose(player, weapon, pitch) {
    const body = player._cit, hand = body?.parts?.handR;
    if (!hand) return;
    const model = this.model(weapon);
    const long = model.long, k = weapon.reloadPhase;
    const dip = Math.sin(k*Math.PI), draw = weapon.draw/.24;
    const recoil = Math.min(1,weapon.kick*34);
    const j = body.parts;
    if (this.body !== body) {
      this.body = body;
      // Rest each thumb along the frame while curling the fingers around it.
      this.left = new THREE.Quaternion().setFromAxisAngle(down,-.31).multiply(palm(body.avatar?.rig,'L'));
      this.right = new THREE.Quaternion().setFromAxisAngle(down,.31).multiply(palm(body.avatar?.rig,'R'));
      this.saved = [j.armL,j.armR,j.elbowL,j.elbowR,j.elbowL.children[0],j.elbowR.children[0],j.head,j.chest]
        .map(bone => ({bone,q:bone.quaternion.clone()}));
    }
    for (const r of this.saved) r.q.copy(r.bone.quaternion);
    this.posed = true;
    // Keep the procedural stride. Idle gestures must never turn a shooter's
    // shoulders away from the sights or pull the support hand off the grip.
    if (body.human) body.state.kind = 'proc';
    body.fist?.(.78);
    const angle = pitch - .12*(1-weapon.zoom) - draw*.88 - dip*.43 + recoil*.08;
    const cover = player.cover, stance = cover ?? this.cover?.exit;
    const tuck = tuckGun(stance);
    const car = !!player._coverFace?.car || (!cover && !!stance);
    if (car) {
      j.head.rotateX(pitch*.56*(1-tuck));
      j.head.rotateZ(-.055*weapon.zoom);
    } else {
      j.head.rotation.set(THREE.MathUtils.lerp(pitch*.56,.31,tuck),-.055-.32*tuck,-.055*weapon.zoom);
    }
    if (!stance) j.chest.rotation.y *= .15;
    gripQ.setFromEuler(tilt.set(angle,0,dip*.52,'YXZ'));
    const scale = (body.headTop ?? 1.77)/1.77;
    // Bring a telescopic sight up to the face with both wrists. Keep
    // the same support spacing as the stock seats against the shoulder.
    const cheek = weapon.gun.scope && long ? weapon.zoom*(1-dip) : 0;
    const raise = .068*cheek*scale;
    const depth = (long ? .26-.037*cheek : .44)*scale-dip*.09-recoil*.04;
    const x = long ? .14-.055*cheek : .088;
    tilt.set(angle,0,0);
    const spacing = long ? Math.min(.205,model.grip-.07) : .034;
    grip.set(x,.04+raise,-depth).applyEuler(tilt);
    support.set(x-.058-dip*.05,(long ? .026+raise : .013)-dip*.23,-depth-spacing).applyEuler(tilt);
    if (stance) {
      // Stow across the chest. As the torso rolls out, compensate in both
      // wrists so the sights stay level and clear the same edge as the ray.
      const up = cover ? cover.blend-tuck : 0;
      if (up > 0) {
        // Pivot the stock down to the shoulder around the muzzle.
        const seat = car && long ? .085 : 0;
        braced.multiplyQuaternions(j.body.quaternion,j.torso.quaternion).multiply(j.chest.quaternion).invert()
          .multiply(handQ.setFromEuler(tilt.set(pitch+seat-draw*.88-dip*.43+recoil*.08,0,dip*.52)));
        j.chest.worldToLocal(sight.copy(coverOrigin(player)));
        sight.y -= j.armR.parent.position.y;
        const drop = seat ? (.045+depth-model.muzzle)*Math.sin(seat) : 0;
        target.set(car && long ? .122 : .018,-model.y-drop,-depth+.04).applyQuaternion(braced).add(sight);
        grip.lerp(target,up);
        gripQ.slerp(braced,up);
      }
      if (car) {
        // Keep both forearms in front of the ribs. Raise the muzzle
        // close to the shoulder until it can pass above the door.
        grip.lerp(target.set(long ? .09 : .055,-.12-.07*dip,-.3),tuck);
        tilt.set((long ? .56 : .77)-dip*.25,long ? 1.24 : 1.06,-.16,'YXZ');
      } else {
        grip.lerp(target.set(.13,-.086-.07*dip,-.21),tuck);
        tilt.set(-.32-dip*.25,1.14,-.16,'YXZ');
      }
      gripQ.slerp(handQ.setFromEuler(tilt),tuck);
      target.set(-.058-dip*.05,-.023-dip*.23,-spacing).applyQuaternion(gripQ).add(grip);
      support.lerp(target,stance.blend);
    }
    reach(j.armR,j.elbowR,1,grip,handQ.multiplyQuaternions(gripQ,this.right),car && !long ? tuck : 0);
    reach(j.armL,j.elbowL,-1,support,handQ.multiplyQuaternions(gripQ,this.left),car ? tuck : 0);
    if (this.current !== model) { this.hide(); this.current = model; }
    const {root} = model;
    if (root.parent !== hand) {
      hand.add(root);
      root.traverse(o => { o.layers.mask = hand.layers.mask; });
    }
    root.quaternion.copy(this.right).invert();
    root.rotateX(recoil*.1);
    root.position.set(-.018,0,-.085).applyQuaternion(root.quaternion);
    animateGun(model,weapon,recoil);
  }
}
