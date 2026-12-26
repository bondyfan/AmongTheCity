import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {readFileSync} from 'node:fs';

register(new URL('./three-alias.mjs',import.meta.url));
const THREE=await import('three');
const {marketSeason,marketGuest,stalls,treeAt}=await import('../js/staromak/market.js');
const {squareLayer,updateSquare}=await import('../js/staromak/square.js');
const {MIKULAS}=await import('../js/staromak/mikulas.js');
const {OLD_STREETS}=await import('../js/staromak/streets.js');
const {trimMemorialPaths}=await import('../js/staromak/lawn.js');
const {chunkKey}=await import('../js/geo.js');
const {landmarkOf,LandmarkBatch,landmarkExtras}=await import('../js/landmarks.js');
const {K,Kit,LandmarkSink}=await import('../js/landmarkskit.js');
const {buildHus,buildSloup}=await import('../js/landmarks-sloup.js');
const {buildTynskaSkola}=await import('../js/landmarks-tyn.js');
const {palace,bellHouse}=await import('../js/staromak/fronts.js');
const {packVertices,vertexLayout}=await import('../js/webgpu/geometry.js');
const {buildings}=JSON.parse(readFileSync(new URL('../public/data/tiles/-20_-2.json',import.meta.url)));
const terrain={heightAt:()=>192,ready:()=>true};
const christmas=Date.parse('2026-12-25T18:00Z');
const summer=Date.parse('2026-07-14T12:00Z');
const worldPoint=(x,z)=>({x:x-95620,z:z-6180});
function fixture(){
  const scene=new THREE.Scene();
  const world={terrain,heightAt:()=>192,built:new Map(),city:{chunkIndex:new Map()},interiors:{models:new Map()}};
  for(let i=-799;i<=-796;i++)for(let j=-54;j<=-51;j++){
    const key=i+','+j;
    world.built.set(key,{});
    world.city.chunkIndex.set(key,{buildings});
  }
  for(const [id,f] of buildings.entries()){
    f._id=id;
    f._home=chunkKey(...f.o[0]);
    f._gy=192;
  }
  return {scene,world};
}

test('WebGPU leaves square monuments and walls to the street lights, preserving lit rooms across detail levels',()=>{
  function check(build,monument=false){
    const sink=new LandmarkSink(), k=new Kit(sink,192);
    k.floodFn=()=>1; // A preceding floodlit landmark must not leak into this one.
    build(k);
    assert.ok(sink.tris>0);
    const data=packVertices(sink.geo().attributes);
    const windows=[];
    for(let i=0;i<data.length;i+=vertexLayout.arrayStride/4){
      const kind=Math.round(data[i+6]*16);
      if(monument)assert.equal(data[i+7],0);
      // Glass stores pane coordinates in the same slot as wall floodlighting.
      if(kind===K.glass||kind===K.glassDark)windows.push(data[i+7]);
      else if(kind!==K.flagstone)assert.equal(data[i+8],0);
    }
    return windows;
  }
  check(k=>buildSloup(k,buildings.find(f=>f.n==='Mariánský sloup')),true);
  check(k=>buildHus(k,{terrain,chunkOf:chunkKey,key:chunkKey(-95648.2,-6230.9)}),true);
  assert.ok(check(buildTynskaSkola).some(x=>x>0));
  check(k=>bellHouse(k,192,true));
  const rooms=check(k=>palace(k,192,true));
  assert.ok(rooms.includes(0)&&rooms.some(x=>x>0));
  assert.deepEqual(check(k=>palace(k,192,false)),rooms);
});

test('grass stops at both curbs, including across chunk boundaries',()=>{
  const size=120;
  const height=(x,z)=>{
    const x0=Math.floor(x/size)*size,z0=Math.floor(z/size)*size;
    const mask=new Uint8Array(size*size).fill(17);
    trimMemorialPaths(mask,x0,z0,size,1);
    return mask[Math.floor(z-z0)*size+Math.floor(x-x0)];
  };
  assert.equal(height(-95640,-6231),17);
  assert.equal(height(-95661,-6231),0);
  assert.equal(height(-95648,-6243),0);
  assert.equal(height(-95648,-6237),0);
  assert.equal(height(-95703,-6229),17);
});

test('Prague midnight, 2026 advertised dates and season overrides',()=>{
  const at=t=>marketSeason(Date.parse(t));
  assert.equal(at('2026-03-20T22:59Z'),null);
  assert.equal(at('2026-03-20T23:00Z'),'easter');
  assert.equal(at('2026-04-12T21:59Z'),'easter');
  assert.equal(at('2026-04-12T22:00Z'),null);
  assert.equal(at('2026-11-27T22:59Z'),null);
  assert.equal(at('2026-11-27T23:00Z'),'christmas');
  assert.equal(at('2027-01-06T22:59Z'),'christmas');
  assert.equal(at('2027-01-06T23:00Z'),null);
  for(const s of ['spring','summer','autumn'])assert.equal(marketSeason(christmas,s),null);
  for(const s of ['auto','winter','summer'])assert.equal(marketSeason(summer,s),null);
});

test('one church on its actual church footprint and one set of plaques on the approach streets',()=>{
  const f=buildings.find(f=>f.n===MIKULAS.name&&Math.abs(f.o[0][0]+95737)<30);
  assert.equal(landmarkOf(f)?.id,MIKULAS.id);
  const batch=new LandmarkBatch();
  batch.add(MIKULAS,f,192);
  const y=batch.sink.pos.filter((_,i)=>i%3===1);
  assert.equal(Math.max(...y),239.5);
  assert.ok(y.some(t=>t===238.5));
  assert.ok(batch.sink.tris<9000);
  assert.equal(MIKULAS.solids(f).filter(s=>s.top>40).length,3);
  const marks=new Map();
  for(let cx=-798;cx<=-796;cx++)for(let cz=-53;cz<=-51;cz++){
    const ctx={cx,cz,key:cx+','+cz,chunkOf:chunkKey,terrain,marks,roads:[]};
    for(const entry of landmarkExtras(cx,cz,120)??[])if(entry===OLD_STREETS)batch.extra(entry,ctx);
  }
  assert.equal(marks.size,4);
  for(const m of marks.values())assert.equal(m.pos.length,18);
});

test('seasonal hulls follow meshes, keep spawn, clock and through paths clear',()=>{
  const {scene,world}=fixture();
  const layer=squareLayer(scene,world);
  layer.update(72,{preset:'low'},'auto',christmas);
  for(const [x,z] of [...stalls,treeAt]){
    assert.ok(layer.solidAt(x-95620,193,z-6180));
    assert.equal(layer.collide(worldPoint(x,z),.34,192),true);
    assert.equal(layer.collide(worldPoint(x,z),.34,218),false);
  }
  assert.ok(layer.collide(worldPoint(-28.2,-50.9),.33,192));
  assert.equal(layer.collide(worldPoint(-48,-12),1.25,192),false);
  const lanes=[
    [-76,-61,-32,25.7],[-32,25.7,17.4,1.8],[17.4,1.8,46.6,-1],
    [17.4,1.8,4.9,-38.1],[4.9,-38.1,-14.7,-100.6],
    [4.9,-38.1,26.4,-47.9],[8.9,-25.2,33.9,-33.6],
    [-65,46,-45,39],[-13.68,-17.65,-13.44,-28.6],
  ];
  for(const [x,z,u,v] of lanes)for(let i=0;i<=150;i++){
    const p=worldPoint(x+(u-x)*i/150,z+(v-z)*i/150);
    assert.equal(layer.collide(p,1.15,192),false,JSON.stringify([x,z,u,v,i]));
  }
  layer.update(72,{preset:'low'},'summer',christmas);
  for(const [x,z] of [...stalls,treeAt])assert.equal(layer.collide(worldPoint(x,z),.34,192),false);
  assert.equal(scene.getObjectByName('Rynek / trhy'),undefined);
  layer.update(72,{preset:'low'},'auto',Date.parse('2026-04-01'));
  assert.ok(layer.collide(worldPoint(...treeAt),.34,192));
  assert.equal(layer.collide(worldPoint(...treeAt),.34,201),false);
  layer.dispose();
  assert.equal(scene.children.length,0);
});

test('standing parties use only open stalls, with customers outside the counter',()=>{
  const {scene,world}=fixture();
  const layer=squareLayer(scene,world);
  for(const ms of [summer,christmas,Date.parse('2026-04-04')]){
    layer.update(48,{preset:'medium'},'auto',ms);
    let pairs=0;
    for(let i=0;i<40;i++){
      const vendor=marketGuest(layer.marketType,i,0);
      if(!vendor)continue;
      assert.equal(i%2,0);
      const buyer=marketGuest(layer.marketType,i,1);
      assert.ok(layer.solidAt(vendor.x-95620,193,vendor.z-6180));
      assert.equal(layer.collide(worldPoint(buyer.x,buyer.z),.38,192),false);
      pairs++;
    }
    assert.equal(pairs,ms===summer?0:ms===christmas?8:7);
  }
  layer.dispose();
});

test('all presets keep the core, Ultra uses the custom base and releases detail at a distance',()=>{
  const {scene,world}=fixture();
  const show=(d,settings)=>{
    for(let i=0;i<6;i++)updateSquare(scene,world,d,settings,'auto',christmas);
    let tris=0;
    for(const m of scene.children){
      const g=m.geometry;
      tris+=g.attributes.position.count/3;
      for(const a of Object.values(g.attributes))assert.ok(a.array.every(Number.isFinite));
    }
    return tris;
  };
  const low=show(50,{preset:'low'});
  assert.equal(scene.children.length,4);
  assert.ok(low<26000);
  assert.equal(show(50,{preset:'medium'}),low);
  assert.equal(show(50,{preset:'custom',customBase:'high'}),low);
  const ultra=show(50,{preset:'custom',customBase:'ultra'});
  assert.ok(ultra>low&&ultra<40000);
  assert.equal(show(145,{preset:'ultra'}),ultra);
  assert.equal(show(177,{preset:'ultra'}),low);
  const f=buildings.find(f=>f.n==='palác Kinských');
  const palace=scene.getObjectByName('Rynek / '+f.n);
  world.interiors.models.set(f._id,{damaged:true});
  show(175,{preset:'low'});
  assert.equal(palace.visible,false);
  world.interiors.models.delete(f._id);
  show(175,{preset:'high'});
  assert.ok(palace.visible);
  let freed=0;
  for(const m of scene.children)m.geometry.addEventListener('dispose',()=>freed++);
  assert.equal(show(330,{preset:'low'}),0);
  assert.equal(freed,4);
  assert.equal(world.oldSquare,undefined);
});
