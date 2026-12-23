import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));

const THREE = await import('three');
const { Birds } = await import('../js/birds.js');
const { TYN_PERIOD } = await import('../js/landmarks-tyn-flock.js');
const { MODE } = await import('../js/birdflight.js');
const { SPECIES } = await import('../js/birdsites.js');
const square = { x: -95620, z: -6180 };

function fixture() {
  let time = 0, hour = 8;
  const birds = new Birds(new THREE.Scene(), {
    clock: () => time, hourOf: () => hour, city: { chunkIndex: new Map() },
    world: { terrain: { heightAt: () => 192.7 } },
  });
  function sample(t, pos = square, h = 8) {
    time = t; hour = h;
    birds.update(1/60, pos);
    const list = birds.sky.tyn?.birds ?? [];
    for (const b of list) {
      assert.equal(birds.live[b.row], b);
      assert.equal(b.sp, SPECIES.crow);
      assert.equal(b.mode, MODE.FLY);
      assert.ok(b.y > 241 && b.y < 255);
      assert.ok(Math.abs(Math.hypot(b.vx,b.vy,b.vz)-15) < 1.4);
      assert.ok(birds.flap.getY(b.row) > .9);
      assert.equal(birds.flap.getX(b.row), Math.fround(b.phase));
    }
    assert.equal(birds.live.length, birds.mesh.count);
    return list.map(({ x,y,z,yaw,bank,phase,amp }) => [x,y,z,yaw,bank,phase,amp]);
  }
  return { birds, sample };
}

test('Týn crows use the existing instanced mesh and the shared flight phase, independent of observer', () => {
  const { birds, sample } = fixture();
  const first = sample(-1);
  assert.equal(first.length,6);
  assert.equal(new Set(first.map(b=>b[5])).size,6);
  const mid = sample(0);
  assert.ok(mid.every((b,i)=>b[2] > first[i][2]+12 && b[5] !== first[i][5]));
  assert.deepEqual(sample(0,{ x:-95580,z:-6260 }),mid);
  assert.ok(sample(TYN_PERIOD).every((b,i)=>b[3] !== mid[i][3]));
  assert.deepEqual(sample(2*TYN_PERIOD),mid);
  birds.dispose();
});

test('Flight clears the square, returns by day and releases its rows at night or out of range', () => {
  const { birds, sample } = fixture();
  sample(0);
  const rows = [...birds.sky.tyn.birds];
  assert.deepEqual(sample(30),[]);
  assert.ok(rows.every(b=>b.row === -1));
  assert.equal(sample(TYN_PERIOD).length,6);
  assert.deepEqual(sample(TYN_PERIOD,square,23),[]);
  assert.equal(sample(2*TYN_PERIOD).length,6);
  assert.deepEqual(sample(2*TYN_PERIOD,{x:0,z:0}),[]);
  birds.density = 0;
  assert.deepEqual(sample(2*TYN_PERIOD),[]);
  birds.dispose();
});

test('At full sky capacity Týn never replaces another flock or resurrects a fallen crow', () => {
  const { birds, sample } = fixture();
  birds.sky.rows = 40;
  assert.deepEqual(sample(-1),[]);
  birds.sky.rows = 0;
  sample(0);
  const b = birds.sky.tyn.birds[0];
  b.down = true; b.mode = MODE.GONE;
  birds.update(1/60,square);
  assert.equal(b.mode,MODE.GONE);
  assert.equal(birds.mesh.instanceMatrix.array[b.row*16],0);
  birds.dispose();
});

test('All six crows pass between the viewer over the square and both spires in one continuous crossing', () => {
  const { birds, sample } = fixture();
  // Project a sight line from the square through each bird onto the plane
  // of the towers. The path is fixed in world coordinates as the eye rises.
  const toLocal = (x, z) => [(x + 95531.99)*.301 + (z + 6227.9)*.954,
    -(x + 95531.99)*.954 + (z + 6227.9)*.301];
  const u0 = 0, v0 = 93;
  const hits = Array.from({length:6}, () => new Set());
  let previous;
  for (let frame=0; frame<120; frame++) {
    const eye = 245 + 8*frame/119;
    const points = sample(frame/60 - 1);
    assert.equal(points.length, 6);
    for (const [i, [bx,by,bz]] of points.entries()) {
      const [u,v] = toLocal(bx,bz);
      assert.ok(v > 31 && v < v0);
      if (previous) {
        const [px,py,pz] = previous[i];
        assert.ok(Math.hypot(bx-px,by-py,bz-pz) < .3);
      }
      const k = (v0-24.85)/(v0-v);
      const at = u0+(u-u0)*k, h = eye+(by-eye)*k-192.7;
      for (const tower of [-12.95,7.35]) {
        if (h > 36 && h < 70 && Math.abs(at-tower) < 1) hits[i].add(tower);
      }
    }
    previous=points;
  }
  for (const path of hits) assert.deepEqual([...path],[-12.95,7.35]);
  birds.dispose();
});

test('Old Town visitors cross continuous pedestrian routes independently of the observer', async () => {
  const { visitorWalk, sampleWalk } = await import('../js/landmarks-tyn-walks.js');
  const streets = new Set();
  for (let i=0; i<40; i++) {
    const plan = visitorWalk(i,0,3);
    if (i%2===0) { assert.equal(plan,null); continue; }
    streets.add(plan.route.street);
    let prev;
    for (let n=0; n<=1200; n++) {
      const p=sampleWalk(plan, 1e6+n/4, {});
      assert.ok(Number.isFinite(p.yaw));
      if (prev) assert.ok(Math.hypot(p.x-prev.x,p.z-prev.z)<.65);
      prev=p;
    }
  }
  assert.deepEqual([...streets],['Celetná','Týn','Štupartská','Týnská','Železná']);
});

test('Old Town daylight leaves night, fog and the edge of the district alone', async () => {
  const { squareDaylight } = await import('../js/landmarks-tyn-daylight.js');
  const { climate } = await import('../js/climate.js');
  const { airFogUniforms } = await import('../js/heightfog.js');
  const scene=new THREE.Scene(), sun=new THREE.DirectionalLight(0xffffff,3);
  const hemi=new THREE.HemisphereLight(0xffffff,0x444444,1);
  scene.add(sun,hemi);
  const day=squareDaylight(scene), dir=new THREE.Vector3();
  const air=airFogUniforms().atcFogAir.value, fog=climate.fog, before=air[0];
  try {
    air[0]=1;
    assert.equal(day(1,1,dir),0);
    assert.equal(day(0,0,dir),0);
    climate.fog=1;
    assert.equal(day(0,1,dir),0);
    assert.equal(air[0],1);
    assert.equal(hemi.intensity,1);
    climate.fog=0;
    assert.equal(day(0,1,dir),1);
    assert.ok(air[0]<1 && air[0]>.5);
    assert.ok(hemi.intensity<1 && hemi.color.b>hemi.color.r);
  } finally { climate.fog=fog; air[0]=before; }
});
