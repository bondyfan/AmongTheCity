import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const T = await import('three');
const { PoliceAir } = await import('../js/police-air.js');
const { searchlights } = await import('../js/police-searchlight.js');
const { indoorNight } = await import('../js/indoor-light/core.js');
const { AirShadows } = await import('../js/webgpu/air-searchlight.js');
const { CAR_CY, FOOT_CY } = await import('../js/policetune.js');

function flight(t) {
  const scene = new T.Scene();
  const ctx = {tier:{stars:5}, seen:true, onFoot:true, px:0, py:230, pz:0, heading:0, pspeed:0};
  const road = (x,z) => ({pts:[[0,0],[x,z]], road:{}, len:90, cum:[0,90]});
  const roads = [road(0,-90),road(90,0),road(-90,0),road(0,90)];
  const reads = [];
  const traffic = {edgesNear(x,z,visit) { reads.push([x,z]); roads.forEach(visit); }};
  const city = {terrain:{heightAt:()=>230}};
  const air = new PoliceAir({scene,city,traffic,rnd:()=>.5,los:()=>!city.hidden});
  indoorNight.value = 1;
  t.after(() => { air.dispose(); indoorNight.value = 0; });
  const step = (n=1) => { for (let i=0;i<n;i++) air.update(1/60,ctx); };
  step(40);
  return {scene,ctx,air,city,reads,step,lamps:air.units.map(u=>u.model.light)};
}

test('banked light mounts follow a confirmed body or vehicle, with twilight gain and no daytime spill', t => {
  const {scene,step,ctx,lamps} = flight(t);
  for (const light of lamps) {
    assert.ok(light.position.distanceTo(light.lamp.getWorldPosition(new T.Vector3())) < 1e-6);
    assert.ok(light.aim.distanceTo(new T.Vector3(0,230+FOOT_CY,0)) < 1e-5);
  }
  ctx.onFoot = false;
  ctx.pcar = {x:ctx.px=8,y:233,z:0};
  step(40);
  assert.ok(lamps.every(l=>l.aim.distanceTo(new T.Vector3(8,233+CAR_CY,0))<.01));
  indoorNight.value = .58;
  step();
  assert.ok(lamps.every(l=>l.power>0 && l.power<.6));
  indoorNight.value = 0;
  step();
  assert.ok(lamps.every(l=>!l.lamp.visible && !l.power));
  assert.ok(!searchlights.has(scene));
});

test('the same last report gives identical split street sweeps for two different hidden positions', t => {
  const a=flight(t), b=flight(t);
  a.ctx.seen=b.ctx.seen=false;
  a.city.hidden=b.city.hidden=true;
  Object.assign(a.ctx,{px:22,pz:-10,heading:1,pspeed:42});
  Object.assign(b.ctx,{px:-33,pz:21,heading:-.9,pspeed:5});
  for (let i=0;i<330;i++) {
    a.step(); b.step();
    for (const j of [0,1]) assert.deepEqual(a.lamps[j].axis,b.lamps[j].axis);
    if (i===150) {
      assert.ok(a.lamps[0].aim.z < -35 && a.lamps[1].aim.x > 35);
      assert.ok(a.lamps.every(l=>l.power > .1));
    }
  }
  assert.ok(a.lamps[0].aim.x < -35 && a.lamps[1].aim.z > 35);
  assert.deepEqual(a.reads,[[0,0]]);
  a.ctx.seen=true;
  a.ctx.pspeed=0;
  const before = a.lamps[0].axis.clone();
  a.step();
  assert.ok(a.lamps[0].axis.angleTo(before) <= 2.4/60+.00001);
  a.step(48);
  assert.ok(a.lamps.every(l=>l.aim.distanceTo(new T.Vector3(22,230+FOOT_CY,-10))<.01));
  b.step(240);
  assert.equal(b.air.units.length,0);
  assert.ok(!searchlights.has(b.scene));
});

test('a reversing car leaves its last direction and no reference to a later unidentified vehicle', t => {
  const {air,ctx,step,lamps,reads} = flight(t);
  const car = {x:0, y:230, z:0, speed:-12, heading:0};
  Object.assign(ctx,{onFoot:false,pcar:car,pspeed:12});
  step();
  Object.assign(ctx,{seen:false,unidentified:true,px:63,pz:-34,heading:1});
  Object.assign(car,{x:63,z:-34,heading:1,speed:30});
  step(150);
  assert.ok(lamps[0].aim.z > 48 && Math.abs(lamps[0].aim.x)<.001);
  assert.ok(!air.sees);
  assert.deepEqual(reads,[[0,0]]);
  assert.ok(!Object.values(air.lights.fix).includes(car));
});

test('two camera-relative depth views include off-camera roofs and bridge decks even with sun shadows disabled', t => {
  const {scene,air,lamps} = flight(t);
  const shadow = new AirShadows(), eye = new T.Vector3(-15,234,3);
  shadow.prepare(scene,eye,1);
  assert.equal(shadow.count,2);
  const deck = new T.Mesh();
  deck.castShadow=false;
  for (const [i,l] of lamps.entries()) {
    const vp = new T.Matrix4().fromArray(shadow.params,24*i);
    const ndc = l.aim.clone().sub(eye).applyMatrix4(vp);
    assert.ok(Math.hypot(ndc.x,ndc.y) < .001 && Math.abs(ndc.z)<1);
    const sphere = new T.Sphere(l.position.clone().lerp(l.aim,.7),2);
    assert.ok(shadow.intersects(deck,sphere) & (1<<i));
  }
  const wreck = air.units[0];
  air.loseAircraft(wreck);
  t.after(() => wreck.model.dispose());
  shadow.prepare(scene,eye,1);
  assert.equal(shadow.count,1);
  assert.equal(shadow.params[43],0);
  assert.equal(lamps[0].power,0);
  air.reset();
  shadow.prepare(scene,eye,1);
  assert.equal(shadow.count,0);
  assert.ok(shadow.params.every(v=>!v));
  assert.ok(!searchlights.has(scene));
  deck.geometry.dispose();
  deck.material.dispose();
});
