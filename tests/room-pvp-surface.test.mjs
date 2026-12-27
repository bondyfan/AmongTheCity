import test from 'node:test';
import assert from 'node:assert/strict';
import {register} from 'node:module';
import {PerspectiveCamera, Vector3} from '../libs/three.module.js';
import {RoomPvp} from '../js/room-pvp.js';
import {Armory} from '../js/armory.js';
import {shotPath, trace} from '../js/foot-trace.js';

register(new URL('./three-alias.mjs',import.meta.url));
const {FootCombat}=await import('../js/foot-combat.js');
const {installDummies}=await import('../js/characters/dummy.js');
const {makeHuman}=await import('../js/characters/human.js');
const {idleAt}=await import('../js/characters/animset.js');
const [model]=installDummies();
const V=(...a)=>new Vector3(...a);
const forward=V(0,0,-1);
const face=1.665;

// The downloaded-rig path, with a known 170 mm wide head, separate
// legs and rigidly weighted box faces. No network or player accounts.
function setup(t) {
  // Sample the neutral frame. Even calm idles turn the skull over time.
  const phase=idleAt(0,0,[],[],{}).t;
  t.mock.method(performance,'now',()=>1000*(10-phase));
  const clock={time:12000};
  function client(uid,joined,z) {
    const cit=makeHuman(model,{uid},{near:true,calm:true,seed:0,sharp:false});
    cit.group.position.z=z;
    cit.pose();
    t.after(()=>cit.dispose());
    const player={mesh:cit.group,_cit:cit,pos:{x:0,z},y:0,heading:0};
    const sent=[],net={uid,remotes:new Map(),online:true,net:{code:'realistic',joined,
      sendEvent:ev=>sent.push({...structuredClone(ev),from:uid})}};
    const arms=new Armory();
    arms.equip(3,false);
    arms.draw=0;
    arms.zoom=1;
    const foot=Object.assign(Object.create(FootCombat.prototype),{
      arms,world:{},cars:()=>[],stats:{shots:0},sounds:{fire(){}},hands:{},
      emit:ev=>net.net.sendEvent(ev),combat:{now:10,targets:[]},
      fx:{fire(){},impact(){}},hud:{feedback(){}},report(){},alertAt:0,
    });
    let hp=100;
    const vitals={onRevive(){},down:()=>hp<=0,hp:()=>hp,hpMax:()=>100,armour:()=>0,
      damage:n=>{hp=Math.max(0,hp-n)}};
    const pvp=foot.pvp=new RoomPvp(net,foot,vitals,()=>true,()=>clock.time);
    return {player,cit,net,foot,pvp,sent,vitals,publish(other) {
      const {x,y,z}=player.mesh.position;
      const r=other.net.remotes.get(uid) ?? {uid,cit};
      Object.assign(r,{x,y,z,state:{x,y,z,joined,gun:[arms.slot],pvp:pvp.sample(player)}});
      other.net.remotes.set(uid,r);
    },fire(x,y,spread=0,side=0) {
      const camera=new PerspectiveCamera(arms.fov,16/9,.075,450);
      camera.position.set(side,y,z+1.13);
      camera.lookAt(x,y,-12);
      foot.fire(player,camera,spread);
      return sent.at(-1);
    },take:ev=>pvp.receive(JSON.parse(JSON.stringify(ev)),player)};
  }
  const a=client('a',1,0),b=client('b',2,-12);
  a.publish(b);
  b.publish(a);
  return {a,b,clock};
}

test('direct AWP sight misses both cheeks, crown, shoulders and empty space between legs',t=>{
  const {a}=setup(t);
  for (const [x,y] of [[-.09,face],[.09,face],[0,1.795],[-.24,1.45],[.24,1.45],
    [-.28,1.37],[.28,1.37],[0,.3],[.105,1.534],[-.105,1.534]]) {
    assert.equal(a.fire(x,y).pvp?.zone,undefined,'miss at '+[x,y]);
  }
});

test('a clear sight line cannot kill via the offset shoulder ray',t=>{
  const {a}=setup(t);
  for (const x of [-.36,.36]) {
    const eye=V(x,face,1.13), shoulder=V(0,1.41,0);
    assert.equal(trace({},eye,forward,390,[],[a.pvp]),null);
    const path=shotPath({},eye,forward,shoulder,390,[],[a.pvp]);
    assert.equal(path.hit?.kind,undefined);
    assert.equal(a.fire(x,face,0,x).pvp,undefined);
  }
});

test('a scoped AWP shoots through the centre of its reticle even in a sprint',t=>{
  const {a}=setup(t);
  t.mock.method(Math,'random',()=>.5);
  for (const lens of [0,1]) {
    a.foot.arms.lens=lens;
    assert.equal(a.fire(.0854,face,.25,.0854).pvp?.zone,undefined);
    assert.equal(a.fire(-.0846,face,.25,-.0846).pvp?.zone,'head');
  }
});

test('first drawn surface decides head, torso, arm and leg hits',t=>{
  const {a}=setup(t);
  for (const [x,y,zone] of [[-.084,face,'head'],[.084,face,'head'],[0,1.22,'body'],
    [.208,1.34,'body'],[-.09,.3,'body'],[.09,.3,'body']]) {
    assert.equal(a.fire(x,y).pvp?.zone,zone,'shot at '+[x,y]);
  }
  assert.equal(a.fire(0,face,0,.36).pvp?.zone,'head');
  assert.equal(a.fire(0,1.22,0,.36).pvp?.zone,'body');
});

test('receiver rejects an endpoint in air, the wrong zone and teleported impacts',t=>{
  const {a,b}=setup(t);
  for(const [x,y] of [[-.099,face],[.099,face],[0,1.80],[0,.3],[.32,1.25]]) {
    const ev=a.fire(0,y>=1.6?face:1.2);
    ev.end=[x,y,-11.9];
    assert.equal(b.take(ev),false,'air at '+[x,y]);
  }
  for(const y of [face,1.2]) {
    const ev=a.fire(0,y);
    ev.pvp.zone=y===face?'body':'head';
    assert.equal(b.take(ev),false);
  }
  const moved=a.fire(0,face);
  moved.pvp.root=[5,0,-12];
  assert.equal(b.take(moved),false);
  assert.equal(b.vitals.hp(),100);
  assert.equal(b.sent.length,0);
});

test('offset shoulder respects close cover on both clients without a second impact',t=>{
  const {a,b}=setup(t);
  const cover=(x,y,z)=>Math.abs(x)<.1 && z<-.35 && z>-.65;
  a.foot.world.solidAt=cover;
  assert.equal(a.fire(0,face,0,.36).pvp,undefined);
  assert.equal(a.foot.stats.last.kind,'wall');
  delete a.foot.world.solidAt;
  const ev=a.fire(0,face,0,.36);
  assert.equal(ev.pvp.zone,'head');
  b.foot.world.solidAt=cover;
  assert.equal(b.take(ev),false);
  delete b.foot.world.solidAt;
  assert.equal(b.take(ev),false);
  assert.equal(b.vitals.hp(),100);
  assert.equal(b.take(a.fire(0,face,0,.36)),true);
  assert.equal(b.vitals.hp(),0);
  assert.equal(b.sent.length,1);
});

test('wire rounding does not lose a grazing shot, hidden skins and empty avatars cannot be hit',t=>{
  const {a,b}=setup(t);
  const ev=a.fire(.08495,face,0,.08495);
  assert.equal(ev.pvp.zone,'head');
  assert.equal(ev.end[0],.085);
  assert.ok(b.take(ev));
  b.cit.parts.cluster.visible=false;
  assert.equal(a.fire(0,face).pvp,undefined);
  a.net.remotes.get('b').cit={group:b.cit.group};
  assert.equal(a.fire(0,1.22).pvp,undefined);
});

test('saved skin follows a sprint between updates, not a later pose or the gap beside it',t=>{
  const {a,b,clock}=setup(t);
  b.cit.group.scale.setScalar(.9);
  for (let i=0;i<8;i++) {
    clock.time+=100;
    b.cit.group.position.x=(i-6.5)*.8;
    b.cit.walk(i*1.28,1.25,1,8);
    b.cit.pose();
    b.publish(a);
  }
  a.publish(b);
  b.cit.group.position.x=0; // 50 ms behind the published root
  const head=b.cit.joints().head;
  assert.equal(a.fire(head.x+.15,head.y+.09).pvp,undefined);
  const ev=a.fire(head.x,head.y+.09);
  assert.equal(ev.pvp.zone,'head');
  const miss=structuredClone(ev);
  miss.end[0]+=.16;
  miss.pvp.goal[0]+=.16;
  assert.equal(b.take(miss),false);
  const sent=a.fire(head.x,head.y+.09);
  clock.time+=250;
  b.cit.group.position.x=2.4;
  b.cit.sitPose();
  b.cit.pose();
  b.publish(a);
  assert.equal(b.take(sent),true);
  assert.equal(b.vitals.hp(),0);
  assert.equal(b.take(sent),false);
});

test('changing the camera proof cannot convert a shoulder-only intersection into a hit',t=>{
  const {a,b}=setup(t);
  const ev=a.fire(0,face);
  ev.pvp.eye=[.36,face,1.13];
  ev.pvp.goal=[.36,face,-12];
  assert.equal(b.take(ev),false);
  assert.equal(b.vitals.hp(),100);
});

test('the receiver also checks sight-only cover and refuses an unverifiable legacy AWP shot',t=>{
  const {a,b}=setup(t);
  const old=a.fire(0,face);
  for(const field of ['eye','goal','root']) delete old.pvp[field];
  assert.equal(b.take(old),false);
  b.foot.world.solidAt=(x,y,z)=>x>.27 && z<-.35 && z>-.65;
  const ev=a.fire(0,face,0,.36);
  assert.equal(ev.pvp.zone,'head');
  assert.equal(b.take(ev),false);
  assert.equal(b.vitals.hp(),100);
  assert.equal(b.sent.length,0);
});

test('the precision exception is confined to AWP with public play active',t=>{
  const {a}=setup(t);
  t.mock.method(Math,'random',()=>.5);
  // Compare unobstructed endpoints, independent of the camera's UUID draws.
  const end=spread=>a.fire(.8,face,spread,.8).end;
  assert.deepEqual(end(.25),end(0));
  a.net.online=false;
  assert.notDeepEqual(end(.25),end(0));
  a.net.online=true;
  a.pvp.publicPlay=()=>false;
  assert.notDeepEqual(end(.25),end(0));
  a.pvp.publicPlay=()=>true;
  a.foot.arms.equip(4,false);
  assert.notDeepEqual(end(.25),end(0));
});

test('a distant player still needs a direct hit and must be within AWP range',t=>{
  const {a,b}=setup(t);
  for (const z of [-180,-389,-391]) {
    b.cit.group.position.z=z;
    b.publish(a);
    for(const x of [-.087,.087]) assert.equal(a.fire(x,face,0,x).pvp,undefined);
    assert.equal(a.fire(0,face).pvp?.zone,z===-391 ? undefined : 'head');
  }
});
