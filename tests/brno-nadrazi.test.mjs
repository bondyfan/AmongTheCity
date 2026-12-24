import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { register } from 'node:module';
import { decodeMap } from '../js/mapcodec.js';
import { heightsFromBytes } from '../js/mapgrid.js';
import { brnoPlan, brnoBarriers, platforms, section, railSections, brnoStop } from '../js/brno-nadrazi/plan.js';
import { prepare, local, flightY, landing, inRect, nearestInside, flightAt } from '../js/station-layout.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { landmarkOf, matches, landmarkSolids, solidHas, LandmarkBatch } = await import('../js/landmarks.js');
const { brnoModels } = await import('../js/brno-nadrazi/registry.js');
const { point, floorY } = await import('../js/brno-nadrazi/grounds.js');
const { Terrain, groundFor } = await import('../js/terrain.js');
const { Trains } = await import('../js/trains.js');
const { landingHeight } = await import('../js/brno-nadrazi/passages.js');
const read=path=>gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+path,import.meta.url)));
const tile=decodeMap(read('tiles/12_19.atc'));
const terrain=new Terrain();
terrain.grids.set('12,19',heightsFromBytes(read('terrain/12_19.atg'),terrain.n));
const s=prepare(brnoPlan()), main=brnoModels[0];
const hall=tile.buildings.find(b=>matches(main,b));
const blocked=(u,v)=>landmarkSolids(hall).some(r=>r.bot<.5&&solidHas(r,...point(u,v)));

test('the station and every replaced canopy own a unique real footprint',()=>{
  const owners=new Set();
  for(const l of brnoModels) {
    const found=tile.buildings.filter(b=>matches(l,b));
    assert.equal(found.length,1,l.id);
    assert.ok(!owners.has(found[0]));
    owners.add(found[0]);
    assert.equal(landmarkOf(found[0]),l);
    if(l.hide)assert.deepEqual(landmarkSolids(found[0]),[]);
  }
  assert.equal(tile.barriers.length-brnoBarriers(tile,tile.barriers).length,17);
  assert.equal(brnoBarriers({tx:0,tz:0},tile.barriers),tile.barriers);
});

test('the entire model including curved platforms is deterministic and fits the landmark batch',t=>{
  function build(){
    const b=new LandmarkBatch();
    b.add(main,hall,groundFor(hall,terrain),terrain);
    return b.sink;
  }
  const a=build(),b=build();
  t.diagnostic('Brno hl. n. • '+a.tris+' triangles with grounds, base '+groundFor(hall,terrain));
  assert.ok(a.tris<18000 && a.tris>3000, String(a.tris));
  for (const key of ['pos','nrm','col','uv','uv1']){
    assert.ok(a[key].every(Number.isFinite));
    assert.deepEqual(a[key],b[key]);
    if(key.startsWith('uv'))assert.ok(a[key].every(x=>x>=0&&x<=1));
  }
});

test('three doors, two side exits and platform 1 have real gaps between solid walls',()=>{
  for(const u of [-4,0,4]) for(let v=5;v>=-12;v-=.2)assert.equal(blocked(u,v),false);
  for(const u of [-7,-2,2,7])assert.ok(blocked(u,-u*.096));
  for(let u=-4;u<=78;u+=.25)assert.ok(!blocked(u,-11),String(u));
  for(const u of [32,78])for(let v=0;v>=-11;v-=.2)assert.ok(!blocked(u,v));
  for(const u of [1.9,78])for(let v=-11;v>=-34;v-=.2)assert.ok(!blocked(u,v));
  for(const [u,v] of [[-30,-6],[22,-23],[65,-27],[83,-16]])assert.ok(blocked(u,v));
});

test('each stair reaches a corridor and its designated island with walkable risers',()=>{
  const world={terrain,heightAt:(x,z)=>terrain.heightAt(x,z)+.1};
  for(const f of s.flights)f.top=landingHeight(world,f,.65);
  s.bottom=Math.min(...s.flights.map(f=>f.top))-3.8;
  for(const f of s.flights){
    const u=f.axis==='u'?f.a:f.c,v=f.axis==='u'?f.c:f.a;
    assert.ok(s.rooms.some(r=>inRect(r,u,v,.01)));
    assert.ok(nearestInside(s,u,v,.38).d<.01);
    const top=landing(f,.65);
    assert.ok(!blocked(top.u,top.v));
    if(typeof f.to==='number'&&f.c<0){
      const [a,b]=section(platforms[f.to-1],top.u);
      assert.ok(top.v>a+.38&&top.v<b-.38,JSON.stringify(f));
    }
    let prev=s.bottom;
    for(let i=0;i<=120;i++){
      const d=(f.b-f.a)*i/120;
      const y=flightY(s,f,u+(f.axis==='u'?d:0),v+(f.axis==='v'?d:0));
      assert.ok(y>=prev&&y-prev<.27);
      prev=y;
    }
  }
});

test('foot planting follows the concourse and platform paving instead of the terrain below',async()=>{
  const {contactFloor}=await import('../js/characters/ground-probe.js');
  const {StationPassages}=await import('../js/station-passages.js');
  const sp=new StationPassages({},{});
  assert.equal(sp.walkSurface(...point(2,-10)),null);
  const station=sp.nearby(...point(2,-10));
  assert.equal(station.name,s.name);
  station.bottom=202;
  station.dress={surface:(u,v)=>floorY(terrain,u,v)};
  sp.platformStation=station;
  for(const [u,v] of [[2,-10],[31,-11],[115,-36],[55,-57.25]]){
    const [x,z]=point(u,v), y=floorY(terrain,u,v);
    assert.ok(y>200);
    assert.ok(Math.abs(contactFloor({stationPassages:sp},x,z,y-.04)-y)<.001);
  }
  assert.equal(sp.walkSurface(0,0),null);
});

test('a stop serves its own platform on all six tracks and never a siding',()=>{
  const row=railSections.find(r=>r[0]===115);
  for(let j=1;j<=6;j++){
    const pts=[point(114,row[j]),point(116,row[j])];
    const hit=brnoStop({pts,cum:[0,2]});
    const {u,v}=local(s,hit.x,hit.z);
    const [a,b]=section(platforms[Math.floor(j/2)],u);
    assert.ok(v>a&&v<b);
    assert.ok(floorY(terrain,u,v)>200);
    assert.equal(floorY(terrain,u,row[j]),null);
  }
  assert.equal(brnoStop({pts:[point(114,-13),point(116,-13)],cum:[0,2]}),null);
});

test('a real Brno route calls, opens, boards, alights on the platform and departs',()=>{
  const city={rails:tile.rails.map((r,i)=>({...r,_id:i+1})),pois:tile.pois};
  const tr=new Trains({add(){},remove(){}},city);
  tr._ingest();
  const calls=tr.routes.flatMap(r=>r.stops.filter(st=>st.name===s.name).map(st=>[r,st]));
  assert.ok(calls.length>0);
  for(const [r,st] of calls){
    const dir=st.s>180?1:-1;
    const train=tr._spawn(r,st.s-dir*90,dir,2);
    for(let i=0; i<900&&!train.halted;i++)tr._drive(train,1/30);
    assert.equal(train.station,st);
    tr._place(train,0);
    for(let i=0;i<60;i++)tr._drive(train,1/30);
    assert.equal(train.closed,0);
    const player={pos:{x:st.x,z:st.z},y:0};
    assert.ok(tr.board(train,player));
    assert.ok(tr.alight());
    const p=local(s,player.pos.x,player.pos.z);
    assert.ok(floorY(terrain,p.u,p.v)>200,JSON.stringify(p));
    for(let i=0;i<600;i++)tr._drive(train,1/30);
    assert.ok(!train.halted&&train.closed===1&&train.speed>0);
    tr._remove(train);
  }
});

test('the public passage reaches the street, three tram islands and the far side without a false rail access',()=>{
  const north=s.flights.find(f=>f.to==='Centrum');
  const publicWay=s.rooms.find(r=>r.openSouth);
  assert.ok(north&&publicWay);
  assert.equal(s.flights.filter(f=>f.axis==='u'&&f.c>0&&f!==north).length,3);
  assert.ok(!s.flights.some(f=>f.c<0&&f.a>=publicWay.u0&&f.a<=publicWay.u1));
  assert.equal(s.flights.filter(f=>f.c<0&&f.to===4).length,3);
  const corners=[[-7.3,north.c],[-7.3,10],[30,10],[30,publicWay.v0+.4]];
  for(let i=1;i<corners.length;i++){
    const [u,v]=corners[i-1],[x,z]=corners[i];
    for(let n=0;n<1000;n++){
      const p=nearestInside(s,u+(x-u)*n/1000,v+(z-v)*n/1000,.38);
      assert.ok(p.d<.001,JSON.stringify(p));
    }
  }
});

test('the paved street exit excludes grass only when the station is loaded',async()=>{
  const {eachGroundRing}=await import('../js/surface-plan.js');
  const {chunkKey,pointInPolygon}=await import('../js/geo.js');
  const city={chunkIndex:new Map()};
  const owner=chunkKey(...main.at), key=chunkKey(...point(30,-96));
  const rings=[];
  eachGroundRing(city,key,r=>rings.push(r));
  assert.equal(rings.length,0);
  city.chunkIndex.set(owner,{buildings:[hall]});
  eachGroundRing(city,key,r=>rings.push(r));
  assert.equal(rings.length,1);
  for(const v of [-97,-95,-93])assert.ok(pointInPolygon(...point(30,v),rings[0]));
  assert.ok(!pointInPolygon(...point(20,-95),rings[0]));
});

test('the paving clears passing trains along the actual curves of the through tracks',()=>{
  const spans=tile.rails.filter(r=>r.t==='rail').flatMap(r=>{
    const points=r.p.map(p=>local(s,...p));
    return points.slice(1).map((b,i)=>[points[i],b]);
  });
  let seen=0;
  for(let u=-8;u<187;u+=.5){
    for(const [a,b] of spans){
      if(u<Math.min(a.u,b.u)||u>=Math.max(a.u,b.u))continue;
      const v=a.v+(b.v-a.v)*(u-a.u)/(b.u-a.u);
      if(v>-26||v< -96)continue;
      seen++;
      for(const row of platforms){
        const [back,front]=section(row,u);
        assert.ok(v<back-1.6||v>front+1.6,JSON.stringify({u,v,back,front}));
      }
    }
  }
  assert.ok(seen>=6*380);
});

test('every door of a two or three car train opens beyond the stair mouths in both orientations',async()=>{
  const {toLocal,toWorld}=await import('../js/traindeck.js');
  const {doorX}=await import('../js/prologue-coach.js');
  const rails=tile.rails.map((r,i)=>({...r,_id:i+1}));
  const tr=new Trains({add(){},remove(){}},{rails,pois:tile.pois});
  tr._ingest();
  let checked=0;
  for(const r of tr.routes)for(const st of r.stops){
    if(st.name!==s.name)continue;
    for(const dir of [-1,1])for(const length of [2,3]){
      const train=tr._spawn(r,st.s,dir,length);
      train.s=tr.stopS(train,st);
      for(const flip of [0,1]){
        train.flip=flip;
        tr._place(train,0);
        for(const f of train.frames){
          const side=Math.sign(toLocal(f,st.x,st.z).v);
          for(const d of [3.4,4.2,4.6]){
            const p=toWorld(f,doorX,d*side);
            const {u,v}=local(s,p.x,p.z);
            assert.ok(floorY(terrain,u,v)>200,JSON.stringify({u,v,d}));
            assert.ok(!flightAt(s,u,v),JSON.stringify({u,v,d}));
          }
          checked++;
        }
      }
      tr._remove(train);
    }
  }
  assert.ok(checked>=20);
});
