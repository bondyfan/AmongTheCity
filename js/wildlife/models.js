import * as THREE from 'three';
import { ANIMALS } from './species.js';
import { Skin, coat } from './skin.js';
import { profiles } from './profiles.js';
import { features } from './features.js';
import { legs, limb, placeLeg } from './legs.js';
export { ANIMALS };

const skins = new Map(), rigs = new WeakMap();

// Shared geometry and material, individual skeleton and bone texture.
// The actor owns the ground transform and faces -Z. All animation is local.
export function makeAnimal(species) {
  if (!Object.hasOwn(ANIMALS,species)) throw new RangeError('Neznámý druh zvířete');
  const size=ANIMALS[species];
  const h=size.shoulder;
  let skin=skins.get(species);
  if (!skin) {
    const m=new Skin(), limbs=legs(species);
    m.body(profiles[species]);
    features[species](m);
    for (const leg of limbs) limb(m,species,leg);
    skin={ geometry:m.finish(h), limbs };
    skins.set(species,skin);
  }

  const root=new THREE.Group(), bones=[];
  root.name=size.name;
  function joint(parent,x,y,f) {
    const b=new THREE.Bone();
    b.position.set(x*h,y*h,-f*h);
    for (let p=parent; p!==root; p=p.parent) b.position.sub(p.position);
    parent.add(b);
    bones.push(b);
    return b;
  }
  const body=joint(root,0,.7,0);
  const neck=joint(body,0,.821,.33);
  const skull=joint(neck,0,size.head.y/h,-size.head.z/h);
  joint(body,0,.781,-.532);
  for (const s of [-1,1]) joint(skull,s*.093,size.head.y/h+.075,-size.head.z/h-.083);
  for (const leg of skin.limbs) {
    const {x,y,f,k,h:ky,r,t}=leg;
    const hip=joint(body,x,y,f);
    const knee=joint(hip,x*.94,ky,k);
    joint(knee,x*.92,r,t);
  }
  root.updateMatrixWorld(true);
  const mesh=new THREE.SkinnedMesh(skin.geometry,coat());
  root.add(mesh);
  mesh.castShadow=true;
  mesh.receiveShadow=true;
  mesh.renderOrder=1;
  mesh.bind(new THREE.Skeleton(bones),new THREE.Matrix4());
  mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(0,.63*h,0),2.21*h);
  rigs.set(root,{species,bones,mesh,h,limbs:skin.limbs});
  return root;
}

/** Centre of the skull in world coordinates, including yaw, scale and pose. */
export function animalHead(root,out=new THREE.Vector3()) {
  return rigs.get(root).bones[2].getWorldPosition(out);
}

export function disposeAnimal(root) {
  const rig=rigs.get(root);
  if (!rig) return;
  rig.mesh.skeleton.dispose();
  rigs.delete(root);
}

const unit = n => Math.max(0,Math.min(n,1));
const ease = n => unit(n)**2*(3-2*unit(n));
const {sin,cos,PI}=Math;

// phase is radians accumulated over distance travelled. The caller supplies
// the ballistic arc of a jump, and jump=1 at its apex folds the legs here.
export function poseAnimal(root,{phase=0,speed=0,jump=0,fall=0,time=0}={}) {
  const {species,bones,h,limbs}=rigs.get(root);
  const [body,neck,skull,tail]=bones;
  const hare=species==='hare'||species==='rabbit', bear=species==='bear', heavy=bear||species==='boar';
  const down=ease(fall), alive=1-down, tuck=unit(jump)*alive;
  const walk=unit(speed/(hare ? .55 : 1.15))*alive;
  const run=hare ? walk : ease((speed-1.6)/3.2)*alive;
  const stride=walk*(1-tuck);
  const idle=(1-walk)*alive;
  const step=sin(phase);
  const hop=hare ? .34*Math.max(0,step)*stride : 0;
  const bob=(.012*cos(2*phase)-.014)*stride + run*(heavy ? .037 : .067)*step + hop;
  const sway=idle*.006*sin(time*2.7)+stride*.018*cos(phase);
  const pitch=stride*step*(hare ? .157 : .044);
  const lean=ease((fall-.17)/.83);
  // Tuck the near legs before rolling the torso onto its flank. The body
  // rests on its side, not at the hip height of the live animal.
  const side=ANIMALS[species].width/(2*h);
  const collapse=ease(fall*2.25);
  const roll=lean*PI*.5+.09*sin(PI*fall)*down;
  const fold=collapse*(bear ? .144 : .191);
  const settleRoll=.071*ease(lean*1.65)*(1-ease((lean-.72)/.28));
  body.position.set(h*lean*.186,h*((.7+bob-fold)*cos(roll)+side*sin(roll)-settleRoll),0);
  body.rotation.set(pitch+.09*tuck-.086*sin(PI*fall),0,roll+sway);
  neck.rotation.set(idle*.057*sin(time*1.71)-.119*run-.09*tuck-.523*down, .14*idle*sin(time*.78)+down*(hare ? .047 : species==='stag' ? .079 : .131),0);
  skull.rotation.set(.053*idle*cos(time*2.31)-stride*.053*step+.094*tuck-.157*down,
    .259*idle*sin(time*.91)+.041*down, .042*idle*sin(time*1.55)+down*(species==='stag' ? -.84 : -.29));
  tail.rotation.set(-run*(species==='wolf' ? .85 : .21)-idle*.09*sin(time*4.3), .16*stride*step+.08*idle*sin(time*2.6),0);
  for (let i=4; i<6; i++) {
    const s=i===4 ? -1 : 1;
    const twitch=Math.max(0,sin(time*2.01+i*3.4))**30;
    bones[i].rotation.set(.23*idle*twitch+run*(hare ? .68 : .24)+.325*down,
      s*(idle*.17*sin(time*1.63+i)+.09*run),s*.086*idle*twitch);
  }
  for(const leg of limbs) {
    const pair=leg.side < 0 ? 0 : PI;
    const offset=leg.front ? pair : pair+PI*(.51+.49*unit(speed/2));
    const gallop=(leg.front ? 0 : PI)+(leg.side<0 ? 0 : hare ? .15 : .73);
    const t=phase+offset+(gallop-offset)*run;
    const reach=cos(t)*stride*(heavy ? .188+.107*run : .248+.174*run);
    const advance=reach+(leg.front ? -.103 : .074)*tuck+.058*down*leg.side;
    const lift=stride*Math.max(0,-sin(t))*((bear ? .175 : .142)+run*.13);
    const tuckHeight=tuck*(leg.front ? .357 : .192);
    const hindHare=hare&&!leg.front;
    const turn=reach*(hindHare ? .53 : heavy ? .93 : 1.39)-lift*1.32;
    const tilt=turn-.69*tuck+(leg.front ? -.54 : .22)*collapse;
    // Offset the toe's downward arc and the body's pitch as a paw plants.
    // In the air the paw follows the body instead.
    const tip=hindHare ? .255 : leg.shin*1.76;
    const floor=Math.max(0,-turn)*tip-(leg.p+advance)*pitch-leg.x*sway;
    const settle=Math.max(0,floor-lift)*stride-Math.min(0,bob);
    placeLeg(leg,bones,advance, lift+tuckHeight+.21*collapse+settle,tilt,collapse);
  }
}
