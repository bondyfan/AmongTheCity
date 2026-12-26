import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { BuildingModel, Debris, Dust } = await import('../js/destructible.js');
const { Interiors } = await import('../js/interiorsim.js');
const { buildingPlan } = await import('../js/interiors.js');
const { roofGeometry, buildingWallHex } = await import('../js/meshes.js');
const { traceModels } = await import('../js/interior-ray.js');
const { CityWorld } = await import('../js/city.js');
const { exhaust, plumeBurst } = await import('../js/blast-fx.js');
const { MISSILE } = await import('../js/config.js');
const { WorldRepairs, UNUSED_MS } = await import('../js/world-repairs.js');
const { survivingRoof } = await import('../js/damage-cover.js');
globalThis.document ??= {createElement:()=>({getContext:()=>null})};

function tenement(t) {
  // The same ordinary four-storey house used in the helicopter replay.
  const f = { _id:141562714, _home:'5,-2', h:13.6, lv:4, t:'residential', r:'gabled',
    o:[[633,-222.2],[642.7,-222],[643.2,-222],[643.1,-214.8],[642.9,-199.9],
       [642.8,-189.8],[642.6,-172.5],[632.4,-172.7],[632.5,-189.8]] };
  const scene = new THREE.Scene();
  const plan = buildingPlan(f, [], [], 220);
  plan.facades = false;
  plan.wallHex = buildingWallHex(f);
  const debris = new Debris(scene, () => 220);
  const m = new BuildingModel(scene, f, plan, {debris}, {shellOnly:true});
  m.bb = {minX:632.4,maxX:643.2,minZ:-222.2,maxZ:-172.5};
  m.addShell();
  m.addRoof(roofGeometry(f, plan.top, plan.wallHex));
  t.after(() => m.dispose());
  return m;
}

test('the flight hint and a cold replay produce identical colliders and surviving pieces', t => {
  const a = tenement(t), b = tenement(t);
  const sim = Object.assign(Object.create(Interiors.prototype), {models:new Map([[a.f._id,a]])});
  sim.prepareRooms(a.f);
  sim.prepareRooms(a.f);
  assert.equal(sim._approach.size, 1);
  sim._stepApproach(Infinity);
  assert.ok(a.interiorBuilt && !a.damaged && !a.populated);
  assert.equal(sim._approach.size, 0);
  const ray = () => traceModels([a], {x:620,y:228.37,z:-197.95}, {x:1,y:0,z:0}, 16);
  assert.ok(ray());
  const roof = a._roof.geometry;
  for (const m of [a,b]) {
    const n = m.blast(632.63,228.37,-197.95,MISSILE.blast);
    assert.ok(n > 0 && m.alive > 0);
    for (let i=0;i<240;i++) m.update(1/60);
    assert.equal(m.settle <= 0, true);
    assert.ok(m._edges.count > 0);
    assert.ok(m._rubble.count > 0 && !m._fall);
    const attrs = m._roof.geometry.attributes;
    assert.ok(attrs.position.count > 0);
    for (const attr of Object.values(attrs)) {
      assert.equal(attr.count, attrs.position.count);
      assert.ok(attr.array.every(Number.isFinite));
    }
  }
  assert.notEqual(a._roof.geometry, roof);
  assert.equal(ray(), null);
  const state = m => m.pieces.map(p => [p.dead,p.k]);
  assert.deepEqual(state(a),state(b));
  const alive = a.alive;
  a.blast(642.4,227.6,-200.05,MISSILE.blast);
  assert.ok(a.alive < alive);
  assert.equal(a.hits,2);
});

test('storeys detach in sequence and the same large panels persist beyond the flight of small debris', t => {
  const m = tenement(t);
  m.fx.dust = new Dust(m.scene);
  m.blast(632.63,228.37,-197.95,MISSILE.blast);
  const mesh = m._rubble, n = mesh.count;
  const height = d => mesh.instanceMatrix.array[d.slot*16+13];
  const plate = level => m._fall.moving.find(d=>!d.roof && d.level===level && !d.pitch && d.w>1 && d.l>1);
  const skin = m._roof.geometry;
  const roof = m._fall.moving.filter(d=>d.roof);
  const lower = plate(1), upper = plate(4);
  assert.ok(lower && upper && n>100);
  assert.ok(m._fall.moving.some(d=>d.pitch && d.w*d.l>2));
  const tick = frames => {
    for (let i=0;i<frames;i++) {
      m.update(1/60);
      m.fx.dust.update(1/60);
      m.fx.debris.update(1/60);
    }
  };
  tick(18);
  assert.equal(m._roof.geometry,skin);
  tick(18);
  assert.notEqual(m._roof.geometry,skin);
  assert.ok(roof.some(d=>d.pitch>0 && height(d)>m.plan.top));
  assert.ok(height(lower)<lower.y-.05);
  assert.ok(Math.abs(height(upper)-upper.y)<.01);
  tick(54);
  assert.ok(height(upper)<upper.y-.3);
  assert.ok(m.fx.dust.slots.some(p=>p.live && p.t<.15 && p.y<224));
  tick(180);
  assert.equal(m._fall,null);
  assert.ok(height(upper)<upper.y-3);
  assert.ok(m._wreck.piles.size>10);
  assert.ok(m.fx.dust.slots.some(p=>p.live));
  const chips = m._wreck.chips;
  assert.ok(chips.count > n && chips.count <= chips.instanceMatrix.count);
  assert.ok(chips.instanceMatrix.array.every(Number.isFinite));
  const chipVersion = chips.instanceMatrix.version;
  const version = mesh.instanceMatrix.version;
  tick(1000);
  assert.equal(m.fx.debris.mesh.count,0);
  assert.equal(m.fx.dust.slots.filter(p=>p.live).length,0);
  assert.equal(mesh.count,n);
  assert.equal(mesh.instanceMatrix.version,version);
  assert.equal(chips.instanceMatrix.version,chipVersion);
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
});

test('a follow-up blast can break the supporting slab during the landing bounce', t => {
  const m = tenement(t);
  m.blast(632.63,228.37,-197.95,MISSILE.blast);
  let d;
  for (let i=0;i<180 && !d;i++) {
    m.update(1/60);
    d = m._fall?.moving.find(p=>p.landed && p.surface && p.bed>223);
  }
  assert.ok(d);
  const support = d.surface;
  m.blast(d.endX,d.bed,d.endZ,2);
  assert.ok(support.dead);
  m.update(1/60);
  assert.ok(d.active && !d.landed && d.surface !== support);
});

test('overlapping impacts retain falling panels and release rubble when its deck is removed', t => {
  const m = tenement(t);
  m.blast(632.63,228.37,-197.95,MISSILE.blast);
  for (let i=0;i<80;i++) m.update(.05);
  const retained = [...m._wreck.resting].find(d=>d.bed>223);
  assert.ok(retained);
  const mesh = m._rubble;
  m.blast(retained.endX,retained.bed,retained.endZ,2);
  m.update(.016);
  assert.ok(retained.active && !retained.landed);
  const inFlight = m._fall.moving.length;
  m.blast(632.5,228,-176,8);
  assert.ok(m._fall.moving.length>inFlight);
  m.blast(633,229,-218,12);
  assert.equal(mesh,m._rubble);
  assert.ok(mesh.count<=mesh.instanceMatrix.count);
  assert.equal(new Set(m._fall.moving.map(d=>d.slot)).size,m._fall.moving.length);
  for (let i=0;i<200;i++) m.update(.05);
  assert.equal(m._fall,null);
  assert.ok(mesh.instanceMatrix.array.every(Number.isFinite));
  assert.ok([...m._wreck.resting].every(d=>!d.surface.dead));
  const chips = m._wreck.chips;
  assert.ok(chips.count<=chips.instanceMatrix.count);
  let disposed = false;
  chips.addEventListener('dispose',()=>{disposed = true;});
  t.after(()=>assert.ok(disposed));
});

test('two real rocket contacts finish collapsing without a streaming tick and repair restores only building tiers', t => {
  const m = tenement(t), {f,scene} = m, key = f._home;
  const chunk = new THREE.Group(), hidden = new Set([f._id]);
  const repairs = new WorldRepairs(() => 1000);
  const world = Object.assign(Object.create(CityWorld.prototype), {
    city:{chunkIndex:new Map([[key,{buildings:[f],roads:[]}]])},
    repairs, built:new Map([[key,chunk]]), _detail:new Map([[key,'shell']]),
    mats:{hidden,facades:false,building:new THREE.MeshLambertMaterial()},
  });
  const dust = m.fx.dust = new Dust(scene);
  const sim = world.interiors = Object.assign(Object.create(Interiors.prototype),{
    world, hidden, dust, debris:m.fx.debris, models:new Map([[f._id,m]]), occupants:[],
    _dseq:0, damageVersion:0, _dirty:new Set([key]), activate:()=>m, _panic(){},
  });
  const step = frames => {for (let i=0;i<frames;i++) sim.advanceDamage(1/60);};
  const ray = () => sim.traceImpact({x:620,y:228.37,z:-197.95},{x:1,y:0,z:0},32);
  const roof = m._roof.geometry;
  assert.ok(ray());
  sim.damage(f,632.62577,228.36884,-197.95,9.5);
  assert.equal(sim._model(f,true),m,'a terrain recheck cannot heal the first breach');
  const panels = m._rubble, start = panels.instanceMatrix.version;
  step(83);
  assert.notEqual(m._roof.geometry,roof);
  assert.ok(panels.instanceMatrix.version>start && m._wreck.moving.length);
  assert.ok(ray(),'the exposed rear wall can take a second hit');
  sim.damage(f,642.40197,227.61128,-200.05,9.5);
  assert.equal(sim._collapsing.size,1);
  assert.equal(sim.damageVersion,2);
  assert.equal(ray(),null);
  step(180);
  assert.equal(m._wreck.moving.length,0);
  assert.ok(dust.slots.some(p=>p.live));
  const chips = m._wreck.chips;
  const low = Array.from({length:panels.count},(_,i)=>panels.instanceMatrix.array[i*16+13]);
  assert.ok(low.filter(y=>y<222).length>panels.count*.85);
  assert.ok(m.alive>0 && panels.count>600 && chips.count>1000);
  assert.equal(chips.boundingSphere,panels.boundingSphere);
  const center = new THREE.Vector3();
  for (const mesh of [chips,panels]) for (let i=0;i<mesh.count;i++) {
    center.fromArray(mesh.instanceMatrix.array,i*16+12);
    assert.ok(mesh.boundingSphere.containsPoint(center));
  }
  const version = panels.instanceMatrix.version;
  step(1200);
  assert.equal(sim._collapsing.size,0);
  assert.equal(panels.instanceMatrix.version,version);
  assert.equal(sim.debris.mesh.count,0);
  assert.equal(dust.slots.some(p=>p.live),false);
  for(const tier of ['full','shell']) {
    world._replaceBuildings(chunk,5,-2,tier);
    assert.equal(chunk.getObjectByName('buildings'),undefined);
  }
  // The pending shell was built with a hole. It may arrive after repair.
  const pending = {key,cx:5,cz:-2,lod:'shell',hadTerrain:true};
  world._inflight = new Map([[key,pending]]);
  repairs.tick({x:638,z:-200},null,1000+UNUSED_MS);
  assert.equal(m.group.parent,null);
  assert.equal(sim.hidden.has(f._id),false);
  assert.equal(sim.damageVersion,3);
  assert.ok(chunk.getObjectByName('buildings'));
  assert.ok(pending.refreshBuildings);
  world._inflight.delete(key);
  Object.assign(world,{scene,_stale:new Set(),_px:new Map(),_hadTerrain:new Map(),_missBy:new Map(),
    _registerPoles(){},_registerTrees(){}});
  const later = new THREE.Group();
  world._finalizeBuild(pending,later,5,-2,3,false,false);
  assert.ok(world.built.get(key).getObjectByName('buildings'));
  for (const tier of [true,'ground','roads','shell','full']) {
    const group = new THREE.Group();
    world._replaceBuildings(group,5,-2,tier);
    assert.equal(!!group.getObjectByName('buildings'),['shell','full'].includes(tier));
  }
});

test('the reflection and shelter footprint follows surviving deck tiles on both sides of a breach', t => {
  const m = tenement(t);
  const original = globalThis.Path2D;
  globalThis.Path2D = class {
    tiles=[];
    moveTo(x,z){this.tiles.push([[x,z]]);}
    lineTo(x,z){this.tiles.at(-1).push([x,z]);}
    closePath(){}
  };
  t.after(()=>{if (original) globalThis.Path2D=original; else delete globalThis.Path2D;});
  const intact = survivingRoof(m);
  m.blast(632.63,228.37,-197.95,9.5);
  m.blast(642.4,227.61,-200.05,9.5);
  const damaged = survivingRoof(m);
  assert.equal(survivingRoof(m),damaged);
  assert.ok(damaged.tiles.length<intact.tiles.length);
  const centers = damaged.tiles.map(tile=>tile.reduce((z,p)=>z+p[1]/4,0));
  assert.ok(centers.some(z=>z<-210) && centers.some(z=>z>-190));
  assert.ok(centers.every(z=>Math.abs(z+199)>4));
});

test('one multi-building impact only remeshes the affected home once', () => {
  const dirty = new Set(['0,0','2,2']), calls = [];
  const buildings = [1,2].map(_id => ({_id,_home:'0,0',o:[[0,0],[4,0],[4,5],[0,5]],h:10}));
  const world = Object.assign(Object.create(CityWorld.prototype), {
    city:{chunkIndex:new Map([['0,0',{buildings}]])}, _base:()=>0,
    _rebuildBuildings:key=>calls.push(key)
  });
  const targets = [];
  world.interiors = Object.assign(Object.create(Interiors.prototype), {
    _dirty:dirty, _dseq:0, world, _panic(){}, _pruneWrecks(){},
    activate(f){dirty.add(f._home);return {blast(){targets.push(f._id);return 1;}};}
  });
  world.damageBuilding(null,2,4,0,9.5);
  assert.deepEqual(targets,[1,2]);
  assert.deepEqual(calls,['0,0']);
  assert.deepEqual([...dirty],['2,2']);
});

test('a chunk dispatched before demolition cannot put the old facade back over the hole', () => {
  const key = '0,0';
  const inf = {key, cx:0, cz:0, lod:'full', hadTerrain:true};
  const group = new THREE.Group();
  const facade = new THREE.Group();
  facade.name = 'buildings';
  group.add(facade);
  const world = Object.assign(Object.create(CityWorld.prototype), {
    scene:new THREE.Scene(), built:new Map(), _inflight:new Map([[key,inf]]),
    _detail:new Map(), _stale:new Set(), _px:new Map(), _hadTerrain:new Map(), _missBy:new Map(),
    _registerPoles(){}, _registerTrees(){},
    city:{chunkIndex:new Map([[key,{buildings:[{_home:key,_id:1}]}]])},
    mats:{hidden:new Set([1])}
  });
  world._rebuildBuildings(key);
  world._inflight.delete(key);
  world._finalizeBuild(inf,group,0,0,3,false,false);
  assert.equal(world.built.get(key),group);
  assert.equal(facade.parent,null);
  assert.equal(group.getObjectByName('buildings'),undefined);
  assert.ok(!inf.stale);
});

test('dust has space for impact after a long flight and is fully reusable', () => {
  const dust = new Dust(new THREE.Scene());
  exhaust(dust,{x:0,y:8,z:0,trail:0},180,8,0);
  const active = () => dust.slots.filter(p=>p.live);
  const count = active().length;
  assert.ok(count > 20);
  plumeBurst(dust,180,8,0,9.5,0);
  assert.ok(active().length >= count+30);
  assert.ok(active().every(p=>p.s.visible && p.m.opacity>0));
  for (let i=0;i<480;i++) dust.update(1/60);
  assert.equal(active().length,0);
});

test('a second exhaust trail can replace faded smoke in a full pool', () => {
  const dust = new Dust(new THREE.Scene());
  for (let i=0;i<dust.slots.length;i++) dust.puff(i,0,0,1,3,2,.8,0x444444);
  dust.update(1.2);
  exhaust(dust,{x:0,y:8,z:0,trail:0},24,8,0);
  assert.ok(dust.slots.filter(p=>p.live && p.y===8).length>24);
  assert.equal(dust.slots.filter(p=>p.live).length,dust.slots.length);
});

test('evacuees update at distance and regain normal detail one at a time up close', () => {
  const model = {f:{_id:1}}, calls = [];
  let steps = 0;
  const sim = Object.assign(Object.create(Interiors.prototype), {
    models:new Map([[1,model]]), focus:{x:80,z:0},
    occupants:[0,1].map(x=>({model, x, z:0, crowdLod:true, cit:{setLod:v=>calls.push(v)}})),
    sharedResidents:{follow(){steps++;return true;}}
  });
  sim._occupantStep(.02);
  assert.equal(steps,2);
  assert.equal(calls.length,0);
  sim.focus.x = 5;
  sim._occupantStep(.02);
  sim._occupantStep(.02);
  assert.deepEqual(calls,[null]);
  sim._occupantStep(.08);
  assert.deepEqual(calls,[null,null]);
  assert.equal(steps,8);
});

test('a saturated debris pool still shows new impacts and retires all fragments', () => {
  const debris = new Debris(new THREE.Scene());
  for (let i=0;i<debris.max*3;i++) {
    debris.spawn({x:i,y:6,z:0,hx:.6,hy:.4,hz:.1,k:1,col:0xabcdef,yaw:0},2,3,1,1);
  }
  assert.equal(debris.mesh.count,debris.max);
  debris.update(.016);
  assert.equal(debris.mesh.count,debris.max);
  assert.ok(debris.list.every(d=>d.x>=debris.max*2));
  for(let i=0;i<400;i++) debris.update(.05);
  assert.equal(debris.mesh.count,0);
  assert.ok(debris.mesh.boundingSphere.isEmpty());
  const street = {x:-6000,y:9,z:500,hx:.6,hy:.4,hz:.1,k:1,col:0xabcdef,yaw:0};
  debris.spawn(street,11,0,0,0);
  const bounds = debris.mesh.boundingSphere;
  const origin = new THREE.Vector3().copy(street);
  assert.ok(bounds.containsPoint(origin) && bounds.radius<3);
  for(let i=0;i<6;i++) debris.update(.05);
  assert.ok(bounds.containsPoint(new THREE.Vector3().copy(debris.list[0])));
  assert.ok(!bounds.containsPoint(origin));
});
