import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { equipVehicle, updateVehicle, releaseVehicle, equipOfficer } = await import('../js/police-gear.js');
const { makeCitizen } = await import('../js/citizen.js');
const { Vehicles, setCarLod } = await import('../js/vehicles.js');
const { Traffic } = await import('../js/traffic.js');
await import('./car-canvas.mjs');

function patrol(t) {
  const vehicles = new Vehicles(new THREE.Scene());
  const traffic = new Traffic({ roads: [], signals: [], onTileLoaded() {} }, vehicles);
  const car = traffic.spawnPatrol(0, 0, 0);
  t.after(() => {
    traffic.setSiren(car, false);
    releaseVehicle(car);
    vehicles.remove(car);
  });
  return { car, traffic, vehicles };
}

test('a station patrol settles on the kerb and stays there when the player jumps', t => {
  const { car, vehicles } = patrol(t);
  const kerb = 220.2;
  vehicles.world = {
    terrain: { ready: () => true, heightAt: () => 220 },
    surfaceY: (x, z, near) => ({ road: true, y: near > kerb + 1 ? kerb + 4 : kerb }),
  };
  vehicles.focus = { x: 2, y: kerb, z: 0 };
  for (const height of [0, .6, 1.25, 1.8, 1.25, .6, 0]) {
    vehicles.focus.y = kerb + height;
    vehicles.update(1 / 60);
    assert.equal(car.y, kerb);
    assert.equal(car.mesh.position.y, kerb);
  }
});

test('patrol and meshless simulations need no extra resources', t => {
  const { car } = patrol(t);
  const original = [...car.mesh.children];
  equipVehicle(car, 'patrol');
  assert.deepEqual(car.mesh.children, original);
  for (const empty of [null, {}, { mesh: {} }, { mesh: new THREE.Group() }]) {
    equipVehicle(empty, 'tank');
    assert.equal(updateVehicle(empty, .1, 0, 10), null);
    releaseVehicle(empty);
    equipOfficer(empty, 'army');
    assert.equal(empty?.mass, undefined);
  }
});

test('Czech patrols share a silver estate wrap with clear arches, bonnet and tailgate', t => {
  const { car } = patrol(t);
  const other = patrol(t).car;
  assert.equal(car.kind,'octaviaCombi');
  assert.equal(car.color,0xb9bec4);
  const wrap = car.mesh.getObjectByName('patrol-markings');
  const second = other.mesh.getObjectByName('patrol-markings');
  assert.ok(wrap.geometry === second.geometry && wrap.material === second.material);
  assert.ok(wrap.material.alphaTest > 0 && !wrap.castShadow && wrap.receiveShadow);
  assert.ok(car.mesh.userData.body.getObjectById(wrap.id));
  const {position:p,uv,normal} = wrap.geometry.attributes;
  assert.equal(uv.count,p.count);
  const panels = new Set();
  for (let i=0;i<p.count;i++) {
    const x=p.getX(i), y=p.getY(i), z=p.getZ(i);
    assert.ok(uv.getX(i)>=0 && uv.getX(i)<=1 && uv.getY(i)>=0 && uv.getY(i)<=1);
    if (Math.abs(x)>.79) {
      panels.add(x>0?'right':'left');
      assert.ok(Math.hypot(Math.abs(z)-1.343,Math.max(0,y-.32)) > .345);
    }
    if (normal.getY(i)>.9 && z<-1 && Math.abs(x)<.4) panels.add('bonnet');
    if (normal.getZ(i)>.9 && z>2.25) panels.add('tailgate');
  }
  assert.equal(panels.size,4);
  setCarLod(car.mesh,true);
  assert.ok(wrap.visible);
});

test('both armoured carriers replace even far and instanced parts, restore a patrol on release', t => {
  const { car, vehicles, traffic } = patrol(t);
  const root = car.mesh, original = [...root.children], { len, wid } = car;
  for (const kind of ['tactical', 'army']) {
    equipVehicle(car, kind);
    equipVehicle(car, kind);
    const model = root.getObjectByName('police-'+kind);
    assert.ok(model && car.mass > 3 && car.len > len && car.wid > wid);
    const bounds = new THREE.Box3().setFromObject(model);
    assert.ok(bounds.max.z < car.len/2+.01 && bounds.min.z > -car.len/2-.01);
    assert.ok(bounds.max.x < car.wid/2+.01 && Math.abs(bounds.min.y) < .01);
    for (const far of [true, false]) {
      setCarLod(root, far);
      const visible = [];
      root.traverseVisible(o => visible.push(o));
      assert.ok(visible.includes(model));
      assert.ok(!original.some(o => visible.includes(o)));
      assert.ok(!root.userData.members.some(m => visible.includes(m.node)));
    }
    car.speed = 8;
    traffic.setSiren(car, true);
    traffic._tickSirens(.01);
    vehicles.update(.02);
    assert.equal(updateVehicle(car, .02, 0, -30), null);
    assert.ok(model.getObjectByName('tyre').rotation.x < 0);
    if (kind === 'tactical') assert.ok(model.children.some(m => m.material === car._cop.l.material));
    releaseVehicle(car);
    releaseVehicle(car);
    assert.deepEqual(root.children, original);
    assert.equal(car.len, len);
    assert.equal(car.wid, wid);
    assert.equal('mass' in car, false);
  }
});

test('tank rolls its belts, respects turret slew and reports the rendered muzzle on a slope', t => {
  const { car, vehicles } = patrol(t);
  equipVehicle(car, 'tank');
  const tracks = car.mesh.getObjectByName('tracks');
  const barrel = car.mesh.getObjectByName('barrel');
  let disposed = 0;
  tracks.addEventListener('dispose', () => disposed++);
  const before = tracks.instanceMatrix.version;
  Object.assign(car, { x: 104.5, y: 207.8, z: -132, _gp: .048, _gr: -.025, speed: 5, heading: -.7 });
  const point = [car.x-45, car.z+19, car.y+3];
  assert.equal(updateVehicle(car, .01, ...point).ready, false);
  assert.ok(tracks.instanceMatrix.version > before);
  for (let i=0; i<100; i++) updateVehicle(car, .02, ...point);
  const m = updateVehicle(car, .02, ...point);
  assert.ok(m.ready);
  vehicles.update(.02);
  barrel.geometry.computeBoundingBox();
  const tip = barrel.localToWorld(new THREE.Vector3(0, 0, barrel.geometry.boundingBox.min.z));
  const axis = tip.clone().sub(barrel.getWorldPosition(new THREE.Vector3())).normalize();
  const target = new THREE.Vector3(point[0], point[2]+1, point[1]);
  assert.ok(axis.angleTo(target.sub(tip)) < .001);
  assert.ok(tip.distanceTo(m) < .001);
  releaseVehicle(car);
  assert.equal(disposed, 1);
  assert.equal(updateVehicle(car, .1, ...point), null);
});

function checkUniform(body) {
  const { cluster: base, handR } = body.parts;
  const { material, geometry } = base;
  const pistol = new THREE.Group();
  handR.add(pistol);
  body.setLod('far');
  equipOfficer(body, 'tactical');
  equipOfficer(body, 'tactical');
  const gear = base.getObjectByName('officer-tactical');
  assert.ok(gear?.isSkinnedMesh && gear.skeleton === base.skeleton);
  assert.equal(base.userData.force, false);
  assert.equal(base.visible, true);
  assert.ok(base.material !== material);
  assert.equal(gear.geometry.attributes.skinIndex.count, gear.geometry.attributes.position.count);
  const bones = new Set(gear.geometry.attributes.skinIndex.array.filter((_,i) => i%4 === 0));
  assert.equal(bones.size, 2);
  assert.ok(Math.max(...bones) < base.skeleton.bones.length);
  equipOfficer(body, 'army');
  assert.equal(gear.parent, null);
  const army = base.getObjectByName('officer-army');
  equipOfficer(body, 'tank');
  assert.ok(army && army.parent === base);
  equipOfficer(body, 'patrol');
  assert.equal(army.parent, null);
  assert.equal(base.userData.force, true);
  assert.ok(base.material === material && base.geometry === geometry);
  assert.ok(pistol.parent === handR);
  assert.equal(base.getObjectByName('officer-tactical'), undefined);
  body.dispose();
}

test('pooled procedural officers keep the pistol when changing outfits', () => {
  for (const archetype of ['m30', 'f30']) checkUniform(makeCitizen({ role: 'police', archetype }));
});

async function policeAvatar(id) {
  const { GLTFLoader } = await import('../libs/GLTFLoader.js');
  const { prepareAvatar } = await import('../js/characters/avatars.js');
  const bytes = readFileSync(new URL('../public/assets/people/avatars/'+id+'.glb', import.meta.url));
  const { scene } = await new GLTFLoader().parseAsync(new Uint8Array(bytes).buffer, '');
  const parts = [];
  scene.traverse(mesh => {
    if (!mesh.isSkinnedMesh || mesh.name.startsWith('far')) return;
    parts.push({ mesh, name: mesh.name.startsWith('near_head') ? 'head' : 'body' });
  });
  return prepareAvatar({ scene, parts, id, sex:id[1], kind:'police', material:new THREE.MeshStandardMaterial() });
}

test('real male and female police avatars keep their own skin and skeleton after reuse', async () => {
  const { clearPeople } = await import('../js/characters/avatars.js');
  const { makeHuman } = await import('../js/characters/human.js');
  for (const id of ['pm03','pf01']) {
    const avatar = await policeAvatar(id);
    checkUniform(makeHuman(avatar, { role: 'police' }, { near:true }));
  }
  clearPeople();
});

test('patrol clothing follows the deployed rig, current texture and active light bar only', async t => {
  const { clearPeople } = await import('../js/characters/avatars.js');
  const { makeHuman } = await import('../js/characters/human.js');
  const { fitPatrol } = await import('../js/police-surface.js');
  const { LAMP_DIRECT_U } = await import('../js/lampmap.js');
  const camera = new THREE.PerspectiveCamera();
  const { car } = patrol(t);
  car.siren = true;
  for (const id of ['pm03','pm06','pm07','pf01']) {
    const avatar = await policeAvatar(id);
    const body = makeHuman(avatar, {role:'police'}, {near:true});
    const kit = fitPatrol(body);
    const mesh = body.parts.cluster, mat = mesh.material;
    assert.ok(mat !== avatar.material && mesh.receiveShadow);
    const cap = mesh.getObjectByName('patrol-cap');
    const vest = mesh.getObjectByName('patrol-vest');
    assert.ok(vest && vest.skeleton === mesh.skeleton && vest.material === mat);
    assert.ok(vest.geometry.attributes.skinIndex.array.every((j,i)=>i%4 || j === avatar.rig.map.chest));
    assert.equal(!!cap, id === 'pm06' || id === 'pm07');
    if (cap) {
      assert.ok(cap.skeleton === mesh.skeleton && cap.material === mat);
      assert.ok(cap.geometry.attributes.skinIndex.array.every((j,i)=>i%4 || j === avatar.rig.map.head));
    }
    const shader = {...THREE.ShaderLib.standard, uniforms:{}};
    mat.onBeforeCompile(shader);
    assert.ok(shader.uniforms.tLampD === LAMP_DIRECT_U.tLampD);
    assert.match(shader.fragmentShader, /atcLampDirect\(atcLampW,atcLampUp/);
    assert.match(shader.fragmentShader, /gl_FragColor.a = 9\./);
    assert.doesNotMatch(shader.fragmentShader, /edgeWrap/);
    const bar = shader.uniforms.uBar.value;
    const render = () => mat.onBeforeRender(null,null,camera);
    avatar.material.map = new THREE.Texture();
    kit.assign(car);
    car._cop.st = 1;
    render();
    assert.ok(mat.map === avatar.material.map);
    assert.equal(shader.uniforms.uRed.value,1);
    const x = bar.x;
    assert.equal(bar.w, 1);
    car._cop.st = 2;
    render();
    assert.equal(shader.uniforms.uRed.value,0);
    assert.notEqual(bar.x, x);
    equipOfficer(body, 'tactical');
    kit.assign(car);
    if (cap) assert.equal(cap.visible,false);
    assert.equal(vest.visible,false);
    equipOfficer(body, 'patrol');
    kit.assign(null);
    render();
    assert.equal(bar.w,0);
    if (cap) assert.equal(cap.visible,true);
    assert.equal(vest.visible,true);
    assert.ok(mesh.material === mat);
    kit.dispose();
    assert.equal(vest.parent,null);
    body.dispose();
  }
  clearPeople();
});

test('drawing a patrol leaves the seeded crew selection free of uniform allocations', async t => {
  const { Officers } = await import('../js/policecops.js');
  const { tierFor } = await import('../js/policetune.js');
  const { setCatalog } = await import('../js/characters/cast.js');
  const { clearPeople, setPeopleReady } = await import('../js/characters/avatars.js');
  const officers = new Officers({ scene:new THREE.Scene() });
  t.after(() => {
    officers.dispose();
    clearPeople();
    setCatalog([]);
  });
  const models = [await policeAvatar('pm06'), await policeAvatar('pf01')];
  setCatalog(models.map(({id,sex}) => ({id,sex,kind:'police'})));
  setPeopleReady(true);
  const unit = { car:{ x:0, y:0, z:0, heading:0 } };
  // The replay seeds Math.random during deploy. Every extra three.js UUID
  // there changes the subsequent reaction time and burst length.
  assert.equal(officers.deploy(unit,2),2);
  const crew = officers._rec.filter(r => !r.free).map(r => r.body);
  for (const body of crew) {
    assert.ok(body.avatar && body.parts.cluster.material === body.avatar.material);
    assert.ok(!body.patrol);
  }
  officers.update(1/60,{ t:1/60, px:8, pz:0, onFoot:true, tier:tierFor(2) });
  for (const body of crew) assert.ok(body.patrol && body.parts.cluster.material !== body.avatar.material);
  officers.dropUnit(unit);
  assert.equal(officers.deploy({...unit,kind:'army'},2),2);
  for (const body of crew) {
    const mesh = body.parts.cluster;
    assert.ok(mesh.getObjectByName('officer-army'));
    assert.ok(!mesh.getObjectByName('patrol-cap')?.visible);
  }
});

test('bullets hit the actual armour above the former patrol roof, even at far LOD', async t => {
  const { traceCar } = await import('../js/shot-car.js');
  const { car } = patrol(t);
  const from = new THREE.Vector3(8, 1.94, 0), dir = new THREE.Vector3(-1, 0, 0);
  for (const kind of ['tank', 'army', 'tactical']) {
    equipVehicle(car, kind);
    for (const far of [false, true]) {
      setCarLod(car.mesh, far);
      const hit = traceCar(car, from, dir, 20);
      assert.equal(hit?.material, 'metal', kind);
      assert.ok(car.armourModel.getObjectById(hit.anchor.id));
    }
    releaseVehicle(car);
    assert.ok(!car.armourModel);
    assert.ok(!traceCar(car, from, dir, 20));
  }
});

test('the patrol halo follows the lit lamp and stops with the siren', t => {
  const { car, traffic } = patrol(t);
  const bar = car._cop;
  assert.equal(bar.glow, undefined);
  traffic.setSiren(car, true);
  traffic._tickSirens(.01);
  const halo = bar.glow;
  assert.ok(halo.visible && halo.material.depthTest && !halo.material.depthWrite);
  assert.ok(halo.material.color.r > halo.material.color.b);
  assert.ok(bar.l.material.emissive.r > bar.l.material.emissive.b);
  assert.equal(halo.position.x, bar.l.position.x);
  traffic._tickSirens(.25);
  assert.ok(halo.material.color.b > halo.material.color.r);
  assert.ok(bar.r.material.emissive.b > bar.r.material.emissive.r);
  assert.equal(halo.position.x, bar.r.position.x);
  traffic.setSiren(car, false);
  assert.equal(halo.visible, false);
  traffic.setSiren(car, true);
  traffic._tickSirens(.51);
  assert.equal(bar.glow, halo);
  assert.ok(halo.visible);
});
