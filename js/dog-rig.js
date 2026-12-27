// Metres at unit breed size. The feet rest on y=0, forward is -z.
import { Matrix4, Vector3 } from 'three';
import { PLAYER_SCALE } from './config.js';
import { forecourt } from './pardubice-square.js';
import { pathEdge, edgeHeight } from './dog-ground.js';

export const JOINT = {
  chest: 0, hip: 1, neck: 2, head: 3, jaw: 4, eyes: 5, earL: 6, earR: 7,
  tail: 8, tip: 9, leg: 10, // elbow/stifle, wrist/hock, paw, repeated four times
};
export const POSE_SIZE = 22 * 16;

export function dogRig(breed) {
  const low = breed.key === 'low', small = breed.key === 'small', bull = !low && !small;
  const y = .43 - (1 - breed.leg) * .38;
  const front = -.205 * breed.long, rear = .223 * breed.long;
  const width = bull ? .142 : low ? .101 : .09;
  const neck = bull ? .107 : low ? .072 : .068;
  const hy = y + (low ? .157 : small ? .225 : .191);
  const hz = front - (small ? .166 : .193);
  const cheek = bull ? .124 : low ? .084 : .09;
  const muzzle = low ? .236 : bull ? .192 : .195;
  const collarY = y + (hy - y) * .57, collarZ = front + (hz - front) * .56;
  return { low, small, bull, y, front, rear, width, neck, hy, hz, cheek, muzzle, collarY, collarZ };
}

const chest = new Matrix4(), hip = new Matrix4(), neck = new Matrix4(), head = new Matrix4();
const tail = new Matrix4(), joint = new Matrix4(), turn = new Matrix4();
const anchor = new Vector3();
const { sin, cos, max, min } = Math;
const yardScale = 1/Math.hypot(1,forecourt.tilt);

// Rotate about a bind-space hinge, then inherit the parent's transform.
function hinge(m, x, y, z, parent) {
  const e = m.elements;
  m.setPosition(x - e[0]*x - e[4]*y - e[8]*z,
    y - e[1]*x - e[5]*y - e[9]*z, z - e[2]*x - e[6]*y - e[10]*z);
  return m.premultiply(parent);
}

// The granite field in pardubice-forecourt.js is laid on top of the
// mapped ways. Take only the missing part of the step on that rectangle.
export function pavingLift(x, z, groundY, world=globalThis.__atc?.world) {
  if (!world?.pernerka || !Number.isFinite(groundY)) return 0;
  const {tilt,across,depth} = forecourt;
  const dx = x-forecourt.x, dz = z-forecourt.z;
  const u = (-dx-tilt*dz)*yardScale, v = (tilt*dx-dz)*yardScale;
  if (u < -7*across || u > 5*across || v < 0 || v > 4*depth) return 0;
  const difference = world.terrain.heightAt(x,z)+.196-groundY;
  return difference>0 && difference<.3 ? difference : 0;
}

export function dogPose(rows, root, rig, d, time, seed, groundY=d.gy, floors=null) {
  const { y, front, rear, neck: r, hy, hz, low, small } = rig;
  const fall = d.fall ?? 0, alive = !d.dead && !fall;
  const sit = (d.sit ?? 0) * (1 - fall);
  const reach = alive ? (d.reach ?? 0) * (1 - sit) : 0;
  const g = alive ? d.gait : null;
  const phase = reach ? d.phase ?? 0 : 0, stride = reach * (low ? .18 : .31);
  const t = alive ? time + seed : 0;
  const bite = alive ? d.bite ?? 0 : 0, bark = alive ? d.bark ?? 0 : 0;
  const call = min(1,(1-bark)*7+.16) * min(1,bark*1.72);
  const effort = g?.effort ?? reach;
  const run = g?.run ?? 0, drive = g?.drive ?? 0;
  const alert = alive && (d.follow?.active || d.inside || d.incident) ? 1 : 0;
  const breath = alive ? sin(t*3.6 + .3*sin(t*1.1)) : 0;
  const bounce = -cos(phase*2-2.6) * reach;
  const bound = -cos(phase-1.08) * run;
  const look = alive ? d.head ?? 0 : -.24 * fall;
  const sniff = alive ? min(1, max(0, -look / .95)) : 0;
  const dip = .5*sniff*(1-cos(t*9+.5*sin(t*2.7)));
  // Weight transfers onto the hindquarters at push-off and onto the
  // forelegs when braking. The spine gathers as the hind feet come under.
  const roll = .015*reach*sin(phase) + .022*(g?.turn ?? 0)*reach;
  const heave = bounce*(.018-.008*run) + bound*.035;
  const rise = .006*breath + heave + .025*call - .025*bite + .021*drive
    - sniff*(low ? .018 : .061) + .008*dip;
  const drop = (y - (low ? .116 : .14)) * sit;
  const hips = -drop + .014*bounce - .027*bound - .029*drive - .013*call;
  const flex = .03*run*sin(phase-.4);
  const sway = .012*reach*sin(phase-.6) + .006*breath;
  chest.makeRotationZ(roll).multiply(turn.makeRotationX(.07*bound+.044*drive));
  hinge(chest,0,y,front,turn.identity());
  chest.elements[12]+=sway;
  chest.elements[13]+=rise;
  chest.elements[14]+=flex-.05*bite-.033*call;
  chest.toArray(rows,JOINT.chest*16);
  hip.makeRotationZ(-.64*roll).multiply(turn.makeRotationX(-.09*bound));
  hinge(hip,0,y,rear,turn.identity());
  hip.elements[12]-=sway*.65;
  hip.elements[13]+=hips;
  hip.elements[14]+=.023*sit-flex;
  hip.toArray(rows,JOINT.hip*16);

  const pitch = look * (low ? .79 : 1) + .24*call - .09*bite + .024*bounce
    - .07*bound - .12*run + .036*dip;
  const bend = .73 + sniff * (low ? .16 : .44);
  const glance = g?.look ?? 0;
  neck.makeRotationY(glance*.46).multiply(turn.makeRotationX(pitch*bend));
  hinge(neck, 0, y, front, chest);
  neck.elements[13] -= sniff * (low ? .039 : small ? .084 : .048);
  neck.elements[14] -= .046*bite + .038*sniff + .018*call;
  neck.toArray(rows, JOINT.neck * 16);
  const yaw = alive ? .064*sin(t*1.8) + sniff*.22*sin(t*4.6) + glance*.54 : 0;
  head.makeRotationY(yaw).multiply(turn.makeRotationX(pitch * (1.15-bend) + .011 * breath));
  head.multiply(turn.makeRotationZ(-roll*.72+.035*sin(t*2.37)*(1-reach)));
  hinge(head, 0, hy, hz, neck).toArray(rows, JOINT.head * 16);
  const pant = alive ? (.044 + effort*.24 + .046*alert) * (1 + sin(11*t+.45*sin(t))*.27) * (1-sniff) : 0;
  const open = max(pant, call*.72, bite*.66);
  hinge(joint.makeRotationX(-open), 0, hy-.044, hz-.055, head).toArray(rows, JOINT.jaw*16);
  const blink = alive ? max(0, 1 - Math.abs((t % 4.1) - 2) * 13) : 1;
  hinge(joint.makeScale(1, 1 - .95 * blink, 1), 0, hy+.017, hz, head).toArray(rows, JOINT.eyes*16);
  for (let i=0; i<2; i++) {
    const side = i ? 1 : -1;
    const flick = alive ? sin(t*17 + i) * max(0, sin(t*1.6+i)-.75) : 0;
    const swing = (sin(phase*2-.5) * reach * .16 + flick + .2*call + .21*run
      - .13*alert + .09*sniff + .12*side*glance) * (low ? 1.4 : .85);
    joint.makeRotationX(swing).multiply(turn.makeRotationZ(side * (.6 * swing - fall * .31)));
    hinge(joint, side * rig.cheek * .8, hy+.061, hz+.032, head).toArray(rows, (JOINT.earL+i)*16);
  }
  const wag = alive ? d.wag ?? 0 : 0;
  const beat = t * (small ? 13 : low ? 10 : 9) + .72*sin(t*2.5);
  const baseY = y + .064, baseZ = rear + .102;
  const carry = .21*sit + .4*fall + .19*sniff - .27*alert + .14*bound + .07*breath;
  tail.makeRotationY(wag*sin(beat)-.063*(g?.turn ?? 0)).multiply(turn.makeRotationX(carry));
  hinge(tail, 0, baseY, baseZ, hip).toArray(rows, JOINT.tail*16);
  joint.makeRotationY(wag*.82*sin(beat-1.1)).multiply(turn.makeRotationX(.18*bound+.13*call));
  hinge(joint, 0, baseY, baseZ + (small ? .074 : .14), tail).toArray(rows, JOINT.tip*16);

  for (let i=0; i<4; i++) {
    const back = i >= 2, sign = i === 0 || i === 3 ? 1 : -1;
    const side = i%2 ? 1 : -1, a = phase + (back ? .13 : 0);
    const foot = g?.feet?.[i];
    const lift = foot ? foot.lift*(1-sit) : max(0,-sign*cos(a))*reach*(low ? .082 : .135);
    const travel = foot ? foot.z*(1-sit) : sign*sin(a)*stride;
    const lateral = foot ? foot.x*(1-sit) : 0;
    const fold = back ? sit : 0;
    const offset = (JOINT.leg + i*3)*16;
    const relax = fall * (back ? .09 : -.092);
    const z=back ? rear : front;
    // Flex the stifle forward and the elbow back. Roll the toes off the
    // ground around the paw centre only during recovery.
    const tuck=lift*(back ? -.63 : .53);
    const bendY=(back ? hips : rise)*.63 + lift*.48;
    const bendZ=travel*.4 + tuck + relax*.46;
    const knee=back ? -.024 : .019;
    const angle=Math.atan2(-travel*.45-tuck,y*.49);
    hinge(joint.makeRotationX(angle+fold*1.04),0,y*.64,z+knee,turn.identity());
    joint.elements[12]+=side*.027*fold+lateral*.42;
    joint.elements[13]+=bendY;
    joint.elements[14]+=bendZ-.079*fold;
    joint.toArray(rows,offset);
    hinge(joint.makeRotationX(-angle*.56),0,y*.35,z+(back ? .038 : .012),turn.identity());
    joint.elements[12]+=side*.024*fold+lateral*.8;
    joint.elements[13]+=lift*.87-fold*.026+.2*(back ? hips*(1-fold) : rise);
    joint.elements[14]+=travel*.81 + lift*.29 - fold*.074 + relax*.73;
    joint.toArray(rows,offset+16);
    const toe = -(foot?.roll ?? 0)*(1-sit);
    joint.makeRotationX(toe).setPosition(side*.026*fold+lateral,lift,travel-fold*.144+relax);
    // Keep the translations at the paw centre for contact shadows.
    if (toe) {
      const centre=z+(back ? .014 : -.02);
      joint.elements[13]+=sin(toe)*centre;
      joint.elements[14]+=(1-cos(toe))*centre;
    }
    joint.toArray(rows,offset+32);
  }
  anchor.set(0, rig.collarY + r*.75, rig.collarZ + r*.78).applyMatrix4(neck);
  const paving = pavingLift(d.x,d.z,groundY);
  const edge = paving ? null : pathEdge(d,groundY);
  const lift = edge ? edgeHeight(edge,d.x,d.z)-groundY : paving;
  const scale = PLAYER_SCALE*d.breed.size;
  if (floors) floors.fill(lift/scale);
  if (edge && !fall) {
    const c=cos(d.h), s=sin(d.h);
    for (let i=0;i<4;i++) {
      const k=(JOINT.leg+3*i+2)*16;
      const x=((i%2 ? 1 : -1)*rig.width*(i>=2 ? .57 : .63)+rows[k+12])*scale;
      const z=((i>=2 ? rear+.014 : front-.02)+rows[k+14])*scale;
      const foot=edgeHeight(edge,d.x+c*x+s*z,d.z+c*z-s*x);
      const step=max(-.12,min(.12,(foot-groundY-lift)/scale));
      rows[k+13]+=step;
      rows[k-16+13]+=step*.84;
      rows[k-32+13]+=step*.42;
      if (floors) floors[i]+=step;
    }
  }
  if (lift) {
    // Both the ray test and the draw consume this same local pose. Apply
    // the world-space step along the dog's local up axis after the roll.
    const height = lift/scale;
    const dx = height*sin(fall*Math.PI/2), dy = height*cos(fall*Math.PI/2);
    for (let k=0;k<POSE_SIZE;k+=16) { rows[k+12]+=dx; rows[k+13]+=dy; }
    anchor.x+=dx;
    anchor.y+=dy;
  }
  return anchor.applyMatrix4(root);
}
