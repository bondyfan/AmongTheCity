import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const { pointInPolygon,distPointToSegment }=await import('../js/geo.js');
const { encode,decode }=await import('../js/geomcodec.js');
const { makeWaterMaterial }=await import('../js/water/inland.js');
const { paintSurface }=await import('../js/water/field.js');
const { wetlandSites }=await import('../js/water/wetland-sites.js');
const { Wetlands }=await import('../js/water/wetlands.js');
const { packVertices }=await import('../js/webgpu/geometry.js');

const tile=k=>decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+k+'.atc',import.meta.url))));
const rural=tile('-2_-2');
const pond=rural.water.find(f=>pointInPolygon(-5950,-7400,f.o));
const little={o:[[15,20],[85,20],[100,48],[94,89],[67,105],[16,97],[12,51]]};
const waterLevel=(x,z)=>214+x*.001-z*.002;

function worldFor(f=little,extra={},ways=[],alter) {
  const shape=new T.Shape(f.o.map(([x,z])=>new T.Vector2(x,-z)));
  for (const hole of f.i??[]) shape.holes.push(new T.Path(hole.map(([x,z])=>new T.Vector2(x,-z))));
  const geo=new T.ShapeGeometry(shape).rotateX(-Math.PI/2).toNonIndexed(),p=geo.attributes.position;
  for (let i=0;i<p.count;i++) p.setY(i,waterLevel(p.getX(i),p.getZ(i)));
  const x=f.o[0][0],z=f.o[0][1];
  paintSurface(geo,f,ways,[],x-600,z-600,1200);
  alter?.(geo.attributes);
  const mats={water:makeWaterMaterial()},group=new T.Group();
  group.add(new T.Mesh(geo,mats.water));
  const decoded=decode(encode(group,mats),mats);
  const cell={water:[f],...extra},chunkIndex=new Map(),built=new Map();
  for (let i=Math.floor((x-600)/120);i<=Math.floor((x+600)/120);i++)
    for (let j=Math.floor((z-600)/120);j<=Math.floor((z+600)/120);j++) {
      const key=i+','+j;
      chunkIndex.set(key,cell);
      built.set(key,decoded);
    }
  return {city:{chunkIndex},terrain:{ready:()=>true,heightAt:(x,z)=>waterLevel(x,z)+.39},built,mats};
}
function at(world,x=55,z=20,r=60) {
  const gen=wetlandSites(world,x,z,r);
  let row;
  do row=gen.next(); while(!row.done);
  return row.value;
}
function edgeDistance(x,z,poly) {
  return Math.min(...poly.map(([ax,az],i)=>distPointToSegment(x,z,ax,az,...poly[(i+1)%poly.length])));
}

test('Bohdaneč pond uses its own original ring, broken cover, open centre and a stable waterline',()=>{
  assert.ok(pond);
  const world=worldFor(pond,{},rural.waterways);
  const sites=at(world,-5950,-7400,560);
  assert.deepEqual([...new Set(sites.map(p=>p.kind))].sort(),['cattail','duckweed','herb','reed','sedge','straw']);
  const mats=sites.filter(a=>a.kind==='duckweed');
  assert.ok(mats.length>15 && mats.length<sites.length*.16);
  for (const a of sites) {
    assert.ok(edgeDistance(a.x,a.z,pond.o)<4.1);
    const wet=pointInPolygon(a.x,a.z,pond.o);
    assert.ok(Math.abs(a.y-waterLevel(a.x,a.z)-(wet?0:.39))<.006);
    if (a.kind==='duckweed' || a.kind==='cattail') assert.ok(wet);
  }
  const sparse=pond.o.filter(([x,z])=>!sites.some(p=>Math.hypot(p.x-x,p.z-z)<2));
  assert.ok(sparse.length>=3 && sparse.length<pond.o.length*.85);
  const same=a=>Math.hypot(a.x+6040,a.z+7228)<30;
  assert.ok(sites.some(same));
  assert.deepEqual(at(world,-6035,-7230).filter(same),at(world,-6048,-7224).filter(same));
});

test('no growth on river flow, covered spans, canals, swimming pools, brooks or the Vltava quay',()=>{
  const moving=[{p:[[0,48],[110,48]],w:24}];
  assert.ok(at(worldFor()).length>40);
  assert.equal(at(worldFor(little,{},moving)).length,0);
  assert.equal(at(worldFor(little,{},[],a=>a.surf.array.fill(184))).length,0);
  assert.equal(at(worldFor(little,{},[],a=>a.color.array.fill(1))).length,0);
  assert.equal(at(worldFor(little,{},[],a=>a.uv1.array.fill(2))).length,0);
  for (const f of [{...little,pool:true},{...little,t:'canal'},{...little,t:'sea'},
    {o:[[2,20],[120,20],[220,20],[220,27],[2,27]]}]) assert.equal(at(worldFor(f)).length,0);
  const vltava=tile('-20_-2').water.find(f=>pointInPolygon(-96350,-6100,f.o));
  assert.ok(vltava);
  const world=worldFor();
  world.city.chunkIndex.set('-803,-51',{water:[vltava]});
  world.built.set('-803,-51',world.built.get('0,0'));
  assert.equal(at(world,-96350,-6100).length,0);
});

test('roads, bridges, paved margins, buildings, pools and high banks leave openings',()=>{
  const road={p:[[48,-20],[48,120]],w:6,d:true},span={p:[[78,-20],[78,120]],br:true,w:4};
  const barrier={o:[[0,0],[32,0],[32,120],[0,120]]};
  for (const key of ['paved','buildings','pools']) {
    const sites=at(worldFor(little,{roads:[road,span],[key]:[barrier]}));
    assert.ok(sites.length);
    assert.ok(sites.every(p=>p.x>32 && Math.abs(p.x-48)>4 && Math.abs(p.x-78)>4));
  }
  const steep=worldFor();
  steep.terrain.heightAt=()=>230;
  assert.equal(at(steep).length,0);
  const island={...little,i:[[[30,40],[70,40],[70,70],[30,70]]]};
  const sites=at(worldFor(island),50,50);
  assert.ok(sites.some(p=>edgeDistance(p.x,p.z,island.i[0])<2));
  assert.ok(sites.filter(p=>p.kind==='duckweed').every(p=>!pointInPolygon(p.x,p.z,island.i[0])));
});

test('Ultra and custom Ultra share a bounded ring, seasonal changes, shadows and cleanup',()=>{
  const world=worldFor(),scene=new T.Scene(),eye=new T.Vector3(55,216,20);
  const layer=new Wetlands(scene,world,'cz'),ultra={preset:'ultra'};
  let t=0;
  function refresh(s=ultra,c={}) {
    do layer.update(eye,s,c,t+=16); while(layer.job && t<20000);
    assert.ok(!layer.job);
  }
  for (const preset of ['low','medium','high','custom']) {
    refresh({preset,customBase:'high'});
    assert.equal(scene.children.length,0);
  }
  refresh({preset:'custom',customBase:'ultra',streetDetails:false});
  assert.equal(layer.group.visible,true);
  const water=world.mats.water, cover=water.uniforms.uWetland.value;
  assert.ok(layer.bank.visible && layer.bank.geometry.index.count>0);
  assert.equal(water.userData.wetlandMap,cover);
  assert.ok(cover.image.data.some(x=>x>0));
  assert.equal(water.uniforms.uHasWetland.value,1);
  assert.ok(layer.pools.size<=6);
  let triangles=0;
  for (const [kind,m] of layer.pools) {
    assert.ok(m.count<=m.instanceMatrix.count);
    triangles+=m.geometry.index.count*m.count/3;
    assert.ok(m.receiveShadow && m.instanceMatrix.array.every(Number.isFinite));
    if (kind==='duckweed') {
      assert.ok(!m.castShadow && !m.material.depthWrite && m.material.polygonOffset);
      const data=m.material.map.image.data.filter((_,i)=>i%4===3);
      assert.ok(data.some(v=>!v) && data.some(v=>v>240) && data.some(v=>v>0 && v<200));
    } else {
      const a=m.geometry.attributes,bytes=packVertices(a);
      assert.ok(m.castShadow && m.customDepthMaterial && m.material.userData.grassFade);
      assert.equal(m.material.userData.wetlandMap,cover);
      assert.ok(a.up01.array.some(x=>x>0) && a.up01.array.some(x=>x===0));
      for (let i=0;i<a.position.count;i++) assert.equal(bytes[i*12+3],a.up01.getX(i));
    }
  }
  assert.ok(triangles>0 && triangles<200000);
  const cattail=layer.pools.get('cattail');
  const full=cattail.geometry.index.count, summerMats=layer.pools.get('duckweed').count;
  for (const season of ['spring','autumn']) {
    refresh(ultra,{[season]:1});
    assert.ok(layer.pools.get('duckweed').count<summerMats);
    assert.equal(layer.pools.get('herb')?.count??0,0);
  }
  refresh(ultra,{bare:true,snow:1});
  assert.equal(layer.pools.get('duckweed').count,0);
  assert.ok(layer.pools.get('straw').count);
  assert.ok(cattail.geometry.index.count<full);
  const dry=cattail.geometry.attributes.color;
  for (let i=0;i<dry.count;i++) assert.ok(dry.getX(i)>dry.getY(i));
  refresh();
  assert.equal(cattail.geometry.index.count,full);
  assert.ok(layer.pools.get('duckweed').count);
  world.built.clear();t+=501;refresh();
  assert.equal(layer.group.visible,false);
  assert.equal(water.userData.wetlandMap,undefined);
  assert.equal(water.uniforms.uWetland.value,null);
  assert.equal(water.uniforms.uHasWetland.value,0);
  refresh({preset:'high'});
  assert.equal(layer.bank,null);
  assert.equal(layer.light,null);
  assert.equal(scene.children.length,0);
  assert.equal(layer.pools.size,0);
  const island=new Wetlands(scene,worldFor(),'mahe');
  island.update(eye,ultra,{},0);
  assert.equal(scene.children.length,0);
});

test('moving the camera past a refresh leaves nearby clumps and leaf mats in place',()=>{
  const world=worldFor(pond,{},rural.waterways),layer=new Wetlands(new T.Scene(),world,'cz');
  const eye=new T.Vector3(-6176,224,-7245);
  let t=0;
  function nearby() {
    do layer.update(eye,{preset:'ultra'},{},t+=16); while(layer.job && t<20000);
    assert.ok(!layer.job);
    const poses=[];
    for (const [kind,m] of layer.pools) for (let i=0;i<m.count;i++) {
      const a=m.instanceMatrix.array.subarray(i*16,i*16+16);
      if (Math.hypot(a[12]+6174,a[14]+7250)<12) poses.push([kind,...a].join(','));
    }
    return poses.sort();
  }
  const before=nearby();
  assert.ok(before.length>15 && before.some(p=>p.startsWith('duckweed,')));
  eye.x+=8;
  assert.deepEqual(nearby(),before);
  assert.equal(layer.anchor.x,eye.x);
  layer.dispose();
});

test('a late mooring cuts an oriented opening without editing the water or moving adjacent roots',()=>{
  const world=worldFor(),scene=new T.Scene(),eye=new T.Vector3(55,216,20);
  const layer=new Wetlands(scene,world,'cz'),ultra={preset:'ultra'};
  let t=0;
  function refresh(boats) {
    t+=500;
    do layer.update(eye,ultra,{},t+=16,boats); while(layer.job && t<20000);
    assert.ok(!layer.job);
    const roots=[];
    for (const mesh of layer.pools.values()) for (let i=0;i<mesh.count;i++) {
      const data=mesh.instanceMatrix.array;
      roots.push([data[16*i+12],data[16*i+14]]);
    }
    return roots;
  }
  const roots=refresh([]);
  const [x,z]=roots[0];
  const after=refresh([{x,z,type:{len:7,beam:2},heading:Math.PI/2}]);
  assert.ok(after.length>0);
  assert.ok(!after.some(([px,pz])=>Math.abs(px-x)<4 && Math.abs(pz-z)<1.56));
  assert.deepEqual(refresh([]),roots);
  layer.dispose();
});
