import * as THREE from 'three';
import { makeArms, pose, linkArm } from '../first-person/arms.js';

const smooth=(t,a,b)=>THREE.MathUtils.smoothstep(t,a,b);
const point=new THREE.Vector3(), shoulder=new THREE.Vector3();

// A folded, stamped slip. Its centre moves between palm contacts without a
// discontinuity at the contact frame. All coordinates are in the seller's rig.
function packet(count) {
  const root=new THREE.Group();
  function layer(color,x,y,z,w,h,d,turn=0) {
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,d),
      new THREE.MeshStandardMaterial({color,roughness:.82,emissive:color,emissiveIntensity:.13}));
    mesh.position.set(x,y,z);
    mesh.rotation.y=turn;
    root.add(mesh);
  }
  const thick=.003+count*.001;
  layer(0xd0b8a1,0,-thick/2,0,.077,thick,.052);
  layer(0xffefd8,.001,.0008,-.005,.074,.0014,.038,-.045);
  layer(0x653d76,0,.002,0,.016,.001,.016,.785);
  layer(0xf8cdb8,0,.003,0,.006,.001,.006,.785);
  return root;
}

export class Exchange {
  constructor(actor,player,count) {
    this.actor=actor;
    this.started=performance.now();
    const group=actor.body.group;
    this.angle=Math.atan2(actor.x-player.pos.x,actor.z-player.pos.z);
    const root=this.root=new THREE.Group();
    root.name='Hand to hand';
    group.add(root);
    const rig=makeArms(root);
    rig.dress(player._cit);
    this.arm=rig.arms[1];
    const left=rig.arms[0];
    left.hand.visible=left.upper.visible=left.fore.visible=false;
    this.slip=packet(count);
    root.add(this.slip);
    this.frame(0);
  }
  frame(t) {
    const {actor,arm,slip}=this;
    const {body,pin}=actor;
    const {head,torso,armR,elbowR,armL,elbowL,handR}=body.parts;
    const reach=smooth(t,.14,.88)-smooth(t,1.18,1.98);
    const lean=smooth(t,.03,.7)-smooth(t,1.3,2.1);
    const give=smooth(t,.91,1.16);
    const take=smooth(t,.31,.94)-smooth(t,1.34,2.05);
    const draw=smooth(t,1.12,1.96);
    body.standPose();
    body.group.rotation.y=this.angle;
    pin.visible=false;
    head.rotation.y+=.53*Math.sin(Math.min(1,t/.72)*Math.PI)-.27*smooth(t,1.44,2.12);
    head.rotation.x-=.28*lean;
    torso.rotation.x-=.1*lean;
    armR.rotation.set(.05+.69*reach,.31*reach,-.04-.23*reach);
    elbowR.rotation.x=.22+.78*reach;
    armL.rotation.x=.03+.19*lean;
    elbowL.rotation.x=.1+.34*lean;
    // Use the live wrist position so a shorter seller still makes contact.
    body.fist?.(.26*(1-give));
    body.pose?.();
    handR.localToWorld(point.set(-.018,-.102,-.012));
    this.root.worldToLocal(point);
    const y=this.height=body.headTop/1.77;
    const {hand}=arm;
    const close=smooth(t,.96,1.38);
    pose(arm,.48*close,0,.11*(1-close));
    hand.rotation.set(.14+.1*draw,-2.62-.48*draw,-1.47+.38*draw,'YXZ');
    hand.position.set(-.29,.69*y,-.91).lerp(point,take);
    hand.position.x-=.031*take;
    hand.position.y-=.036*take;
    hand.position.z-=.067*take;
    shoulder.set(-.25,1.28*y,-1.025);
    linkArm(arm,shoulder,.05);
    slip.position.copy(point);
    slip.position.y-=.009;
    slip.position.z-=.024;
    point.set(-.014,.011,-.023).applyQuaternion(hand.quaternion).add(hand.position);
    slip.position.lerp(point,give);
    slip.rotation.set(.1+.16*draw,-.35+draw*.54,.17-.34*give);
    slip.visible=t>.12 && t<1.99;
    // Let the first glance land before the eyes follow the hands.
    this.focus=smooth(t,.31,.825)-smooth(t,1.58,2.12);
    this.draw=draw;
  }
  camera(camera) {
    const {root,height:y,focus:k,draw}=this;
    camera.position.copy(root.localToWorld(point.set(-.076+.036*k,1.59*y-.096*k,-1.16+.213*k)));
    camera.lookAt(root.localToWorld(point.set(.04, (1.43-.287*k-.15*draw)*y,-.32-.13*k)));
    return 58-9*k;
  }
  dispose() {
    this.stopSound?.();
    this.root.removeFromParent();
    const materials=new Set(), geometry=new Set();
    this.root.traverse(m=>{ if(m.isMesh){ geometry.add(m.geometry);materials.add(m.material); } });
    for(const g of geometry) g.dispose();
    for(const m of materials) m.dispose();
    this.actor.body.fist?.(0);
    this.actor.body.standPose();
    this.actor.body.group.rotation.y=this.actor.heading;
    this.actor.pin.visible=true;
  }
}
