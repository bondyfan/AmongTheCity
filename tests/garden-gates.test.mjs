import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
register(new URL('./three-alias.mjs',import.meta.url));
const {Scene}=await import('three');
const {GardenStream}=await import('../js/garden-stream.js');
const {gardenPlan}=await import('../js/garden-plan.js');
const {distance,mix}=await import('../js/garden-parcel.js');
const {yardClear}=await import('../js/dog-yard-path.js');
const {yardDog}=await import('../js/dog-behavior.js');
const {loanSpot}=await import('../js/freecar.js');

function yard(t) {
  const f={_id:141563914,t:'house',o:[[52,49],[64,49],[64,59],[52,59]],h:6,_home:'0,0',_cz:3};
  const roads=[{p:[[0,38],[120,38]],t:'residential',w:6,d:1,_vg:null}];
  const city={chunkIndex:new Map([['0,0',{buildings:[f],roads}]])};
  const world={scene:new Scene(),city,terrain:{heightAt:(x,z)=>200+x*.014+z*.035,ready:()=>true},
    interiors:{occupants:[]}};
  const stream=world.gardens=new GardenStream(world,'cz');
  t.after(()=>stream.dispose());
  const plan=gardenPlan(world,f,'cz');
  const focus={x:58,z:38};
  const step=(n=1)=>{for(let i=0;i<n;i++) stream.step(focus,1/60)};
  const scan=(detail=true)=>{
    stream.scan([[5,f]],{focus,models:new Map(),drawR:220,prefetch:detail});
    step(5);
    return stream.live.get(f._id);
  };
  return {stream,world,plan,focus,step,scan};
}

test('closed dog yard, downhill hinges, parallel walkers, approach, LOD, occupied threshold and return',t=>{
  const {stream,world,focus,step,scan}=yard(t);
  // Gardens step before walkingFrame is set for the dog's behaviour.
  focus.gone=true;
  const visitors=stream.access={player:focus,peds:{peds:[]}};
  let {plan,gates}=scan();
  const dog=yardDog(plan.yard);
  assert.equal(gates.length,2);
  for (const g of gates) {
    for(let i=0;i<=100;i++) assert.ok(stream.contacts.collide(mix(g.a,g.b,i/100),.07));
    assert.ok(!yardClear(dog,g.x,g.z));
    assert.ok(!yardClear(dog,g.x,g.z+.68));
  }
  let g=gates.find(g=>g.kind==='wicket');
  const p={x:g.x-4,z:g.z-1,y:g.y,speed:1.5,heading:-Math.PI/2};
  visitors.peds.peds.push(p);
  for(let i=0;i<320;i++) {p.x+=.025; step(); assert.equal(g.travel,0)}
  visitors.peds.peds.length=0;
  Object.assign(focus,{x:g.x,z:g.z-3});
  step();
  for(let i=0;i<30;i++) {focus.z+=.05;step()}
  assert.ok(g.travel>0 && g.travel<1);
  const old=g.travel;
  g=scan(false).gates.find(g=>g.kind==='wicket');
  assert.ok(g.travel>=old);
  for(let i=0;i<30;i++) {focus.z+=.05;step()}
  assert.equal(g.travel,1);
  assert.ok(!stream.contacts.collide({...focus},.42));
  assert.ok(!yardClear(dog,g.x,g.z));
  const attr=g.leaves[0].spans[0].mesh.geometry.attributes.position;
  const version=attr.version;
  step(190);
  assert.equal(attr.version,version);
  for (const part of g.leaves) for (const panel of part.panels) {
    assert.ok(Math.abs(distance(panel.a,panel.b)-g.length)<1e-6);
    assert.ok(stream.contacts.collide(mix(panel.a,panel.b,.5),.05));
  }
  world.interiors.occupants.push({...focus,y:g.y});
  focus.z-=4;
  step(160);
  assert.equal(g.travel,1);
  world.interiors.occupants.length=0;
  step(160);
  assert.equal(g.travel,0);
  assert.ok(stream.contacts.collide({x:g.x,z:g.z},.3));
  stream.scan([],{focus,models:new Map()});
  assert.equal(stream.gated.size+stream.contacts.walls.size+stream.contacts.posts.size,0);
});

test('vehicle approach from either side, tail clearance, no contact with folded leaves',t=>{
  const {stream,scan,step,focus}=yard(t);
  let car;
  stream.access={player:focus,driving:()=>car};
  const g=scan().gates.find(g=>g.kind==='drive');
  for(const sign of [1,-1]) {
    car={x:g.x,y:g.y,z:g.z-sign*10,heading:Math.PI,speed:sign*6,len:4.69,wid:1.83};
    for(let i=0;i<95;i++) {
      step();
      car.z+=sign*.1;
      if (Math.abs(car.z-g.z)<2.9) {
        assert.ok(!stream.contacts.collide({x:g.x,z:g.z},1.36));
        assert.equal(stream.fences.strike(car,1.4,1.9),undefined);
      }
    }
    car.speed=0;
    car.z=g.z+sign*2.15;
    step(170);
    assert.equal(g.travel,1);
    car.z=g.z+sign*8;
    step(160);
    assert.equal(g.travel,0);
  }
  assert.equal(stream.fences.damaged.size,0);
});

test('loan placement checks fence, driveway and driver before a garden streams',t=>{
  const {world,plan,stream,scan}=yard(t);
  const gate=plan.openings[0],mid=mix(gate.a,gate.b,.5);
  assert.ok(!stream.parkingTest()(mid.x,mid.z,Math.PI/2));
  assert.ok(!stream.parkingTest()(58,46,0));
  const at={x:mid.x,z:mid.z-5,heading:Math.PI};
  const spot=loanSpot(world,at,[]);
  assert.ok(spot);
  scan();
  assert.ok(stream.parkingTest()(spot.x,spot.z,spot.h));
  assert.deepEqual(loanSpot(world,at,[]),spot);
});

test('residents can leave and a parked bumper holds the opening after the driver walks away',t=>{
  const {world,stream,scan,step,focus}=yard(t);
  const visitors=stream.access={player:focus};
  const {gates}=scan(),w=gates.find(g=>g.kind==='wicket');
  const resident={x:w.x,z:w.z+2.4,y:w.y,speed:1.55,heading:0};
  world.interiors.occupants.push(resident);
  for(let i=0;i<140;i++) {
    resident.z-=resident.speed/60;
    step();
    assert.ok(!stream.contacts.collide({...resident},.31));
  }
  assert.ok(resident.z<w.z-.9);
  assert.equal(w.travel,1);
  world.interiors.occupants.length=0;
  step(145);
  assert.equal(w.travel,0);
  const g=gates.find(g=>g.kind==='drive');
  const parked={x:g.x,z:g.z+2.3,y:g.y,heading:0,wid:1.9,len:4.7,speed:0};
  world.carHulls=q=>Math.hypot(q.x-parked.x,q.z-parked.z)<30 ? [parked] : [];
  step(90);
  assert.equal(g.travel,1);
  visitors.player={x:focus.x+42,z:focus.z};
  step(180);
  assert.equal(g.travel,1);
  parked.z+=10;
  step(180);
  assert.equal(g.travel,0);
});

test('breakage and repair use the current leaf positions and contacts after remeshing',t=>{
  const {stream,scan,step,focus}=yard(t);
  const {gates,plan}=scan(),g=gates.find(g=>g.kind==='drive');
  const impact=stream.fences.strike({x:g.x,z:g.z-2.1,y:g.y,heading:Math.PI,speed:17,len:4.5,wid:1.78},1.6,2);
  assert.ok(impact?.cost>0 && g.leaves.every(p=>p.broken));
  assert.ok(!stream.contacts.collide({x:g.x,z:g.z},.35));
  assert.ok(!yardClear(yardDog(plan.yard),g.x,g.z-.2));
  stream.access={player:focus};
  const item=scan(false),rebuilt=item.gates.find(g=>g.kind==='drive');
  assert.ok(rebuilt.leaves.every(p=>p.broken));
  Object.assign(focus,{x:g.x,z:g.z});
  step(90);
  stream.fences.sync(item.parts,item,[],true);
  assert.ok(rebuilt.leaves.every(p=>!p.broken && p.clear));
  assert.ok(!stream.contacts.collide({...focus},.35));
  focus.z-=6;
  step(150);
  assert.ok(stream.contacts.collide({x:g.x,z:g.z},.35));
});
