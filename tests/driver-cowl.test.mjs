import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';
register(new URL('./three-alias.mjs', import.meta.url));

const { Scene, Vector3, Raycaster } = await import('three');
const { Vehicles, VEHICLE_KINDS, bodySurface, attachCabin, detachCabin, eyeAnchor } =
  await import('../js/vehicles.js');
const { makeDriverView } = await import('../js/driving-view.js');

test('the first driver frame has a closed cowl across the bonnet through suspension travel', () => {
  const fleet = new Vehicles(new Scene());
  const view = makeDriverView();
  const ray = new Raycaster();
  for (const kind of [...VEHICLE_KINDS, 'sedan', 'hatch', 'kombi', 'suv']) {
    const car = fleet.add(kind, 0, 0, 0, 0x267ae3);
    const cabin = attachCabin(car);
    const seal = cabin.getObjectByName('Driver seals');
    assert.ok(seal, kind + ' needs seals before optics load');
    const body = car.mesh.userData.body, s = cabin.userData.spec;
    const surface = bodySurface(kind);
    let freed = 0;
    for (const part of [seal.geometry, seal.material]) part.addEventListener('dispose', () => freed++);
    for (const [pitch, roll, heave] of [
      [0,0,0], [.05,.08,.024], [.05,-.08,.024], [-.055,0,-.04],
      [.105,.168,.11], [.105,-.168,.11], [-.105,.168,-.11], [-.105,-.168,-.11]
    ]) {
      body.rotation.set(pitch, 0, roll);
      body.position.y = heave;
      view(car, 1/60, 0, true);
      car.mesh.updateMatrixWorld(true);
      for (const seat of [0,1]) {
        const {x,y,z} = eyeAnchor(car, seat);
        const eye = new Vector3(x, y, z);
        for (let i = -10; i <= 10; i++) {
          const u = s.iwF*i/10;
          const h = s.g ? surface.topAt(s.cowlZ,u) : s.scrY;
          const hood = new Vector3(u,h,s.cowlZ).applyMatrix4(body.matrix);
          const dash = new Vector3(u,s.beltY,s.cowlZ+.036);
          for (const t of [.01,.25,.5,.75,.99]) {
            const target = hood.clone().lerp(dash,t);
            ray.set(eye,target.sub(eye).normalize());
            assert.ok(ray.intersectObject(seal,false).length,
              [kind,seat,pitch,roll,heave,i,t].join(' '));
          }
        }
      }
    }
    assert.equal(detachCabin(car), true);
    assert.equal(freed, 2);
    fleet.remove(car);
  }
  view(null);
});
