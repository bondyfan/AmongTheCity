import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { stationSquare } from '../js/pardubice-square.js';
import { mapShelters } from '../js/stop-shelters/map.js';
import { standInfo, stopRoad, bayPlan } from '../js/stop-shelters/platforms.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {landmarkOf,landmarkSolids,solidHas,LandmarkBatch}=await import('../js/landmarks.js');
const {Frame}=await import('../js/landmarksframe.js');
const {chunkKey,polylineLength}=await import('../js/geo.js');
const {inLandmark}=await import('../js/landmarks.js');
const {indexBays,bayAt,stopBayOffset,BAY_FLAT,BAY_TAPER}=await import('../js/streets.js');
const {DecoSink}=await import('../js/propkit.js');
const {furnitureInto}=await import('../js/furniture.js');
const {hasInterior}=await import('../js/interiors.js');

const read=(dir,id)=>decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/'+dir+'/'+id+'.atc',import.meta.url))));
const data=read('tiles','0_-1'), {buildings,roads}=data;
const stops=data.pois.filter(s=>s.t==='bus_stop');
const original=stops.map(s=>s.p.slice());
stationSquare(data,buildings,1000000);
const before=buildings.length;
mapShelters(data,buildings,1000001);
mapShelters(data,buildings,1000001);
const shelters=buildings.filter(f=>f._stopShelter);
const near=(x,z,d)=>shelters.filter(({_stopShelter:p})=>Math.hypot(p.x-x,p.z-z)<d);
const square=near(967,-648,50), terminal=near(685,-1978,35);
const campus=near(1029,-1889,5), hotel=near(520,-1794,43);
const sites=[...square,...terminal,...campus,...hotel];
const platforms=style=>stops.filter(s=>standInfo(s.p)?.[2]===style);
const frame=({x,z,nx,nz})=>new Frame(null,x,z,nx,nz);

test('current tile has three covered square stands, two shared terminal roofs and one covered campus direction',()=>{
  assert.equal(buildings.length,before+1);
  assert.deepEqual([square.length,terminal.length,campus.length,hotel.length],[3,2,1,2]);
  assert.ok(square.every(b=>b._stopShelter.square && !b._stopShelter.wide));
  assert.ok(terminal.every(({_stopShelter:p})=>p.terminal && Math.abs(p.w-40)<1 && Math.abs(p.d-8.5)<.5));
  assert.ok(terminal[0]._stopShelter.nx*terminal[1]._stopShelter.nx<-.8);
  assert.equal(near(1057.3,-1872.7,12).length,0);
  assert.equal(near(847,-488.3,12).length,0);
  assert.ok(inLandmark(buildings,1029.5,-1889.2),'campus node would draw a second shelter');
  assert.ok(buildings.some(b=>b.t==='garage' && b.o.some(([x,z])=>Math.hypot(x-1018.7,z+1914.9)<1)));
  const station=buildings.filter(b=>b._pernerShelter!=null);
  assert.equal(station.length,2);
  assert.ok(station.every(b=>!b._stopShelter && landmarkOf(b).id.startsWith('pardubice-pristresek-')));
});

test('proximity alone never replaces shops, garages or manual models',()=>{
  const base={o:[[4,4],[8,4],[8,6],[4,6]],t:'commercial',h:4};
  const list=[base,{...base,t:'garage',busShelter:true},{...base,_lm:'custom',busShelter:true},
    {...base,busShelter:true,u:'fast_food'},{...base,busShelter:true,y:3}];
  const tile={tx:0,tz:0,pois:[{p:[5,8],t:'bus_stop'}],roads:[]};
  const copy=structuredClone(list);
  mapShelters(tile,list,0);
  assert.deepEqual(list,copy);
  const f={...base,busShelter:true};
  tile.pois[0].uncovered=true;
  mapShelters(tile,[f],0);
  assert.ok(!f._stopShelter);
  delete tile.pois[0].uncovered;
  mapShelters(tile,[f],0);
  assert.ok(f._stopShelter);
});

test('kerbs, lay-by and pole use the same local side without moving the transit graph',()=>{
  for(const r of roads) {
    r._len=polylineLength(r.p);
    r.w+=({primary:1.5,secondary:1.5,tertiary:1.5,residential:2.5,unclassified:2.5,service:1.2}[r.t]??0);
  }
  const sample=['terminal','square','campus'].flatMap(platforms);
  assert.equal(sample.length,9);
  const city={chunkIndex:new Map(sample.map(s=>[chunkKey(...s.p),{roads}]))};
  indexBays(city,sample);
  indexBays(city,sample);
  const owners=[];
  for(const s of sample) {
    const proj=stopRoad(roads,...s.p),r=proj.road;
    const plan=bayPlan(s,proj,BAY_FLAT,BAY_TAPER);
    const [stand,,style]=standInfo(s.p);
    const bay=bayAt(r,proj.along,-proj.side);
    if(style==='terminal') {
      assert.equal(r._bays.length,4);
      assert.equal(r._boarding.length,4);
      assert.equal(bay,3);
      if(plan.owner) owners.push(stand);
    }
    if(style==='square') assert.equal(bay,0);
    const {x,z}=s._post;
    assert.ok(Math.hypot(x-proj.qx,z-proj.qz)>=r.w/2+bay+.77);
    assert.ok(Math.abs((x-s.p[0])*proj.dx+(z-s.p[1])*proj.dz)<.001);
  }
  assert.deepEqual(owners.sort(),['1','2']);
  assert.deepEqual(stops.map(s=>s.p),original);
});

test('mapped roof and seat contacts leave the front aisle clear on the road side',()=>{
  for(const f of sites) {
    const p=f._stopShelter,F=frame(p);
    const {qx,qz}=stopRoad(roads,p.x,p.z);
    assert.ok(F.local(qx,qz)[1]>0);
    assert.ok(!hasInterior(f));
    const solid=(u,v,h)=>landmarkSolids(f).some(s=>s.bot<=h && s.top>=h && solidHas(s,...F.xz(u,v)));
    for(let i=-4;i<=4;i++) for(const y of [.35,1.5])
      assert.ok(!solid(p.w*i/10,.36*p.d,y));
    assert.ok(solid(0,0,p.height+.05));
    if(!p.wide) {
      const n=Math.max(1,Math.round(p.w/5));
      assert.ok(solid(p.w/(2*n)-p.w/2,.13-p.d/2,1.6));
      assert.ok(solid(p.w/(2*n)-p.w/2,.5-p.d/2,.45));
    }
  }
});

test('glass belongs to one chunk and distant meshes contain only the raised roof and supports',()=>{
  for(const f of sites) {
    const p=f._stopShelter,key=chunkKey(...f.o[0]),model=landmarkOf(structuredClone(f));
    const cell={buildings:[{...f,_home:key}]};
    const deco=new DecoSink(),stand={heightAt:()=>221};
    const draw=k=>furnitureInto(null,cell,k,stand,null,null,chunkKey,deco);
    draw('123,321');
    assert.equal(deco.pos.length,0);
    draw(key);
    assert.ok(deco.pos.length>18 && deco.pos.every(Number.isFinite));
    const near=new LandmarkBatch(),far=new LandmarkBatch();
    near.add(model,f,221,stand);
    far.add(model.shellModel,f,221,stand);
    assert.ok(near.sink.pos.every(Number.isFinite));
    assert.ok(near.sink.tris<4000 && near.sink.tris>160);
    assert.ok(far.sink.tris<=96 && far.sink.tris>=36);
    assert.equal(Math.max(...far.sink.pos.filter((v,i)=>i%3===1)),221+f.h);
    assert.ok(p.height>2.4);
  }
});

test('the waiting area extends beyond the roof into the boarding strip in the grass mask',async()=>{
  const {eachGroundRing}=await import('../js/surface-plan.js');
  for(const f of sites) {
    const p=f._stopShelter, F=frame(p), rings=[];
    const city={chunkIndex:new Map([['0,0',{buildings:[f]}]])};
    eachGroundRing(city,'0,0',r=>rings.push(r));
    const ring=rings.find(r=>r.some(q=>Math.hypot(q[0]-p.x,q[1]-p.z)<p.w));
    assert.ok(ring);
    const local=ring.map(q=>F.local(...q));
    assert.ok(Math.max(...local.map(q=>q[1]))>p.d/2+(p.terminal ? 1.5 : .3));
    assert.ok(Math.min(...local.map(q=>q[1]))< -p.d/2);
  }
});

test('Brno hand-built island retains ownership even with a public transport tag on its footprint',()=>{
  const b={o:[[61315,93485],[61315.9,93486.4],[61323.1,93482.2],[61322.3,93480.7]],h:4.3,t:'commercial',busShelter:true};
  mapShelters({tx:12,tz:19,pois:[{p:[61317,93480],t:'bus_stop'}]},[b],0);
  assert.equal(landmarkOf(b).id,'brno-hn-pristresek-0');
  assert.equal(b._stopShelter,undefined);
});

test('streaming a section of a line preserves the same first halt on a long edge',async()=>{
  const {chainTrip}=await import('../js/realines.js');
  const c={a0:0,a1:610,steps:[{a0:0,a1:610,e:{len:610}}]};
  const stops=[{d:20},{d:63.1},{d:262.7},{d:535}];
  const trip=chainTrip(c,stops,0,3,-6.8);
  for(const first of [1,2]) {
    const partial=chainTrip(c,stops,first,3,-6.8);
    assert.ok(Math.abs(partial.arcs[0]-8)<.001);
    for(let i=first;i<4;i++) {
      const along=partial.arcs[i-first]-partial.route[0].base;
      assert.ok(Math.abs(along-(trip.arcs[i]-trip.route[0].base))<.001);
    }
  }
});

test('a bus streamed during its dwell and one arriving on its wheels have the same lay-by offset',()=>{
  const road={w:8.5,_bays:[25,-1],_boarding:[{along:25,side:1,length:14}]};
  const edge={road,off0:0,offSign:1};
  const bus={edge,nstop:0,s:25,sR:45,stops:[{arc:45},{arc:321}]};
  const lane=2.1, halfWidth=2.55/2;
  const approach=stopBayOffset(bus,1,lane);
  assert.ok(Math.abs((road.w/2+3)-(lane+approach+halfWidth)-.38)<.001);
  assert.equal(stopBayOffset(bus,-1,lane),0);
  bus.nstop=1;
  assert.equal(stopBayOffset(bus,1,lane,2.55),approach);
  bus.sR=200;
  assert.equal(stopBayOffset(bus,1,lane),0);
});

test('local routes refer to the correct opposing platforms, including line 16 on the approach to Zimní stadion',async()=>{
  const {RealLines}=await import('../js/realtransit.js');
  const {indexPath,pathAt}=await import('../js/realines.js');
  const {routePath}=await import('../js/tiledata.js');
  const real=new RealLines({},{});
  for(const id of ['0_0','-1_0','-1_-1','0_-1']) real.addFile(id,read('routes',id));
  for (const [x,z,next,ref] of [
    [974.5,-638.1,'Zimní stadion','16'],[961.4,-618.8,'17. listopadu','1'],
    [963.9,-686.1,'Náměstí Republiky','1'],[693.3,-2002.5,'Poděbradská','3'],
    [677.1,-1955.2,'Stavařov','7'],[1028.4,-1885.4,'Stavařov','30'],
    [1057.3,-1872.7,'Cihelna, točna','16']
  ]) {
    const call=real.callsAt(x,z)?.find(c=>c.line.ref===ref && c.line.stops[c.i+1]?.n===next);
    assert.ok(call,'missing line '+ref+' to '+next+' at '+x);
    const {line,i}=call;
    const P=indexPath(routePath(line._file,line._route).pts);
    const a=pathAt(P,line.stops[i].d,{});
    assert.ok((z-a.z)*a.dx-(x-a.x)*a.dz>0);
    assert.ok(Math.abs((x-a.x)*a.dx+(z-a.z)*a.dz)<.85);
  }
  assert.ok(!real.callsAt(963.9,-686.1)?.some(c=>c.line.ref==='16'));
});
