import * as THREE from 'three';
import { mergeGeometries } from '../libs/BufferGeometryUtils.js';
import { makeCitizen } from './citizen.js';
import { paintMatFor, glassMat, makeContactShadows } from './carpaint.js';
import { ARMS } from './armory.js';
import { makeGun } from './handguns.js';
import { offset } from './dealer-place.js';

// Rear of the van is +Z. The hatch is a separate rigid assembly pivoting
// at the roof. Bake each finish together so the badges, trim and ribs
// don't cost a draw call apiece.
const enamel = paintMatFor(0x184551);
function section(parent, tint, glow = 0, metalness = .2) {
  const parts = [];
  function add(g,x,y,z,rx=0,rz=0) {
    parts.push(g.rotateX(rx).rotateZ(rz).translate(x,y,z));
  }
  return {
    box:(w,h,d,...args) => add(new THREE.BoxGeometry(w,h,d),...args),
    disc:(r,d,...args) => add(new THREE.CylinderGeometry(r,r,d,24),...args),
    taper:(a,b,d,...args) => add(new THREE.CylinderGeometry(a,b,d,24),...args),
    finish() {
      const geometry = mergeGeometries(parts);
      parts.forEach(g => g.dispose());
      const material = tint.isMaterial ? tint : new THREE.MeshStandardMaterial({color:tint,metalness,roughness:.48,
        emissive:tint,emissiveIntensity:glow});
      const mesh = new THREE.Mesh(geometry,material);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      parent.add(mesh);
      return mesh;
    },
  };
}

function vanBody(root, hatch) {
  const paint = section(root,enamel), rubber = section(root,0x13181f);
  const glass = section(root,glassMat), chrome = section(root,0x909ca6,.05,.6);
  const red = section(root,0xff361b,1.3), lamp = section(root,0xffedc4,1.2);
  paint.box(1.86,.42,4.59,0,.49,0);
  paint.box(1.85,.54,.91,0,.9,-1.84);
  paint.box(1.80,.11,3.54,0,1.92,.49);
  paint.box(1.86,1.21,.18,0,1.27,.82);
  rubber.box(1.68,1.16,.17,0,1.29,.86);
  rubber.box(1.94,.18,4.76,0,.36,0);
  rubber.box(1.85,.13,.25,0,.61,2.24);
  rubber.box(1.57,.27,.12,0,.91,-2.27);
  glass.box(1.73,.97,.07,0,1.52,-1.57,.7);
  for (const s of [-1,1]) {
    paint.box(.14,1.22,2.82,s*.87,1.28,.84);
    paint.box(.11,.59,1.42,s*.87,.96,-1.09);
    glass.box(.055,.64,1.00,s*.88,1.55,-.84);
    paint.box(.11,.97,.12,s*.86,1.52,-1.57,.7);
    rubber.box(.13,.21,.23,s*1.03,1.33,-1.28);
    rubber.box(.06,.08,3.83,s*.94,.81,.21);
    paint.box(.03,.54,2.38,s*.946,1.52,.88);
    rubber.box(.028,1.52,.012,s*.942,1.14,-.38);
    rubber.box(.02,.012,2.42,s*.953,1.23,.88);
    rubber.box(.02,.012,2.42,s*.953,1.81,.88);
    chrome.box(.05,.12,.038,s*.97,1.03,-.21);
    rubber.box(.11,.053,.34,s*.91,1.986,-.69);
    rubber.box(.11,.053,.34,s*.91,1.986,1.70);
    chrome.box(.075,.04,2.75,s*.91,2.025,.50);
    chrome.box(.05,.05,.23,s*.947,1.09,-.55);
    chrome.box(.04,.04,2.49,s*.947,1.11,.96);
    lamp.box(.33,.16,.09,s*.70,.98,-2.30);
    rubber.box(.16,1.22,.13,s*.86,1.27,2.22);
    red.box(.13,.52,.06,s*.86,1.09,2.29);
    red.box(.13,.19,.06,s*.86,1.58,2.29);
    lamp.box(.13,.07,.06,s*.86,1.405,2.29);
    red.box(.23,.044,.03,s*.78,.36,2.385);
    for (const z of [-1.46,1.46]) {
      rubber.disc(.35,.25,s*.87,.36,z,0,Math.PI/2);
      chrome.disc(.226,.265,s*.87,.36,z,0,Math.PI/2);
      rubber.disc(.166,.27,s*.87,.36,z,0,Math.PI/2);
      chrome.disc(.085,.29,s*.87,.36,z,0,Math.PI/2);
      for (let i=0; i<5; i++) {
        const a = i*Math.PI*.4;
        chrome.box(.022,.18,.042,s*1.01,.36+.113*Math.cos(a),z+.113*Math.sin(a),a);
      }
    }
  }
  for (let i=-3; i<=3; i++) paint.box(.08,.034,3.2,i*.21,1.985,.5);
  for (let i=-1; i<=1; i++) chrome.box(1.05,.019,.02,0,.91+i*.073,-2.339);
  for (let i=-14; i<=14; i++) chrome.box(.022,.019,.115,i*.05,.69,2.28);
  red.box(.84,.045,.05,0,1.91,2.275);
  for (const s of [paint,rubber,chrome,glass,red,lamp]) s.finish();

  hatch.position.set(0,1.865,2.26);
  const panel = section(hatch,enamel), seal = section(hatch,0x141920);
  const window = section(hatch,glassMat), plate = section(hatch,0xfff0cc,.48);
  panel.box(1.54,1.16,.07,0,-.58,0);
  seal.box(1.50,1.09,.025,0,-.58,-.045);
  window.box(1.41,.56,.045,0,-.36,.044);
  seal.box(.81,.057,.068,0,-.80,.059);
  plate.box(.47,.115,.025,0,-.931,.053);
  seal.box(.49,.136,.013,0,-.931,.052);
  seal.box(.45,.02,.025,.13,-.525,.08,.0,.08);
  seal.box(.17,.028,.03,-.01,-.58,.08,0,.4);
  for (const s of [-1,1]) {
    seal.box(.105,.058,.06,s*.585,-.01,.058);
    for (let i=0; i<6; i++) seal.box(.126,.012,.027,s*.55,-.56+i*.073,.06);
  }
  const canvas = document.createElement('canvas');
  canvas.width=384;
  canvas.height=90;
  const ctx=canvas.getContext('2d');
  ctx.fillStyle='#efeede';
  ctx.fillRect(0,0,384,90);
  ctx.fillStyle='#192330';
  ctx.font='bold 80px monospace';
  ctx.fillText('4E4 0404',40,75,336);
  ctx.fillStyle='#234d98';
  ctx.fillRect(0,0,36,90);
  ctx.fillStyle='#ffffff';
  ctx.font='bold 21px sans-serif';
  ctx.fillText('CZ',3,78);
  const texture=new THREE.CanvasTexture(canvas);
  texture.colorSpace=THREE.SRGBColorSpace;
  const tag=new THREE.Mesh(new THREE.PlaneGeometry(.467,.112),new THREE.MeshBasicMaterial({map:texture}));
  tag.position.set(0,-.931,.068);
  hatch.add(tag);
  for (const s of [panel,seal,window,plate]) s.finish();
}

function spares(parent) {
  const box=new THREE.Group();
  parent.add(box);
  const body=section(box,0x596441,.24), band=section(box,0xe5a34b,.3,.5), base=section(box,0x232731,.32);
  for(let i=0;i<5;i++){
    const z=(i-2)*.116;
    const tube=(part,r,d,x)=>part.disc(r,d,x,.052,z,0,-Math.PI/2);
    tube(body,.028,.33,.31);
    tube(base,.033,.066,.136);
    for(const j of [-1,1]) base.box(.073,.008,.024,.159,.052,z+j*.036);
    tube(base,.034,.015,.42);
    body.taper(.048,.028,.065,.457,.052,z,0,-Math.PI/2);
    tube(body,.048,.077,.527);
    tube(band,.049,.016,.543);
    body.taper(.009,.048,.102,.616,.052,z,0,-Math.PI/2);
    tube(base,.009,.022,.67);
  }
  for(const s of [body,band,base]) s.finish();
  return box;
}

function cargo(root) {
  const rack = new THREE.Group();
  rack.position.set(0,.944,1.80);
  rack.rotation.x = .55;
  root.add(rack);
  const frame = section(rack,0x202730,.22), lining = section(rack,0xb6aea0,.44);
  const brass = section(rack,0xe4a24e,.54,.45), light = section(root,0xffedce,2.1);
  frame.box(1.56,.11,.73,0,-.08,0);
  for (const s of [-1,1]) {
    frame.box(1.56,.064,.043,0,-.006,.344*s);
    frame.box(.04,.064,.67,.76*s,-.006,0);
    light.box(.025,.84,.025,.78*s,1.36,2.166);
    for (const edge of [-1,1]) brass.box(.115,.029,.056,s*.55,.018,.32*edge);
  }
  frame.box(.04,.06,.65,0,-.006,0);
  for(const sign of [-1,1]) lining.box(.72,.027,.64,sign*.38,-.011,0);
  const rounds=section(rack,0xe4a24e,.54,.45);
  for (let i=0;i<8;i++) rounds.disc(.014,.083,-.622+i*.036,.024,.219,Math.PI/2);
  const bullets=rounds.finish();
  const rockets=spares(rack);
  for (const s of [frame,lining,brass,light]) s.finish();
  const accents=[-1,1].map(s=>{
    const accent = section(rack,0xffab43,1.45);
    accent.box(.696,.016,.018,s*.38,.031,.326);
    return accent.finish();
  });
  const slots=new Map();
  return selection=>{
    const first=1+2*Math.floor((Math.max(1,selection)-1)/2);
    rockets.visible=!!ARMS[first]?.rocket;
    bullets.visible=!rockets.visible;
    for(const [id,m] of slots) m.visible=id===first || id===first+1;
    accents.forEach((accent,i)=>{
      const id=first+i, gun=ARMS[id];
      accent.visible=id===selection;
      if (!gun || slots.has(id)) return;
      const model=makeGun(gun).root;
      model.rotation.set(-Math.PI/2,-Math.PI/2,0);
      const bounds=new THREE.Box3().setFromObject(model);
      const center=bounds.getCenter(new THREE.Vector3()), size=bounds.getSize(new THREE.Vector3());
      const scale=Math.min(1.7,.657/size.x,.5/size.z);
      model.scale.setScalar(scale);
      model.position.set(i ? .38:-.38,.014,-.02).addScaledVector(center,-scale);
      model.position.y=.008-bounds.min.y*scale;
      model.traverse(o=>{ if(o.material)o.material.emissive.setHex(0x151b21); });
      slots.set(id,model);
      rack.add(model);
    });
  };
}

export function dealerVan(scene, p) {
  const root = new THREE.Group(), hatch = new THREE.Group();
  root.name = 'dealer-van';
  root.position.set(p.x,p.y,p.z);
  root.rotation.y = p.h;
  root.add(hatch);
  vanBody(root,hatch);
  // The generic car box would leave an impact floating in the open boot.
  // Let the existing effect pool move it with the struck piece instead.
  const shell = root.children.slice(), ray = new THREE.Raycaster();
  root.userData.traceCar = (car,origin,dir,range) => {
    if (Math.hypot(origin.x-car.x,origin.z-car.z)>range+4) return;
    root.updateMatrixWorld();
    ray.set(origin,dir);
    ray.far=range;
    const hit=ray.intersectObjects(shell,true)[0];
    if (hit) return {distance:hit.distance,anchor:hit.object,
      normal:hit.face.normal.clone().transformDirection(hit.object.matrixWorld)};
  };
  const shade=makeContactShadows(1);
  shade.setMatrixAt(0,new THREE.Matrix4().makeScale(3.12,1,6).setPosition(0,.08,0));
  shade.count=1;
  root.add(shade);
  const display = cargo(root);
  display(0);
  const seller = makeCitizen({archetype:'m30',seed:714,height:1.81},{faceDetail:true});
  seller.group.name = 'dealer';
  seller.group.position.set(-1.16,0,2.52);
  seller.group.rotation.y = -2.13;
  root.add(seller.group);
  scene.add(root);
  const hull = {x:p.x,y:p.y,z:p.z,heading:p.h,len:4.76,wid:1.94,tallY:1.97,mesh:root};
  let lastLift, lastChoice;
  return {
    root, hatch, hull, seller, p,
    pose(lift, selection) {
      if (lift===lastLift && selection===lastChoice) return;
      lastLift=lift;
      lastChoice=selection;
      // The bottom edge arcs out behind the van, then above the roof.
      hatch.rotation.x = -1.84*lift;
      seller.standPose();
      if (seller.human) seller.state.kind = 'proc';
      const k = Math.sin(Math.PI*lift);
      const {armR,elbowR,chest} = seller.parts;
      chest.rotation.x -= .17*k;
      armR.rotation.x += k*(1+lift*1.45);
      elbowR.rotation.x += k*.45;
      seller.group.rotation.y = -2.13+.65*k;
      display(selection);
    },
    frame(camera, zoom) {
      const eye = offset(p,-.46*(1-zoom),4.6-1.42*zoom);
      const aim = offset(p,-.25*(1-zoom),2.22-.39*zoom);
      camera.position.set(eye.x,p.y+1.48+.38*zoom,eye.z);
      camera.lookAt(aim.x,p.y+1.18-.57*zoom,aim.z);
    },
    dispose() {
      root.removeFromParent();
      seller.dispose();
      shade.dispose();
      root.traverse(o => {
        o.geometry?.dispose();
        if (o.material===glassMat || o.material===enamel) return;
        if (o!==shade) o.material?.map?.dispose();
        o.material?.dispose();
      });
    },
  };
}
