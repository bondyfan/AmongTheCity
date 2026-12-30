import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { decodeMap } from '../js/mapcodec.js';
register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {SmallWildlife}=await import('../js/wildlife/small/index.js');
const {active,candidates,territory}=await import('../js/wildlife/small/habitat.js');
const {refuge}=await import('../js/wildlife/small/refuges.js');
const {carThreat,move,scare,traits}=await import('../js/wildlife/small/motion.js');
const {model}=await import('../js/wildlife/small/models.js');
const {packVertices}=await import('../js/webgpu/geometry.js');
const {MarshAnimals}=await import('../js/water/marsh-animals/index.js');
const {ANIMALS}=await import('../js/wildlife/species.js');
const {Wildlife}=await import('../js/wildlife/herd.js');
const {preparePlaces}=await import('../js/place.js');
const {SUBURB,VILLAGE,CITY,OLD,ESTATE,WORKS}=await import('../js/czech-districts.js');

const climate={snow:0,rain:0,autumn:0,flakes:0},pos={x:0,y:20,z:0};
const grass={enabled:true,mask:{masks:{has:()=>true},heightAt:()=>23}};
const home={...pos,seed:.25,angle:0};
const rect=(x,z,r)=>[[x-r,z-r],[x+r,z-r],[x+r,z+r],[x-r,z+r]];
function land(t='wood') {
  const cell={green:[{o:rect(0,0,500),t}],buildings:[],furniture:[],barriers:[],roads:[]};
  const group={userData:{}};
  const world={terrain:{ready:()=>true,heightAt:()=>20},surfaceY:()=>({y:20,road:false}),walkY:()=>20,
    built:{get:()=>group,has:()=>true},city:{chunkIndex:{get:()=>cell}},wildlife:{live:new Map()}};
  return {world,cell,group};
}
function finish(job) {
  let r;
  do r=job.next();while(!r.done);
  return r.value;
}
function animal(world,kind) {
  const a={...home,kind,homeX:0,homeZ:0,state:'forage',dir:1,height:0,at:0,phase:0,alarm:0,target:0,wait:2};
  a.path=finish(refuge(world,a,grass,true));
  a.rig=model(kind);
  return a;
}
function run(a,n,visit) {
  for(let i=0;i<n;i++) {
    move(a,1/60,i/60);
    assert.ok([a.x,a.y,a.z,a.at,a.height].every(Number.isFinite));
    visit?.(a);
  }
}

test('territories follow woods, verges outside asphalt, villages, grass and dry mud',()=>{
  const {world,cell}=land();
  const pick=choice=>territory(world,0,0,choice);
  assert.deepEqual([.2,.7,.9].map(pick),['squirrel','hedgehog','mouse']);
  cell.green[0].t='meadow';
  assert.deepEqual([.2,.6,.77].map(pick),['butterfly','grasshopper','lizard']);
  cell.roads=[{p:[[-15,5],[15,5]],d:1,w:6}];
  assert.deepEqual([.1,.48,.9].map(pick),['hedgehog','lizard',undefined]);
  assert.equal(territory(world,0,5,.05),undefined);
  cell.buildings.push({o:rect(8,0,2)});
  assert.deepEqual([.4,.59,.65].map(pick),[undefined,'rat','mouse']);
  world.mappedWetlands={at:()=>({depth:0,mud:true})};
  assert.deepEqual([.4,.8].map(pick),['newt','snake']);
  world.mappedWetlands.at=()=>({depth:.03,mud:true});
  assert.equal(pick(.3),undefined);
  assert.deepEqual(candidates(pos,20),candidates(pos,20));
  assert.equal(Object.keys(traits).some(k=>k in ANIMALS),false);
  assert.ok(ANIMALS.rabbit && ANIMALS.hare);
});

test('cats require a village or the outer residential ring, never a central house or a lone farm',()=>{
  const {world,cell}=land('park');
  const file=new URL('../public/data/regions/cz/places.atc',import.meta.url);
  const places=preparePlaces(decodeMap(gunzipSync(readFileSync(file))).places);
  const site=(x,z,zone,choice=.04,where=places)=>{
    cell.buildings=[{o:rect(x+7,z,3),_cz:zone}];
    return territory(world,x,z,choice,where);
  };
  for(const zone of [VILLAGE,SUBURB]) {
    assert.equal(site(1129,3363,zone),'cat'); // Dražkovice
    assert.equal(site(1651+3020,-764,zone),'cat');
    assert.notEqual(site(1651,-764,zone),'cat');
    assert.notEqual(site(2470.66,310.86,zone),'cat'); // former fence in Pardubice
    assert.notEqual(site(1129,3363,zone,.04,[]),'cat');
    assert.notEqual(site(1129,3363,zone,.04,[{x:0,z:0,r:2,R:420}]),'cat');
  }
  for(const zone of [CITY,OLD,ESTATE,WORKS,0]) assert.notEqual(site(1129,3363,zone),'cat');
  let count=0;
  for(let i=0;i<100;i++) if(site(1129,3363,VILLAGE,(i+.5)/100)==='cat') count++;
  assert.equal(count,9);
});

test('even on ultra two nearby eligible houses never produce two cats',()=>{
  const {world,cell}=land('residential');
  const places=[{...pos,r:2,R:420}];
  const observer={...pos};
  let sites=[];
  for(let i=0;i<30 && sites.length<2;i++) {
    observer.x=i*11;
    sites=candidates(observer,24).filter(p=>p.choice<.09 && p.seed<.71);
  }
  assert.ok(sites.length>=2);
  cell.buildings=sites.map(p=>({o:rect(p.x+6,p.z,2),_cz:VILLAGE}));
  assert.ok(sites.every(p=>territory(world,p.x,p.z,p.choice,places)==='cat'));
  const fauna=new SmallWildlife(new T.Scene(),world,grass,false,()=>places);
  for(let i=0;i<150;i++) fauna.update(.04,observer,null,[],{preset:'ultra'},climate,0);
  assert.equal([...fauna.live.values()].filter(a=>a.kind==='cat').length,1);
  fauna.dispose();
});

test('same territory thins at night, in rain and in winter without changing species',()=>{
  const at=(k,night,c=climate)=>active(k,.55,night,c);
  for(const k of ['lizard','squirrel','snake','butterfly','grasshopper']) {
    assert.ok(at(k,0)); assert.ok(!at(k,1));
  }
  for(const k of ['rat','mouse','hedgehog','newt']) {
    assert.ok(!at(k,0));assert.ok(at(k,1));
  }
  assert.ok(!at('butterfly',0,{...climate,rain:.45}));
  for(const k of ['hedgehog','newt','snake','lizard']) assert.ok(!at(k,1,{...climate,bare:true}));
  assert.ok(at('cat',1,{...climate,bare:true}));
});

test('all ten skins fit one lit WebGPU draw, animated poses have finite bone matrices',()=>{
  for(const kind of Object.keys(traits)) {
    const {mesh,pose}=model(kind);
    const attr=mesh.geometry.attributes;
    assert.ok(mesh.isSkinnedMesh && mesh.material.vertexColors && mesh.receiveShadow && !mesh.castShadow);
    assert.ok(attr.position.count<4200,kind);
    assert.equal(packVertices(attr).byteLength,48*attr.position.count);
    pose(1,2,.75,1);mesh.updateMatrixWorld(true);mesh.skeleton.update();
    assert.ok(mesh.skeleton.boneMatrices.every(Number.isFinite));
    for(let i=0;i<attr.position.count;i++) {
      assert.ok(attr.skinIndex.getX(i)<mesh.skeleton.bones.length && attr.skinIndex.getY(i)<mesh.skeleton.bones.length);
      assert.ok(Math.abs(attr.skinWeight.getX(i)+attr.skinWeight.getY(i)-1)<1e-6);
    }
  }
});

test('an alarm sends a squirrel up the real leaning trunk and it climbs back after quiet',()=>{
  const {world}=land();
  world.trunks={visitTrees:(x,z,r,visit)=>visit(3,0,.2,20,5,3.5,0)};
  const a=animal(world,'squirrel');
  assert.equal(a.path.end.type,'tree');
  scare(a,-120,0,6);assert.equal(a.alarm,0);
  scare(a,-2,0,10);
  run(a,120);
  assert.equal(a.state,'hide');assert.ok(a.height>1.8);
  assert.ok(Math.abs(a.x-(3-.2/1.15+.1*a.height))<1e-6);
  assert.ok(a.rig.mesh.rotation.z>1.4);
  const seen=new Set();
  run(a,360,p=>seen.add(p.state));
  assert.ok(seen.has('down') && seen.has('return') && seen.has('forage'));
  assert.equal(a.height,0);
});

test('a walker between the animal and its refuge sends it the other way until the route is safe',()=>{
  const {world}=land();
  const a=animal(world,'mouse'),usual=a.path;
  assert.ok(usual.back);
  scare(a,1.5,0,4);
  run(a,80,p=>assert.ok(p.x<=0));
  assert.equal(a.state,'hide');
  assert.ok(a.x<-2);
  run(a,350);
  assert.equal(a.path,usual);
  assert.equal(a.state,'forage');
});

test('four independent cat footfalls, level planted pads and no skating on a slope at 24 and 60 Hz',()=>{
  for(const hz of [24,60]) {
    const {world}=land('park');
    world.surfaceY=x=>({y:20+.06*x,road:false});
    world.walkY=x=>20+.06*x;
    const a=animal(world,'cat'),mesh=a.rig.mesh;
    a.target=3;
    const plants=[],last=new Map();
    for(let i=0;i<3*hz;i++) {
      move(a,1/hz,i/hz);
      if(i<hz*.6) continue;
      mesh.updateMatrixWorld(true);
      const paws=mesh.skeleton.bones.filter(b=>b.name);
      assert.equal(paws.length,4);
      let support=0;
      for(const b of paws) {
        const pad=b.localToWorld(new T.Vector3(0,-.013,0));
        const lift=pad.y-world.walkY(pad.x);
        assert.ok(lift>-.0002);
        const prev=last.get(b.name);
        if(lift<.00001) {
          support++;
          if(prev===null) plants.push(b.name);
          if(prev) assert.ok(Math.abs(pad.x-prev.x)<.00025,'planted paw slid');
          last.set(b.name,pad);
        } else last.set(b.name,null);
      }
      assert.ok(support>=2 && support<=3);
    }
    assert.ok(plants.length>=12);
    const order=['hindLeft','foreLeft','hindRight','foreRight'];
    const start=order.indexOf(plants[0]);
    plants.forEach((name,i)=>assert.equal(name,order[(start+i)%4]));
    a.target=0;
    const before=a.x;
    move(a,1/hz,4);
    assert.ok(a.turning && a.x===before);
  }
});

test('a cat clears a mapped fence, crosses back, and refuses a wet landing, a wall and high panels',()=>{
  const {world,cell}=land('park');
  const f={k:'fence',h:1.75,p:[[3,-4],[3,4]]};
  cell.barriers=[f];
  const a=animal(world,'cat');
  assert.equal(a.path.end.type,'fence');
  scare(a,-2,0,10);
  let crossed=0;
  run(a,500,p=>{
    if(Math.abs(p.x-3)<.055) {assert.ok(p.y>21.85);crossed++;}
  });
  assert.ok(crossed>=2);
  cell.water=[{o:rect(4.1,0,.55)}];
  assert.notEqual(animal(world,'cat').path.end.type,'fence');
  cell.water=[];f.h=2.8;
  assert.notEqual(animal(world,'cat').path.end.type,'fence');
  f.h=1.6;cell.barriers.push({k:'wall',p:[[1,-4],[1,4]]});
  assert.notEqual(animal(world,'cat').path.end.type,'fence');
});

test('a raised pavement supports the entire cat, overhead decks reject the route',()=>{
  const {world}=land('park');
  world.surfaceY=()=>({y:20.05,road:false});
  const lawn=animal(world,'cat');
  run(lawn,15);
  assert.equal(lawn.floor,20);
  world.walkY=()=>20.26;
  const a=animal(world,'cat');
  run(a,30);
  assert.equal(a.y,20.26);
  world.walkY=()=>26;
  assert.equal(animal(world,'cat').path,undefined);
});

test('bench height comes from the streamed seat, mice take cover below and low brush shelters hedgehogs',()=>{
  const {world,cell,group}=land('park');
  cell.furniture=[{k:'bench',_id:3,p:[[0,-3]]}];
  group.userData.benches={3:[20.03,0]};
  for(const [kind,h] of [['cat',20.48],['mouse',20]]) {
    const a=animal(world,kind);
    scare(a,0,2,12);run(a,112);
    assert.equal(a.state,'hide');assert.ok(Math.abs(a.y-h)<1e-5 && a.z===-3);
  }
  world.forest={solid:()=>false,growth:true,underwood:{patches:new Map([['0,0',{sites:[{x:2,z:2,kind:'fern'}]}]])}};
  const a=animal(world,'hedgehog');
  assert.equal(a.path.end.type,'bush');
  scare(a,-1,0,4);run(a,145);
  assert.equal(a.state,'hide');
  assert.ok(a.rig.mesh.scale.y<a.rig.mesh.scale.x);
  delete world.forest;
  assert.equal(animal(world,'mouse').path.end.type,'under');
  delete group.userData.benches;
  assert.equal(animal(world,'mouse').path.end.type,'grass');
});

test('streamed fence panels lose their jump route when broken or removed',()=>{
  const {world,cell}=land('park');
  cell.barriers=[{k:'fence',panel:'bars',p:[[3,-1],[3,2]]}];
  const piece={kind:'iron',metalHeight:1.55,a:{x:3,z:-1,y:20},b:{x:3,z:2,y:20}};
  const lot={x0:3,x1:3,z0:-1,z1:2,item:{high:1.55},parts:[piece]};
  world.gardens={contacts:{collide:()=>false},fences:{metal:{},active:new Map([[7,lot]])}};
  const a=animal(world,'cat'),fauna=new SmallWildlife(new T.Scene(),world,grass);
  assert.equal(a.path.end.type,'fence');
  piece.broken=true;
  assert.equal(fauna.valid(a.path),false);
  assert.equal(animal(world,'cat').path.end.type,'grass');
  piece.broken=false;
  world.gardens.fences.active.clear();
  assert.equal(fauna.valid(a.path),false);
  assert.equal(animal(world,'cat').path.end.type,'grass');
});

test('one skin at most per frame, mobile cap, approaching player, traffic, chunk eviction and clean teardown',()=>{
  const {world}=land(),scene=new T.Scene(),fauna=new SmallWildlife(scene,world,grass,true);
  const step=(p=pos,driver=null,cars=[])=>fauna.update(.05,p,driver,cars,{preset:'ultra'},climate,0);
  for(let i=0;i<60;i++) step(pos,{...pos,speed:30});
  assert.equal(fauna.live.size,0);
  for(let i=0;i<140;i++) {
    const n=fauna.live.size;
    step();
    assert.ok(fauna.live.size-n<=1);
  }
  assert.equal(fauna.live.size,2);
  assert.equal(scene.children.length,2);
  const [a,b]=fauna.live.values();
  assert.equal(a.alarm,0);
  const car={x:b.x-.5,y:b.y,z:b.z,speed:6};
  assert.ok(carThreat(b,car) && !carThreat(b,{...car,ghost:true}) && !carThreat(b,{...car,y:b.y+5}));
  for(let i=0;i<4;i++) step(pos,null,[car]);
  assert.ok(b.alarm>0);
  step({x:a.x,y:a.y,z:a.z});
  assert.ok(a.alarm>0);
  assert.equal(world.wildlife.live.size,0);
  world.built.get=()=>null;
  step();
  assert.equal(fauna.live.size,0);assert.equal(scene.children.length,0);
  assert.ok(fauna.spare.size<=1);
  fauna.dispose();
  assert.equal(fauna.spare.size,0);
});

test('slow driving follows the car instead of a parked avatar and limits groups of squirrels',()=>{
  const {world}=land(),fauna=new SmallWildlife(new T.Scene(),world,grass);
  const car={...pos,speed:2},avatar={...pos,x:100};
  for(let i=0;i<200;i++) fauna.update(.04,avatar,car,[],{preset:'ultra'},climate,0);
  const live=[...fauna.live.values()];
  assert.ok(live.length>0 && live.filter(a=>a.kind==='squirrel').length<=2);
  assert.ok(live.every(a=>Math.abs(a.x)<30));
  car.x=160;
  car.speed=26;
  fauna.update(.04,avatar,car,[],{preset:'ultra'},climate,0);
  assert.equal(fauna.live.size,0);
  fauna.dispose();
});

test('ambient contacts share the hunting batch without replacing a hunting shadow',()=>{
  const {world}=land(),scene=new T.Scene(),fauna=new SmallWildlife(scene,world,grass);
  const herd=world.wildlife=new Wildlife(scene,world);
  const batch=herd.shadows;
  batch.count=herd.herdShadows=24;
  const prior=new T.Matrix4().makeTranslation(3,4,5);
  batch.setMatrixAt(23,prior);
  for(let i=0;i<180;i++) fauna.update(.04,pos,null,[],{preset:'ultra'},climate,0);
  assert.ok(fauna.live.size>0 && batch.count>24 && batch.count<=batch.instanceMatrix.count);
  assert.equal(herd.live.size,0);
  fauna.dispose();
  assert.equal(batch.count,24);
  const after=new T.Matrix4();
  batch.getMatrixAt(23,after);
  assert.ok(prior.equals(after));
});

function frogLayer() {
  const {world}=land();
  world.wetlandBank={heightAt:(x,z)=>20.143-.17*z};
  const w={},play={world,boats:[],waters:{
    level:()=>20,at:(x,z)=>z>=0?w:null,flow:()=>({fx:0,fz:0}),deck:()=>false,clear:()=>true,
  },pond:{sites:{w,edge:[{x:0,z:.35}],nx:0,nz:1}}};
  const layer={world,scene:new T.Scene(),preset:'high',pools:new Map()};
  const a=new MarshAnimals(layer),step=(cars=[])=>a.update({...pos,y:21.7},climate,0,.03,null,null,cars,play);
  return {a,step,play};
}

test('existing frogs reach a natural pond bank without a marsh, dive on gunfire and stay under near moving cars',()=>{
  const {a,step,play}=frogLayer();
  do step();while(a.job);
  assert.equal(a.sites.frogs.length,1);
  assert.equal(a.sites.pond,null);
  const frog=a.actors[2];
  assert.ok(frog.site.pool);
  const [home,edge,water]=frog.site.path;
  assert.ok(home.y>edge.y && edge.y>20 && water.y<20);
  a.scare(5,2,12);
  for(let i=0;i<58;i++) step();
  assert.equal(frog.step,2);
  assert.equal(frog.mesh.visible,false);
  for(let i=0;i<150;i++) step([{x:1,y:20,z:0,speed:-4}]);
  assert.equal(frog.step,2);assert.equal(frog.mesh.visible,false);
  for(let i=0;i<95;i++) step();
  assert.ok(frog.mesh.visible);
  play.pond.sites=null;step();
  assert.equal(a.layer.scene.children.length,0);
});

test('a late bank mesh can populate on the next pond survey without moving the observer',()=>{
  const {a,step,play}=frogLayer();
  const shore=play.world.wetlandBank;
  play.world.wetlandBank=null;
  do step();while(a.job);
  assert.equal(a.sites.frogs.length,0);
  play.world.wetlandBank=shore;
  play.pond.sites={...play.pond.sites};
  do step();while(a.job);
  assert.equal(a.sites.frogs.length,1);
});

test('a frog follows the contour of a sloping shore before diving, but avoids a cliff',()=>{
  for(const grade of [.41,.82]) {
    const {a,step,play}=frogLayer();
    play.world.wetlandBank.heightAt=(x,z)=>20.61-grade*z;
    do step();while(a.job);
    if(grade>.5) assert.equal(a.sites.frogs.length,0);
    else {
      const [home,edge]=a.sites.frogs[0].path;
      assert.ok(Math.abs(home.x-edge.x)>.3 && home.y-edge.y<.1);
    }
  }
});

test('no dry foothold, traffic deck or moored boat rules out a pond frog',()=>{
  for(const block of [p=>p.world.wetlandBank.heightAt=()=>19.8,p=>p.waters.deck=()=>true,p=>p.boats.push(pos)]) {
    const {a,step,play}=frogLayer();
    block(play);
    do step();while(a.job);
    assert.equal(a.sites.frogs.length,0);
  }
});
