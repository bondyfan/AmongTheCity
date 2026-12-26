import { register } from 'node:module';
import assert from 'node:assert/strict';
import test from 'node:test';
import { packVertices, vertexLayout } from '../js/webgpu/geometry.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { SceneDraws }=await import('../js/webgpu/scene.js');
const { FRONT, ROAD }=await import('../js/webgpu/street-instance.js');
const { Masonry, PLASTER }=await import('../js/miru-ultra/architecture/masonry.js');
const { finishes }=await import('../js/miru-ultra/architecture/finish.js');
const { finishes:gardens }=await import('../js/brozanska-ultra/gardens/surfaces.js');
const { surfaces }=await import('../js/miru-ultra/trees-surface.js');
const { INTERIOR }=await import('../js/config.js');
const { shader }=await import('../js/webgpu/shaders.js');
const { crossingGrade }=await import('../js/world-ultra/markings.js');

function record(o,i=0) {
  const d=new SceneDraws();
  d.count=0;
  d.instance(o,o.geometry,o.material,i,new T.Vector3());
  return d.instances;
}

test('streamed road variants switch paint only when the junction owns the whole zebra',()=>{
  const g=new T.BufferGeometry();
  g.setAttribute('surf',new T.Float32BufferAttribute([6],1));
  const m=new T.MeshStandardMaterial(), road=new T.Mesh(g,m);
  const crossing={value:0}, weight={value:0};
  const u=m.userData;
  assert.equal(record(road)[38],0);
  u.roadMaps={grit:{},repairs:{}};
  assert.equal(record(road)[38],ROAD.asphalt);
  Object.assign(u.roadMaps,{weight,crossing});
  assert.equal(record(road)[38],ROAD.brozanska);
  crossing.value=1;
  assert.equal(record(road)[38],ROAD.crossing);
  weight.value=.25;
  assert.equal(record(road)[23],-.25);
  crossing.value=0;
  assert.equal(record(road)[38],ROAD.brozanska);
  u.roadMaps={granite:{},facets:{},weight};
  assert.equal(record(road)[38],ROAD.avenue);
  u.islandRelief={band:{value:{z:1}}};
  assert.equal(record(road)[23],-3);
  assert.equal(record(road)[38],0);
  assert.equal(new Set(Object.values(ROAD)).size,4);
});

test('the rigid wall profile survives signed millimetres across lintels and sills',()=>{
  const wall=new Masonry();
  wall.edge={x:14,z:18,base:219,ux:0,uz:1,phase:2.4};
  wall.panel(.1,2.4,.15,4.7,.095,0xf0af86,PLASTER,1,1,{u:1.9,low:1.4,high:3.74,p:{hx:.562}});
  const g=wall.geometry(), f=finishes(), p=packVertices(g.attributes);
  assert.equal(record(new T.Mesh(g,f.material))[27],FRONT.avenue);
  assert.equal(p.byteLength,vertexLayout.arrayStride*4);
  const bytes=new DataView(p.buffer);
  for (let i=0;i<4;i++) {
    const k=12*i;
    assert.equal(p[k+3],PLASTER);
    assert.deepEqual([Math.round(p[k+8]*1000),Math.round(p[k+9]*1000),
      bytes.getUint16(k*4+40,true)-32768,bytes.getUint16(k*4+42,true)-32768],
      [...g.attributes.profile.array.slice(4*i,4*i+4)]);
  }
  f.dispose();
});

test('surveyed grade survives UV compression in metres, rejecting a jump to another deck',()=>{
  const pos=[0,221,-1, 0,221,0, 0,221,1], ln=new Float32Array(6);
  const packed=rise=>{
    crossingGrade({pos,ln},0,0,0,0,1,(x,z,d)=>221+rise*d);
    const position=new T.Float32BufferAttribute(pos,3);
    const uv=new T.Uint16BufferAttribute(ln.map(n=>Math.round(65535*n)),2,true);
    const surf=new T.Float32BufferAttribute([11,11,11],1);
    return packVertices({position,uv,surf});
  };
  const g=packed(.12);
  for(let i=0;i<3;i++) {
    assert.equal(g[12*i+7],1);
    assert.ok(Math.abs(g[12*i+6]-.5-(i-1)*.12)<.00001);
  }
  ln.fill(0);
  const fallback=packed(1.);
  for(let i=0;i<3;i++) assert.equal(fallback[12*i+7],0);
  assert.ok(shader.includes('item.more.z=='+ROAD.asphalt+'. && v.position.w==11. && v.uv.y>.99'));
  assert.ok(shader.includes('p.y+=v.uv.x-.5;'));
});

test('the shell applies lime only to exterior wall boxes and keeps room atlas coordinates',()=>{
  const g=new T.BoxGeometry(), m=new T.MeshLambertMaterial();
  m.userData.houseFinish={shell:true,lime:new T.Color(.2,.3,.4),base:219,top:227};
  const slot=new T.InstancedBufferAttribute(new Float32Array([0,0,1,1, -1,0,1,1, 0,0,1,1]),4);
  g.setAttribute('aUvRect',slot);
  const batch=new T.InstancedMesh(g,m,3);
  const wall=new T.Matrix4().makeScale(5,3,INTERIOR.extT+INTERIOR.linT);
  batch.setMatrixAt(0,wall); batch.setMatrixAt(1,wall);
  batch.setMatrixAt(2,new T.Matrix4().makeScale(5,.12,4));
  const coat=record(batch);
  assert.equal(coat[27],FRONT.shell);
  assert.deepEqual([...coat.slice(28,30)],[219,227]);
  assert.equal(record(batch,1)[27],7);
  assert.equal(record(batch,1)[30],-1);
  assert.equal(record(batch,2)[27],7);
  const position=new T.Float32BufferAttribute([1,1,1],3);
  const finish=new T.Float32BufferAttribute([4,1.25,2.5],3);
  const packed=packVertices({position,finish});
  assert.deepEqual([packed[3],packed[8],packed[9]],[4,1.25,2.5]);
});

test('wire coverage uses the transparent garden pass and leaves solid panels opaque',()=>{
  const garden=gardens(), g=new T.PlaneGeometry();
  for (const [m,kind] of [[garden.wire,FRONT.wire],[garden.stone,FRONT.stone],
      [garden.wood,FRONT.timber],[garden.leaves,FRONT.foliage],[garden.metal,0]]) {
    assert.equal(record(new T.Mesh(g,m))[27],kind);
    assert.equal(m.transparent,m===garden.wire);
  }
  assert.equal(garden.wire.depthWrite,false);
});

test('linden leaves and bark use distinct maps, with seasonal pigment shared by crowns and reflections',()=>{
  const tree=surfaces(()=>.43), g=new T.PlaneGeometry();
  assert.equal(record(new T.Mesh(g,tree.leaves))[27],FRONT.linden);
  assert.equal(record(new T.Mesh(g,tree.wood))[27],FRONT.bark);
  assert.equal(tree.wood.normalMap,tree.bark);
  assert.equal(tree.leaves.map,tree.blade);
  assert.match(shader,/sp==15u[\s\S]*sp==6u \|\| sp==7u[\s\S]*return deciduous\(item.color.rgb/);
  assert.match(shader,/treePigment\(item\)\*\(col.rgb\+tip\)/);
  assert.match(shader,/vec4f\(treePigment\(item\),item.color.a\)/);
  assert.match(shader,/tint=treePigment\(item\)\*col/);
});
