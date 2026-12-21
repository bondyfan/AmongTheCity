import * as THREE from 'three';
import { avatar, avatars } from '../../characters/avatars.js';
import { makeHuman } from '../../characters/human.js';
import { PLAYER_SCALE } from '../../config.js';
import { BASE, H, front, worldAt } from '../plan.js';
import { units } from '../units.js';
import { apron } from './apron.js';
import { studio } from './geometry.js';

const unit = units.find(t => t.id === 181);
const { point } = studio({}, front(unit), 0);
export const floor = BASE + H*unit.level;
export function location(x,z,h = 0) {
  const [u,v] = point([x,z,h]), q = worldAt(u,v);
  return new THREE.Vector3(q.x,floor+h,q.z);
}
const profiles = [
  ['m05','Adam'], ['f17','Nela'], ['m12','David'],
  ['m07','Matěj'], ['m04','Dan'], ['f02','Eva'],
];
const down = new THREE.Vector3(0,-1,0);
const { smoothstep } = THREE.MathUtils;
const v = new THREE.Vector3(), q = new THREE.Quaternion(), inv = new THREE.Quaternion();
const from = new THREE.Vector3(), towards = new THREE.Vector3(), elbow = new THREE.Vector3();

// Place the wrist on the approach to the lock of hair. Bend the elbow
// down and out, preserving the avatar's two measured arm lengths.
function reach(actor, side, goal, weight) {
  const arm = actor.parts['arm'+side], joint = actor.parts['elbow'+side];
  const a = -joint.position.y, b = -joint.children[0].position.y;
  arm.getWorldPosition(from);
  arm.parent.getWorldQuaternion(inv).invert();
  towards.subVectors(goal,from).applyQuaternion(inv);
  const d = Math.min(a+b-.001, Math.max(.08, towards.length()/actor.group.scale.x));
  towards.normalize();
  const along = (a*a+d*d-b*b)/(2*d);
  elbow.set(side==='L' ? -.6 : .6,-1,.1);
  elbow.addScaledVector(towards,-elbow.dot(towards)).normalize()
    .multiplyScalar(Math.sqrt(Math.max(0,a*a-along*along))).addScaledVector(towards,along);
  v.copy(elbow).normalize();
  q.setFromUnitVectors(down,v);
  arm.quaternion.slerp(q,weight);
  v.copy(towards).multiplyScalar(d).sub(elbow).normalize().applyQuaternion(q.invert());
  joint.quaternion.slerp(q.setFromUnitVectors(down,v),weight);
}

function scissors() {
  const group = new THREE.Group(), steel = new THREE.MeshStandardMaterial({color:0xf4f8ff,emissive:0x666464,metalness:.48,roughness:.27});
  const brass = new THREE.MeshStandardMaterial({color:0xd9aa67,metalness:.42,roughness:.32});
  const blade = new THREE.BoxGeometry(.011,.004,.145);
  const ring = new THREE.TorusGeometry(.015,.003,6,16);
  for (const sign of [-1,1]) {
    const half = new THREE.Group(), edge = new THREE.Mesh(blade,steel), hole = new THREE.Mesh(ring,brass);
    edge.position.z = .014;
    hole.position.z = -.062;
    hole.rotation.x = Math.PI/2;
    half.add(edge,hole);
    group.add(half);
    half.rotation.y = sign*.17;
  }
  group.visible = false;
  return { group, dispose() {
    group.removeFromParent();
    for (const item of [steel,brass,blade,ring]) item.dispose();
  }};
}

export class Barber {
  constructor(scene, fittings, i) {
    const [id,name] = profiles[i], s = i < 3 ? -1 : 1, z = 3.95+2*(i%3);
    const model = avatar(id) ?? avatars().find(a => a.kind==='adult');
    this.actor = makeHuman(model, {indoors:true, height:1.84}, {near:true,seed:.127+i*.135});
    this.unwear = apron(this.actor,i);
    this.name = name;
    this.actor.group.name = 'COCO · '+name;
    this.actor.group.scale.setScalar(PLAYER_SCALE);
    this.chair = fittings ? fittings.pieces.get('181.chair'+(i<3?i:i+1)) : { hidden: false };
    this.seat = location(2.46*s,z);
    this.wait = location(2.27*s,z-.72,.028);
    this.work = location(2.03*s,z-.18,.028);
    const d = location(3*s,z).sub(this.seat);
    this.yaw = Math.atan2(-d.x,-d.z);
    this.forward = d.normalize();
    this.right = new THREE.Vector3(-d.z,0,d.x);
    this.time = i*4.17;
    this.actor.group.position.copy(this.wait);
    scene.add(this.actor.group);
    this.scene = scene;
  }

  step(dt, player, visit) {
    const actor = this.actor, {group,parts} = actor, t = this.time += dt;
    const k = visit?.approach ?? 0;
    const movement = k*(1-k);
    group.position.lerpVectors(this.wait,this.work,k);
    group.position.addScaledVector(this.forward,-movement*.63);
    const glance = !visit && Math.hypot(player.pos.x-this.wait.x,player.pos.z-this.wait.z)<2.6;
    const yaw = k ? this.yaw : Math.atan2(this.wait.x-player.pos.x,this.wait.z-player.pos.z);
    const angle = glance ? yaw : this.yaw+Math.PI*.87+.28*Math.sin(t*.68);
    const delta = THREE.MathUtils.euclideanModulo((visit ? this.yaw : angle)-group.rotation.y+Math.PI, Math.PI*2)-Math.PI;
    group.rotation.y += delta*Math.min(1,dt*7);
    if (movement>.01) actor.walk(k*2.7,movement*3,0,movement*4);
    else actor.standPose();
    parts.head.rotation.y = .13*Math.sin(t*1.6) * (1-k);
    parts.head.rotation.x = -.06-.038*Math.cos(t*2.5)-k*.29;
    if (this.tool) this.tool.group.visible = false;
    if (!visit || !k) return;

    const w = smoothstep(k,.18,.98);
    parts.torso.rotation.x = -w*(.18+.04*Math.sin(t*3));
    parts.chest.rotation.y = w*.11*Math.sin(t*2.4);
    const head = visit.head, beat = visit.elapsed*5;
    const tip = head.clone().addScaledVector(this.right,.083+.013*Math.cos(beat));
    tip.addScaledVector(this.forward,-.012+.058*Math.sin(beat*.63));
    tip.y += .114+.043*(1+Math.sin(beat));
    const hold = head.clone().addScaledVector(this.right,-.103).addScaledVector(this.forward,-.028);
    hold.y += .115+.042*Math.cos(beat*.8);
    reach(actor,'L',hold,w);
    const wrist = tip.clone().addScaledVector(this.right,.109).addScaledVector(this.forward,-.076);
    wrist.y -= .04;
    reach(actor,'R',wrist,w);
    actor.fist(w*.43);
    if (w<.88) return;
    if (!this.tool) {
      this.tool = scissors();
      this.scene.add(this.tool.group);
    }
    const tool = this.tool.group;
    tool.visible = true;
    parts.handR.getWorldPosition(tool.position);
    tool.lookAt(tip);
    tool.scale.setScalar(.87);
    tool.translateZ(.093);
    tool.rotateZ(1.38+.35*Math.cos(beat));
    tool.children[0].rotation.y = .18+.16*Math.sin(beat*4.9);
    tool.children[1].rotation.y = -tool.children[0].rotation.y;
  }
  dispose() {
    this.unwear();
    this.actor.dispose();
    this.tool?.dispose();
  }
}
