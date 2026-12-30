import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Raycaster, Scene, Vector3 } = await import('three');
const { Ambulance } = await import('../js/ambulance.js');
const { setDoor, shutDoors } = await import('../js/cardoor.js');
const { Vehicles, attachCabin, detachCabin, eyeAnchor, seatAnchor } = await import('../js/vehicles.js');

test('the stolen ambulance has clear sightlines down to both front cushions', t => {
  const vehicles = new Vehicles(new Scene());
  const service = new Ambulance({ vehicles, traffic: {} });
  const e = { pts: [[0, 0], [50, 0]], cum: [0, 50], len: 50 };
  const job = { p: { x: 45, z: 4 }, confirmed: false, attempt: 0 };
  assert.ok(service.dispatch(job, { e, s: 10, path: [], length: 35 }));
  const car = job.unit.car;
  t.after(() => { detachCabin(car); vehicles.remove(car); });
  assert.ok(service.reserve(car, true) && service.steal(car));
  const cabin = attachCabin(car);
  const livery = car._cop.l.parent;
  car.mesh.updateMatrixWorld(true);
  for (const seat of [0, 1]) {
    const eye = eyeAnchor(car, seat);
    const origin = cabin.localToWorld(new Vector3(eye.x, eye.y, eye.z));
    const ray = new Raycaster(origin, new Vector3(0, -1, 0));
    const [hit] = ray.intersectObjects([livery, cabin]);
    assert.ok(hit, `missing seat ${seat}`);
    const y = cabin.worldToLocal(hit.point).y;
    assert.ok(Math.abs(y - seatAnchor(car, seat).y) < .01, `seat ${seat} obstructed at y=${y}`);
  }
});

test('opening either ambulance door carries its own section of the stripe', t => {
  const vehicles = new Vehicles(new Scene());
  const service = new Ambulance({ vehicles });
  const car = service._van(0, 0, 0), other = service._van(5, 0, 0);
  t.after(() => { shutDoors(car); detachCabin(car); vehicles.remove(car); vehicles.remove(other); });
  const [band] = car._cop.l.parent.children;
  const closed = band.geometry;
  for (const seat of [0, 1]) {
    assert.ok(setDoor(car, seat, 1));
    car.mesh.updateMatrixWorld(true);
    const { spec, pivot } = car._door;
    const { side } = spec;
    const moving = pivot.getObjectByProperty('material', band.material);
    assert.ok(moving);
    assert.equal(other._cop.l.parent.children[0].geometry, closed);
    const at = (mesh, z) => {
      const start = new Vector3(side * 1.1, .7, z).applyMatrix4(mesh.matrixWorld);
      const inward = new Vector3(-side, 0, 0).transformDirection(mesh.matrixWorld);
      return new Raycaster(start, inward, 0, .3).intersectObject(mesh)[0];
    };
    assert.equal(at(band, -.76), undefined, 'clear doorway');
    assert.ok(moving.localToWorld(new Vector3(side * .965, .7, -.76)).x * side > 1.4);
    for (const [mesh, z] of [[moving, -1.06], [moving, spec.zB - .01], [band, spec.zB + .01], [band, 1.06]]) {
      const hit = at(mesh, z);
      assert.ok(hit && Math.abs(hit.uv.x - (.5 - side * z / 2.5)) < 1e-6);
    }
    shutDoors(car);
    assert.equal(band.geometry, closed);
    assert.ok(at(band, -.76));
  }
});

test('ambulance markings stay on each flank and read forwards on both sides', () => {
  let livery;
  Ambulance.prototype._fitLivery.call(null, { mesh: { add(group) { livery = group; } } });
  const [band] = livery.children;
  const { index, attributes: { position } } = band.geometry;
  // A full-width top face can have all four vertices outside the cabin.
  for (let i = 0; i < index.count; i += 3) {
    const xs = [0, 1, 2].map(j => position.getX(index.getX(i + j)));
    assert.ok(xs.every(x => x > .92) || xs.every(x => x < -.92), `cross-cabin triangle at x=${xs}`);
  }
  for (const side of [-1, 1]) {
    for (const z of [-1.06, 0, 1.06]) {
      const ray = new Raycaster(new Vector3(2 * side, .7, z), new Vector3(-side, 0, 0));
      const [hit] = ray.intersectObject(band);
      assert.ok(hit && Math.abs(hit.point.x - side * .965) < 1e-6);
      assert.ok(Math.abs(hit.uv.x - (.5 - side * z / 2.5)) < 1e-6);
      assert.ok(Math.abs(hit.uv.y - .5) < 1e-6);
    }
  }
});
