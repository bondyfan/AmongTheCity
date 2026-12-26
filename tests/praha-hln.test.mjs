import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { register } from 'node:module';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { point,local,doors,stairs,levels,forecourtFences,stationWays,parkBench,PARK,STREET } from '../js/praha-nadrazi/plan.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { stationModels }=await import('../js/praha-nadrazi/registry.js');
const { glazing }=await import('../js/praha-nadrazi/glass.js');
const { ultra }=await import('../js/praha-nadrazi/station.js');
const { Terrain,groundFor }=await import('../js/terrain.js');
const { StationPassages }=await import('../js/station-passages.js');
const { EyeExposure }=await import('../js/exposure.js');
const { matches,landmarkOf,landmarkSolids,landmarkClear,solidHas,LandmarkBatch }=await import('../js/landmarks.js');
const read=path=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+path,import.meta.url)));
const tile=decodeMap(read('tiles/-20_-2.atc'));
const terrain=new Terrain();
terrain.grids.set('-20,-2',heightsFromBytes(read('terrain/-20_-2.atg'),terrain.n));
const sp=new StationPassages({},{terrain});
const found=stationModels.map(l=>tile.buildings.filter(b=>matches(l,b)));
const solids=found.flat().flatMap(landmarkSolids).filter(r=>r.bot<=.5);
const blocked=(u,v)=>solids.some(r=>solidHas(r,...point(u,v)));
const height=(u,v)=>terrain.heightAt(...point(u,v));

test('Praha hl. n. owns only the surveyed station outlines on the shipped Czech map',()=>{
  assert.equal(new Set(found.flat()).size,stationModels.length);
  stationModels.forEach((l,i)=>{
    assert.equal(found[i].length,1,l.id);
    assert.equal(landmarkOf(found[i][0]),l);
    if(l.hide)assert.deepEqual(landmarkSolids(found[i][0]),[]);
  });
  assert.equal(tile.barriers.length-forecourtFences(tile,tile.barriers).length,3);
  assert.equal(forecourtFences({tx:12,tz:19},tile.barriers),tile.barriers);
  assert.equal(landmarkClear(...point(-40,100)),true);
  assert.equal(landmarkClear(...point(-40,136)),false);
});

test('the Prague skyline leaves both glass cylinders clear even when drawn at street level',async()=>{
  const { buildFar }=await import('../js/landmarksfar.js');
  const { TYN_HORIZON }=await import('../js/landmarks-tyn-horizon.js');
  const { Mesh,MeshBasicMaterial,DoubleSide,Raycaster,Vector3 }=await import('three');
  const wall=new MeshBasicMaterial({side:DoubleSide});
  for(const entry of TYN_HORIZON){
    const geo=buildFar(entry),mesh=new Mesh(geo,wall);
    mesh.position.set(entry.frame[0],0,entry.frame[1]);mesh.updateMatrixWorld();
    for(const u of [-29,43]){
      const [x,z]=point(u,95),[xx,zz]=point(u,96);
      const ray=new Raycaster(new Vector3(x,214.2,z),new Vector3(xx-x,0,zz-z).normalize(),0,11);
      assert.equal(ray.intersectObject(mesh).length,0,entry.id);
    }
    geo.dispose();
  }
  wall.dispose();
});

test('deterministic station batches stay inside the local geometry budget',t=>{
  let count=0,distant=0;
  stationModels.forEach((l,i)=>{
    if(l.hide)return;
    const b=found[i][0],build=()=>{
      const batch=new LandmarkBatch();
      batch.add(l,b,groundFor(b,terrain),terrain);
      return batch.sink;
    };
    const a=build(),again=build();
    const far=new LandmarkBatch();
    far.add(l.shellModel,b,groundFor(b,terrain),terrain);
    assert.ok(far.sink.tris>50 && far.sink.tris<a.tris*.18);
    for(const k of ['pos','nrm','col','uv','uv1'])assert.ok(far.sink[k].every(Number.isFinite));
    distant+=far.sink.tris;
    assert.ok(a.tris>500 && a.tris<16000,l.id);
    for(const k of ['pos','nrm','col','uv','uv1']){
      assert.ok(a[k].every(Number.isFinite));
      assert.deepEqual(a[k],again[k]);
    }
    for(let i=0;i<a.nrm.length;i+=3)
      assert.ok(Math.abs(Math.hypot(a.nrm[i],a.nrm[i+1],a.nrm[i+2])-1)<1e-6);
    for(const k of ['col','uv','uv1'])assert.ok(a[k].every(v=>v>=0&&v<=1));
    t.diagnostic(l.id+' '+a.tris+' triangles, datum '+groundFor(b,terrain));
    count+=a.tris;
  });
  assert.ok(count<33000,String(count));
  t.diagnostic('Praha hl. n. near '+count+' triangles, distant '+distant);
  assert.ok(distant<2700);
  const mesh=glazing();
  assert.ok(mesh.material.transparent && !mesh.material.depthWrite);
  assert.ok(mesh.geometry.attributes.position.array.every(Number.isFinite));
  assert.ok(mesh.geometry.index.count<5000);
  mesh.geometry.dispose();mesh.material.dispose();
  for(const preset of ['low','medium','high','ultra']){
    assert.equal(ultra({preset}),preset==='ultra');
    assert.equal(ultra({preset:'custom',customBase:preset}),preset==='ultra');
  }
});

test('eight lower openings, two stair flights and the central historic passage have clear walking lines',()=>{
  for(const u of doors){
    assert.ok(blocked(u,93.2));
    assert.ok(blocked(u+4.5,93.2));
    for(const d of [-1,1]) for(let v=89;v<104;v+=.25) {
      const t=u+d*1.72;
      assert.ok(!blocked(t,v),[t,v].join());
      assert.equal(sp.floor(...point(t,v),204),PARK+.23);
    }
  }
  for(const u of stairs){
    for(let v=76.01;v<80;v+=.1)assert.ok(sp.floor(...point(u,v),211)>=STREET);
    let prev=STREET+.23;
    for(let i=0;i<180;i++){
      const v=80.01+.1*i;
      const y=sp.floor(...point(u,v),prev+.3);
      assert.ok(y<=prev && y>=prev-.18);
      assert.ok(!blocked(u,v));
      prev=y;
    }
    assert.ok(Math.abs(prev-PARK-.23)<.18);
  }
  for(let v=-42;v<4;v+=.25)assert.ok(!blocked(6.15,v),String(v));
  assert.ok(blocked(11,-12));
  assert.ok(sp.inside(...point(6.15,-15),211));
  assert.ok(!sp.inside(...point(6.15,9),211));
  assert.ok(sp.covered(...point(0,-65)));
  assert.equal(sp.lid(...point(0,7)),null);
});

test('the two bridges have their own rails without blocking the walkway below',()=>{
  for(const u of [-29,43]){
    for(let v=80.01;v<=97;v+=.1)assert.equal(sp.floor(...point(u,v),211),STREET+.21);
    for(let v=89;v<=97;v+=.1)assert.equal(sp.floor(...point(u,v),204),PARK+.23);
    const [x,z]=point(u+1.15,95);
    assert.equal(sp.contain({x,z},203.23,.32),false);
    const pos={x,z};
    assert.equal(sp.contain(pos,210.21,.32),true);
    assert.ok(Math.abs(local(pos.x,pos.z)[0]-u-.88)<.001);
  }
});

test('eye exposure recognises the street-level foyers without requiring a subway',()=>{
  const eye=new EyeExposure();
  for(const [u,v,y] of [[-45.68,91,204.9],[6.15,-19,211.9]]){
    const [x,z]=point(u,v);
    assert.ok(sp.inside(x,z,y));
    eye.begin({}, {sunDir:{y:1},nightK:0,sunI:3,exposure:1},{stationPassages:sp},
      {position:{x,y,z}},.1);
    assert.ok(eye.reading>0);
  }
});

test('both carriageways stay level, the rooftop service aisle clears the doors and railway tracks remain open',()=>{
  for(const u of [-63,-25,0,41,74]){
    for(const v of [7,19]) {
      assert.equal(height(u,v),STREET);
      assert.ok(!blocked(u,v));
    }
    assert.equal(height(u,100),PARK);
  }
  const roads=structuredClone(tile.roads);
  stationWays(tile,roads);
  assert.equal(roads.filter((r,i)=>r.w!==tile.roads[i].w).length,8);
  assert.equal(tile.furniture.filter(f=>f.k==='bench'&&parkBench(...f.p)).length,21);
  assert.equal(parkBench(0,0),false);
  let count=0;
  for(const [i,r] of roads.entries()){
    if(r.t!=='service'){assert.deepEqual(r.p,tile.roads[i].p);continue;}
    if(JSON.stringify(r.p)!==JSON.stringify(tile.roads[i].p))count++;
  }
  assert.ok(count>0 && count<=10,count);
  for(const r of tile.rails){
    if(r.t!=='rail')continue;
    for(let j=1;j<r.p.length;j++){
      const [x,z]=local(...r.p[j-1]),[xx,zz]=local(...r.p[j]);
      if(Math.min(x,xx)>110||Math.max(x,xx)<-110||Math.abs(z+90)>150)continue;
      for(let u=-110;u<113;u+=2.5){
        const t=(u-x)/(xx-x),v=z+t*(zz-z);
        if(t>=0&&t<=1&&v< -47&&v> -172)
          for(const d of [-1.7,0,1.7])assert.equal(blocked(u,v+d),false,[u,v].join());
      }
    }
  }
  for(const z of levels) for(const u of [-71,0,50])assert.equal(height(u,z),STREET);
});
