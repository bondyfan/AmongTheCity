import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {RoomPvp} from '../js/room-pvp.js';
import {Armory} from '../js/armory.js';
import {Group,PerspectiveCamera} from '../libs/three.module.js';
import {boxHit} from '../js/interior-ray.js';
import {WindowDamage} from '../js/window-damage.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {FootCombat}=await import('../js/foot-combat.js');
const {makeCitizen}=await import('../js/citizen.js');
let serial=0;
const bodies=[];
function avatar(uid) {
  const c=makeCitizen({uid});
  bodies.push(c);
  return c;
}
test.afterEach(()=>{for (const c of bodies.splice(0)) c.dispose()});

async function pair() {
  const clock={time:12000};
  async function client(uid,joined,z) {
    // Separate real vitals instances, including down and revive listeners.
    const vitals=await import('../js/vitals.js?pvp='+ ++serial);
    const sent=[],notes=[],reports=[],downs=[],fx=[];
    vitals.onDown(cause=>downs.push(cause));
    const body=avatar(uid);
    const player={pos:{x:0,z},y:0,heading:0,mesh:body.group,_cit:body};
    player.mesh.position.z=z;
    const net={uid,remotes:new Map(),online:true,net:{code:'relaxed',joined,
      sendEvent:(ev,to)=>sent.push({...structuredClone(ev),from:uid,to})}};
    const arms=new Armory();
    arms.equip(1,false);
    const foot=Object.assign(Object.create(FootCombat.prototype),{
      arms,world:{},cars:()=>[],stats:{shots:0},sounds:{fire(){}},hands:{},
      emit:ev=>net.net.sendEvent(ev),combat:{now:10,targets:[],fx:{blood:()=>fx.push('blood')},
        bullet(){assert.fail('player went to NPC handlers')}},
      hud:{feedback:n=>notes.push(n)},fx:{fire:()=>fx.push('flash'),impact:()=>fx.push('impact')},
      report:kind=>reports.push(kind),alertAt:0,
    });
    const c={net,player,vitals,foot,sent,notes,reports,downs,fx,public:true};
    const pvp=foot.pvp=new RoomPvp(net,foot,vitals,()=>c.public,()=>clock.time);
    c.publish=other=>{
      const r=other.net.remotes.get(uid)??{uid,cit:avatar(uid)};
      const {x,y,z}=player.mesh.position;
      r.cit.group.position.set(x,y,z);
      Object.assign(r,{x,y,z,state:{x,y,z,joined,gun:[arms.slot,0,0,0,0],pvp:pvp.sample(player)}});
      other.net.remotes.set(uid,r);
    };
    c.fire=(y=1.2,yaw=0)=>{
      const camera=new PerspectiveCamera();
      camera.position.set(0,y,z);
      camera.rotation.y=(z<0?Math.PI:0)+yaw;
      foot.fire(player,camera,0);
      return sent.at(-1);
    };
    c.take=e=>pvp.receive(e,player);
    return c;
  }
  const a=await client('a',100,0),b=await client('b',200,-8);
  a.publish(b);b.publish(a);
  return {a,b,clock};
}

test('armour, reciprocal gunfire, body damage and exactly one ordinary down',async()=>{
  const {a,b,clock}=await pair();
  b.vitals.addArmour(10);
  const first=a.fire();
  assert.equal(first.pvp.zone,'body');
  assert.equal(first.mat,undefined);
  first.damage=400;
  assert.ok(b.take(first));
  assert.equal(b.take(first),false);
  assert.deepEqual([b.vitals.hp(),b.vitals.armour(),a.vitals.hp()],[76,0,100]);
  assert.equal(b.sent.length,1);
  assert.equal(b.sent[0].to,'a');
  a.foot.pvp.confirm({...b.sent[0],from:'stranger'});
  assert.deepEqual(a.notes,[]);
  a.foot.pvp.confirm(b.sent[0]);
  a.foot.pvp.confirm(b.sent[0]);
  assert.deepEqual(a.notes,['Zásah']);
  assert.deepEqual(a.fx,['flash','blood']);
  assert.deepEqual(a.reports,['postreleni']);
  b.foot.arms.equip(2,false);
  for (let i=0;i<4;i++) {
    clock.time+=100;
    a.publish(b);b.publish(a);
    const ev=b.fire();
    assert.ok(a.take(ev));
    assert.equal(a.vitals.hp(),75-25*i);
  }
  assert.ok(a.vitals.down());
  assert.equal(a.take(b.fire()),false);
  assert.deepEqual(a.downs,['postřelení']);
  a.publish(b);
  assert.equal(b.fire().pvp,undefined);
});

for (const kind of ['car','bike','heli']) test('peer confirms one shot from a passenger, '+kind,async()=>{
  const {a,b}=await pair();
  const r=b.net.remotes.get('a'), bike=kind==='bike', heli=kind==='heli';
  r.h=Math.PI/2;
  r.backSeat=bike;
  r.seated=true;
  if (bike) {
    r.state.back=['pilot','mx',1];
    a.player.bike={pillion:'pilot'};
  } else {
    r.state.veh={k:kind,h:r.h,st:1,ho:'pilot'};
    a.player.inCar=heli ? {rotorSpeed:20} : {mesh:{userData:{traceCar:()=>null}}};
  }
  const camera=new PerspectiveCamera();
  camera.position.set(0,1.2,bike ? 5 : 0);
  const tip=new Group();
  tip.position.set(.03,1.25,-.31);
  const driver={car:a.player.inCar ?? a.player.bike,passenger:{bike,heli},
    origin:tip.position.clone().set(.03,1.2,0),model:{tip}};
  const fire=()=>{
    a.foot.fire(a.player,camera,0,driver);
    const ev=a.sent.at(-1);
    assert.equal(ev.pvp?.zone,'body');
    return ev;
  };
  assert.equal(b.take(fire()),false);
  r.state.grip=[1,1,25,137,-9,10,-151,-3,100];
  const ev=fire();
  assert.ok(b.take(ev));
  assert.equal(b.take(ev),false);
  assert.equal(b.vitals.hp(),66);
  assert.equal(b.sent.length,1);
  assert.equal(b.sent[0].to,'a');
});

test('only an acknowledged shot leaves a mark and it follows a moving peer',async()=>{
  const {a,b}=await pair();
  const hits=[];
  a.foot.combat.fx.blood=(x,y,z,dx,dz,k,hit)=>hits.push(hit);
  const ev=a.fire();
  assert.ok(b.take(ev));
  const mesh=a.net.remotes.get('b').cit.group;
  mesh.position.x+=1.2;
  assert.equal(hits.length,0);
  a.foot.pvp.confirm(b.sent[0]);
  a.foot.pvp.confirm(b.sent[0]);
  assert.equal(hits.length,1);
  assert.equal(hits[0].object.mesh,mesh);
  assert.ok(Math.abs(hits[0].point.x-ev.end[0]-1.2)<.001);
});

test('head hit kills, a delayed different shot cannot wound a revived player',async()=>{
  const {a,b,clock}=await pair();
  const head=a.fire(1.61);
  assert.equal(head.pvp.zone,'head');
  clock.time+=230;
  const late=a.fire();
  assert.ok(b.take(head));
  assert.equal(b.vitals.hp(),0);
  assert.deepEqual(b.downs,['postřelení']);
  a.foot.pvp.confirm(b.sent[0]);
  assert.deepEqual(a.notes,['Sražen']);
  b.vitals.revive();
  b.publish(a);
  assert.equal(b.take(late),false);
  assert.equal(b.vitals.hp(),100);
  clock.time+=230;
  assert.ok(b.take(a.fire()));
  assert.equal(b.vitals.hp(),66);
});

test('miss, first obstacle, weapon range, invisible and private poses',async()=>{
  const {a,b}=await pair();
  assert.equal(a.fire(1,.15).pvp,undefined);
  a.foot.world.solidAt=(x,y,z)=>z<-.35 && z>-.5;
  assert.equal(a.fire().pvp,undefined);
  assert.equal(a.foot.stats.last.kind,'wall');
  delete a.foot.world.solidAt;
  a.foot.cars=()=>[{x:0,y:0,z:-4,len:2}];
  assert.equal(a.fire().pvp,undefined);
  assert.equal(a.foot.stats.last.kind,'car');
  a.foot.cars=()=>[];
  b.player.mesh.position.z=-86;
  b.publish(a);
  assert.equal(a.fire().pvp,undefined);
  a.foot.arms.equip(2,false);
  assert.equal(a.fire().pvp.target,'b');
  a.net.remotes.get('b').cit.group.visible=false;
  assert.equal(a.fire().pvp,undefined);
  a.net.remotes.get('b').cit.group.visible=true;
  b.public=false;
  b.publish(a);
  assert.equal(a.fire().pvp,undefined);
  assert.deepEqual(a.foot.combat.targets,[]);
  delete a.foot.pvp;
  assert.equal(a.fire().pvp,undefined);
});

test('only the nearest person reacts, even when another human is directly behind',async()=>{
  const {a,b}=await pair();
  const npc={x:0,y:0,z:-4};
  const hits=[];
  a.foot.combat.targets.push({nearest(x,z,range,want){want(npc)}});
  a.foot.combat.bullet=hit=>hits.push(hit.object);
  assert.equal(a.fire().pvp,undefined);
  assert.deepEqual(hits,[npc]);
  npc.z=-14;
  assert.ok(b.take(a.fire()));
  assert.equal(b.vitals.hp(),66);
  assert.deepEqual(hits,[npc]);
  // Peers on older clients never published a pose for hit validation.
  delete a.net.remotes.get('b').state.pvp;
  assert.equal(a.fire().pvp,undefined);
  assert.deepEqual(hits,[npc,npc]);
});

test('a short delay uses the published pose, stale shots expire',async()=>{
  const {a,b,clock}=await pair();
  const ev=a.fire();
  b.player.mesh.position.x=2;
  clock.time+=180;
  b.publish(a);
  assert.ok(b.take(ev));
  assert.equal(b.vitals.hp(),66);
  b.player.mesh.position.x=0;
  b.publish(a);
  const stale=a.fire();
  clock.time+=1500;
  assert.equal(b.take(stale),false);
  assert.equal(a.fire().pvp,undefined);
});

test('a head between two sprint samples is hittable, a teleport leaves no target along its path',async()=>{
  for (const offset of [.7,10]) {
    const {a,b,clock}=await pair();
    const mesh=b.player.mesh;
    clock.time+=300;
    mesh.position.x=-offset;
    b.publish(a);
    clock.time+=100;
    mesh.position.x=offset;
    b.publish(a);
    a.publish(b);
    // The shooter sees an interpolated avatar between 10 Hz updates.
    const r=a.net.remotes.get('b');
    r.x=r.cit.group.position.x=0;
    const ev=a.fire(1.61);
    assert.equal(ev.pvp.zone,'head');
    assert.equal(b.take(ev),offset===.7);
    assert.equal(b.vitals.down(),offset===.7);
  }
});

test('only a current sender, the correct region, server, origin, weapon and recipient can deal damage',async()=>{
  const {a,b}=await pair();
  for (const bad of [{from:'b'},{from:'c'},{rg:'mahe'},{slot:0},{slot:2},{start:[]},
    {end:[0,1,-1]},{end:[0,1,-78]},{end:[0,NaN,-8]},{mat:'glass'}]) {
    assert.equal(b.take({...a.fire(),...bad}),false);
  }
  for(const bad of [{joined:22},{entered:22},{world:'realistic'},{sample:11999},{time:99999},
    {id:-5},{zone:'kill'},{origin:[0,1.4,-5]}]) {
    const ev=a.fire();
    Object.assign(ev.pvp,bad);
    assert.equal(b.take(ev),false);
  }
  const bystander=a.fire();
  bystander.pvp.target='c';
  assert.ok(b.take(bystander));
  b.public=false;
  assert.equal(b.take(a.fire()),false);
  b.public=true;
  b.net.remotes.get('a').state.rg='mahe';
  assert.equal(b.take(a.fire()),false);
  assert.equal(b.vitals.hp(),100);
  assert.equal(b.sent.length,0);
});

function pane() {
  const box={kind:'glass',plain:false,x:.4,y:1.4,z:-4,hx:1,hy:1,hz:.025,yaw:0};
  const m={f:{_id:7},plan:{y0:0},group:new Group(),sync(){}};
  const windows=new WindowDamage();
  return {box,traceImpact:(o,d,r)=>boxHit(box,o,d,r,m),
    applyImpact:h=>windows.hit(m,box,h.point,h.section)};
}

test('the breaking round stays in the glass, only a new shot through the opening counts',async()=>{
  const {a,b}=await pair();
  const frame=a.foot.world.interiors=pane();
  for (let stage=1;stage<=3;stage++) {
    const ev=a.fire();
    assert.equal(ev.stage,stage);
    assert.equal(ev.pvp,undefined);
    assert.equal(b.vitals.hp(),100);
  }
  assert.ok(frame.box.openMask);
  assert.ok(b.take(a.fire()));
  assert.equal(b.vitals.hp(),66);
});

test('target-side cover vetoes a hit without breaking its glass or allowing a replay later',async()=>{
  const {a,b}=await pair();
  const ev=a.fire(),frame=b.foot.world.interiors=pane();
  assert.equal(b.take(ev),false);
  assert.equal(frame.box.sections,undefined);
  delete b.foot.world.interiors;
  assert.equal(b.take(ev),false);
  assert.equal(b.vitals.hp(),100);
});

test('scoped rifles use the shared damage table, overcounted pellets and rocket hitscan are ignored',async()=>{
  const {a,b}=await pair();
  a.foot.arms.equip(3,false);
  a.publish(b);
  const shot=a.fire();
  assert.equal(shot.slot,3);
  assert.equal(b.take({...shot,slot:19}),false);
  assert.equal(b.take({...shot,pvp:{...shot.pvp,hits:2}}),false);
  assert.ok(b.take(shot));
  assert.ok(b.vitals.down());
});
