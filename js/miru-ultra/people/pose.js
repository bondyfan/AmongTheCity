import { Euler, MathUtils, Matrix4, Quaternion, Vector3 } from 'three';
import { tailored } from './tailor.js';
import { SEAT_H } from '../../furniture.js';
import { displaySkin, fingers, inherit, reach, sampleJoints } from './palette.js';

const target = new Vector3(), pole = new Vector3(), along = new Vector3(), palm = new Vector3();
const rotation = new Quaternion(), angles = new Euler(0,0,0,'YXZ');
const { smoothstep } = MathUtils;
function tilt(j, pitch, yaw, roll) {
  j.q.premultiply(rotation.setFromEuler(angles.set(pitch,yaw,roll)));
}

// Figure space is in bind metres, with -Z forward. Transfer the load to
// the right hip, counter-rotate the shoulders, keep both planted ankles.
function stand(rig, w, t, coat) {
  const hip = rig.get('hips'), spine = rig.get('spine');
  const breath = Math.sin(1.62*t), sway = Math.sin(.71*t);
  const x = .062 + .011*sway;
  hip.p.x += x*w;
  hip.p.y -= .015*w;
  tilt(hip,0,-.076*w,.071*w);
  for (const j of rig.torso) {
    const k = smoothstep(j.rest.y,spine.rest.y-.09,rig.get('chest').rest.y);
    j.p.sub(hip.from).applyEuler(angles.set(-.04*w,.13*k*w,-.042*k*w)).add(hip.p);
    tilt(j,(-.04+.012*breath)*w,.13*k*w, (.044-.119*k)*w);
  }
  const chest = rig.get('chest');
  for (const arm of rig.arms) {
    const { sign:s, shoulder, elbow, hand, knee, ankle } = arm;
    inherit(arm.hip,hip);
    reach(arm.hip,knee,ankle,ankle.from,pole.set(s*.23,0,-1),w);
    const clavicle = rig.get(s>0 ? 'clavicleR' : 'clavicleL');
    inherit(clavicle,chest);
    inherit(shoulder,chest);
    shoulder.p.y += (.004*breath-.005)*w;
    // The heels of the palms rest just above the waistband. The fingers
    // wrap forward while the elbows point out and slightly behind.
    const width = Math.max(.156,Math.abs(shoulder.rest.x)*.83) + (coat ? .021 : .008);
    const left = s<0;
    target.set(hip.p.x+s*(width+(left ? .012 : .017)),hip.from.y+.146+s*.022+.004*breath,left ? .123 : .087);
    reach(shoulder,elbow,hand,target,pole.set(s,0,.57+.07*sway),w);
    if (left) {
      // The left palm follows the curve of the back pocket, while the
      // thumb of the other hand hooks towards the back of the belt.
      fingers(arm,along.set(.77,-.63,.18),palm.set(.34,.08,-1),.101+.011*breath,w);
    } else fingers(arm,along.set(-.08,-.56,-.86),palm.set(-1,.08,.16),.081+.012*breath,w);
  }
}

const phoneOffset = new Vector3(), phoneMatrix = new Matrix4(), scale = new Vector3();
function call(arm, head, mesh, phone, w) {
  // Pose the existing handset against the right ear. The simulation owns
  // its hand socket. Only the handset's draw matrix changes this frame.
  const center = phoneOffset.set(.087,1.574,.019).sub(head.rest).applyQuaternion(head.q).add(head.p);
  target.set(.048,-.078,-.027).applyQuaternion(head.q).add(center);
  reach(arm.shoulder,arm.elbow,arm.hand,target,pole.set(.78,-1.23,-.81),w);
  along.set(-.20,.93,.35).applyQuaternion(head.q);
  palm.set(-1,-.18,.08).applyQuaternion(head.q);
  fingers(arm,along,palm,.112,w);
  if (!phone) return;
  rotation.setFromEuler(angles.set(.39,0,.049)).premultiply(head.q);
  scale.copy(phone.scale);
  target.set(.016,.085,.004).multiply(scale).applyQuaternion(rotation).add(center);
  phoneMatrix.compose(target,rotation,scale).premultiply(mesh.matrixWorld);
  const v = phone.matrixWorld.elements, goal = phoneMatrix.elements;
  for (let i=0;i<16;i++) v[i] += (goal[i]-v[i])*w;
}

function lap(arm, high, phone, t, w) {
  const s = arm.sign, near = s<0;
  // A free hand laid across one thigh, or one hand over the other.
  target.set(phone ? -.111 : s*.091,high+(phone ? .184 : near ? .193 : .223),
    (phone ? -.193 : near ? -.208 : -.19) + .005*Math.sin(t));
  reach(arm.shoulder,arm.elbow,arm.hand,target,pole.set(s*.63,-1,.58),w);
  along.set(-s*(phone ? .31 : .78),near ? -.18 : -.28,phone ? -.94 : -.67);
  fingers(arm,along,palm.set(.24*s,-1,.05),near ? .087 : .097,w);
}

function seated(rig, w, t, cit, ped, phone, mesh, pose) {
  const hip = rig.get('hips'), head = rig.get('head');
  const scale = cit.group.scale.x * mesh.scale.x;
  const floor = (ped.sitDrop ?? .335)/scale;
  const seat = floor + SEAT_H/scale;
  const caller = cit.prop === 'phone';
  const breath = Math.sin(t*1.6);
  hip.p.y += (seat+.168-hip.from.y)*w;
  hip.p.z += (caller ? .025 : -.013)*w;
  for (const j of rig.bones) {
    if (j === hip) continue;
    inherit(j,hip);
  }
  const spine = rig.get('spine'), chest = rig.get('chest');
  tilt(spine,(caller ? -.092 : -.235)*w, (caller ? .075 : -.13)*w,.016*breath*w);
  for (const j of rig.bones) {
    if (j.rest.y>spine.rest.y && j!==spine) inherit(j,spine);
  }
  tilt(head,.11*w+pose.y,pose.x*(caller ? .6 : 1),.023*breath*w);
  if (cit.avatar.jaw>=0) inherit(rig.bones[cit.avatar.jaw],head);
  for (const arm of rig.arms) {
    const { sign:s, ankle, knee, toes } = arm;
    inherit(arm.hip,hip);
    const near = s<0;
    // One visitor tucks a foot under the seat. The other sets her feet
    // at a diagonal, the nearer shoe half a length further forward.
    const x = caller ? (near ? -.068 : .123) : (near ? -.191 : -.029);
    const z = caller ? (near ? -.476 : -.249) : (near ? -.392 : -.542);
    target.set(x,floor+ankle.rest.y+.029,z);
    reach(arm.hip,knee,ankle,target,pole.set(caller ? s*.045 : -.19,.81,-1),w);
    ankle.q.slerpQuaternions(ankle.base,rotation.setFromEuler(angles.set(0,caller ? s*.17 : .32+s*.15,0)),w);
    toes.p.subVectors(toes.rest,ankle.rest).applyQuaternion(ankle.q).add(ankle.p);
    toes.q.copy(ankle.q);
    const clavicle = rig.get(near ? 'clavicleL' : 'clavicleR');
    inherit(clavicle,chest);
    inherit(arm.shoulder,chest);
    if (caller && !near) call(arm,head,mesh,phone,w);
    else lap(arm,seat,caller,t,w);
  }
}

function relaxed(player, cit) {
  return player?._cit === cit && player.grounded && !player.inCar && !player.bike && !player.ragdoll &&
    !player.jumped && !(player.landT>=0) && !player.aimLock && player.held == null && !player.doorAnim &&
    !player.boarding && !player.vault && !player.swimming && !player.exiting && !cit.prop &&
    !cit.clothes?.hat && !cit.clothes?.scarf;
}

export function posing(cit, ped, surfaces, pose) {
  const { avatar, state } = cit, mesh = surfaces[0].mesh;
  if (avatar.kind !== 'adult' || (ped && (avatar.id !== 'f02' || (cit.prop && cit.prop !== 'phone')))) return;
  const rig = sampleJoints(avatar.rig);
  if (!rig || cit.clothes?.hat || cit.clothes?.scarf) return;
  const shapes = surfaces.map(s=>tailored(s.mesh));
  const body = displaySkin(mesh);
  const head = surfaces[1] && displaySkin(surfaces[1].mesh);
  const headOrder = surfaces[1]?.mesh.renderOrder;
  const phone = cit.prop === 'phone' && cit.parts.handR.children[0];
  const order = phone?.renderOrder;
  if (phone) phone.renderOrder = mesh.renderOrder+1;
  let time = 0, weight = 0, last;
  surfaces[0].resolve = () => {
    body.copy();
    const w = weight;
    if (!w || state.actOn || state.kind === 'proc' || state.far) return;
    rig.read(body.skin.boneMatrices);
    if (ped) seated(rig,w,time,cit,ped,phone,mesh,pose);
    else stand(rig,w,time,!!cit.clothes?.coat);
    rig.write(body.skin.boneMatrices);
  };
  if (head) {
    surfaces[1].mesh.renderOrder = mesh.renderOrder+1;
    // Character creator heads have their own bind matrices. Apply just
    // the change from the body palette, matched by bone name.
    const map = cit.headAvatar.rig.names.map(n=>avatar.rig.names.indexOf(n));
    const a = new Matrix4(), b = new Matrix4();
    surfaces[1].resolve = () => {
      head.copy();
      if (!weight) return;
      for (let i=0;i<map.length;i++) {
        const k = map[i];
        if (k<0) continue;
        a.fromArray(body.source.boneMatrices,k*16).invert();
        a.premultiply(b.fromArray(body.skin.boneMatrices,k*16));
        a.multiply(b.fromArray(head.source.boneMatrices,i*16)).toArray(head.skin.boneMatrices,i*16);
      }
    };
  }
  return {
    update(frame, amount) {
      time = frame.now*.001;
      if (ped) {
        weight = ped.pose===2 && ped.state==='walk' && state.kind==='sit' && !state.actOn
          ? amount * smoothstep(state.sitK,.76,.995) : 0;
      } else {
        const dt = last == null ? 0 : Math.min(.09,time-last);
        const idle = state.kind==='idle' && state.v<.12 && cit.clipKey==='idle';
        const k = idle ? 1-Math.exp(-5.4*dt) : 1-Math.exp(-16*dt);
        weight += ((idle ? amount : 0)-weight)*k;
        // The handset already follows the solved wrist. The idle stance
        // must not lower just the visible arm while the phone stays up.
        if (!relaxed(frame.player,cit) || state.phoneGrip || state.actOn || (state.kind!=='idle' && state.kind!=='move') ||
            weight<.001 || !amount) weight=0;
        last=time;
      }
      for (const shape of shapes) shape?.show(amount>.68 && (!ped || weight>.2));
      return weight;
    },
    dispose() {
      if (phone) {
        phone.renderOrder = order;
        phone.updateWorldMatrix(true,false);
      }
      if (head) surfaces[1].mesh.renderOrder = headOrder;
      for (const shape of shapes) shape?.dispose();
      body.dispose();
      head?.dispose();
    },
  };
}
