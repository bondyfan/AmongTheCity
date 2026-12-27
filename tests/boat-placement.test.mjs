import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
import { RoomChanges } from '../js/room-changes.js';

register(new URL('./three-alias.mjs',import.meta.url));
const { Waters }=await import('../js/boating/waters.js');
const { BoatRoom }=await import('../js/boating/room.js');
const { MIN_LAKE_AREA, roomToSail }=await import('../js/boating/navigation.js');
const { moorings, passingBoat, craft, steer }=await import('../js/boating/motion.js');
const { types }=await import('../js/boating/models.js');
const { chunkKey, polygonArea }=await import('../js/geo.js');

const box=(x,z,r,b)=>[[x,z],[r,z],[r,b],[x,b]];
const line=(w=12,start=-500,end=500)=>({p:[[start,30],[end,30]],w});
function waters(water,waterways=[],x=0,z=0) {
  const city={chunkIndex:new Map(),waterways};
  for(let i=-4;i<=4;i++) for(let j=-4;j<=4;j++)
    city.chunkIndex.set(chunkKey(x+i*120,z+j*120),{water,roads:[],paved:[]});
  return new Waters({city,terrain:{ready:()=>true,heightAt:()=>10,tile:4800}},null);
}

test('25 ha applies to the complete water polygon minus islands, even across a tile seam',()=>{
  assert.equal(MIN_LAKE_AREA,250000);
  const w={o:box(4550,0,5050,500)};
  const s=waters([w],[],4800,0);
  assert.ok(Math.abs(polygonArea(s.local(4800,3).parts[0].o))<MIN_LAKE_AREA);
  assert.ok(roomToSail(s,w,4800,3));
  assert.equal(moorings(s,s.bank(4800,-2),[],types).length,3);
  for(const under of [{o:box(4550,0,5049.9,500)}, {...w,i:[box(4900,300,4901,301).reverse()]}]) {
    const t=waters([under],[],4800,0);
    assert.equal(roomToSail(t,under,4800,3),false);
    assert.deepEqual(moorings(t,t.bank(4800,-2),[],types),[]);
  }
});

test('a concave coast, wetland, pool, feeder and disconnected ponds cannot borrow area or a river',()=>{
  const outline=box(-300,0,300,600);
  for(const w of [
    {o:[[-300,0],[300,0],[300,600],[220,600],[220,230],[-300,230]]},
    {o:outline,t:'wetland'}, {o:outline,wetland:'marsh'}, {o:outline,pool:true},
    {o:box(-500,0,500,60),water:'pond'}, {o:box(-140,0,140,240)}
  ]) {
    const s=waters([w],[line()]);
    assert.equal(roomToSail(s,w,0,5),false);
    assert.equal(roomToSail(s,w,0,30,true),false);
  }
  const a={o:box(-220,0,220,300)}, b={o:box(-220,301,220,601)};
  assert.equal(roomToSail(waters([a,b]),a,0,5),false);
});

test('large surface alone cannot admit a narrow creek or a pocket behind an island',()=>{
  const creek={o:box(-11000,0,11000,15)};
  const s=waters([creek],[{w:12,p:[[-500,7],[500,7]]}]);
  assert.ok(Math.abs(polygonArea(creek.o))>MIN_LAKE_AREA);
  assert.deepEqual(moorings(s,s.bank(0,-2),[],types),[]);
  assert.equal(passingBoat(s,s.bank(0,-2),[],types[1],true),null);
  const bay={o:box(-500,0,500,600),i:[box(-190,20,190,43),box(304,4,305,5)]};
  const t=waters([bay]);
  assert.equal(t.at(0,30),null);
  assert.equal(t.openDisc(bay,300,5,5),false);
  assert.equal(roomToSail(t,bay,0,5),false);
  assert.deepEqual(moorings(t,t.bank(0,-2),[],types),[]);
  assert.ok(roomToSail(t,bay,0,80));
  assert.equal(t.bank(0,42,30,true),null);
});

test('a river reach can cover less than 25 ha, but a short feeder, brook or missing tile cannot qualify',()=>{
  const river={o:box(-500,0,500,60)};
  for(const ways of [[],[line(2.5)],[line(6)],[line(12,-18,18)],[{...line(),culvert:true}]]) {
    const s=waters([river],ways);
    assert.equal(roomToSail(s,river,0,30),false);
    assert.equal(passingBoat(s,s.bank(0,-1),[],types[2],false),null);
  }
  const s=waters([river],[line()]);
  assert.ok(roomToSail(s,river,0,30,true));
  s.world.city.waterways=[line(2.5)];
  delete s.world.city._wwChunks;
  assert.equal(roomToSail(s,river,0,30,true),false);
  s.world.city.waterways=[line()];
  delete s.world.city._wwChunks;
  s.world.terrain.ready=x=>x<80;
  assert.equal(roomToSail(s,river,0,30),false);
});

test('the Florida sea mask separates a 205,600 m² inland pond from the Atlantic off Playalinda',async()=>{
  const { Terrain }=await import('../js/terrain.js');
  const { heightsFromBytes }=await import('../js/mapgrid.js');
  const load=path=>readFileSync(new URL('../public/data/regions/us-cape/'+path,import.meta.url));
  const {x0,z0,res,w,h}=JSON.parse(load('sea.json'));
  const sea={uniforms:{
    uBox:{value:{x:x0-res/2,y:z0-res/2,z:w*res,w:h*res}},uHas:{value:1},
    uMap:{value:{image:{width:w,height:h,data:gunzipSync(load('sea.atg'))}}}
  }};
  const terrain=new Terrain();
  for (const z of [-41,-42])
    terrain.grids.set('-1,'+z,heightsFromBytes(gunzipSync(load('terrain/-1_'+z+'.atg')),241));
  const s=new Waters({terrain,city:{chunkIndex:new Map()}},sea);
  const seaWater=s.at(-1300,-197820);
  assert.ok(seaWater);
  assert.equal(s.at(-760,-195540),seaWater);
  assert.ok(roomToSail(s,seaWater,-1300,-197820));
  assert.equal(roomToSail(s,seaWater,-760,-195540),false);
  const inlet=s.bank(-760,-195540,200);
  assert.ok(inlet);
  assert.deepEqual(moorings(s,inlet,[],types),[]);
  const coast=s.bank(-1941,-197820,200);
  assert.ok(coast);
  assert.ok(moorings(s,coast,[],types).length);
});

test('small water still supports swimmers and manual steering, and leaves the big bank discoverable',()=>{
  const small={o:box(-60,0,60,45)},big={o:box(-300,60,300,660)};
  const s=waters([small,big]);
  assert.equal(s.bank(0,-2).w,small);
  assert.equal(s.bank(0,-2,85,true).w,big);
  assert.equal(s.entry(0,12,10),small);
  const boat=craft(types[0],small,0,20,Math.PI/2);
  for(let i=0;i<120;i++) steer(boat,1/60,1,0,false,s,[boat]);
  assert.ok(boat.x<-5 && !boat.blocked);
});

test('shipped ATC maps keep large reservoirs and reject smaller ponds and the long Zlín channel',()=>{
  for (const [key,index,x,z,allow] of [
    ['-2_-2',28,-5913,-7303,false],['0_-2',11,3215.1,-9341.2,false],
    ['29_18',6,142784.3,90381.3,false],['-2_-2',13,-8452.8,-6585.6,true],
    ['-26_30',3,-120648.4,148209.1,true],['-2_5',38,-7611,23927.2,true],
    ['28_17',5,138523.1,85451.8,true],['-20_-2',41,-96225,-6170,true]
  ]) {
    const tile=decodeMap(gunzipSync(readFileSync(new URL('../public/data/regions/cz/tiles/'+key+'.atc',import.meta.url))));
    const w=tile.water[index],s=waters([w],tile.waterways,x,z),bank=s.bank(x,z);
    assert.ok(bank,key);
    const fleet=moorings(s,bank,[],types);
    assert.equal(fleet.length>0,allow,key+'#'+index);
    if (!allow) assert.equal(passingBoat(s,bank,[],types[0],false),null);
  }
});

function offline(waters,uid) {
  const game={waters,boats:[],p:{pos:{x:0,z:0}},
    add(b){this.boats.push(b);},drop(b){this.boats.splice(this.boats.indexOf(b),1);}};
  const remotes=new Map(),events=[],street={};
  const changes=new RoomChanges({uid,remotes,net:{sendEvent:ev=>events.push(structuredClone(ev))}});
  const room=new BoatRoom(game,changes,street);
  return {game,changes,room,remotes,street,events};
}

test('offline peers agree on river launches, reject old pond traffic and keep the local helm',()=>{
  const river={o:box(-500,0,500,60)},pond={o:box(-50,90,50,175)};
  const a=offline(waters([river,pond],[line()]),'a');
  const b=offline(waters([river,pond],[line()]),'b');
  const s=a.game.waters, bank=s.bank(0,-2),fleet=moorings(s,bank,[],types);
  a.game.boats.push(...fleet,passingBoat(s,bank,fleet,types[2],false));
  const sent=a.room.packet();
  assert.equal(sent.length,4);
  const old=[['b0:0,1000',0,100,0,0,0,0],['a1:0,1200',0,120,0,1,6,9]];
  b.street.frame={x:0,z:0,time:1,boats:sent.concat(old)};
  b.room.tick(1);
  assert.deepEqual(b.room.packet(),sent);
  const ride=b.game.ride=b.game.boats[0],x=ride.x;
  b.street.frame={x:0,z:0,time:2,boats:sent.map(row=>[row[0],0,110,...row.slice(3)])};
  b.room.tick(2);
  assert.deepEqual(b.game.boats,[ride]);
  assert.equal(ride.x,x);
  assert.equal(ride.w,river);
  assert.deepEqual(b.room.packet(),[]);
});

test('parked replay, remote disconnect and stale snapshots cannot recreate boats on a pond',()=>{
  const pond={o:box(-80,-80,80,80)},s=waters([pond]);
  const a=offline(s,'a'),b=offline(s,'b');
  const boat=craft(types[1],pond,0,10,0);
  a.game.boats.push(boat);
  a.game.ride=boat;
  assert.deepEqual(a.room.packet(),[]);
  a.room.park(boat);
  const ev={...a.events[0],from:'a'};
  b.changes.receive(ev);
  b.changes.asked='a';
  b.changes.receive({type:'changes',from:'a',rows:[ev.row]});
  b.room.tick(1);
  assert.equal(b.changes.rows.size,1);
  assert.deepEqual(b.game.boats,[]);
  const id='b1:300,200';
  b.remotes.set('a',{x:30,z:20,h:0,state:{water:{id:types[1].id,bid:id}}});
  b.room.tick(2);
  assert.ok(b.room.riders.has(id));
  b.remotes.clear();
  b.room.tick(3);
  assert.ok(b.changes.rows.has('boat|'+id));
  assert.deepEqual(b.game.boats,[]);
  assert.equal(a.game.ride,boat);
});

test('network placement checks the hull at a bank and islands, and delays a valid boat until loaded',()=>{
  const lake={o:box(-500,-500,500,500),i:[box(0,0,40,40)]};
  const s=waters([lake]),{room,game,changes}=offline(s,'b');
  assert.equal(room.place('b2:0,0',20,10,0),undefined);
  assert.equal(room.place('b2:0,0',20,-3,Math.PI),undefined);
  assert.equal(room.place('a1:0,0',-58,0,0,1,2),undefined);
  s.world.terrain.ready=()=>false;
  changes.receive({type:'change',from:'a',row:['boat','b0:0,0',1,'a',[-60,0,0]]});
  room.tick(5);
  assert.equal(game.boats.length,0);
  s.world.terrain.ready=()=>true;
  room.tick(6);
  assert.equal(game.boats.length,1);
  assert.equal(game.boats[0].x,-60);
});
