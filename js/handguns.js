import * as THREE from 'three';
import { SLOT } from './characters/skeletonmap.js';

// Build each moving assembly as one vertex-coloured mesh. Local origin is
// the palm, -Z is forward. Fixed parts are shared by all frames.
function assembly() {
  const pos = [], normal = [], color = [];
  function add(shape, tint, x,y,z, rx=0, ry=0, rz=0) {
    const g = shape.index ? shape.toNonIndexed() : shape;
    g.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const c = new THREE.Color(tint);
    pos.push(...g.attributes.position.array);
    normal.push(...g.attributes.normal.array);
    for (let i=0; i<g.attributes.position.count; i++) color.push(c.r,c.g,c.b);
    shape.dispose();
    if (g !== shape) g.dispose();
  }
  return {
    box: (c,w,h,l,...args) => add(new THREE.BoxGeometry(w,h,l),c,...args),
    tube: (c,r,l,...args) => add(new THREE.CylinderGeometry(r,r,l,12),c,...args),
    bevel(c,w,h,l,x,y,z) {
      const a = w/2, b = h/2, k = Math.min(w,h)*.17;
      const shape = new THREE.Shape();
      shape.moveTo(-a,-b); shape.lineTo(a,-b); shape.lineTo(a,b-k);
      shape.lineTo(a-k,b); shape.lineTo(-a+k,b); shape.lineTo(-a,b-k);
      add(new THREE.ExtrudeGeometry(shape, {depth:l,bevelEnabled:false}),c,x,y,z-l/2);
    },
    finish() {
      const geo = new THREE.BufferGeometry();
      for (const [k,v] of Object.entries({position:pos, normal, color})) geo.setAttribute(k,new THREE.Float32BufferAttribute(v,3));
      const mesh = new THREE.Mesh(geo,new THREE.MeshStandardMaterial({vertexColors:true,metalness:.37,roughness:.48}));
      mesh.castShadow = true;
      return mesh;
    },
  };
}

const black = 0x171b20, steel = 0x515e69, dark = 0x303940, bronze = 0xab7849;
export function makeGun(auto) {
  const root = new THREE.Group(), base = assembly(), slide = assembly(), mag = assembly();
  const length = auto ? .46 : .203, bore = auto ? .085 : .068;
  base.box(black,.039,.123,.052,0,-.013,.002,-.23);
  for (const side of [-1,1]) {
    base.box(auto ? dark : bronze,.004,.094,.04,side*.02,-.016,.005,-.23);
    for (let i=0; i<8; i++) base.box(black,.002,.003,.032,side*.023,.017-i*.009,-.003+i*.002,-.23);
  }
  base.box(dark,.044,.036,auto ? .348 : .188,0,.039,auto ? -.12 : -.055);
  base.box(black,.019,.01,.054,0,-.008,-.049);
  base.box(black,.019,.04,.008,0,.01,-.074,.12);
  base.box(steel,.009,.023,.007,0,.012,-.048,-.3);
  const nose = .047-length;
  slide.bevel(auto ? dark : steel,auto ? .06 : .042,auto ? .065 : .043,length,0,bore,nose+length/2);
  for (let i=0;i<8;i++) slide.box(black,auto ? .064 : .044,.026,.003,0,bore,.036-i*.006,.2);
  slide.box(black,.025,.009,.054,.01,bore+.019,-.046);
  slide.box(bronze,.019,.005,.028,.01,bore+.022,-.043);
  const muzzle = auto ? nose-.122 : nose-.015;
  base.tube(black,.016,auto ? .152 : .036,0,bore,muzzle+(auto ? .076 : .018),Math.PI/2);
  base.tube(steel,.019,.015,0,bore,muzzle+.009,Math.PI/2);
  base.tube(0x060607,.011,.003,0,bore,muzzle,Math.PI/2);
  if (auto) {
    base.box(black,.044,.074,.05,0,.06,.071);
    for (const y of [.04,.08]) base.tube(dark,.011,.213,0,y,.19,Math.PI/2);
    base.bevel(black,.048,.155,.04,0,.027,.297);
    base.box(steel,.043,.018,.193,0,.122,-.095);
    for (let i=0;i<15;i++) base.box(black,.05,.008,.006,0,.134,-i*.013);
    for (const side of [-1,1]) {
      base.box(bronze,.009,.058,.176,.031*side,.066,-.313);
      for (let i=0;i<9;i++) base.box(black,.01,.015,.011,.032*side,.071,-.38+i*.017);
    }
    base.box(dark,.052,.045,.089,0,.146,-.075);
    base.tube(black,.037,.086,0,.173,-.075,Math.PI/2);
    base.tube(0x205d61,.03,.004,0,.173,-.031,Math.PI/2);
    base.tube(0xf96b2c,.004,.005,0,.173,-.028,Math.PI/2);
    mag.box(black,.043,.181,.066,0,-.063,-.131,.12);
    for (let i=0;i<3;i++) mag.box(steel,.045,.14,.006,0,-.066,-.151+.019*i,.12);
    mag.box(dark,.05,.017,.074,0,-.15,-.144,.12);
  } else {
    mag.box(dark,.044,.015,.056,0,-.078,.017,-.23);
    slide.box(black,.009,.012,.013,0,.094,-.137);
    slide.box(0xff8238,.006,.007,.002,0,.096,-.13);
    for (const side of [-1,1]) {
      slide.box(black,.012,.011,.018,.014*side,.094,.028);
      slide.box(0xffefcf,.005,.005,.002,.014*side,.095,.037);
    }
  }
  const moving = slide.finish(), magazine = mag.finish(), tip = new THREE.Object3D();
  tip.position.set(0,bore,muzzle);
  root.add(base.finish(),moving,magazine,tip);
  return { root, moving, magazine, tip };
}

const down = new THREE.Vector3(0,-1,0), shoulder = new THREE.Vector3();
const elbow = new THREE.Vector3(), fore = new THREE.Vector3(), to = new THREE.Vector3();
const upperQ = new THREE.Quaternion(), lowerQ = new THREE.Quaternion(), gripQ = new THREE.Quaternion();
const tilt = new THREE.Euler(), target = new THREE.Vector3();
const handQ = new THREE.Quaternion();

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
function reach(arm, joint, sign, grip, rotation) {
  const wrist = joint.children[0];
  const u = -joint.position.y, f = -wrist.position.y;
  shoulder.set(arm.parent.position.x,0,0);
  to.copy(grip).sub(shoulder);
  const d = THREE.MathUtils.clamp(to.length(),Math.abs(f-u)+.001,u+f-.001);
  to.normalize();
  const along = (u*u+d*d-f*f)/(2*d);
  elbow.set(.59*sign,-1,.16);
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
  restore() {
    if (!this.posed) return;
    for (const {bone,q} of this.saved) bone.quaternion.copy(q);
    this.posed = false;
  }
  hide() {
    this.current?.root.removeFromParent();
    this.current = null;
  }

  dispose() {
    this.hide();
    for (const model of this.models) model?.root.traverse(o=>{
      o.geometry?.dispose();
      o.material?.dispose();
    });
    this.models.length=this.saved.length=0;
    this.body=null;
  }

  pose(player, weapon, pitch) {
    const body = player._cit, hand = body?.parts?.handR;
    if (!hand) return;
    const auto = !!weapon.gun.auto, k = weapon.reloadPhase;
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
    j.head.rotation.set(pitch*.56,-.055,-.055*weapon.zoom);
    j.chest.rotation.y *= .15;
    gripQ.setFromEuler(tilt.set(angle,0,dip*.52,'YXZ'));
    const scale = (body.headTop ?? 1.77)/1.77;
    const depth = (auto ? .26 : .44)*scale-dip*.09-recoil*.04;
    const x = auto ? .14 : .088;
    tilt.set(angle,0,0);
    target.set(x,.04,-depth).applyEuler(tilt);
    reach(j.armR,j.elbowR,1,target,handQ.multiplyQuaternions(gripQ,this.right));
    target.set(x-.058-dip*.05,(auto ? .026 : .013)-dip*.23,-depth-(auto ? .17 : .034)).applyEuler(tilt);
    reach(j.armL,j.elbowL,-1,target,handQ.multiplyQuaternions(gripQ,this.left));
    const model = this.models[weapon.slot] ??= makeGun(auto);
    if (this.current !== model) { this.hide(); this.current = model; }
    const {root, moving, magazine} = model;
    if (root.parent !== hand) {
      hand.add(root);
      root.traverse(o => { o.layers.mask = hand.layers.mask; });
    }
    root.quaternion.copy(this.right).invert();
    root.rotateX(recoil*.1);
    root.position.set(-.018,0,-.085).applyQuaternion(root.quaternion);
    const rack = Math.max(0, 1-Math.abs(k-.85)/.095);
    moving.position.z = rack * (auto ? .055 : .032) + (auto ? 0 : recoil*.03);
    const travel = Math.min(1, k/.32, Math.max(0, (.64-k)/.14));
    magazine.position.y = -(auto ? .23 : .16)*travel;
    magazine.rotation.z = dip*.23;
  }
}
