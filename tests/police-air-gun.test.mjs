import { test } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const { Scene, Vector3 } = await import('three');
const { PoliceAir } = await import('../js/police-air.js');
const { CAR_CY, FOOT_CY, tierFor } = await import('../js/policetune.js');

function approach(t, { car = false, result = 'miss', scene = new Scene() } = {}) {
  const ctx = { tier: tierFor(5), px: 6200, py: 230, pz: -4700, pspeed: 5,
    seen: true, canFire: true, onFoot: !car };
  if (car) ctx.pcar = { x: ctx.px, y: 231.5, z: ctx.pz, heading: 0 };
  const shots = [];
  const gunfire = { shoot(...args) { shots.push(args); return result; } };
  const air = new PoliceAir({ scene, gunfire, groundAt: () => 230, rnd: () => 0.5 });
  t.after(() => air.dispose());
  function step() {
    ctx.pz -= ctx.pspeed / 60;
    if (car) ctx.pcar.z = ctx.pz;
    air.update(1 / 60, ctx);
  }
  step();
  // Enter the firing cone while banking in opposite directions on each run.
  const u = air.units[0];
  Object.assign(u, { x: ctx.px, z: ctx.pz + 92, heading: car ? -0.48 : 0.48 });
  const barrel = scene?.getObjectByName('Gun barrel');
  barrel?.geometry.computeBoundingBox();
  function tip() {
    return barrel.localToWorld(new Vector3(0, 0, barrel.geometry.boundingBox.min.z));
  }
  return { ctx, scene, u, step, shots, barrel, tip, gunfire };
}

test('banked passes use the actual barrel tip and aim at the foot or vehicle hit volume', t => {
  for (const car of [false, true]) {
    const { ctx, scene, u, step, shots, barrel, tip } = approach(t, { car });
    const headless = approach(t, { car, scene: null });
    for (let frame = 0; frame < 100; frame++) {
      const before = shots.length;
      step();
      headless.step();
      if (shots.length === before) continue;
      if (!before) assert.ok(Math.abs(u.roll) > 0.1 && Math.abs(u.pitch) > 0.1);
      const [x, y, z, target, ...options] = shots.at(-1);
      assert.deepEqual(options, [true, 3.2, 1, false, null, { gunship:true, muzzle:u.model.muzzle }]);
      assert.equal(target.foot, !car);
      assert.equal(target.car, ctx.pcar);
      assert.equal(barrel.position.z, 0);
      const end = tip();
      assert.ok(end.distanceTo(new Vector3(x, y, z)) < 1e-5);
      const axis = end.clone().sub(barrel.getWorldPosition(new Vector3()));
      const centre = car ? new Vector3(ctx.pcar.x, ctx.pcar.y + CAR_CY, ctx.pcar.z)
        : new Vector3(ctx.px, ctx.py + FOOT_CY, ctx.pz);
      assert.ok(axis.angleTo(centre.sub(end)) < 1e-5);
      const lamp = scene.getObjectByName('Lamp').getWorldPosition(new Vector3());
      assert.ok(scene.getObjectByName('Searchlight').position.distanceTo(lamp) < 1e-5);
      assert.ok(lamp.distanceTo(end) > 1);
    }
    assert.equal(shots.length, 6);
    const data = args => [...args.slice(0,9),args[9].gunship];
    assert.deepEqual(headless.shots.map(data), shots.map(data));
  }
});

test('only a fired round kicks the barrel, even on a miss, and it settles if fire stops', t => {
  for (const result of ['miss', 'foot', 'blocked']) {
    const { scene, u, step, shots, barrel, tip, gunfire } = approach(t, { result });
    for (let i = 0; i < 60 && !shots.length; i++) step();
    assert.equal(shots.length, 1);
    assert.equal(barrel.position.z, 0);
    gunfire.vitals = { down: () => true };
    assert.equal(scene.getObjectByName('Police transport').getObjectByName('Gun barrel'), undefined);
    for (let i = 1; i <= 20; i++) {
      step();
      if (i === 2 && result !== 'blocked') assert.ok(barrel.position.z > 0.1 && barrel.position.z < 0.16);
      if (result === 'blocked' || i >= 9) assert.equal(barrel.position.z, 0);
      assert.ok(tip().distanceTo(u.model.muzzle()) < 1e-5);
    }
    assert.equal(shots.length, 1);
  }
});

test('a low rooftop can be seen over, a tall block or covered player cannot', () => {
  let roof = 236, deck = 230;
  const city = {
    buildingAt:(_,z)=>z>24 && z<30,
    buildingHitAt:(x,y,z)=>city.buildingAt(x,z) && y<roof,
    supportY:()=>deck,
  };
  const air = new PoliceAir({city,los:()=>false});
  const target={px:0,py:230,pz:0,onFoot:true};
  assert.equal(air._clear(0,60,target,true,270),true);
  assert.equal(air._clear(0,60,target,true,238),false);
  roof=260;
  assert.equal(air._clear(0,60,target,true,270),false);
  roof=236;
  deck=234;
  assert.equal(air._clear(0,60,target,true,270),false);
});

test('a sudden change of bearing defers the next round until the barrel catches up', t => {
  const { ctx, step, shots, barrel, tip } = approach(t);
  for (let i = 0; i < 60 && !shots.length; i++) step();
  assert.equal(shots.length, 1);
  for (let i = 0; i < 9; i++) step();
  ctx.px -= 20;
  step();
  assert.equal(shots.length, 1);
  for (let i = 0; i < 10 && shots.length < 2; i++) step();
  assert.equal(shots.length, 2);
  const axis = tip().sub(barrel.getWorldPosition(new Vector3()));
  assert.ok(axis.angleTo(new Vector3(ctx.px, ctx.py + FOOT_CY, ctx.pz).sub(tip())) < 1e-5);
});
