import { Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { scenery } from '../../../prologue-kit.js';
import { makeCarMesh } from '../../../vehicles.js';
import { setDriver } from '../../../cardoor.js';
import { makeCitizen } from '../../../citizen.js';
import { playRecording } from '../../../audio.js';
import { bridge, garage, ground, jarda } from './route.js';

const looks = {
  Kuba: { uid:'welcome-kuba', avatar:'m06', archetype:'man' },
  Tereza: { uid:'welcome-tereza', avatar:'f07', archetype:'woman', jacket:0x7d3731 },
  Jarda: { uid:'jarda', avatar:'m16', archetype:'man', jacket:0x8a6a2c, pants:0x3c4a34, seed:4207 },
  Vašek: { uid:'vasek', jacket:0x525f4d, archetype:'man' },
};

export function actor(ctx,who,p,own) {
  const person = makeCitizen(looks[who],{faceDetail:true});
  own(() => person.dispose());
  person.group.name = who;
  ctx.scene.add(person.group);
  person.group.position.set(p.x,ground(ctx.world,p.x,p.z),p.z);
  return person;
}

// Every kit owns only its static geometry. Shared vehicle and avatar
// resources are released by their respective owners.
function set(ctx,own,name,p,y) {
  const group = new Group();
  const kit = scenery(group);
  own(() => kit.dispose());
  group.name = 'M7 · ' + name;
  ctx.scene.add(group);
  group.position.set(p.x,y,p.z);
  return { group, ...kit };
}

export function crossing(ctx,own,y) {
  const k = set(ctx,own,'Polní přejezd',bridge,y);
  k.group.rotation.y = bridge.h;
  for (let i=0; i<30; i++) k.box(0,-.08,(i-14.5)*.4,5.4,.16,.39,i%3 ? 0x896746 : 0x735436);
  for (const side of [-1,1]) {
    k.box(side*2.6,.07,0,.2,.17,12,0x64513c);
    k.box(side*1.6,-.27,0,.35,.32,12,0x393e41);
    for (const end of [-1,1]) {
      k.box(side*2.6,.46,end*5.7,.16,.8,.16,0xe3e1d7);
      k.box(side*2.6,.73,end*5.7,.175,.1,.175,0xe85a2c,0,true);
    }
  }
  k.finish();
}

export function defence(ctx,own) {
  // The seat normally labels KeyE "Ven". Keep its genuine touch handler,
  // including pointer cancellation, while the key operates the dispenser.
  let action;
  function passengerKey() {
    if (action?.isConnected) return;
    action = globalThis.document?.querySelector?.('.touch-actions [data-control="KeyE"]');
    const label = action?.querySelector('span');
    if (!label || label.textContent !== 'Ven') return;
    const button = action;
    const icon = button.querySelector('svg');
    const before = icon?.style.display;
    label.textContent = 'Akce';
    button.setAttribute('aria-label','Akce');
    if (icon) icon.style.display = 'none';
    own(() => {
      label.textContent = 'Ven';
      button.setAttribute('aria-label','Ven');
      if (icon) icon.style.display = before;
    });
  }
  const strip = set(ctx,own,'Zastavovací pás',{x:0,z:0},0);
  strip.box(0,.036,0,3.8,.07,.29,0x222326);
  for (let i=-9; i<=9; i++) {
    strip.box(.19*i,.075,0,.09,.015,.29,0xf6b33a,0,true);
    strip.box(.19*i,.14,0,.025,.14,.026,0xc0c8cc,.18);
  }
  strip.finish();
  strip.group.visible = false;
  const ring = new Mesh(new RingGeometry(.26,.32,32),new MeshBasicMaterial({ color:0xf9bb46 }));
  ring.name = 'M7 · Zaměření SUV';
  ring.visible = false;
  ctx.scene.add(ring);
  own(() => {
    ring.removeFromParent();
    ring.material.dispose();
    ring.geometry.dispose();
  });
  const sounds = [];
  own(() => sounds.forEach(sound => sound.stop()));
  function sound(id,level) {
    sounds.push(playRecording(id,{level}));
  }
  return {
    lock(suv,ready) {
      ring.visible = !!suv;
      if (!suv) return;
      ring.position.set(suv.x,suv.y+2.25,suv.z);
      ring.material.color.setHex(ready ? 0x46ff82 : 0xf9bb46);
      ring.scale.setScalar(ready ? 1.65 : 1.25);
    },
    faceCamera() {
      passengerKey();
      if (ring.visible) ring.quaternion.copy(ctx.camera.quaternion);
    },
    drop(p,h) {
      strip.group.position.set(p.x,ground(ctx.world,p.x,p.z),p.z);
      strip.group.rotation.y = h;
      strip.group.visible = true;
      strip.group.scale.x = .18;
      sound('hit_metal',.5);
    },
    unfold(age) {
      strip.group.scale.x = Math.min(1,.18 + age*9);
      strip.group.visible = age < 1.55;
    },
    snap() { sound('tyre_leak',.78); sound('skid_bark',.48); },
    ram() { sound('debris_crash',.65); },
  };
}

// A still insert filmed inside a small isolated copy of the warehouse.
// Neither the parked-car registry nor the active player enters this set.
export function photograph(ctx,own) {
  const y = ground(ctx.world,jarda.x,jarda.z)-18;
  const k = set(ctx,own,'Fotka z haly',jarda,y);
  k.box(0,-.09,0,24,.16,18,0x686966);
  k.box(0,3,-3.9,24,6,.2,0x626e74);
  k.box(0,5.9,0,24,.2,18,0x22292c);
  for (const side of [-1,1]) k.box(side*6.4,3,0,.2,6,18,0x343e43);
  for (let i=-6;i<=6;i++) {
    k.box(i*1.1,2.7,-3.77,.075,5.4,.08,0x333e46);
    k.box(i*.95,.005,-1,.6,.015,.08,0xefbf48);
  }
  k.box(0,2.87,-3.72,7,.065,.09,0xe0f3ff,0,true);
  k.box(-2.2,1.4,-3.45,.42,3.2,.4,0xe4ac36);
  k.box(-2.2,1.25,-3.22,.42,.3,.04,0x222526);
  k.sign(1.7,2.24,-3.56,1.12,.51,['017'],0,'#e1ac35','#242628');
  for (let i=0;i<4;i++) {
    k.box(4.4,.48+i*.86,-2.16,2.7,.8,1.5,0x8c633e);
    k.box(4.4,.48+i*.86,-1.4,.11,.8,.03,0x383432);
  }
  k.box(1.43,.57,.97,.64,.42,.16,0x222329);
  k.box(1.43,.79,.97,.22,.07,.08,0x524436);
  k.box(1.43,.66,1.055,.61,.025,.015,0x918871);
  k.finish();
  const {group} = makeCarMesh(0xb7bdc2,'mercedes');
  own(() => group.removeFromParent());
  setDriver({mesh:group},null);
  group.rotation.y = Math.PI/2;
  group.position.set(jarda.x,y,jarda.z-.54);
  ctx.scene.add(group);
  const man = actor(ctx,'Vašek',jarda,own);
  man.group.position.set(jarda.x+1.11,y,jarda.z+.92);
  man.group.rotation.y = 2.85;
  // The lens stays still except for a slow crop towards the face.
  return t => {
    ctx.camera.position.set(jarda.x-2.95+t*.26,y+1.61,jarda.z+4.18-t*.21);
    ctx.camera.lookAt(jarda.x+.16+t*.42,y+1.03+t*.16,jarda.z+.13);
  };
}

// Only the first blue shutter has Jarda's horizontal white stripe.
// The pin remains at the entrance so it cannot give the answer away.
export const doors = [
  { x:880.2,z:115.2,blue:true },
  { ...garage,blue:true,stripe:true },
  { x:887.8,z:115.7,stripe:true },
  { x:890.8,z:115.7,blue:true },
  { x:893.8,z:115.8 },
];

export function shutters(ctx,own) {
  let roller;
  for (const door of doors) {
    const y = ground(ctx.world,door.x,door.z-1);
    const k = set(ctx,own,'Vrata',door,y+2.27);
    for (let i=0; i<18; i++) {
      const color = door.stripe && (i===6 || i===7) ? 0xe7ebdf : door.blue ? 0x235391 : 0x853726;
      k.box(0,-.063-.126*i,-.133,2.72,.121,.09,color,0,true);
    }
    for (const side of [-1,1]) k.box(side*1.38,-1.13,-.145,.072,2.28,.17,0x484e54);
    k.box(0,-1.58,-.215,.39,.07,.08,0x1e252b);
    k.finish();
    if (door.x === garage.x) roller = k.group;
  }
  const inside = set(ctx,own,'Dílna',garage,roller.position.y);
  inside.box(0,-1.13,-.075,2.74,2.26,.055,0x121618,0,true);
  inside.box(0,.065,-.145,2.9,.13,.32,0x4f5657);
  inside.box(0,-.044,-.23,1,.05,.06,0xffdb9c,0,true);
  inside.finish();
  return open => { roller.scale.y = Math.max(.035,1-open); };
}
