import * as THREE from 'three';
import { BONE } from './bodyshape.js';
import { SLOT } from './characters/skeletonmap.js';
import { partGeometry } from './characters/avatars.js';
import { patchPeopleMaterial } from './peoplemat.js';
import { parts } from './police-gear-parts.js';

const worn = new WeakMap(), uniforms = new Map(), fabrics = {};
let hardware;

// The downloaded people's driver joints are invisible. Bind helmet and vest
// directly to the drawn skeleton, including during a fall. The old procedural
// citizens expose the same skeleton interface with their own bone numbers.
function equipment(body, army) {
  const rig = body.avatar?.rig;
  const d = rig?.dims;
  const head = rig ? rig.slotBone[SLOT.head] : BONE.head;
  const chest = rig ? rig.slotBone[SLOT.chest] : BONE.chest;
  const k = d ? d.shoulderY/1.44 : (body.arch?.h ?? 1.78)/1.78;
  const y = d ? d.headY + .104*k : 1.666*k;
  const z = rig ? rig.worldP[head*3+2] - .028*k : -.007*k;
  const key = [army, head, chest, k, y, z].join('/');
  let geometry = uniforms.get(key);
  if (geometry) return geometry;

  const a = parts();
  const black = 0x13181d, edge = 0x535f65;
  const fabric = army ? 0x4d5539 : 0x252f3c;
  const strap = army ? 0x948566 : 0x425366;
  const plate = army ? 0x343e2e : 0x18202b;
  a.attach(head);
  const skull = (c, w, h, depth, dy, dz) => a.oval(c, w*k, h*k, depth*k, 0, y+dy*k, z+dz*k);
  // Knitted hood and neck, helmet shell and rim. A split amber or blue
  // visor sits inside the heavy rubber seal, with a raised bridge.
  skull(black, .111, .155, .134, -.017, 0);
  skull(black, .095, .12, .103, -.136, .02);
  skull(plate, .142, .065, .167, .063, 0);
  skull(fabric, .14, .114, .161, .074, 0);
  skull(black, .116, .053, .049, .003, -.107);
  for (const s of [-1, 1]) {
    a.box(army ? 0xb98035 : 0x537993, .082, .041, .023, s*.047*k, y, z-.148*k, 0, s*.32);
    a.box(0xa1b7bb, .042, .006, .004, s*.051*k, y+.013*k, z-.16*k, 0, s*.32);
    a.oval(plate, .031, .067, .055, s*.116*k, y+.006, z+.012);
    a.box(strap, .015, .034, .084, s*.14*k, y+.048, z);
  }
  a.box(black, .048, .052, .023, 0, y+.092, z-.161*k);
  a.box(edge, .025, .024, .023, 0, y+.097, z-.167*k);

  a.attach(chest);
  const vest = (c, w, h, depth, x, height, offset, rz = 0) =>
    a.box(c, w*k, h*k, depth*k, x*k, height*k, offset*k, 0, 0, rz);
  a.plate(plate, .311*k, .392*k, .246*k, 0, 1.252*k, 0, .35*k, .25*k);
  vest(fabric, .288, .285, .057, 0, 1.284, -.133);
  vest(fabric, .287, .311, .12, 0, 1.268, .138);
  for (const s of [-1, 1]) {
    vest(strap, .061, .165, .248, s*.103, 1.418, 0, s*.08);
    vest(black, .06, .04, .035, s*.102, 1.401, -.127);
    vest(strap, .032, .281, .025, s*.101, 1.265, .194);
  }
  for (let i = -1; i <= 1; i++) {
    vest(strap, .084, .127, .073, i*.093, 1.18, -.178);
    vest(fabric, .088, .041, .076, i*.093, 1.222, -.185);
    vest(black, .079, .032, .075, i*.093, 1.267, -.177);
  }
  vest(black, .082, .147, .056, -.15, 1.331, -.122);
  vest(black, .012, .135, .012, -.17, 1.455, -.128);
  vest(army ? strap : 0xc4d2e0, .172, .043, .01, .012, 1.36, -.163);
  vest(army ? strap : 0xc4d2e0, .181, .043, .01, 0, 1.343, .206);
  geometry = a.geometry();
  uniforms.set(key, geometry);
  return geometry;
}

export function equipOfficer(body, kind) {
  const base = body?.parts?.cluster;
  if (!base?.isSkinnedMesh || !base.skeleton) return;
  const role = kind === 'tank' ? 'army' : kind;
  const old = worn.get(body);
  if (old) {
    if (old.role === role) return;
    old.gear.removeFromParent();
    base.material = old.material;
    base.geometry = old.geometry;
    body.setLod?.(old.lod);
    worn.delete(body);
  }
  if (role !== 'tactical' && role !== 'army') return;

  const army = role === 'army';
  hardware ??= patchPeopleMaterial(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .8 }));
  const gear = new THREE.SkinnedMesh(equipment(body, army), hardware);
  gear.name = 'officer-' + role;
  gear.bindMode = base.bindMode;
  gear.bind(base.skeleton, base.bindMatrix);
  gear.boundingSphere = base.boundingSphere;
  gear.renderOrder = 2;
  gear.receiveShadow = true;
  // The distant crowd mesh has a baked patrol uniform and no sockets for
  // specialist equipment. Keep the rig for the deployed specialists only.
  const force = base.userData.force;
  const lod = force == null ? null : force ? 'far' : 'near';
  worn.set(body, { role, gear, geometry: base.geometry, material: base.material, lod });
  body.setLod?.('near');
  base.material = fabrics[role] ??= patchPeopleMaterial(new THREE.MeshStandardMaterial({
    color: army ? 0x656e4c : 0x303b49, roughness: .89,
  }));
  // Hide the peaked cap and hair with the original head, without changing
  // the geometry or material of another officer wearing the same avatar.
  if (body.avatar) base.geometry = partGeometry(body.avatar, 'body') ?? base.geometry;
  base.add(gear);
}
