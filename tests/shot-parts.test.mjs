import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { trace, shotPath, applySurface } from '../js/foot-trace.js';
import { surfaceType } from '../js/shot-ground.js';
import { climate } from '../js/climate.js';
import { Armory } from '../js/armory.js';
register(new URL('./three-alias.mjs',import.meta.url));
// a car paints its plate and badge on a <canvas>; nothing here reads a pixel
const ctx2d = new Proxy({}, {
  get: (_, k) => k === 'measureText' ? () => ({ width: 200 })
    : k === 'createLinearGradient' || k === 'createRadialGradient'
      ? () => ({ addColorStop() {} })
      : k === 'getImageData' ? (x, y, w, h) => ({ data: new Uint8ClampedArray(w * h * 4) })
        : k === 'canvas' ? { width: 1, height: 1 } : () => {},
  set: () => true,
});
globalThis.document ??= { createElement: () => ({ width: 1, height: 1, style: {},
  getContext: () => ctx2d, toDataURL: () => '' }) };

// Load the full catalogue, including the three island-only bodies.
const { _setRegionForTest } = await import('../js/regions.js');
_setRegionForTest('mahe');
const THREE = await import('three');
const { CAR_KINDS, Vehicles, setCarLod, driveStep } = await import('../js/vehicles.js');
const { setCarState } = await import('../js/carmesh.js');
const { LightPools } = await import('../js/lightpools.js');
const { puncture } = await import('../js/flat-tyres.js');
const { BuildingModel } = await import('../js/destructible.js');
const { Vector3 } = THREE;
const fleet = new Vehicles(new THREE.Scene());
const add = (kind='octavia', heading=0) => fleet.add(kind,0,0,heading,0x325689);
const damage = h => applySurface({},h,'bullet',34);
function shoot(c,x,y,z,dx,dy,dz) {
  c.mesh.updateMatrixWorld(true);
  return trace({}, c.mesh.localToWorld(new Vector3(x,y,z)),
    new Vector3(dx,dy,dz).transformDirection(c.mesh.matrixWorld),30,[c]);
}
function wheel(c,i,offset=.86) {
  const w = c.wheels[i], r = c.mesh.userData.wheelR, side = i&1 ? 1 : -1;
  return shoot(c,side*3,w.position.y,w.position.z+offset*r,-side,0,0);
}

// Points inside actual lenses, including a continuous tail strip and a
// tractor's separate trailer. A bounding box cannot pass these tests.
const lenses = {
  ranger:[.785,1.103,.801,1.202],
  picasso:[.66,.649,.718,.883],
  golf4:[.633,.622,.645,.832],
  miniHatch:[.56,.618,.61,.702], compactSUV:[.59,.78,.62,.91], short4x4:[.554,.81,.61,.46],
  octavia:[.709,.692,.67,.93], octaviaCombi:[.709,.692,.68,.90],
  tesla:[.702,.614,.689,.934], roadster:[.759,.397,.469,.767],
  fabia:[.667,.612,.667,.732], bmw:[.683,.599,.692,.753],
  mercedes:[.695,.599,.670,.770], van:[.703,.788,.818,.940],
  truck:[.80,.62,.86,.78], bus:[.86,.74,1.05,.98],
  trolleybus:[.956,.855,.988,1.232], semi:[.8,.62,.88,.95],
};
function lamp(c,i) {
  const [x,y,rx,ry] = lenses[c.kind], s = i&1 ? 1 : -1;
  return i < 2 ? shoot(c,s*x,y,-9,0,0,1) : shoot(c,s*rx,ry,18,0,0,-1);
}
for (const kind of [...CAR_KINDS,'semi','trolleybus','roadster']) {
  test(kind+': moving, rotated mesh, all four tyres and lamps',()=>{
    const c=add(kind,1.13);
    assert.equal(c.kind,kind);
    c._pv=c.speed=8;
    for (const i of [1,2,0,3]) {
      c.x+=1.3; c.z+=.32;
      fleet.update(.02);
      const h=lamp(c,i);
      assert.equal(h?.part,'lamp',kind+' lamp '+i);
      assert.equal(h.index,i);
      assert.equal(wheel(c,i)?.part,'tyre');
      assert.equal(wheel(c,i)?.index,i);
      assert.equal(wheel(c,i,0)?.material,'metal');
    }
    fleet.remove(c);
  });
}

test('32Tr distinguishes the second projector, rear lens and metal between lights',()=>{
  const c=add('trolleybus',1.13);
  try {
    for (const sign of [-1,1]) {
      const front=shoot(c,sign*.738,.788,-9,0,0,1);
      const rear=shoot(c,sign*.988,.715,18,0,0,-1);
      assert.equal(front?.part,'lamp');
      assert.equal(front.index,sign>0 ? 1 : 0);
      assert.equal(rear?.part,'lamp');
      assert.equal(rear.index,sign>0 ? 3 : 2);
      assert.equal(shoot(c,sign*.88,.723,-9,0,0,1)?.part,'body');
    }
  } finally { fleet.remove(c); }
});

function emission(m) {
  const {cfx,position} = m.geometry.attributes;
  const sum = [0,0,0,0,0];
  for(let i=0;i<position.count;i++){
    const x=position.getX(i), s=Number(x>0), code=cfx.getZ(i);
    sum[s]+=cfx.getY(i);
    if(code===1) sum[s+2]++;
    if(code===2 && Math.abs(x)>.24) sum[4]+=s ? 1 : 10000;
  }
  return sum;
}

test('lamp damage is local, persistent and idempotent on near, brake and pooled far geometry',()=>{
  const car=add(), twin=add();
  const a=car.mesh.userData.carState, b=twin.mesh.userData.carState;
  assert.equal(a.body.geometry,b.body.geometry);
  assert.equal(damage(lamp(car,0)).destroyed,true);
  assert.equal(damage(lamp(car,0)).destroyed,false);
  assert.equal(lamp(car,0).material,'metal');
  assert.equal(damage(lamp(car,2)).destroyed,true);
  assert.equal(car.brokenLamps,5);
  for (const far of [true,false,true,false]) {
    setCarLod(car.mesh,far);
    setCarState(car.mesh,false,false);
    setCarState(car.mesh,true,true);
    const m=far?a.far:a.body, other=far?b.far:b.body;
    const [l,r,tl,tr,brake]=emission(m);
    assert.ok(l===0 && tl===0 && r>0 && tr>0);
    if (!far) assert.ok(brake>0 && brake<10000);
    assert.ok(emission(other).slice(0,4).every(v=>v>0));
    assert.notEqual(m.geometry,other.geometry);
    if (far) assert.equal(m.layers.mask,1);
  }
  const pools=new LightPools(fleet.scene);
  assert.equal(pools._beam(0,car,0,0,{}),1);
  assert.ok(pools.beams.instanceMatrix.array[12]>.5);
  damage(lamp(car,1));
  assert.equal(pools._beam(0,car,0,0,{}),0);
  assert.equal(pools._beam(0,twin,0,0,{}),1);
  fleet.remove(car);fleet.remove(twin);
});

test('a graze, a metal hub, a blocked shot and a second hole cannot create a new flat',()=>{
  const c=add(), other=add();
  const target=wheel(c,0);
  assert.equal(wheel(c,0,1.03)?.part === 'tyre',false);
  damage(wheel(c,0,0));
  const eye={x:-3,y:.32,z:target.point.z}, forward={x:1,y:0,z:0};
  const cover={buildingHitAt:x=>x> -2 && x< -1.5};
  assert.equal(shotPath(cover,eye,forward,eye,5,[c],[]).hit.kind,'wall');
  assert.ok(!c.flatTyres);
  assert.equal(damage(target).destroyed,true);
  assert.equal(damage(wheel(c,0)).destroyed,false);
  assert.equal(c.flatTyres,1);
  assert.equal(c.flats.count,1);
  assert.ok(c.wheels[0].position.y < c.wheels[1].position.y);
  assert.notEqual(c.wheels[0].geometry,other.wheels[0].geometry);
  assert.equal(c.wheels[2].geometry,other.wheels[2].geometry);
  c.speed=13;fleet.update(.04);
  const w=c.wheels[0], p=w.geometry.attributes.position;
  w.updateMatrixWorld(true);
  let min=Infinity;
  for(let j=0;j<w.geometry.userData.tyreEnd;j++)
    min=Math.min(min,new Vector3().fromBufferAttribute(p,j).applyMatrix4(w.matrixWorld).y);
  assert.ok(min>-.001 && min<.01);
  setCarLod(c.mesh,true);
  assert.equal(wheel(c,3)?.index,3);
  assert.equal(damage(wheel(c,3)).destroyed,true);
  setCarLod(c.mesh,false);
  assert.equal(c.flatTyres,9);
  fleet.remove(c);fleet.remove(other);
});

test('driveStep loses speed, pulls to the puncture, mirrored tyres cancel the pull',()=>{
  const run=(...corners)=>{
    const c={kind:'octavia',x:0,z:0,y:0,speed:20,steer:0,heading:0,offroad:0,len:4.69,wid:1.83};
    for (const i of corners) puncture(c,i);
    const world={collide:()=>false,surfaceY:()=>({y:0,road:true})};
    for(let i=0;i<120;i++) driveStep(c,{},1/60,world);
    return c;
  };
  const clean=run(), left=run(0), right=run(1), pair=run(0,1);
  assert.equal(clean.x,0);
  assert.ok(left.x<-.1 && right.x>.1 && Math.abs(pair.x)<.001);
  assert.ok(pair.speed<left.speed && left.speed<clean.speed-1);
  assert.equal(left.speed,right.speed);
  assert.equal(left.vGround,Math.hypot(left.speed,left._lat));
});

test('manual, automatic and interrupted reload cues follow game time',()=>{
  for(const slot of [1,2]){
    const sounds=[], a=new Armory((stage,g)=>sounds.push([stage,g?.label]));
    a.equip(slot,false);a.ammo.rounds=0;
    sounds.length=0;
    assert.equal(a.step(.3,{pressed:true}),'loading');
    a.step(.25*a.gun.reload,{});
    a.step(.3*a.gun.reload,{});
    assert.deepEqual(sounds.map(s=>s[0]),['out','in']);
    a.step(.01,{blocked:true});
    a.step(3,{});
    assert.deepEqual(sounds.map(s=>s[0]),['out','in','cancel']);
    assert.equal(a.ammo.rounds,0);
    sounds.length=0;
    assert.ok(a.startReload());
    for(let i=0;i<140;i++) a.step(.016,{});
    assert.deepEqual(sounds,['out','in','ready'].map(stage=>[stage,a.gun.label]));
    assert.equal(a.ammo.rounds,a.gun.mag);
  }
});

test('rendered deck blocks water, snow and tagged materials get their own response',()=>{
  const water=new THREE.MeshBasicMaterial(), flat=new THREE.MeshBasicMaterial();
  const group=new THREE.Group(), world={built:new Map([['0,0',group]]),mats:{water,flat}};
  const plane=(y,m)=>{
    const g=new THREE.PlaneGeometry(10,10).rotateX(-Math.PI/2).translate(5,y,5);
    group.add(new THREE.Mesh(g,m));
    return g;
  };
  plane(0,water);
  const shot=()=>trace(world,{x:4,y:4,z:6},{x:0,y:-1,z:0},10);
  assert.equal(shot().material,'water');
  const g=plane(1,flat);
  const surf=new THREE.Float32BufferAttribute([6,6,6,6],1);
  g.setAttribute('surf',surf);
  assert.equal(shot().material,'asphalt');
  surf.array.fill(7);
  assert.equal(shot().material,'concrete');
  surf.array.fill(1);
  assert.equal(shot().material,'earth');
  // Two translations from the chunk and meshes.rebase().
  group.position.set(60,0,60);
  group.children[1].position.set(-60,1,-60);
  assert.equal(shot().point.y,2);
  g.scale(.125,.125,.125);
  group.children[1].scale.setScalar(8);
  assert.equal(shot().point.y,2);
  assert.equal(shot().distance,2);
  world.built=new Map([['1,0',group]]);
  world.city={chunkIndex:new Map([['0,0',{roads:[{_home:'1,0'}]}]])};
  assert.equal(shot().material,'earth');
  const old=climate.snow;
  try { climate.snow=1; assert.equal(shot().material,'snow'); } finally { climate.snow=old; }
  assert.equal(surfaceType({kind:'solid',object:{box:{kind:'glass'}}}),'glass');
  assert.equal(surfaceType({kind:'wall',object:{bm:2}}),'brick');
  assert.equal(surfaceType({kind:'tree'}),'wood');
  assert.equal(surfaceType({kind:'door',object:{box:{style:'steel'}}}),'metal');
});

test('a shot removes one destructible pane, updates buffers and keeps the adjacent wall',()=>{
  const pane={kind:'glass'}, wall={kind:'ext'};
  let uploads=0;
  const m=Object.assign(Object.create(BuildingModel.prototype),
    {pieces:[pane,wall],alive:2,fx:{},sync(){uploads++}});
  assert.equal(m.breakPane(pane),true);
  assert.equal(m.breakPane(pane),false);
  assert.equal(m.breakPane(wall),false);
  assert.equal(m.alive,1);
  assert.equal(uploads,1);
});

test('streamed and saved cars retain damage, repairs restore pooled geometry and circuits',async()=>{
  const {rememberParts,recallParts,restoreParts}=await import('../js/shot-car.js');
  const {straighten}=await import('../js/garage.js');
  const {sanitize}=await import('../js/savegame.js');
  const owner={}, car=add();
  damage(lamp(car,1));
  damage(wheel(car,2));
  const saved=sanitize({car}).car;
  assert.equal(saved.brokenLamps,2);
  assert.equal(saved.flatTyres,4);
  rememberParts(owner,'spot',car);
  fleet.remove(car);
  const streamed=add(), loaded=add(), healthy=add();
  recallParts(owner,'spot',streamed);
  recallParts(owner,'spot',healthy);
  restoreParts(loaded,saved);
  for (const c of [streamed,loaded]) {
    const {body,far}=c.mesh.userData.carState;
    assert.equal(emission(body)[1],0);
    assert.equal(emission(far)[1],0);
    assert.equal(c.flats.count,1);
    assert.equal(c.flatTyres,4);
    assert.ok(Math.abs(c.damage-saved.damage)<.00001);
    straighten(c);
    assert.equal(c.flats,null);
    assert.equal(c.brokenLamps|c.flatTyres,0);
    assert.ok(emission(body)[1]>0);
    assert.equal(far.geometry,healthy.mesh.userData.carState.far.geometry);
    assert.equal(c.wheels[2].geometry,healthy.wheels[2].geometry);
    assert.equal(c.wheels[2].position.y,healthy.wheels[2].position.y);
    assert.equal(c.wheels[2].layers.mask,healthy.wheels[2].layers.mask);
    assert.ok(damage(wheel(c,2)).destroyed);
    fleet.remove(c);
  }
  fleet.remove(healthy);
});

test('glass opens one side at a time, follows the car and leaves the shared hull alone',async()=>{
  const {rememberParts,recallParts}=await import('../js/shot-car.js');
  const {straighten}=await import('../js/garage.js');
  const side=c=>shoot(c,3,1.14,-.3,-1,0,0);
  const car=add('octavia',.45),twin=add(),owner={};
  const first=side(car).distance;
  assert.equal(damage(side(car)).stage,1);
  rememberParts(owner,77,car);
  fleet.remove(car);
  const c=add('octavia',1.3);
  recallParts(owner,77,c);
  assert.equal(damage(side(c)).stage,2);
  assert.equal(damage(side(c)).destroyed,true);
  assert.ok(side(c).distance>first+1);
  assert.equal(shoot(c,3,1.12,.8,-1,0,0).part,'glass');
  assert.ok(Math.abs(side(twin).distance-first)<.01);
  for(let i=0;i<3;i++) damage(side(c));
  assert.equal(side(c),null);
  straighten(c);
  assert.equal(side(c).part,'glass');
  assert.equal(c.panes,null);
  fleet.remove(c); fleet.remove(twin);
});

test('forest collision uses the Octavia windscreen, cracks then breaks only that car',async()=>{
  const {strikeVehicle}=await import('../js/wildlife/road.js');
  const c=add(),peer=add();
  const a={species:'roe',heading:1,scale:1};
  c.speed=13;
  const hit=strikeVehicle(a,c,{front:true,speed:13,offset:.12});
  assert.ok(hit.pane);
  const pane=c.panes[hit.pane.key];
  assert.equal(pane.hits.length,1);
  assert.ok(pane.hits[0].n.every(Number.isFinite));
  assert.ok(pane.hits[0].p[2]<0);
  assert.ok(c.glassMarks.size);
  c.speed=32;
  strikeVehicle({...a,species:'stag'},c,{front:true,speed:32,offset:.19});
  assert.equal(pane.hits.length,3);
  assert.ok(!peer.panes);
  assert.equal(c.glassMarks.size,0);
});
