import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {WorldRepairs,EMPTY_MS,UNUSED_MS} from '../js/world-repairs.js';
import {RoomChanges} from '../js/room-changes.js';
import {installInteriorRepairs} from '../js/interior-repairs.js';

register(new URL('./three-alias.mjs',import.meta.url));
const T=await import('three');
const {CityWorld}=await import('../js/city.js');
const {Interiors}=await import('../js/interiorsim.js');
const {BuildingModel}=await import('../js/destructible.js');
const {Poles}=await import('../js/poles.js');
const {GardenStream}=await import('../js/garden-stream.js');
const {WindowDamage,nearOpening}=await import('../js/window-damage.js');
const {shareInteriors}=await import('../js/room-interiors.js');
const {PublicCarRepairs}=await import('../js/public-car-repairs.js');
const {rememberParts,recallParts}=await import('../js/shot-car.js');
const pos={x:4,z:6},far={x:1004,z:6};

function setup(uid='a',clock={now:1000}) {
  const events=[];
  const room=new RoomChanges({uid,remotes:new Map(),net:{sendEvent:e=>events.push(structuredClone(e))}});
  const repairs=new WorldRepairs(()=>clock.now);
  repairs.connect(room);
  const world={repairs}, sim=world.interiors={world,models:new Map(),windows:new WindowDamage(),visit:{ledger:new Map()}};
  installInteriorRepairs(sim);
  shareInteriors(room,world,()=>clock.now);
  return {clock,events,room,repairs,world,sim};
}

test('every nearby peer interrupts the five minutes and a late observer inherits elapsed absence',()=>{
  const {clock,repairs,room}=setup();
  const id='bulb:-3:5:4',changes=[];
  assert.ok(repairs.set('palac-light',id,pos,{off:true}));
  const stop=repairs.watch('palac-light',(k,d,p)=>changes.push([k,d,p]));
  assert.deepEqual(changes,[[id,{off:true},pos]]);
  repairs.tick(far);
  clock.now+=EMPTY_MS-500;
  repairs.tick(far,new Map([['b',{state:{x:1003.99,z:6}}]]));
  clock.now+=1000;
  repairs.tick(far);
  clock.now+=EMPTY_MS-500;
  const peer=setup('c',clock);
  const row=structuredClone([...room.rows.values()][0]);
  assert.ok(peer.room.accept(row,false,true));
  peer.repairs.tick(far);
  assert.equal(peer.repairs.entries.size,1);
  clock.now+=500;
  for (const a of [repairs,peer.repairs]) {
    a.tick(far);
    assert.equal(a.entries.size,0);
    assert.equal(a.changes.rows.size,0);
  }
  assert.deepEqual(changes.at(-1),[id,null,pos]);
  stop();
  repairs.set('palac-light',id,pos,{off:true});
  assert.equal(changes.length,2);
  assert.equal(setup('d',clock).room.accept(row,false,true),false);
});

test('only the struck object gets another 30 minutes, delayed snapshots cannot reopen it',()=>{
  const {clock,repairs,events,room}=setup();
  repairs.set('palac-prop','a',pos,true);
  repairs.set('palac-prop','b',pos,true);
  clock.now+=60000;
  repairs.set('palac-prop','b',pos,true);
  clock.now+=UNUSED_MS-60000;
  repairs.tick(pos);
  assert.deepEqual([...repairs.entries.keys()],['repair|palac-prop:b']);
  assert.equal(room.accept(events[0].row),false);
  clock.now+=60000;
  repairs.tick(pos);
  assert.equal(room.rows.size,0);
  assert.equal(repairs.set('palac-prop','z',{x:NaN,z:0},true),false);
  assert.equal(repairs.set('palac-prop','x'.repeat(91),pos,true),false);
  assert.equal(repairs.set('palac-prop','y',pos,'a'.repeat(501)),false);
  assert.equal(room.accept(['repair','palac-light:1',42,'z',[true]]),false);
});

function glass(sim,id,divided=false) {
  const b={kind:'glass',windowId:5,...pos,y:1,hx:1,hy:1,hz:.05,yaw:0,plain:!divided};
  const m=Object.assign(Object.create(BuildingModel.prototype),{
    group:new T.Group(),f:{_id:id},pieces:[b],alive:1,fx:{},sync(){},interiorBuilt:true,
    _exteriorCounts:[0,0,1],shellPieces:1
  });
  sim.models.set(id,m);
  sim.windows.restore(m);
  return {b,m};
}

test('plain and divided windows regain their physical glass, even after unloading or joining late',()=>{
  for (const divided of [true,false]) {
    const {clock,repairs,room,sim}=setup(), {m,b}=glass(sim,9,divided);
    const fire=()=>sim.windows.hit(m,b,b,divided?1:undefined);
    fire();
    const part=divided?b.sections[1]:b;
    assert.ok(part.cracks);
    fire();fire();
    assert.ok(nearOpening(b,part.x,part.y,part.z,.03));
    clock.now+=UNUSED_MS-1000;
    const peer=setup('b',clock);
    const row=structuredClone([...room.rows.values()][0]);
    assert.ok(peer.room.accept(row,false,true));
    const copy=glass(peer.sim,9,divided);
    assert.ok(nearOpening(copy.b,part.x,part.y,part.z,.03));
    sim.models.delete(9);
    clock.now+=1000;
    repairs.tick(pos);
    peer.repairs.tick(pos);
    assert.equal(sim.windows.records.size,0);
    assert.equal(nearOpening(copy.b,part.x,part.y,part.z,.03),false);
    assert.equal(copy.m.alive,1);
    assert.equal(copy.m._exteriorCounts[2],1);
    assert.equal(peer.room.rows.size,0);
    assert.ok(!peer.room.accept(row));
    assert.ok(!glass(sim,9,divided).b.dead);
  }
});

test('a panel repair leaves unrelated doors and the cabin floor untouched',()=>{
  const {sim,clock,repairs,room}=setup(),ledger=sim.visit.ledger;
  const d={id:'L0.2'},key='4.00/6.00/4',cab={id:'V0',disabled:true};
  const state={V0:2,'L0.2':{hp:0,open:false,knocks:0},'D0.1':{hp:100,open:true}};
  const house={key,p:{fr:{cx:4,cz:6}},state,read:d=>state[d.id],cabs:new Map([[0,cab]]),refresh(){}};
  ledger.set(key,state);
  sim.models.set(1,{house});
  ledger.damaged(house,d);
  ledger.publish(house,d);
  ledger.damaged(house,cab);
  assert.ok(room.rows.size);
  clock.now+=UNUSED_MS;
  repairs.tick(pos);
  assert.equal(cab.disabled,false);
  assert.deepEqual(state,{V0:2,'D0.1':{hp:100,open:true}});
  assert.equal(room.rows.size,0);
});

function city(repairs) {
  const w=Object.assign(Object.create(CityWorld.prototype),{
    city:{chunkIndex:new Map(),tile:4800,manifestTiles:[{tx:0,tz:0}]},repairs,
    damageBuilding(...args){this.received=args.at(-1);}
  });
  w._initHits();
  return w;
}

test('an unstreamed blast expires in the pending queue and in the host snapshot',()=>{
  const {clock,repairs}=setup(),w=city(repairs);
  w.applyHit({...pos,y:2,r:3});
  const snapshot=structuredClone(w.hitLog);
  assert.equal(w._pendingHits.length,1);
  repairs.tick(far);
  clock.now+=EMPTY_MS;
  repairs.tick(far);
  assert.deepEqual(w.hitLog,[]);
  assert.deepEqual(w._pendingHits,[]);
  assert.ok(w.hitLogChanged);
  assert.equal(w.applyHits(snapshot),0);
  clock.now+=UNUSED_MS;
  const next=city(new WorldRepairs(()=>clock.now));
  next.applyHits(snapshot);
  assert.equal(next._pendingHits.length,0);
});

test('a repeated structural impact delays rebuilding until the latest impact expires',()=>{
  const {clock,repairs}=setup();
  const f={_id:7,_home:'0,0'},m={f,blast(){this.damaged=true;return 3;},dispose(){this.gone=true;}};
  const sim=Object.assign(Object.create(Interiors.prototype),{
    world:{repairs},models:new Map([[7,m]]),hidden:new Set([7]),occupants:[],
    _dseq:0,activate:()=>m,_panic(){},_pruneWrecks(){}
  });
  sim.damage(f,4,0,6,3);
  clock.now+=2000;
  sim.damage(f,4,0,6,3);
  clock.now+=UNUSED_MS-2000;
  repairs.tick(pos);
  assert.equal(sim.models.size,1);
  clock.now+=2000;
  repairs.tick(pos);
  assert.ok(m.gone);
  assert.equal(sim.hidden.size,0);
});

test('a streamed lamp regains its instance and collider on both sides',()=>{
  const {clock,repairs,events}=setup(),peer=setup('b',clock);
  const lamp=()=>new T.InstancedMesh(new T.BoxGeometry(),new T.MeshBasicMaterial(),1);
  const build=p=>{
    const mesh=lamp();
    p.register('0,0',[[4,6]],mesh,lamp());
    return mesh;
  };
  const poles=new Poles(null,repairs),remote=new Poles(null,peer.repairs);
  build(poles);
  poles.strike(4,6,0,-15,1);
  assert.ok(peer.room.accept(events[0].row));
  for (const p of [poles,remote]) {
    const mesh=build(p);
    assert.equal(mesh.instanceMatrix.array[0],0);
    assert.equal(p.near(4,6,.1).length,0);
    p.repairs.tick(far);
    p.repairs.tick(far,null,clock.now+EMPTY_MS);
    assert.equal(mesh.instanceMatrix.array[0],1);
    assert.equal(p.near(4,6,.1).length,1);
    p.clear();
  }
});

test('a repaired fence has its original triangles and a solid contact again',t=>{
  const {clock,repairs,world}=setup();
  world.scene=new T.Scene();
  const stream=world.gardens=new GardenStream(world,'cz');
  t.after(()=>stream.dispose());
  const a={x:3,z:6,y:0},b={x:5,z:6,y:0},geometry=new T.BufferGeometry();
  geometry.setIndex([0,1,2]);
  const piece={kind:'wood',a,b,spans:[{mesh:{geometry},start:0,end:3}]};
  stream.mountFence({parts:[piece],shrubs:[],high:1,f:{_id:4}});
  const blocks=()=>stream.contacts.collide({x:4,z:6.05},.32);
  assert.ok(blocks());
  assert.ok(repairs.set('fence','4/0/400/600',pos,[0,0]));
  assert.ok(!blocks());
  assert.deepEqual([...geometry.index.array],[0,0,0]);
  clock.now+=UNUSED_MS;
  repairs.tick(pos);
  assert.ok(blocks());
  assert.deepEqual([...geometry.index.array],[0,1,2]);
  assert.equal(stream.fences.damaged.size,0);
});

test('public car repairs follow its current position and retire saved damage, without changing purchased cars',()=>{
  const {repairs,clock}=setup(),owner={},c={...far,damage:.4,kind:'van',cid:'p:1',mesh:new T.Group()};
  const privateCar={...c,cid:'p:2',owned:true};
  const fleet={cars:new Set([c,privateCar])},cars=new PublicCarRepairs(repairs,fleet);
  cars.update(clock.now);
  assert.equal(repairs.entries.size,1);
  repairs.tick(pos);
  clock.now+=EMPTY_MS;
  Object.assign(c,pos);
  cars.update(clock.now);
  repairs.tick(pos);
  assert.equal(c.damage,.4);
  c.panes={};
  rememberParts(owner,1,c);
  c.panes=null;
  clock.now+=UNUSED_MS;
  repairs.tick(pos);
  assert.equal(c.damage,0);
  assert.equal(privateCar.damage,.4);
  const fresh={kind:'van',damage:0,mesh:{userData:{lod:true}}};
  recallParts(owner,1,fresh);
  assert.equal(fresh.damage,0);
});

test('a queued late join skips expired damage and accepts a fresh hit after a clock restart',()=>{
  const {clock,repairs,room,events}=setup();
  room.net.remotes.set('late',{uid:'late'});
  room.clock=100;
  repairs.set('palac-prop','a',pos,true);
  const old=events[0].row;
  room.receive({type:'needChanges',from:'late'});
  repairs.tick(far);
  clock.now+=EMPTY_MS;
  repairs.tick(far);
  room.tick();
  assert.deepEqual(events.at(-1).rows,[]);
  assert.equal(room.accept(old),false);
  assert.ok(room.accept(['repair','palac-prop:a',1,'late',[true],repairs.stamp(pos)]));
  assert.equal(room.accept(old),false);
});

test('one millisecond before a deadline never postpones the next check past it',()=>{
  const {clock,repairs}=setup();
  repairs.set('palac-glass','a',pos,true);
  repairs.tick(far);
  clock.now+=EMPTY_MS-1;
  repairs.tick(far);
  assert.equal(repairs.entries.size,1);
  clock.now++;
  repairs.tick(far);
  assert.equal(repairs.entries.size,0);
});
