import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { finishLawn, roundLawnEnds } from '../js/lawn-ends.js';
import { junctionOutline } from '../js/streets.js';
import { heightsFromBytes } from '../js/mapgrid.js';

register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { buildChunkMeshes, makeMaterials } = await import('../js/meshes.js');
const { orthoQuad } = await import('../js/ortho.js');
const { SURF } = await import('../js/surfaces.js');
const { Terrain } = await import('../js/terrain.js');
const { loadCity, pointInPolygon } = await import('../js/geo.js');
const { CityWorld, conformTerrainTile } = await import('../js/city.js');
const { GrassMask } = await import('../js/grassmask.js');

function probe(city, terrain, keys, ortho=false, built=new Map()) {
  const photo = new T.MeshBasicMaterial();
  const mats = Object.assign(makeMaterials(), {terrain, trees:false, facades:false, lamps:false,
    hidden:{has:()=>true}, ortho:ortho ? {orthoGroundMesh:(i,j) =>
      orthoQuad(i,j,{lx:0,lz:0,S:1},terrain,photo)} : null});
  const meshes = [];
  for (const key of keys) {
    const group = buildChunkMeshes(city, ...key.split(',').map(Number), mats, 'full');
    built.set(key,group);
    group.updateMatrixWorld(true);
    meshes.push(...group.children.filter(o=>o.material===mats.flat || o.material===photo));
  }
  const ray = new T.Raycaster(new T.Vector3(), new T.Vector3(0,-1,0), 0, 3);
  return (x,z) => {
    ray.ray.origin.set(x,terrain.heightAt(x,z)+1,z);
    return ray.intersectObjects(meshes,false).map(h=>({
      material:h.object.geometry.attributes.surf?.getX(h.face.a), y:h.point.y
    }));
  };
}

for (const photo of [false,true]) test('diagonal lawn follows a curved bed through a seam, photo='+photo,()=>{
  const keys=['-1,0','0,0'];
  const green=[{_id:1,t:'grass',_home:keys[0],o:[[-55,35],[55,79],[55,84],[-55,40]],
    i:[[[8,61],[12,62.6],[12,64.6],[8,63]]]}];
  const chunkIndex = new Map(keys.map((key,i)=>{
    const x=i ? 0 : -120;
    const roads=[1.6,12,20,28,36,44,52,60,68,76,84,92,100,108,118.4].map((u,j)=>
      ({_id:10+20*i+j,t:'footway',w:1.8,s:'paving',p:[[x+u,10],[x+u,110]],_home:key}));
    return [key,{roads,green,rails:[],trees:[],paved:[],buildings:[],water:[]}];
  }));
  const terrain={heightAt:(x,z)=>200+.2*Math.sin(x*.31)*Math.cos(z*.27),ready:()=>true,res:20};
  const city={chunkIndex,tile:4800}, built=new Map();
  const at=probe(city,terrain,keys,photo,built);
  const mask=new GrassMask(city,null,terrain,built);
  for (const key of keys) mask._build(key);
  for (const x of [-40.2,-31.9,-16.2,-7.95,-.1,.1,7.9,9.7,15.95,23.9,39.9]) {
    for (const d of [-.08,.08,1.3,2.4,4.92,5.08]) {
      const z=57+x*.4+d, layers=at(x,z);
      const lawn=d>0 && d<5 && !pointInPolygon(x,z,green[0].i[0]);
      const paving=layers.find(h=>h.material===SURF.paving);
      assert.ok(paving,'missing paving at '+[x,z]);
      assert.equal(layers[0].material,lawn?SURF.grass:SURF.paving,'top at '+[x,z]);
      assert.equal(mask.heightAt(x,z)>0,lawn,'roots at '+[x,z]);
      if (lawn) assert.ok(Math.abs(layers[0].y-paving.y-.02)<.0001);
    }
  }
});

test('finish a needle only against a nearby parallel walk on the same level',()=>{
  const o=[[10,30],[90,30],[10,37]], f={o,t:'grass'};
  const walk={t:'footway',s:'asphalt',w:2,p:[[2,27],[110,27]]};
  const finish=(flags,feature=f)=>finishLawn(feature,new Map([['0,0',{roads:[{...walk,...flags}]}]]));
  for (const ring of [o,[...o].reverse()]) {
    const fixed=finish({}, {...f,o:ring});
    assert.ok(fixed && !fixed.includes(o[1]));
    assert.ok(pointInPolygon(70,29,fixed));
    assert.ok(!pointInPolygon(70,27,fixed));
  }
  for (const flags of [{br:1},{l:-1},{tunnel:true},{_square:{}},{s:'dirt'},
    {p:[[20,10],[108,10]]},{p:[[90,0],[90,80]]}]) assert.equal(finish(flags),undefined);
  assert.equal(finish({}, {...f,i:[o]}),undefined);
  assert.equal(finish({}, {...f,t:'wood'}),undefined);
});

test('only short convex ends of planting strips are rounded, in either winding',()=>{
  const o=[[0,0],[40,0],[40,3],[0,3]];
  for (const ring of [o,[...o].reverse()]) {
    const rounded=roundLawnEnds({t:'grass',o:ring});
    assert.ok(rounded.length>12);
    for (const [x,z] of rounded) assert.ok(x>=0 && x<=40.00001 && z>=0 && z<=3.00001);
    assert.ok(!pointInPolygon(.05,.05,rounded));
    assert.ok(pointInPolygon(.05,1.5,rounded));
    assert.ok(pointInPolygon(25,.01,rounded));
  }
  for (const extra of [{i:[o]},{game:true},{sp:'pitch'},{t:'park'},{l:1}])
    assert.equal(roundLawnEnds({t:'grass',o,...extra}),undefined);
});

test('a narrower embedded mouth never displaces a through lane or owns its kerb',()=>{
  const leg=(angle,hw)=>({ux:Math.cos(angle),uz:Math.sin(angle),hw,nx:0,nz:0,
    s:0,dir:1,pad:5.35,avail:40,r:{t:hw===2.4?'service':'secondary'}});
  for (const a of [-2.4,0,1.6,3.1]) for (const turn of [-.11,.11]) {
    const small=leg(a+turn,2.4);
    const legs=[leg(a,4.75),small,leg(a+Math.PI,4.75)];
    const out=junctionOutline(legs,0,0);
    assert.equal(legs.length,3);
    assert.equal(out.edge.length,2);
    for (const e of out.edge) for (let k=5;k<e.p.length;k+=8) {
      assert.equal(legs[e.p[k]].hw,4.75);
    }
    for (const x of [-5,0,5]) for (const z of [-4.7,4.7]) {
      assert.ok(pointInPolygon(x*Math.cos(a)-z*Math.sin(a),z*Math.cos(a)+x*Math.sin(a),out.ring));
    }
  }
  const crossing=junctionOutline([leg(0,4.75),leg(Math.PI,4.75),leg(Math.PI/2,2.4)],0,0);
  assert.equal(crossing.edge.length,3);
});

test('both sides of a walk reach an oblique driveway without paving the asphalt',()=>{
  const key='0,0';
  const roads=[
    {_home:key,_id:1,t:'service',d:1,w:5,s:'asphalt',p:[[10,40],[110,80]]},
    {_home:key,_id:2,t:'footway',w:2,s:'paving',p:[[60,10],[60,110]]}
  ];
  const cell={roads,green:[],rails:[],trees:[],paved:[],buildings:[],water:[]};
  const terrain={heightAt:()=>210,ready:()=>true,res:20};
  const at=probe({chunkIndex:new Map([[key,cell]]),tile:4800},terrain,[key]);
  for (const x of [59.14,60,60.86]) for (const side of [-1,1]) {
    const z=60+(x-60)*.4+side*2.5*Math.hypot(1,.4);
    assert.equal(at(x,z+.075*side)[0].material,SURF.pavers,'short walk at '+[x,z]);
    assert.ok(!at(x,z-.075*side).some(h=>h.material===SURF.pavers),'paving on road at '+[x,z]);
  }
});

test('Palackého, both sides of the street including the footway at the gate', async t=>{
  const root='data/regions/cz/', file=root+'manifest.json';
  const read=name=>readFileSync(new URL('../public/'+name,import.meta.url));
  const manifest=JSON.parse(read(file));
  manifest.tiles=manifest.tiles.filter(row=>row.tx===0 && row.tz===-1);
  t.mock.method(globalThis,'fetch',async name=>new Response(name===file ? JSON.stringify(manifest) : read(name)));
  const city=await loadCity(file);
  await city.ensureTiles(240,-200);
  const terrain=new Terrain();
  for (let x=-1;x<=1;x++) for (let z=-2;z<=0;z++) terrain.grids.set(x+','+z,
    heightsFromBytes(gunzipSync(read(root+'terrain/'+x+'_'+z+'.atg')),241));
  conformTerrainTile(terrain,city,0,-1);
  const world=Object.assign(Object.create(CityWorld.prototype),{city,terrain,ground:{classAt:()=>0}});
  const at=probe(city,terrain,['1,-2','2,-2','2,-3']);
  // Sample both sides every 25 cm across the acute merge and its two
  // joins. The service road used to take over 1.2 m from the through lane.
  for (let x=252; x<=265; x+=.25) for (const sign of [-1,1]) {
    const slope=x<257.5 ? .4 : 15.3/34.7;
    for (const offset of [4.38,5.4]) {
      const z=-206.2+(257.5-x)*slope+sign*offset*Math.hypot(1,slope);
      const h=at(x,z)[0];
      assert.equal(h.material,offset<4.75 ? SURF.asphalt : SURF.pavers,'edge at '+[x,z]);
      assert.ok(Math.abs(h.y-world.heightAt(x,z))<.04,'feet at '+[x,z]);
      assert.ok(Math.abs(h.y-world.surfaceY(x,z).y)<.04,'wheel at '+[x,z]);
    }
  }
  // The first triangular section must face up even when its start width is zero.
  assert.equal(at(239,-197.2-4*.4+5.4*Math.hypot(1,.4))[0].material,SURF.pavers);
  for (const x of [219,224,230]) {
    const z=-167.3-(x-183.5)*38.9/74+2.44*Math.hypot(1,38.9/74);
    assert.equal(at(x,z)[0].material,SURF.concrete,'paved shoulder at '+[x,z]);
  }
  for (const [x,z] of [[238.58,-187.355],[259.449,-197.292],[240.04,-211.68],[250.71,-217.2]]) {
    assert.equal(at(x,z)[0].material,SURF.grass,'lawn at '+[x,z]);
  }
  for (let x=224; x<=256; x+=.5) for (const dz of [-.93,0,.93]) {
    const z=-198.2-(x-271.6)*50.3/115.9+dz;
    const top=at(x,z)[0];
    assert.equal(top.material,SURF.asphalt,'cycle lane at '+[x,z]);
    assert.ok(Math.abs(top.y-world.heightAt(x,z))<.04,'contact at '+[x,z]);
  }
  assert.equal(at(251.545,-190.226)[0].material,SURF.asphalt);
  assert.equal(at(252.3,-188)[0].material,SURF.pavers);
  for (let x=249; x<=257; x+=.25) {
    const z=-200.3-(x-208.7)*24.4/55.8;
    const top=at(x,z)[0];
    assert.equal(top.material,SURF.asphalt,'gate at '+[x,z]);
    assert.ok(Math.abs(top.y-world.heightAt(x,z))<.05,'walk at '+[x,z]);
  }
  for (let x=258; x<=263; x+=.25) {
    const z=-200.3-(x-208.7)*24.4/55.8;
    const top=at(x,z)[0];
    assert.equal(top.material,SURF.asphalt);
    assert.ok(Math.abs(top.y-world.surfaceY(x,z).y)<.03,'driveway at '+[x,z]);
  }
});
