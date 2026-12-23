import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { Vector3, Triangle } = await import('three');
const { buildCar } = await import('../js/cardetail.js');
const { kindOf, eyeAnchor, makeCarMesh, setCarLod } = await import('../js/vehicles.js');
const { setCarState } = await import('../js/carmesh.js');
const { glassUniforms } = await import('../js/carglass.js');
const kind = kindOf('bmw');
const car = buildCar('bmw', kind);

test('G20 fits the existing collision box and all four occupants fit under the roof', () => {
  const shape = car.shape;
  assert.deepEqual([kind.len, kind.wid, kind.axle, kind.wheelR], [4.70, 1.86, 1.44, .33]);
  assert.deepEqual([shape.z0, shape.z1], [-kind.len/2, kind.len/2]);
  assert.ok(Math.abs(shape.topAt(.4, 0) - 1.42) < .02);
  for (let i=0; i<4; i++) {
    const eye = eyeAnchor({kind:'bmw'}, i);
    assert.ok(shape.topAt(eye.z,eye.x) > eye.y+.12);
  }
  assert.ok(shape.facePoint(kind.badgeF.y).ny > .5);
  assert.ok(kind.plateR + .055 < kind.badgeR.y - kind.badgeR.size/2);
  assert.equal(glassUniforms('bmw|123',123).uG20.value, true);
  assert.equal(glassUniforms('mercedes|123',123).uG20.value, false);
});

test('both headlight guides, projectors and indicators follow the G20 lenses', () => {
  const p = new Vector3(), q = new Vector3(), triangle = new Triangle();
  for (const body of [car.near, car.far]) {
    const {index, attributes, userData} = body.detail;
    const [start,end] = userData.shotParts.find(part=>part[2]==='head');
    const modes = new Set();
    for (const part of [body.head, body.indicator]) {
      for (let i=0; i<part.attributes.position.count; i++) {
        p.fromBufferAttribute(part.attributes.position,i);
        if (part === body.indicator && p.z>0) continue;
        assert.ok(p.z < -1.95 && Math.abs(p.x) > .37);
        if (part === body.head) modes.add(Math.sign(p.x)*(1+part.attributes.gate.getX(i)));
        let gap = Infinity;
        for (let t=0; t<index.count; t+=3) {
          const a = index.getX(t);
          if (a<start || a>=end) continue;
          triangle.setFromAttributeAndIndices(attributes.position,a,index.getX(t+1),index.getX(t+2));
          gap = Math.min(gap, triangle.closestPointToPoint(p,q).distanceTo(p));
        }
        assert.ok(gap < .017, 'lamp outside lens by ' + gap + ' m');
      }
    }
    assert.deepEqual([...modes].sort((a,b)=>a-b),[-2,-1,1,2]);
  }
});

test('G20 in traffic keeps one draw per body, shared geometry and working lamps', () => {
  const mesh = () => makeCarMesh(0x435063,'bmw').group;
  const a = mesh(), b = mesh();
  for (const far of [false,true]) {
    setCarLod(a,far);
    const lod = far ? 'far' : 'near';
    const body = g => g.userData.lod[lod].children.filter(c=>c.isMesh);
    assert.equal(body(a).length,1);
    const geo = body(a)[0].geometry;
    assert.equal(geo,body(b)[0].geometry);
    assert.ok(geo.index.count/3 < (far ? 1600 : 8000));
    setCarState(a,true,true);
    assert.equal(a.userData.carState.brake,true);
    setCarState(a,false,false);
    assert.equal(a.userData.carState.lit,false);
    assert.equal(b.userData.carState.lit,true);
  }
});
