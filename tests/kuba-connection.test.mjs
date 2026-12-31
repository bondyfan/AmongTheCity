import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { blank, parse, serialize, welcomeState } from '../js/savegame.js';
import { createWelcome } from '../js/welcome/flow.js';
import { restoreKuba } from '../js/welcome/campaign.js';
import { acceptBet, organizerMission } from '../js/welcome/organizer-bet.js';
import { boardingMode } from '../js/premium/rail/boarding.js';
import { start as lot } from '../js/welcome/story/m2/drive/site.js';
import { towardsCars } from '../js/welcome/story/m2/forecourt.js';

register(new URL('./three-alias.mjs',import.meta.url));
const trip=await import('../js/welcome/story/m2/index.js');

function fixture(saved) {
  const state=saved ?? welcomeState({phase:'station',kuba:{paid:true,outcome:'delivered'},next:{transfer:'train'}});
  restoreKuba(state);
  const calls=[],saves=[],legs={};
  const host={
    phone:{close(){}},wallet:{earn:assert.fail},worldMap:{setWaypoint(x,z){this.waypoint={x,z};}},game:{},
    player:{pos:{...trip.start}},hint(){},
    speakClip(path,cues,options){
      assert.equal(cues[0].length,3);
      assert.ok(options.transient);
      calls.push(path);
      return {stop(){}};
    },
  };
  function leg(id) {
    return (ctx,api)=>{
      legs[id]=api;
      calls.push(id);
      api.say(id==='train'?'sit':'keys');
      return {update(){},use(){return true;},dispose(){calls.push('end '+id);}};
    };
  }
  const story={'./m2/index.js':async()=>({
    ...trip, stage:null, mount:(ctx,api)=>trip.mount(ctx,api,{train:leg('train'),drive:leg('drive')}),
  })};
  const game=createWelcome(host,{
    state,modules:{story},ready:()=>true,active:()=>true,
    save(){
      saves.push(parse(serialize({...blank(),welcome:state})).state.welcome);
      return true;
    },
  });
  const frame=()=>game.update(.016);
  frame();
  async function meet() {
    host.player.pos={...host.worldMap.waypoint};
    frame();
    await Promise.resolve();
    frame();
    assert.ok(game.use());
    await Promise.resolve();
    frame();
  }
  return {game,state,legs,calls,saves,player:host.player,host,meet,frame,card:()=>game.campaign()};
}

test('train is a separate choice, the car handoff waits for the platform exit on foot',async()=>{
  const f=fixture();
  assert.equal(f.card().stage,'train');
  assert.equal(organizerMission(f.state),false);
  assert.equal(f.game.startRace({}),false);
  assert.equal(acceptBet({},{welcome:f.state},{}),false);
  assert.equal(acceptBet({},{welcome:f.state},{live:{role:'guest'}}),true);
  assert.ok(await f.card().action());
  // The phone card alone cannot unlock public trains.
  assert.equal(boardingMode(false,false,f.card(),false),'restricted');
  f.frame();
  assert.deepEqual(f.calls,[]);
  await f.meet();
  assert.deepEqual(f.calls,['train','dubina/m2/sit']);
  assert.equal(f.game.use(),true);
  f.legs.train.complete();
  f.frame();
  assert.equal(f.saves.at(-1).next.transfer,'drive');
  assert.equal(f.game.marker.x,lot.x);
  f.legs.train.fail('late callback');
  f.player.pos=lot;
  f.player.inCar={};
  f.frame();
  assert.equal(f.legs.drive,undefined);
  f.player.inCar=null;
  f.frame();
  assert.deepEqual(f.calls.slice(2),['end train','drive','dubina/m2/keys']);
  f.legs.drive.complete();
  f.frame();
  assert.equal(f.saves.at(-1).next.transfer,'done');
  assert.equal(f.card().stage,'race');
  assert.equal(organizerMission(f.state),true);
  assert.equal(f.state.next.won,undefined);
  assert.ok(f.state.kuba.paid);
  f.game.dispose();
});

test('a cancelled or failed return resumes at the cars after a save round trip',async()=>{
  const f=fixture();
  await f.card().action();
  await f.meet();
  f.legs.train.complete();
  f.frame();
  f.card().continuation.cancel();
  assert.equal(f.card().returning,true);
  f.game.dispose();
  const g=fixture(f.saves.at(-1));
  assert.ok(await g.card().action());
  assert.deepEqual(g.host.worldMap.waypoint,{x:lot.x,z:lot.z});
  assert.equal(g.game.marker,null);
  await g.meet();
  assert.equal(g.legs.train,undefined);
  g.legs.drive.fail('Odpojeno');
  g.frame();
  assert.ok(g.card().returning);
  assert.equal(organizerMission(g.state),false);
  g.game.dispose();
});

test('a save on the platform restarts with a walk around the station wall, without a new fare',async()=>{
  const f=fixture(welcomeState({phase:'station',kuba:{outcome:'delivered'},next:{transfer:'drive'}}));
  f.player.pos={x:-12994.85,z:-861.06};
  await f.host.startTrain();
  for (const label of ['Po nástupišti','Konec budovy','Za roh','K východu','Před nádraží']) {
    f.frame();
    assert.equal(f.game.marker.label,label);
    assert.ok(!f.legs.train && !f.legs.drive);
    f.player.pos=f.game.marker;
  }
  assert.equal(towardsCars(f.player.pos),lot);
  f.frame();
  assert.ok(f.legs.drive);
  f.game.dispose();
});

test('existing station and champion saves choose the trip freely without losing their unlocks',async()=>{
  for (const phase of ['station','life']) {
    const winner=phase==='life';
    const next=winner?{completed:true,won:true,story:{through:9,ending:'save'}}:{};
    const f=fixture(welcomeState({phase,kuba:{outcome:'delivered',paid:true},next}));
    const stage=winner?'done':'race';
    assert.equal(f.card().stage,stage);
    assert.equal(f.card().trainDone,false);
    await f.card().train();
    await f.meet();
    f.legs.train.complete();
    f.frame();
    assert.equal(f.saves.at(-1).next.trainReturn,true);
    f.card().continuation.cancel();
    assert.equal(f.card().stage,stage);
    assert.equal(organizerMission(f.state),!winner);
    await f.card().train();
    await f.meet();
    f.legs.drive.complete();
    f.frame();
    assert.equal(f.saves.at(-1).next.trainReturn,undefined);
    assert.equal(f.card().stage,stage);
    assert.equal(f.card().won,next.won);
    assert.equal(f.card().trainDone,true);
    assert.deepEqual(f.saves.at(-1).next.story,next.story);
    f.game.dispose();
  }
});
