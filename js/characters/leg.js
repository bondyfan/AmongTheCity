import {Matrix4,Quaternion,Vector3} from 'three';
import {SLOT} from './skeletonmap.js';

const axis = new Vector3(), bend = new Vector3(), u = new Vector3(), v = new Vector3();
const top = new Vector3(), middle = new Vector3(), end = new Vector3(), q = new Quaternion();
const mat = new Matrix4();
function transform(out, from, to, rotation) {
  return out.makeRotationFromQuaternion(rotation)
    .setPosition(v.copy(from).applyQuaternion(rotation).negate().add(to));
}
function align(out, a, b, A, B) {
  q.setFromUnitVectors(u.subVectors(b,a).normalize(),v.subVectors(B,A).normalize());
  transform(out,a,A,q);
}

// The clip provides the knee pole. Near full extension it is unstable, so
// blend it towards anatomical forward before solving the two rigid links.
export function solveLeg(f, lift, mix) {
  const {hip,knee,ankle,target,turn,upper,lower,shoe} = f;
  top.copy(hip); top.y += lift;
  end.copy(target);
  axis.subVectors(end,top);
  const a=hip.distanceTo(knee), b=knee.distanceTo(ankle);
  const d=Math.min(a+b-.00001,Math.max(Math.abs(a-b)+.02,axis.length()));
  axis.normalize();
  end.copy(top).addScaledVector(axis,d);
  const along=(a*a+d*d-b*b)/(2*d);
  const away=Math.sqrt(Math.max(0,a*a-along*along));
  u.subVectors(ankle,hip).normalize();
  bend.subVectors(knee,hip);
  bend.addScaledVector(u,-bend.dot(u));
  bend.z=Math.min(-.018,bend.z);
  bend.addScaledVector(axis,-bend.dot(axis)).normalize();
  middle.copy(top).addScaledVector(axis,along).addScaledVector(bend,away);
  // Fade corrections, including the pole adjustment, into the recorded pose.
  if (mix<1) {
    middle.lerp(knee,1-mix);
    end.lerp(ankle,1-mix);
    top.lerp(hip,1-mix);
    turn.slerp(q.identity(),1-mix);
  }
  align(upper,hip,knee,top,middle);
  align(lower,knee,ankle,middle,end);
  transform(shoe,ankle,end,turn);
}

export function linkTable(rig, legs) {
  const bySlot = [];
  for (let i=0;i<2;i++) {
    const k = i ? SLOT.upperLegR : SLOT.upperLegL, leg = legs[i];
    bySlot[k] = leg.upper;
    bySlot[k+1] = leg.lower;
    bySlot[k+2] = bySlot[k+3] = leg.shoe;
  }
  const link=[];
  for (let i=0;i<rig.n;i++) link.push(bySlot[rig.boneSlot[i]] ?? link[rig.parent[i]]);
  return link;
}

export function adjustSkin(buffer,n,lift,links) {
  for (let i=0;i<n;i++) {
    const t=links?.[i];
    if (t) mat.fromArray(buffer,i*16).premultiply(t).toArray(buffer,i*16);
    else buffer[i*16+13]+=lift;
  }
}
