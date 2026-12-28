import test from 'node:test';
import assert from 'node:assert/strict';
import { vergeHeights } from '../js/vergegrass.js';

// Full rectangular reference. Preserve the sample order and arithmetic,
// including max-height overlap, cell boundaries and Float32 rounding.
function reference(faces, ring, spacing, random, hard) {
  const width = ring.i1 - ring.i0 + 1;
  const heights = new Float32Array(width * (ring.j1 - ring.j0 + 1)).fill(NaN);
  for (const [paved, [ax,ay,az], [bx,by,bz], [cx,cy,cz]] of faces) {
    if (paved && !hard) continue;
    const i0 = Math.max(ring.i0, Math.floor(Math.min(ax,bx,cx)/spacing));
    const i1 = Math.min(ring.i1, Math.floor(Math.max(ax,bx,cx)/spacing));
    const j0 = Math.max(ring.j0, Math.floor(Math.min(az,bz,cz)/spacing));
    const j1 = Math.min(ring.j1, Math.floor(Math.max(az,bz,cz)/spacing));
    const ux = bx-ax, uz = bz-az, vx = cx-ax, vz = cz-az, det = ux*vz-uz*vx;
    if (Math.abs(det) < .001) continue;
    for (let j=j0; j<=j1; ++j) for (let i=i0; i<=i1; ++i) {
      const x = (i+random(i,j,1))*spacing-ax, z = (j+random(i,j,2))*spacing-az;
      const u = (x*vz-z*vx)/det, v = (z*ux-x*uz)/det;
      if (u<0 || v<0 || u+v>1) continue;
      const slot = (j-ring.j0)*width+i-ring.i0;
      if (paved) hard[slot] = 1;
      else if (!(heights[slot] >= (1-u-v)*ay+u*by+v*cy)) heights[slot] = (1-u-v)*ay+u*by+v*cy;
    }
  }
  return heights;
}

function check(faces, random, spacing, indexed, paving = true) {
  const ring = {i0:-58,j0:-63,i1:63,j1:58,cx:0,cz:0};
  const n = (ring.i1-ring.i0+1)*(ring.j1-ring.j0+1);
  const heights = new Float32Array(n);
  const hard = paving ? new Uint8Array(n).fill(1) : null;
  const expectedHard = paving ? new Uint8Array(n) : null;
  const indices = faces.flatMap(f=>f.slice(1));
  const points = indexed ? indices.slice().reverse() : indices;
  // Chunk origin + local offset and anisotropic quantisation of XZ.
  const g = {
    attributes:{
      position:{getX:i=>(points[i][0]-7)*8,getY:i=>points[i][1],getZ:i=>(points[i][2]+9)*16},
      surf:{count:points.length,getX:i=>faces[Math.floor((indexed?points.length-1-i:i)/3)][0] ? 12 : 1},
      uv:{getY:()=>.5},
    },
    index:indexed ? {count:indices.length,getX:i=>points.length-1-i} : null,
  };
  const mesh = {geometry:g,position:{x:-2,y:0,z:3},scale:{x:.125,y:1,z:.0625}};
  const built = new Map([[0,null],[1,{position:{x:9,y:0,z:-12},children:[mesh]}]]);
  const expected = reference(faces, ring, spacing, random, expectedHard);
  for (let pass=0; pass<2; pass++) {
    vergeHeights(built, ring, spacing, heights, random, hard);
    assert.deepEqual(heights, expected);
    assert.deepEqual(hard, expectedHard);
  }
}

const jitter = (i,j,k) => (Math.imul(i*813+j*349+k, 0x9e3779b9) >>> 0) / 4294967295;

test('diagonal kerbs in both directions preserve each blade and paving bit',()=>{
  const faces = [
    [false, [-26,2,-26], [27,1,27], [-26,3,-25]],
    [false, [27,1,27], [-26,3,-25], [27,3,28]],
    [true, [-21,1,21], [24,1,-24], [24,1,-23]],
    [true, [-22,1,20], [-21,1,21], [24,1,-24]],
  ];
  for (const indexed of [true,false]) check(faces, jitter, .34, indexed);
});

test('rows on edges, opposite winding, overlap, degenerate and clipped triangles match a full scan',()=>{
  const faces = [
    [false, [-45,1,14], [12,2,-19], [-20,3,-19]],
    [true, [2,3,2], [-15,2,-17], [-15,1,18]],
    [false, [16,3,18], [16,5,-12], [-11,2,18]],
    [false, [17,3,-9], [17,3,-9], [20,1,-20]],
    [true, [-99,2,-1], [70,4,-1], [100,4,0]],
    [false, [-99,2,40], [-110,4,0], [100,2,-30]],
  ];
  let seed = 41;
  const point = () => Array.from({length:3}, () => ((seed = Math.imul(seed,16807) >>> 0) % 512 - 256) / 8);
  for (let k=0; k<55; k++) faces.push([k%3===0,point(),point(),point()]);
  for (const random of [jitter,()=>0,()=>1,()=>.5]) {
    check(faces,random,1,false);
    check(faces,random,.34,true,false);
  }
});

test('moving the ring skips offscreen faces but rechecks new geometry, origin, scale and grid',()=>{
  let reads = 0;
  const points = [0,2,0, 100,102,100];
  const position = {
    version:0, getX:i=>{reads++;return points[i]}, getY:i=>i<3?1:2, getZ:i=>i%3===2?2:0,
  };
  const surf = {count:6,version:0,getX:()=>1};
  const geometry = {attributes:{position,surf,uv:{getY:()=>.5}}};
  const mesh = {geometry,position:{x:0,y:0,z:0},scale:{x:1,y:1,z:1}};
  const group = {position:{x:0,y:0,z:0},children:[mesh]};
  const built = new Map([[0,group]]);
  const heights = new Float32Array(4), hard = new Uint8Array(4);
  function sample(i0,spacing=1) {
    reads = 0;
    vergeHeights(built,{i0,i1:i0+1,j0:0,j1:1},spacing,heights,()=>.25,hard);
    return heights[0];
  }
  assert.equal(sample(0),1);
  assert.equal(sample(100),2);
  assert.equal(reads,3);
  assert.ok(Number.isNaN(sample(80)));
  assert.equal(reads,0);
  group.position.x = -20;
  assert.equal(sample(80),2);
  mesh.position.x = 2;
  assert.equal(sample(82),2);
  mesh.scale.x = 2;
  assert.equal(sample(182),2);
  assert.equal(sample(364,.5),2);
  points.splice(3,3,200,202,200);
  position.version++;
  assert.equal(sample(764,.5),2);
  surf.getX = ()=>12;
  surf.version++;
  assert.ok(Number.isNaN(sample(764,.5)));
  assert.equal(hard[0],1);
  built.delete(0);
  assert.ok(Number.isNaN(sample(764,.5)));
  assert.equal(hard[0],0);
});
