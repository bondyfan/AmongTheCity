import * as THREE from 'three';
import { mergeGeometries } from '../../libs/BufferGeometryUtils.js';

const smooth=THREE.MathUtils.smoothstep;

// A blank starter in the hand's neutral frame. The orange cap faces -Y
// (along the knuckles), the grip runs from index finger to little finger.
function starterPistol() {
  const parts=[];
  const add=(g,colour,x,y,z)=>{
    const rgb=new THREE.Color(colour);
    const colors=new Float32Array(3*g.attributes.position.count);
    for(let i=0;i<colors.length;i+=3) rgb.toArray(colors,i);
    g.setAttribute('color',new THREE.BufferAttribute(colors,3));
    parts.push(g.translate(x,y,z));
  };
  const box=(c,x,y,z,w,h,d,a=0)=>add(new THREE.BoxGeometry(w,h,d).rotateX(a),c,x,y,z);
  const ring=(c,y,r,h)=>add(new THREE.CylinderGeometry(r,r,h,16),c,0,y,-.066);
  const ink=0x13182a, orange=0xff5211, alloy=0x8c93a2, white=0xffeed9;
  box(ink,0,0,.01,.029,.038,.108,-.19);
  box(orange,0,.011,.064,.034,.042,.013,-.19);
  box(ink,0,-.041,-.052,.043,.161,.054);
  box(alloy,0,-.042,-.082,.04,.16,.008);
  box(ink,0,.024,-.093,.018,.022,.015);
  ring(orange,-.145,.029,.103);
  ring(ink,-.166,.03,.008);
  ring(white,-.18,.03,.008);
  ring(ink,-.199,.023,.006);
  box(orange,0,-.065,-.008,.012,.007,.048);
  box(ink,0,-.04,.014,.012,.052,.007);
  box(ink,0,-.039,-.021,.009,.009,.022,.35);
  for(const s of [-1,1]) {
    box(orange,.022*s,-.067,-.058,.003,.101,.038);
    for(let i=0;i<4;i++) box(ink,.024*s,-.047-.014*i,-.058,.003,.007,.026,-.32);
    for(let i=0;i<5;i++) box(alloy,.015*s,.005+i*.002,.019+i*.009,.002,.029,.003);
    add(new THREE.CylinderGeometry(.008,.008,.003,10).rotateZ(Math.PI/2),alloy,.022*s,.013,-.06);
  }
  const mesh=new THREE.Mesh(mergeGeometries(parts),new THREE.MeshStandardMaterial({
    vertexColors:true,metalness:.18,roughness:.43,emissive:0x15141c
  }));
  mesh.name='signal-pistol';
  mesh.castShadow=true;
  const tip=new THREE.Object3D();
  tip.name='signal-muzzle';
  tip.position.set(0,-.203,-.066);
  mesh.add(tip);
  return {mesh,tip};
}

// Soft, irregular lobes in a 96px sprite. A hot centre, orange skirt and
// narrow streaks stay visible on pale pavement without requiring bloom.
function plume(flame) {
  const size=96, pixels=new Uint8Array(size*size*4);
  for(let j=0,k=0;j<size;j++) for(let i=0;i<size;i++) {
    const x=(i+.5)*2/size-1,y=(j+.5)*2/size-1,a=Math.atan2(y,x);
    const r=Math.hypot(x,y);
    const lobes=.8+.09*Math.sin(5*a+3*r)+.055*Math.cos(9*a-2*r)+.04*Math.sin(21*a);
    const ray=Math.pow(.5+.5*Math.cos(9*a+.6*Math.sin(a*4)),10);
    const edge=flame ? r/(lobes*.48+.48*ray+.22*Math.max(0,y)) : r/lobes;
    const heat=1-smooth(edge,.19,.87);
    pixels[k++]=flame ? 255 : 228;
    pixels[k++]=flame ? 78+174*heat : 224;
    pixels[k++]=flame ? 12+216*heat*heat : 218;
    pixels[k++]=255*(1-smooth(edge,flame ? .52 : .08,1));
  }
  const map=new THREE.DataTexture(pixels,size,size);
  map.magFilter=map.minFilter=THREE.LinearFilter;
  map.colorSpace=THREE.SRGBColorSpace;
  map.needsUpdate=true;
  return new THREE.Sprite(new THREE.SpriteMaterial({map,depthWrite:false,toneMapped:false}));
}

function discharge(group,tip) {
  const flash=plume(true), smoke=plume(false);
  flash.name='signal-flash';
  smoke.name='signal-smoke';
  flash.visible=smoke.visible=false;
  group.add(flash,smoke);
  const origin=new THREE.Vector3();
  // Freeze the plume in space at release. The prop follows the recoil.
  return (go,reduced)=>{
    const duration=reduced ? .085 : .145;
    flash.visible=go>=0 && go<duration;
    smoke.visible=go>.045 && go<.82;
    if (go===0) origin.copy(tip.position).applyQuaternion(tip.parent.quaternion).add(tip.parent.position);
    if (flash.visible) {
      const t=go/duration;
      flash.position.copy(origin);
      flash.position.y+=.127;
      flash.position.x+=.016;
      flash.scale.setScalar((reduced ? .63 : 1.06)*(1-.43*t*t));
      flash.material.opacity=1-smooth(t,.23,1);
    }
    if (smoke.visible) {
      const k=go/.82;
      smoke.position.copy(origin);
      smoke.position.y+=.08+.54*Math.sqrt(k);
      smoke.position.x+=.26*k;
      smoke.scale.setScalar(.17+.85*Math.sqrt(k));
      smoke.material.rotation=.6*k;
      smoke.material.opacity=.82*smooth(k,.05,.22)*(1-smooth(k,.22,1));
    }
  };
}

export function startSignal(p,reduced) {
  const {mesh,tip}=starterPistol();
  p.group.add(mesh);
  const fire=discharge(p.group,tip);
  const chain=new THREE.Quaternion(),offset=new THREE.Vector3();
  const wrist=new THREE.Euler(0,0,0,'ZXY');
  const pose=(time,go)=>{
    // Weight on the rear foot, chin towards the driver. Set the elbow
    // first, then reach up. The shoulder stays unlocked on the hold.
    const breath=Math.sin(time*3.1)*(reduced ? .2 : 1);
    const rise=smooth(go,-2.84,-1.43)-smooth(go,.56,1.74);
    const reach=smooth(go,-2.54,-1.37)-smooth(go,.46,1.57);
    const kick=smooth(go,0,.058)*(1-smooth(go,.058,.27))*(reduced ? .27 : 1);
    const nod=smooth(go,-2.99,-2.77)-smooth(go,-2.77,-2.46);
    const cheer=smooth(go,.08,.42)-smooth(go,1.28,2.1);
    p.legL.rotation.set(.13,0,-.14);
    p.legR.rotation.set(-.09,0,.14);
    p.footL.rotation.set(-.13,.14,.14);
    p.footR.rotation.set(.09,-.09,-.14);
    p.body.position.set(-.012-.024*rise,0,0);
    p.torso.rotation.set(.08-.125*rise-.06*kick,.12-.15*rise,.052*rise);
    p.chest.rotation.set(.023*breath-.04*rise,-.06*rise,0);
    p.head.rotation.set(-.23+.24*rise+.16*nod+.09*kick,.34+.14*rise-.28*cheer,-.08+.047*rise);
    p.open=.065+.65*nod+.45*Math.max(0,1-Math.abs(go+1.86)*7)+.85*cheer;
    p.armL.rotation.set(.36-.55*rise+.87*cheer,0,-.34-.18*rise-.57*cheer);
    p.elbowL.rotation.set(.8-.42*rise+.72*cheer,.32,-.04);
    p.handL.rotation.x=-.19;
    p.armR.rotation.set(.42+2.15*rise-.065*kick,0,.65-.29*rise);
    p.elbowR.rotation.set(2.03-1.56*reach-.09*kick,-.29+.39*rise,.06);
    p.elbowR.rotateY(.79+.29*rise);
    // Counter-rotate the wrist so the barrel always points above people.
    chain.copy(p.torso.quaternion).multiply(p.chest.quaternion)
      .multiply(p.armR.quaternion).multiply(p.elbowR.quaternion);
    wrist.set(2.72+.35*reach+.18*kick,.89+.51*rise,-.24+.11*reach);
    mesh.quaternion.setFromEuler(wrist);
    p.handR.quaternion.copy(chain.invert()).multiply(mesh.quaternion);
  };
  pose.attach=go=>{
    if (p.grip) {
      p.grip(mesh.position);
      mesh.position.add(offset.set(-.024,.001,-.016).applyQuaternion(mesh.quaternion));
    } else {
      mesh.position.set(-.011,-.069,0);
      p.handR.localToWorld(mesh.position);
      p.group.worldToLocal(mesh.position);
    }
    fire(go,reduced);
  };
  return pose;
}
