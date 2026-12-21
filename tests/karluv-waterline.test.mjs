import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { AXIS, PIERS, axisAt, buildKarluv } = await import('../js/landmarks-karluv.js');
const { Kit, LandmarkSink, K } = await import('../js/landmarkskit.js');
const { HALF_PIER, TIP, waterline } = await import('../js/landmarks-karluv-contact.js');
const { paintSurface, crossings } = await import('../js/water/field.js');

const station = PIERS[4];
const [x,z,dx,dz,nx,nz] = axisAt(station);
const point = (u,v) => [x+dx*u+nx*v,z+dz*u+nz*v];
const way = () => ({ n: 'Karlův most', br: 1, w: 10, p: AXIS.slice(1,5) });
const cell = [Math.floor(x/120)*120, Math.floor(z/120)*120, 120];
const river = { o: [[-140,-140],[-140,140],[140,140],[140,-140]].map(([u,v]) => point(u,v)) };

function surface(road, points, direction = 1, level = () => 185, triangles = false) {
  const g = new THREE.BufferGeometry();
  const xyz = points.flatMap(([u,v]) => {
    const [px,pz] = point(u,v);
    return [px,level(u,v),pz];
  });
  g.setAttribute('position',new THREE.Float32BufferAttribute(xyz,3));
  if (triangles) g.computeVertexNormals();
  const lines = direction ? [{ w: 100, p: [point(0,-100*direction),point(0,100*direction)] }] : [];
  return paintSurface(g, river, lines, [road], ...cell);
}

test('a short wake starts at the cutwater, changes ends with flow and leaves the boat stations intact', () => {
  const road = way();
  const samples = [[0,TIP],[0,TIP+4],[0,-TIP-4],[0,TIP+11],[4,TIP+4],[14,0],[14,7],[14,12]];
  const { uv1, surf } = surface(road,samples).attributes;
  assert.ok(uv1.getY(0) > .95 && uv1.getY(1) > .55);
  for (const i of [2,3,4]) assert.ok(uv1.getY(i) < .02);
  const reversed = surface(road,samples,-1).attributes.uv1;
  assert.ok(reversed.getY(2) > .55 && reversed.getY(1) < .02);
  assert.ok(surface(road,samples,0).attributes.uv1.getY(1) < .02);
  assert.ok(uv1.getX(0) < .01 && uv1.getX(1) > .99);
  assert.ok(surf.getX(0) > 245 && surf.getX(5) === 255);
  assert.ok(surf.getX(6) > 50 && surf.getX(6) < 200 && surf.getX(7) === 0);
  assert.deepEqual(crossings([road],()=>true).piers,PIERS.map(s => axisAt(s)));
});

test('both vault mouths fade sky reflection into shelter without changing flow velocity', () => {
  const views = [0,4,5,6,7,9,11];
  for (const sign of [-1,1]) {
    const { uv1, color } = surface(way(),views.map(v => [14,sign*v])).attributes;
    assert.ok(uv1.getX(0)*32 < .5 && uv1.getX(6) > .99);
    for (let i=1;i<views.length;i++) {
      assert.ok(uv1.getX(i) > uv1.getX(i-1));
      assert.equal(color.getX(i),color.getX(0));
      assert.equal(color.getY(i),color.getY(0));
    }
  }
});

test('river subdivision preserves area and the original sloping water plane', () => {
  const patch = [[-4,6],[-4,14],[4,14],[-4,6],[4,14],[4,6]];
  const g = surface(way(),patch,1,(u,v)=>185+u*.02+v*.03,true);
  const p = g.attributes.position;
  assert.ok(p.count > 6 && p.count < 1500);
  for (const attr of Object.values(g.attributes)) assert.equal(attr.count,p.count);
  let area = 0;
  for (let i=0; i<p.count; i++) {
    const a = p.getX(i)-x, b = p.getZ(i)-z;
    assert.ok(Math.abs(p.getY(i)-185-.02*(a*dx+b*dz)-.03*(a*nx+b*nz)) < .001);
    if (i%3) continue;
    area += ((p.getX(i+1)-p.getX(i))*(p.getZ(i+2)-p.getZ(i))
      - (p.getX(i+2)-p.getX(i))*(p.getZ(i+1)-p.getZ(i)))/2;
  }
  assert.ok(Math.abs(area+64)<.1);
});

function piece(s, roads = []) {
  const kit = new Kit(new LandmarkSink(),0);
  const [a,b] = axisAt(s);
  buildKarluv(kit,{ key: true, chunkOf: (x,z) => Math.hypot(x-a,z-b)<.01,
    roads, terrain: {heightAt:()=>191} });
  return kit.s;
}

test('the wet film follows the drawn river at both noses without mutating map or another tile', () => {
  const road = Object.freeze(way());
  const height = (u,v) => 185.7+.02*v+.035*u;
  surface(road,[[-6,-11],[-6,11],[6,11],[-6,-11],[6,11],[6,-11]],1,height,true);
  for (const e of [-1,1]) {
    const marks = waterline([road],station,e,0);
    for (const sign of [-1,0,1]) {
      const expected = height(sign*HALF_PIER,e*(sign ? 5 : TIP));
      assert.ok(Math.abs(marks[1+sign]-expected)<.001);
    }
    assert.deepEqual(waterline([way()],station,e,0),[0,0,0]);
  }
  const { pos, uv, uv1 } = piece(station,[{...road},road]);
  const seen = new Set();
  for (let i=0; i<pos.length; i+=3) {
    const v = (pos[i]-x)*nx+(pos[i+2]-z)*nz;
    if (Math.abs(Math.abs(v)-TIP)>.01 || pos[i+1]<183) continue;
    const j = 2*i/3;
    if (uv[j]*16!==K.metal || uv1[j+1]!==.5) continue;
    assert.ok(Math.abs(pos[i+1]-height(0,v)-.085)<.001);
    seen.add(Math.sign(v));
  }
  assert.equal(seen.size,2);
});

test('the two arch rings share the original spring and crown and have radial joints', () => {
  const mid = (station+PIERS[3])/2, half = station-mid-HALF_PIER;
  const rise = 191-1.25-185.6, radius = (half*half+rise*rise)/(2*rise);
  const [cx,cz] = axisAt(mid);
  const { pos, uv } = piece(mid);
  const sides = [new Set(),new Set()], outer = [new Set(),new Set()];
  for (let i=0; i<pos.length; i+=3) {
    if (uv[2*i/3]*16 !== K.plaster) continue;
    const u = (pos[i]-cx)*dx+(pos[i+2]-cz)*dz;
    const v = (pos[i]-cx)*nx+(pos[i+2]-cz)*nz;
    const h = pos[i+1]-185.6-rise+radius;
    const r = Math.hypot(u,h);
    assert.ok(r >= radius-.01 && r <= radius+.85);
    const side = sides[Number(v>0)];
    const angle = Math.round(Math.atan2(u,h)*1e6);
    if (Math.abs(r-radius)<1e-5) side.add(angle);
    if (Math.abs(r-radius-.72)<1e-5) outer[Number(v>0)].add(angle);
  }
  assert.equal(sides[0].size,17);
  assert.ok(sides[0].has(0));
  assert.deepEqual(sides[0],sides[1]);
  for (const i of [0,1]) {
    assert.ok(outer[i].size >= 14);
    for (const angle of outer[i]) assert.ok(sides[i].has(angle));
  }
});
