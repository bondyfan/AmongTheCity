import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { LightPools, playerHeadlights } = await import('../js/lightpools.js');
const { BEAM_NOSE } = await import('../js/poolspot.js');
const { HEADLIGHT_U, headlightShadows } = await import('../js/headlight-shadow.js');
const { attachCabin, detachCabin } = await import('../js/vehicles.js');
const { COVER } = await import('../js/street-cover.js');
const { makeArms } = await import('../js/first-person/arms.js');
const { MotoFleet } = await import('../js/motocross/model.js');
const { motoBeam } = await import('../js/motocross/lamps.js');
const camera = { position: new T.Vector3(0,1.3,0), fov:67 };
const sky = { nightK:1, hemi:new T.HemisphereLight(), sun:new T.DirectionalLight(), lightDir:new T.Vector3(0,1,0) };
const car = () => ({kind:'octavia',x:0,z:0,heading:0,mesh:new T.Group()});
function street() {
  const pole = {x:-5,y:0,z:1.4,i:0,kind:'street',posts:{userData:{spots:[-5,1.4,0]}}};
  const cell = {buildings:[], barriers:[]};
  const world = {city:{chunkIndex:new Map([['-1,-1',cell],['0,-1',cell]])},
    poles:{grid:new Map([['k',[pole]]])},terrain:{heightAt:()=>0},_base:()=>0};
  return {cell,world,lp:new LightPools(new T.Scene()),driver:car()};
}
function centre(slot) {
  const depths = HEADLIGHT_U.atcStops.value;
  return depths[(slot+.5)*depths.length/2];
}
function patch(mat) {
  const sh = {...T.ShaderLib.standard,uniforms:{}};
  mat.onBeforeCompile(sh);
  return sh;
}

test('one motorcycle light follows the fork, meets the road and releases both slots to a car', () => {
  const {world,lp,driver}=street();
  const scene=new T.Scene(), fleet=new MotoFleet(scene), update=playerHeadlights(scene);
  const spots=scene.children.filter(o=>o.isSpotLight);
  const b={x:1,y:.14,z:-2,heading:.43,scale:.9,pitch:.16,slope:.12,roll:-.21,
    spin:0,steer:.32,lit:true,floor:0};
  fleet.begin(); fleet.put(b); fleet.end();
  const lamp=motoBeam(b), lens=fleet.slots[0].head.getWorldPosition(new T.Vector3());
  assert.ok(update(lamp,1,2.5,.86));
  assert.equal(spots.length,2);
  assert.ok(spots[0].position.distanceTo(lens)<1e-6);
  assert.ok(spots[0].intensity>0 && !spots[1].intensity);
  assert.ok(Math.abs(lamp.heading-.11)<1e-6);
  lp.update(.016,camera,world,sky,720,null,lamp,true,null);
  assert.equal(lp.beams.count,1);
  assert.equal(lp.drive.getX(0),1);
  assert.equal(lp.drive.getY(0),0);
  assert.equal(HEADLIGHT_U.atcLampOffset.value,0);
  const [x,z]=HEADLIGHT_U.atcNose.value;
  assert.ok(Math.hypot(x-lens.x,z-lens.z)<1e-5);
  const m=new T.Matrix4();
  lp.beams.getMatrixAt(0,m);
  const start=new T.Vector3(0,0,1).applyMatrix4(m);
  // The lifted strip has a .004 grade even on flat ground. Its horizontal
  // projection starts a fraction of a millimetre ahead of the lens.
  assert.ok(Math.hypot(start.x-x,start.z-z)<.001);
  b.lit=false;
  assert.equal(motoBeam(b),null);
  assert.equal(update(null,1,2.5,.86),false);
  assert.equal(update(driver,1,2.5,.86),true);
  lp.update(.016,camera,world,sky,720,null,driver);
  assert.ok(spots.every(o=>o.intensity>0));
  assert.equal(lp.drive.getY(0),1);
  assert.equal(HEADLIGHT_U.atcLampOffset.value,.62);
});

test('each lamp has its own moving shadow, shared with the two existing spotlight slots', () => {
  const {world,driver} = street();
  const scene = new T.Scene();
  playerHeadlights(scene)(driver,1,2.5,.86);
  const [left,right] = scene.children.filter(o=>o.isSpotLight);
  const shared = T.UniformsUtils.clone(T.ShaderLib.standard.uniforms);
  assert.equal(shared.atcStops.value, HEADLIGHT_U.atcStops.value);
  assert.equal(shared.atcNose.value, COVER.uDrivenBeam.value);
  world.trunksNear = (x,z,r,y,out) => {
    out[0] = left.position.x; out[1] = -12; out[2] = .25;
    return 1;
  };
  headlightShadows(world,driver);
  assert.ok(Math.abs(centre(0)-(12-BEAM_NOSE))<.001);
  assert.ok(centre(1)>right.distance);
  driver.heading = Math.PI;
  headlightShadows(world,driver);
  assert.ok(centre(0)>left.distance && centre(1)>right.distance);
  headlightShadows(world,null);
  assert.ok(shared.atcNose.value.every(v=>v===0));
});

test('a nearer parked car, wall or house cuts the beam, a raised passage and an upper deck do not', () => {
  const {world,cell,driver} = street();
  const house = {o:[[-4,-20],[4,-20],[4,-25],[-4,-25]],h:10};
  const parked = {...car(),len:4,wid:2,z:-10};
  cell.buildings.push(house);
  const depth = () => { headlightShadows(world,driver,new Set([parked,driver])); return centre(0)+BEAM_NOSE; };
  assert.ok(Math.abs(depth()-8.04)<.01);
  parked.mesh.position.y = 5;
  assert.ok(Math.abs(depth()-20)<.01);
  house.y = 4;
  assert.ok(depth()>55);
  const wall = {k:'wall',p:[[-3,-7],[3,-7]]};
  cell.barriers.push(wall);
  assert.ok(Math.abs(depth()-7)<.01);
  wall.se = true;
  assert.ok(depth()>55);
  wall.se = false;
  wall.k = 'fence';
  for (const style of ['wire','bars','pickets','boards']) {
    wall.panel = style;
    if (style==='wire' || style==='bars') assert.ok(depth()>55,style);
    else assert.ok(Math.abs(depth()-7)<.01,style);
  }
});

test('the surviving bulb owns its own shadow and the traffic fan inherits no driver state', () => {
  const {world,driver,lp} = street();
  const traffic = {...car(),x:7};
  for (const [damage,a,b] of [[0,1,1],[1,0,1],[2,1,0],[3,0,0]]) {
    driver.brokenLamps = damage;
    lp.update(.6,camera,world,sky,600,[traffic],driver);
    assert.deepEqual([...lp.drive.array.slice(0,4)],[a,b,0,0]);
    assert.equal(lp.beams.count, damage===3 ? 1 : 2);
    assert.equal(COVER.uDrivenBeam.value[2], damage===3 ? 0 : 1);
  }
});

test('a real lamp moves across the glazing, with the same tint on hands, wheel, doors and fascia', () => {
  const {driver,world,lp,cell} = street();
  const cab = attachCabin(driver).userData;
  const {hand,fore} = makeArms(new T.Group()).arms[0];
  const wheel = patch(cab.steering.material), u = wheel.uniforms;
  const key = cab.steering.material.customProgramCacheKey();
  assert.match(wheel.fragmentShader,/abs\(rim.x\+2\.\)/);
  assert.ok(!patch(cab.panel.mesh.material).uniforms.uCabLights);
  for (const m of [hand,fore,cab.doorCards[0]]) {
    const sh = patch(m.material);
    assert.equal(sh.uniforms.uCabLights,u.uCabLights);
    assert.equal(sh.uniforms.uCabTint,u.uCabTint);
    assert.match(sh.fragmentShader,/cabGlass\(p,d,sign\(lamp.x\)\)/);
  }
  const lamp = u.uCabLights.value[0];
  const update = () => lp.update(.6,camera,world,sky,600,[],driver);
  update();
  assert.ok(lamp.w>.4 && lamp.x<0);
  const tint = new T.Color();
  lp.pools.getColorAt(0,tint);
  assert.ok(tint.equals(u.uCabTint.value[0]));
  driver.mesh.rotation.y = driver.heading = Math.PI;
  update();
  assert.ok(lamp.x>0);
  const barrier = {p:[[-2,-3],[-2,3]],k:'noise',h:6};
  cell.barriers.push(barrier);
  update();
  assert.equal(lamp.w,0);
  barrier.h = .9;
  update();
  assert.ok(lamp.w>.4);
  world.interiors = {traceImpact:()=>({distance:2})};
  update();
  assert.equal(lamp.w,0);
  world.interiors = null;
  lp.update(.6,camera,world,{nightK:0},600,[],driver);
  assert.equal(u.uCabinBounds.value.w,0);
  assert.equal(cab.badge.material.color.r,1);
  assert.ok(detachCabin(driver));
  lp.update(.6,camera,world,sky,600);
  assert.equal(u.uCabinBounds.value.w,0);
  const again = attachCabin(driver).userData;
  update();
  assert.equal(again.steering.material,cab.steering.material);
  assert.equal(again.steering.material.customProgramCacheKey(),key);
  assert.ok(lamp.w>.4);
  detachCabin(driver);
});
