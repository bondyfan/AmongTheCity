import test from 'node:test';
import assert from 'node:assert/strict';
import { statSync } from 'node:fs';
import { register } from 'node:module';
import { FINISH } from '../server-city/races/course.js';
import { STATION_HOST } from '../js/welcome/station-meet.js';
import { HALL } from '../js/welcome/story/m4/site.js';
import { HIDEOUT } from '../js/welcome/story/m5/site.js';
import { SERVICE } from '../js/welcome/story/m6/site.js';
import { AUCTION } from '../js/welcome/story/m8/site.js';
import { blank, parse, serialize, welcomeState } from '../js/savegame.js';
import { createWelcome } from '../js/welcome/flow.js';
import { restoreKuba } from '../js/welcome/campaign.js';
import { lines } from '../js/welcome/kuba/dialogue.js';
import { dialogueChannel } from '../js/welcome/kuba/speech.js';

test('each captioned exchange, the countdown and the finish have their own nonempty MP3', () => {
  for (const id of [...Object.keys(lines), 'count', 'respect']) {
    assert.ok(statSync(new URL('../public/assets/sounds/dubina/mise/'+id+'.mp3', import.meta.url)).size > 4000, id);
    if (!lines[id]) continue;
    let last = -1;
    for (const [t,who,text] of lines[id]) {
      assert.ok(t > last && who && text, id);
      last = t;
    }
  }
  assert.match(lines.accepted.flat().join(' '), /policajti.*po tobě půjdou/);
});

test('the real start cues captions and ducking, replacing a line cancels even a pending decode', () => {
  const events = [], requests = [];
  const channel = dialogueChannel((name, opts) => {
    requests.push(opts);
    return {stop() { events.push('stop '+name); }};
  }, volume => events.push(volume), () => true);
  const opts = {caption:(who,words) => events.push(words), done:()=>events.push('done')};
  const first = channel.say('call', lines.call, opts);
  assert.deepEqual(events, []);
  channel.say('accepted', lines.accepted, opts);
  requests[0].started({currentTime:3});
  requests[0].end();
  requests[1].started({currentTime:12});
  first.stop();
  assert.ok(channel.active());
  assert.deepEqual(events, ['stop call','',.72,lines.accepted[0][2]]);
  requests[1].end();
  requests[1].end();
  assert.deepEqual(events.slice(4), [0,'','done']);
  assert.ok(!channel.active());
});

test('muted and missing lines show captions and still advance once', t => {
  t.mock.timers.enable({apis:['setTimeout']});
  let time = 0;
  t.mock.method(performance,'now',()=>time);
  for (const enabled of [true,false]) {
    const output = [];
    let request;
    const channel = dialogueChannel((_,opts) => { request=opts; }, assert.fail, ()=>enabled);
    channel.say('phone', [[0,'Kuba','Čau'],[1,'Ty','Jo?']], {
      caption:(_,words)=>output.push(words), done:()=>output.push('end'),
    });
    if (enabled) request.missing();
    else assert.equal(request,undefined);
    time+=1000;
    t.mock.timers.tick(1000);
    time+=2100;
    t.mock.timers.tick(2100);
    assert.deepEqual(output, ['Čau','Jo?','','end']);
    assert.ok(!channel.active());
  }
});

function fixture({ state = welcomeState({phase:'life', kuba:{outcome:'delivered',paid:true},next:{won:true,completed:true}}), hold }={}) {
  const events = [], saves = [];
  let mission, active = true;
  const host = {
    game:{}, player:{pos:{x:0,z:0}}, phone:{close:()=>events.push('close')},
    past:{known:()=>0,start(part){ events.push('past '+part); return true; }},
    worldMap:{waypoint:{x:12,z:25},setWaypoint(x,z){ this.waypoint = x==null ? null : {x,z}; }},
    wallet:{earn(value){events.push(value);}}, hint:s=>events.push(s),
    speakClip(name, cues, opts) { events.push(name); return {stop:()=>events.push('stop')}; },
  };
  const story = {};
  for (let n=4;n<=9;n++) {
    story['./m'+n+'/index.js'] = async () => {
      if (hold) await hold;
      return {
        start:{x:100,z:n,label:'Start '+n},
        mount(ctx,api) {
          mission=api;
          events.push('mount '+n);
          return {
            use(){ events.push('use '+n);return true; },
            afterCamera(){ events.push('camera '+n); },
            dispose(){ events.push('dispose '+n); },
          };
        },
      };
    };
  }
  story['./m7/return.js'] = story['./m7/index.js'];
  const game = createWelcome(host,{
    state, ready:()=>true, active:()=>active, save() {
      saves.push(parse(serialize({...blank(),welcome:state})).state.welcome);
      return true;
    },
    modules:{ story, next:()=>({dispose:()=>events.push('remove meet')}) },
  });
  const frame=()=>game.update(.016);
  frame();
  return { game,host,events,state,saves,frame, get mission(){return mission;},
    story:()=>game.campaign()?.continuation, pause:()=>{active=false;}, resume:()=>{active=true;},
    async start(n) {
      assert.ok(await this.story().select(n));
      host.player.pos={x:100,z:n};
      frame();
      assert.equal(events.at(-1),'mount '+n);
    },
  };
}

test('older completed race, deliberate start, pause, map ownership, interruption and clean restart',async()=>{
  const f=fixture({state:welcomeState({phase:'life',kuba:{outcome:'delivered',paid:true}})});
  assert.equal(f.story().through,3);
  assert.equal(await f.story().select(5),false);
  assert.ok(await f.story().select(4));
  f.frame();
  assert.equal(f.game.marker.label,'Start 4');
  assert.equal(f.mission,undefined);
  f.host.game.car={x:100,z:4,speed:14};
  f.frame();
  assert.equal(f.mission,undefined);
  f.pause();
  f.host.game.car.speed=0;
  f.frame();
  assert.equal(f.mission,undefined);
  f.resume();
  f.frame();
  assert.equal(f.events.at(-1),'mount 4');
  assert.equal(f.game.use(),true);
  f.game.afterCamera(.016);
  assert.equal(f.events.at(-1),'camera 4');
  f.mission.hint('Počkej');
  f.mission.target({x:99,z:10},'Zastav');
  for (let d=1;d<=50;d++) f.mission.target({x:99+d/10,z:10},'Zastav');
  assert.deepEqual(f.host.worldMap.waypoint,{x:104,z:10});
  f.mission.say('stop','Kuba','Počkej');
  assert.ok(f.events.includes('dubina/m4/stop'));
  const api=f.mission, old=f.story();
  assert.equal(old.hint,'Počkej');
  old.cancel();
  assert.equal(f.game.marker,null);
  assert.deepEqual(f.host.worldMap.waypoint,{x:12,z:25});
  assert.ok(f.events.includes('stop'));
  await f.start(4);
  old.cancel();
  api.complete();
  const custom=f.host.worldMap.waypoint={x:102,z:47};
  f.mission.fail('Pozdě');
  f.frame();
  assert.equal(f.host.worldMap.waypoint,custom);
  assert.equal(f.story().through,3);
  assert.equal(f.saves.length,1);
  assert.equal(f.saves[0].next.story,undefined);
  assert.deepEqual(f.host.player.pos,{x:100,z:4});
  f.game.dispose();
});

test('cancellation while loading leaves no mission, marker, payout or callback',async()=>{
  let resolve;
  const f=fixture({hold:new Promise(r=>resolve=r)});
  const pending=f.story().select(4);
  f.story().cancel();
  resolve();
  assert.equal(await pending,false);
  f.frame();
  assert.equal(f.mission,undefined);
  assert.equal(f.game.marker,null);
  assert.equal(f.story().number,undefined);
  assert.equal(f.saves.length,0);
  f.game.dispose();
});

test('a later checkpoint beats a legacy pass flag and remains reachable after a replayed fare',()=>{
  const state=welcomeState({phase:'life',kuba:{outcome:'delivered'},next:{passed:true,story:{through:7}}});
  restoreKuba(state);
  assert.equal(state.phase,'life');
  assert.equal(state.next.passed,undefined);
  state.phase='station';
  const f=fixture({state});
  assert.ok(f.game.campaign().replaying);
  f.game.campaign().cancel();
  assert.ok(f.story().available(8));
  assert.equal(f.saves.at(-1).next.story.through,7);
  assert.deepEqual(f.events.filter(Number.isFinite),[]);
  f.game.dispose();
});

test('the six independent modules agree on the handoff locations and exported entry points', async()=>{
  register(new URL('./three-alias.mjs',import.meta.url));
  const places=[FINISH,HALL,HIDEOUT,SERVICE,STATION_HOST,AUCTION];
  for (const [i,p] of places.entries()) {
    const n=i+4;
    const {start,mount}=await import('../js/welcome/story/m'+n+'/index.js');
    assert.equal(typeof mount,'function');
    assert.ok(start.label && Number.isFinite(start.h));
    const distance=Math.hypot(start.x-p.x,start.z-p.z);
    assert.ok(distance <= (n===8 ? 50 : 1), 'Mission '+n+' starts '+distance+' m away');
  }
});

test('only previously finished parts can be skipped, with a separate return to the garage',async()=>{
  const f=fixture({state:welcomeState({phase:'life',kuba:{outcome:'delivered'},next:{story:{through:7},interlude:true}})});
  assert.equal(f.story().past.skip(),false);
  f.host.past.known=()=>1;
  assert.ok(f.story().past.skip());
  assert.equal(f.saves.at(-1).next.past,1);
  assert.equal(f.story().past.skip(),false);
  assert.equal(await f.story().select('garage'),false);
  f.host.past.known=()=>2;
  assert.ok(f.story().past.skip());
  assert.equal(f.saves.at(-1).next.past,2);
  assert.ok(f.story().available('garage'));
  assert.equal(f.story().available(8),false);
  assert.deepEqual(f.events.filter(Number.isFinite),[]);
  f.game.dispose();
});

for (const ending of ['save','betray']) test('ordered checkpoints, canonical ending '+ending+' and no repeated money',async()=>{
  const f=fixture();
  for (let n=4;n<=9;n++) {
    if(n===8) {
      assert.equal(await f.story().select(8),false);
      assert.equal(f.story().past.navigate(2),false);
      assert.equal(await f.story().select('garage'),false);
      for (const part of [1,2]) {
        assert.ok(f.story().past.navigate(part));
        assert.match(f.events.at(-1), /Vaškova garáž/);
        assert.ok(!f.events.includes('past '+part));
        f.state.next.past=part; // written on return from the isolated career
        assert.equal(f.story().available(8),false);
      }
      assert.ok(await f.story().select('garage'));
      f.frame();
      f.mission.say('question','Ty','Kdo to byl?');
      assert.ok(f.events.includes('dubina/m7/question'));
      f.mission.complete();
      f.frame();
      assert.equal(f.saves.at(-1).next.returned,true);
      assert.equal(f.story().through,7);
    }
    await f.start(n);
    f.mission.complete(ending);
    f.mission.complete('betray');
    f.frame();
    assert.equal(f.story().through,n);
    assert.equal(f.story().number,undefined);
    assert.equal(f.saves.at(-1).next.story.through,n);
    assert.equal(f.saves.at(-1).next.won,true);
    assert.equal(f.saves.at(-1).kuba.paid,true);
    assert.equal(f.saves.at(-1).next.story.ending,n===9?ending:null);
  }
  assert.deepEqual(f.events.filter(Number.isFinite),ending==='save'?[]:[250000]);
  f.game.dispose();
  const g=fixture({state:f.saves.at(-1)});
  await g.start(9);
  g.mission.complete(ending==='save'?'betray':'save');
  g.frame();
  assert.deepEqual(g.events.filter(Number.isFinite),[]);
  assert.equal(g.story().ending,ending);
  assert.equal(g.saves.at(-1).next.story.through,9);
  g.game.dispose();
});
