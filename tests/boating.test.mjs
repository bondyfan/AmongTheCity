import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {WaterPlay}=await import('../js/boating/play.js');
const {Waters,swell}=await import('../js/boating/waters.js');
const {craft,steer,fits,moorings,passingBoat,pilot}=await import('../js/boating/motion.js');
const {types}=await import('../js/boating/models.js');
const {Player}=await import('../js/player.js');
const {makeMaterials}=await import('../js/meshes.js');
const {bridgeDeckHeight}=await import('../js/geo.js');

function reach(channel=true) {
  const w={o:[[-500,0],[500,0],[500,60],[-500,60]],i:[[[220,25],[230,25],[230,35],[220,35]]]};
  const roads=[];
  const city={chunkIndex:new Map(),waterways:channel?[{p:[[-500,30],[500,30]],w:16}]:[]};
  for(let i=-5;i<=5;i++) for(let j=-1;j<=1;j++)
    city.chunkIndex.set(i+','+j,{water:[w],roads,paved:[]});
  const terrain={heightAt:()=>10,ready:()=>true,tile:4800};
  const world={terrain,city,supportY:()=>10,collide:()=>false};
  const s=new Waters(world,null);
  return {s,w,world,roads,bank:s.bank(0,-2)};
}

function game(z) {
  const {world,w}=reach();
  const scene=new T.Scene(), p=new Player(scene,0,z,0,'boats-test');
  world.mats=makeMaterials();
  p.y=10;
  const calls=[];
  const g=new WaterPlay(scene,world,null,p,{changed(){},hint(){},release:c=>calls.push(c),retire:c=>calls.push(c)});
  g.spawnIn=100;
  const input={keys:new Set(),moveX:0,moveZ:0};
  const run=(n,yaw=0)=>{for(let i=0;i<n;i++) g.step(1/60,input,yaw,1,0,false)};
  return {p,g,w,run,input,calls,scene};
}

test('island, bank, unloaded map and underground passage are dry',()=>{
  const {s,w,world}=reach();
  assert.equal(s.at(225,30),null);
  assert.equal(s.at(0,-1),null);
  assert.equal(s.entry(0,20,10),w);
  assert.equal(s.entry(0,20,3),null);
  world.terrain.ready=()=>false;
  assert.equal(s.entry(0,20,10),null);
});

test('a seated driver on the bridge stays dry, open water underneath remains navigable',()=>{
  const {s,w,roads,world}=reach();
  const bridge={p:[[0,-50],[0,110]],w:6,t:'primary',br:1,d:1};
  roads.push(bridge);
  world.terrain.heightAt=(_,z)=>z<0 || z>60 ? 15 : 10;
  const y=bridgeDeckHeight(bridge,80,world.terrain);
  assert.equal(s.entry(0,30,y),null);
  assert.equal(s.entry(0,30,s.level(w,0,30)),w);
  assert.equal(s.entry(6,30,10),w);
});

test('a boat launching beside a steep bank keeps the stern in view and regains its open-water camera',()=>{
  const {s,world}=reach();
  world.terrain.heightAt=(_,z)=>z<0?14:10;
  const eye={x:6,y:14.5,z:-5};
  s.camera(eye,0,11,3,10,true);
  assert.ok(eye.z>0 && eye.z<1 && s.at(eye.x,eye.z));
  assert.ok(eye.y>14.5 && eye.y<18);
  assert.ok(Math.abs(eye.x/(3-eye.z)-6/8)<1e-6);
  const open={x:6,y:14.5,z:5};
  s.camera(open,0,11,13,10,true);
  assert.deepEqual(open,{x:6,y:14.5,z:5});
});

test('each hull has a clear forward departure, turns, coasts and stops before the opposite bank',()=>{
  const {s,bank}=reach();
  for(let i=0;i<3;i++) {
    const fleet=moorings(s,bank,[],types);
    assert.equal(fleet.length,3);
    const b=fleet[i], h=b.heading;
    for(let n=0;n<150;n++) steer(b,1/60,1,0,false,s,fleet);
    assert.ok(b.z>5 && b.speed>3, b.type.id);
    const v=b.speed;
    steer(b,.05,0,1,false,s,fleet);
    assert.ok(b.speed>0 && b.speed<v && b.heading>h);
    for(let n=0;n<900;n++) steer(b,1/60,1,0,false,s,fleet);
    assert.ok(b.z<60 && b.blocked && fits(s,b,b.x,b.z,b.heading,fleet));
    for(let n=0;n<120;n++) steer(b,1/60,-1,0,false,s,fleet);
    assert.ok(b.speed<-.5);
  }
});

test('opposing traffic uses the directed channel and skips still water',()=>{
  const {s,bank}=reach();
  for(const reverse of [true,false]) {
    const b=passingBoat(s,bank,[],types[2],reverse);
    const x=b.x;
    for(let i=0;i<240;i++) pilot(b,1/60,s,[b],null);
    assert.ok((b.x-x)*(reverse?-1:1)>10);
    assert.ok(Math.abs(b.z-30)<1);
  }
  const lake=reach(false);
  assert.equal(passingBoat(lake.s,lake.bank,[],types[1],false),null);
});

test('board each craft, accelerate, refuse unsafe exit, brake and swim next to it',()=>{
  for(const type of types) {
    const {p,g,w,run,input,scene}=game(30);
    const b=craft(type,w,2,30,-Math.PI/2);
    g.add(b);
    assert.ok(g.use());
    run(44);
    assert.equal(p.mesh.parent,b.mesh);
    input.moveZ=-1;
    run(150);
    assert.ok(b.speed>2.3);
    assert.ok(g.world.mats.water.uniforms.uContact.value.w>0);
    g.use();
    assert.equal(g.ride,b);
    input.moveZ=0;input.keys.add('Space');run(95);
    g.use();run(90);
    assert.ok(g.swim);
    assert.equal(p.mesh.parent,scene);
    assert.equal(p.swimming,true);
    assert.ok(g.world.mats.water.uniforms.uContact.value.w<0);
    g.reset();
    assert.equal(p.mesh.rotation.x,0);
    assert.equal(g.active,false);
  }
});

test('swim with current and stamina, stay at the surface and climb back onto dry land',()=>{
  const {p,g,run,input}=game(6);
  assert.ok(g.walkIn());
  run(140);
  assert.ok(p.pos.x>.2);
  assert.ok(Math.abs(p.y+1.29-g.level)<.09);
  input.moveZ=-1;input.keys.add('ShiftLeft');run(100);
  assert.ok(p.pos.z<4 && p.stamina<1);
  assert.ok(p.mesh.rotation.x<-.8);
  run(195);
  assert.ok(p.grounded && p.pos.z<0 && !g.active);
  assert.equal(p.y,10);
});

test('a walkable pond margin delays swimming until the feet reach the water and allows a return up the slope',async()=>{
  const {ShoreProfile}=await import('../js/water/shore-profile.js');
  const {p,g,run,input,w}=game(.1);
  const level=g.waters.level(w,0,.1);
  const bank=new ShoreProfile(false,()=>false);
  const ring=[[-10,0],[10,0],[10,10],[-10,10]];
  const terrain={ready:()=>true,heightAt:()=>level+.39};
  for (const _ of bank.segment(ring,0,1,0,0,terrain,(x,z)=>z>0?level:undefined,()=>false)) {}
  const geometry=bank.geometry();
  g.world.wetlandBank=bank;
  g.world.supportY=(x,z)=>Number.isFinite(bank.heightAt(x,z))?bank.heightAt(x,z):level+.39;
  p.y=g.world.supportY(0,.1);
  assert.ok(p.y>level && g.waters.at(0,.1)===w);
  assert.equal(g.walkIn(),false);
  p.pos.z=3;
  p.y=level;
  assert.equal(g.walkIn(),true);
  input.moveZ=-1;
  run(240);
  assert.ok(!g.active && p.grounded && p.y>level);
  assert.equal(g.walkIn(),false);
  geometry.dispose();
});

test('the car falls, splashes, sinks nose first, releases the driver and retires once',()=>{
  const {p,g,run,calls,scene}=game(24);
  const c={mesh:new T.Group(),x:0,z:24,y:12,speed:9,heading:Math.PI};
  scene.add(c.mesh);p.setInCar(c);
  assert.ok(g.driveIn(c));
  run(44);
  assert.ok(g.escape && c.mesh.rotation.x<0 && c.y<g.level);
  assert.ok(g.world.mats.water.uniforms.uImpact.value.w>0);
  run(40);
  assert.equal(p.inCar,null);
  assert.ok(g.swim && p.y+1.29<g.level);
  run(195);
  assert.equal(g.sinking.length,0);
  assert.deepEqual(calls,[c,c]);
  assert.ok(c.y<g.level-5 && Math.abs(p.y+1.29-g.level)<.08);
});

test('mission return ends a sinking car exactly once before the driver can be carried away',()=>{
  const {p,g,run,calls,scene}=game(24);
  const c={mesh:new T.Group(),x:0,z:24,y:12,speed:9,heading:Math.PI};
  scene.add(c.mesh);p.setInCar(c);
  assert.ok(g.driveIn(c));
  assert.equal(g.finishSinking({}),false);
  assert.equal(g.finishSinking(c),true);
  assert.equal(g.finishSinking(c),false);
  assert.equal(g.sinking.length,0);
  assert.equal(p.inCar,null);
  assert.equal(g.active,false);
  p.pos.z=-12;
  run(300);
  assert.equal(p.pos.z,-12);
  assert.deepEqual(calls,[c,c]);
});

test('ocean heave fades at the shoreline and follows the wind',()=>{
  assert.equal(Math.abs(swell(4,9,10,0,1)),0);
  assert.notEqual(swell(4,9,10,18,1),0);
  assert.equal(swell(4,9,10,18,2),2*swell(4,9,10,18,1));
});

test('the shipped Labe shore and directed waterway support three slips and an occasional passing boat',async()=>{
  const {readFileSync}=await import('node:fs');
  const data=k=>JSON.parse(readFileSync(new URL('../public/data/tiles/'+k+'.json',import.meta.url)));
  const tiles=[data('0_-2'),data('0_-1')];
  const {world}=reach();
  const river=tiles[0].water[0];
  const {city}=world;
  city.waterways=tiles.flatMap(t=>t.waterways);
  for(let i=4;i<=10;i++) for(let j=-12;j<-5;j++)
    city.chunkIndex.set(i+','+j,{water:[river],roads:[],paved:[]});
  const waters=new Waters(world,null), bank=waters.bank(870,-986);
  const local=moorings(waters,bank,[],types);
  assert.equal(local.length,3);
  assert.ok(passingBoat(waters,bank,local,types[2],false));
});

test('remote helmsman and swimmer pose follow the packet, clear on land and prevent wet checkpoints',()=>{
  const {g,w,run}=game(30);
  const {p:peer}=game(0);
  const r={cit:peer._cit,x:1,y:10,z:30,h:.37};
  const b=craft(types[1],w,2,30,-Math.PI/2);
  g.add(b);g.use();run(60);
  r.state=g.packet();
  assert.equal(r.state.noReturn,1);
  assert.ok(g.pose(r,.016));
  const hull=r.waterPose.hull;
  assert.ok(hull.getWorldPosition(new T.Vector3()).distanceTo(new T.Vector3(r.x,r.y,r.z))<1e-6);
  g.use();run(45);
  r.state=g.packet();
  assert.equal(r.state.water.id,'swim');
  assert.ok(g.pose(r,.016));
  assert.equal(hull.parent,null);
  assert.ok(peer.mesh.rotation.x<0);
  g.reset();
  assert.equal(g.packet(),null);
  r.state={water:{id:'unknown'}};
  assert.equal(g.pose(r,.016),false);
  assert.equal(r.waterPose,null);
});

test('a moored helm does not leak into spawn, and another camera can reset a ride safely',()=>{
  const {g,w,scene,p,run}=game(30);
  run(2);
  const u=g.world.mats.water.uniforms;
  for(const name of ['uImpact','uPassing','uContact']) assert.equal(u[name].value.w,0);
  const b=craft(types[0],w,2,30,-Math.PI/2);
  g.add(b);g.use();run(60);
  p.pos.z=100;run(1);
  assert.equal(g.active,false);
  assert.equal(p.mesh.parent,scene);
  assert.ok(b.moored);
});

test('Mahé uses its coast mask and terrain, keeps the low preset flat and never gets river traffic',()=>{
  const sea={uniforms:{
    uBox:{value:new T.Vector4(-200,-200,400,400)},uHas:{value:1},uQuality:{value:1},uWind:{value:1},
    uMap:{value:{image:{width:2,height:2,data:new Uint8Array([0,0,180,4,0,0,180,4])}}},
  }};
  const world={terrain:{ready:()=>true,heightAt:x=>x>0?-.3:1},city:{chunkIndex:new Map()}};
  const s=new Waters(world,sea), bank=s.bank(-3,0);
  assert.equal(s.at(-1,0),null);
  assert.ok(bank && Math.abs(bank.x)<.1);
  assert.equal(s.entry(1,0,0),bank.w);
  assert.equal(moorings(s,bank,[],types).length,3);
  assert.equal(passingBoat(s,bank,[],types[1],0),null);
  assert.notEqual(s.wave(bank.w,44,0,1.3),0);
  sea.uniforms.uQuality.value=0;
  assert.equal(s.wave(bank.w,44,0,1.3),0);
});

test('one passing boat at a time, with a cooldown, and a pilot who brakes for a swimmer',()=>{
  const {g,run}=game(-2);
  g.spawnIn=0;
  run(480);
  assert.equal(g.boats.filter(b=>b.ai).length,1);
  assert.ok(g.trafficIn>45);
  const b=g.boats.find(o=>o.ai);
  const swimmer={x:b.x+4,z:b.z};
  b.think=0;
  for(let i=0;i<60;i++)pilot(b,1/60,g.waters,g.boats,swimmer);
  assert.ok(b.x<swimmer.x-2 && b.speed<1);
  g.drop(b);run(140);
  assert.ok(!g.boats.some(o=>o.ai));
});

test('Anse Royale uses the actual Mahé coast, with all sterns afloat and rocks blocking navigation',async()=>{
  const {readFileSync}=await import('node:fs');
  const {Terrain}=await import('../js/terrain.js');
  const load=name=>readFileSync(new URL('../public/data/regions/mahe/'+name,import.meta.url));
  const terrain=new Terrain(), raw=load('terrain/1_-19.bin');
  terrain.grids.set('1,-19',new Int16Array(raw.buffer,raw.byteOffset,raw.length/2));
  const {x0,z0,res,w,h}=JSON.parse(load('sea.json'));
  const sea={uniforms:{
    uBox:{value:new T.Vector4(x0-res/2,z0-res/2,w*res,h*res)},uHas:{value:1},
    uMap:{value:{image:{width:w,height:h,data:load('sea.bin')}}},
  }};
  const water=new Waters({terrain,city:{chunkIndex:new Map()}},sea);
  const items=JSON.parse(load('boulders.json')).b;
  water.indexRocks({children:[{userData:{items}}]});
  const bank=water.bank(7640,-86730);
  const boats=moorings(water,bank,[],types);
  assert.equal(boats.length,3);
  for(const b of boats) {
    const x=b.x+Math.sin(b.heading)*(b.type.len*.5+.5);
    const z=b.z+Math.cos(b.heading)*(b.type.len*.5+.5);
    assert.ok(terrain.heightAt(x,z)<0 && water.clear(x,z,b.w),b.type.id);
  }
  const rock=items.find(([x,z])=>terrain.ready(x,z)&&water.at(x,z));
  assert.ok(rock);
  assert.equal(water.clear(rock[0],rock[1],bank.w),false);
});

test('Matka stays empty and boats on the larger Bohdaneč pond can clear the shore',async()=>{
  const {readFileSync}=await import('node:fs');
  const tile=JSON.parse(readFileSync(new URL('../public/data/tiles/-2_-2.json',import.meta.url)));
  const {world}=reach(false);
  for(let i=-55;i<=-47;i++) for(let j=-64;j<=-55;j++)
    world.city.chunkIndex.set(i+','+j,{water:tile.water,roads:tile.roads,paved:tile.paved});
  const waters=new Waters(world,null), small=waters.bank(-5913,-7303);
  assert.equal(small.w,tile.water[28]);
  assert.deepEqual(moorings(waters,small,[],types),[]);
  const bank=waters.bank(-6169.7,-7005.1,85,true);
  assert.equal(bank.w,tile.water[54]);
  const local=moorings(waters,bank,[],types);
  assert.ok(local.length>0);
  for(const b of local) {
    const {x,z}=b;
    for(let i=0;i<420 && Math.hypot(x-b.x,z-b.z)<12;i++) steer(b,1/60,1,0,false,waters,local);
    assert.ok(Math.hypot(x-b.x,z-b.z)>=12,b.type.id);
    Object.assign(b,{x,z,speed:0});
  }
});

test('Liège traffic navigates along the actual Meuse at Fragnée',async()=>{
  const {readFileSync}=await import('node:fs');
  const {gunzipSync}=await import('node:zlib');
  const {decodeMap}=await import('../js/mapcodec.js');
  const tiles=['1_-32','-1_-30','0_-30'].map(k=>decodeMap(gunzipSync(readFileSync(
    new URL('../public/data/regions/be-liege/tiles/'+k+'.atc',import.meta.url)))));
  const {world}=reach();
  const water=tiles.flatMap(t=>t.water);
  world.city.waterways=tiles.flatMap(t=>t.waterways);
  const x=3142,z=-143433;
  for(let i=23;i<=29;i++) for(let j=-1199;j<=-1192;j++)
    world.city.chunkIndex.set(i+','+j,{water,roads:[],paved:[]});
  const waters=new Waters(world,null), bank=waters.bank(x,z,160);
  assert.ok(waters.flow(waters.at(x,z),x,z).fz<-.5);
  const b=passingBoat(waters,bank,[],types[1],false);
  assert.ok(b);
  const start=b.z;
  for(let i=0;i<180;i++) pilot(b,1/60,waters,[b],null);
  assert.ok(b.z<start-4);
});

test('Labe bridge cycle railings are not duplicated as floating walls in the boating lane',async()=>{
  const {readFileSync}=await import('node:fs');
  const {bridgeFenceSpans,bridgeParapet}=await import('../js/mwroadside.js');
  const {chunkKey}=await import('../js/geo.js');
  const tile=JSON.parse(readFileSync(new URL('../public/data/tiles/0_-1.json',import.meta.url)));
  const paths=tile.roads.filter(r=>r.br && r.t==='cycleway');
  const rails=tile.barriers.filter(f=>f.se && [828.7,913.3].includes(f.p[0][0]));
  assert.equal(rails.length,2);
  for(const f of rails) {
    f._home=chunkKey(...f.p[0]);
    const city={chunkIndex:new Map([[f._home,{roads:paths}]])};
    const spans=bridgeFenceSpans(city,f);
    assert.equal(bridgeFenceSpans(city,{...f,se:0}),null);
    assert.equal(bridgeFenceSpans(city,{...f,h:2.5}),null);
    const i=f.p.findIndex(([x,z],k)=>k && Math.hypot(x-f.p[k-1][0],z-f.p[k-1][1])>160);
    const [x,z]=f.p[i-1],[u,v]=f.p[i],len=Math.hypot(u-x,v-z);
    const dx=(u-x)/len,dz=(v-z)/len;
    assert.ok(bridgeParapet(spans,(x+u)/2,(z+v)/2,dx,dz));
    assert.ok(!bridgeParapet(spans,(x+u)/2,(z+v)/2,-dz,dx));
    assert.ok(!bridgeParapet(spans,x-12*dx,z-12*dz,dx,dz));
  }
});
