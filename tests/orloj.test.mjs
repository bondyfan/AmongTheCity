import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { surveySquares } from '../js/town-squares.js';

register(new URL('./three-alias.mjs', import.meta.url));
const THREE = await import('three');
const { LandmarkBatch, landmarkOf, landmarkSolids, solidHas } = await import('../js/landmarks.js');
const { Frame } = await import('../js/landmarksframe.js');
const { K } = await import('../js/landmarkskit.js');
const { encode, decode } = await import('../js/geomcodec.js');

const tile = key => JSON.parse(readFileSync(new URL('../public/data/tiles/'+key+'.json',import.meta.url)));
const south = new Frame(null,-95706.16,-6151.11,.399,.917).sub(24.85,13.6);
const prague = tile('-20_-2').buildings.filter(f => Math.hypot(f.o[0][0]+95678,f.o[0][1]+6149)<60);
function build(f) {
  const b = new LandmarkBatch();
  b.add(landmarkOf(f),f,0);
  return b.sink;
}

test('Prague: the astronomical and calendar scales survive the worker codec in one mesh', () => {
  const f = prague.find(f => landmarkOf(f)?.id==='radnice-orloj');
  assert.ok(f);
  const a=build(f), b=build(structuredClone(f));
  assert.deepEqual(a.pos,b.pos);
  assert.ok(a.tris<20000);
  const landmark = new THREE.MeshBasicMaterial();
  const group = new THREE.Group();
  group.add(new THREE.Mesh(a.geo(),landmark));
  const result = decode(encode(group,{landmark}),{landmark});
  assert.equal(result.children.length,1);
  const mesh = result.children[0];
  mesh.updateMatrix();
  assert.equal(mesh.material,landmark);
  const { position, uv, uv1 } = mesh.geometry.attributes;
  const p = new THREE.Vector3();
  const layers=new Set(), months=new Set(), hours=new Set();
  for(let i=0;i<position.count;i++){
    p.fromBufferAttribute(position,i).applyMatrix4(mesh.matrix);
    const [x,z]=south.local(p.x,p.z);
    assert.ok(Number.isFinite(x+z+p.y));
    if (Math.round(uv.getX(i)*16)!==K.metal) continue;
    const y=p.y-9.1;
    if (Math.hypot(x,y)<2.01) layers.add(Math.round(z*20));
    if (Math.abs(Math.hypot(x,y)-1.83)<.089 && z>.226 && z<.254)
      hours.add(Math.round(Math.atan2(x,y)*12/Math.PI+24.23)%24);
    if (Math.abs(Math.hypot(x,p.y-4.571)-1.037)<.11 && z>.228 && z<.27)
      months.add(Math.round(Math.atan2(x,p.y-4.571)*6/Math.PI+12)%12);
  }
  assert.equal(hours.size,24);
  assert.equal(months.size,12);
  assert.ok(layers.size>=7);
  assert.ok(a.uv1.some((n,i)=>i%2===1&&n===1));
  assert.equal(position.count,uv1.count);
  const solid=landmarkSolids(f)[0];
  assert.ok(solidHas(solid,...south.xz(0,0)));
  assert.ok(!solidHas(solid,...south.xz(0,.64)));
});

test('All four faces of the Old Town Hall have a high clock above the orloj', () => {
  const tower=prague.find(f=>landmarkOf(f)?.id==='radnice-vez');
  assert.ok(tower);
  const {pos,uv,tris}=build(tower);
  assert.ok(tris<20000);
  const sides=[0,0,0,0];
  for(let i=0;i<pos.length;i+=3) {
    if (pos[i+1]<31.2 || pos[i+1]>36.1 || uv[i/3*2]!==K.metal/16) continue;
    const [x,v]=south.local(pos[i],pos[i+2]), z=v+7.35;
    sides[Math.round(Math.atan2(x,z)*2/Math.PI+4)%4]++;
  }
  assert.ok(sides.every(n=>n>360),String(sides));
});

test('Chrudim: clock towers respect real footprints without the Prague astronomical dial', () => {
  const chr=tile('0_1');
  for(const _ of surveySquares(chr)) {}
  for(const [name,id] of [['Nanebevzetí Panny Marie','town-church'],['Městský úřad Chrudim','town-hall']]){
    const f=chr.buildings.find(b=>b.n===name && b._sq && Math.hypot(b._sq[0]-2768,b._sq[1]-8939)<5);
    assert.ok(f,name);
    assert.equal(landmarkOf(f).id,id);
    const a=build(f);
    assert.ok(a.tris<11500);
    assert.ok(a.pos.every(Number.isFinite));
    assert.deepEqual(a.pos,build(structuredClone(f)).pos);
    assert.ok(!a.uv1.some((n,i)=>i%2===1 && n===1 && a.uv[i-1]===K.metal/16));
    assert.equal(landmarkSolids(f)[0].ring,f.o);
  }
});
