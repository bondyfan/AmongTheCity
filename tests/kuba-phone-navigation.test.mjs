import test from 'node:test';
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { createWelcome } from '../js/welcome/flow.js';
import { welcomeState } from '../js/savegame.js';
import { storyStart } from '../js/welcome/story/starts.js';
import { PAVEMENT, STATION } from '../js/welcome/kuba/route.js';
import { STATION_HOST } from '../js/welcome/station-meet.js';
import { start as cars } from '../js/welcome/story/m2/drive/site.js';

const css = registerHooks({ load(url, context, next) {
  return url.endsWith('/css/phone-home.css') ? {format:'module',source:'',shortCircuit:true} : next(url,context);
} });
const { makePhoneHome } = await import('../js/phone-home.js');
css.deregister();

// Render the real Campaigns and Messages handlers, including the live
// lookup on click. Only the phone shell and its DOM are replaced.
function buttons(host, campaign, app, extra) {
  const found = new Map();
  function element(tag) {
    return {
      classList:{add(){}}, append(){}, replaceChildren(){}, setAttribute(){},
      addEventListener(event, fn) {
        if (tag === 'button' && event === 'click') found.set(this.textContent,fn);
      },
    };
  }
  host.phone.isOpen = true;
  host.phone.show = screen => { screen.build(element()); screen.refresh(); };
  const home = makePhoneHome({phone:host.phone,campaign,...extra});
  globalThis.document = {createElement:element};
  try { home.key(app); }
  finally { delete globalThis.document; }
  return label => {
    assert.ok(found.has(label),label+' in '+[...found.keys()]);
    found.get(label)();
  };
}

function fixture(t, phase, next, free) {
  const state = welcomeState({phase,next,kuba:phase==='explore' ? {outcome:'missed'} : {outcome:'delivered',paid:true}});
  const events = [];
  const host = {
    game:{}, player:{pos:{x:512,z:-520}},
    phone:{setHome(){},close(){this.isOpen=false;}},
    worldMap:{setWaypoint(x,z){this.waypoint=x==null?null:{x,z};}},
    past:{known:()=>0,start(part){events.push('memory '+part);return true;}},
    wanted:{stars:()=>0,onStars(){events.push('police');}},
    hint(text){host.lastHint=text;},
  };
  const story = {};
  for (const n of [2,4,5,6,7,8,9,'garage']) {
    story[n==='garage'?'./m7/return.js':'./m'+n+'/index.js'] = async () => ({
      start:storyStart(host,n),
      mount(ctx,api) {
        events.push('mount '+n);
        api.target({x:471,z:293},'Další cíl');
        return {dispose(){events.push('dispose '+n);}};
      },
    });
  }
  const game = createWelcome(host,{state,modules:{story},free,active:()=>!host.phone.isOpen,ready:()=>true,
    save(){events.push('save');return true;}});
  t.after(()=>game.dispose());
  const frame = () => game.update(.016);
  frame();
  const campaign = () => game.campaign();
  function route(label,at,app=2) {
    const before = structuredClone([state,host.player.pos,events]);
    buttons(host,campaign,app)(label);
    assert.equal(host.phone.isOpen,false);
    assert.deepEqual(host.worldMap.waypoint,{x:at.x,z:at.z});
    assert.deepEqual([state,host.player.pos,events],before);
    assert.equal(campaign().continuation?.number,undefined);
  }
  async function arrive(at) {
    host.player.pos={x:at.x,z:at.z};
    frame();
    await Promise.resolve();
    frame();
    assert.deepEqual(events,[]);
  }
  return {game,campaign,host,state,events,frame,route,arrive};
}

for (const free of [undefined,{opening:null}]) {
  test('M1 from a missed call and M3 at the organizer, '+(free?'free character':'welcome'),t=>{
    const f=fixture(t,'explore',{},free);
    f.route('Navigovat ke Kubovi',PAVEMENT,3);
    f.route('Navigovat ke Kubovi',PAVEMENT);
    const g=fixture(t,'station',{transfer:'done'},free);
    g.route('Navigovat k pořadateli',STATION_HOST);
    g.route('Navigovat k pořadateli',STATION_HOST,3);
    g.route('Navigovat na začátek mise 2',STATION);
  });
}

for (const transfer of ['train','drive']) {
  test('M2 '+transfer+' from Messages and Campaigns waits for interaction even at the pin',async t=>{
    const f=fixture(t,'station',{transfer});
    const at=transfer==='train'?STATION:cars;
    const label=transfer==='train'?'Navigovat ke Kubovi na hlavák':'Navigovat k autům v Přelouči';
    const stale=f.campaign().train;
    f.route(label,at,3);
    f.frame();
    assert.equal(f.game.use(),false);
    await f.arrive(at);
    f.route(label,at);
    f.frame();
    assert.deepEqual(f.events,[]);
    assert.ok(f.game.use());
    await Promise.resolve();
    f.frame();
    assert.deepEqual(f.events,['police','mount 2']);
    assert.equal(stale(),false);
    f.host.worldMap.setWaypoint(2,3);
    buttons(f.host,f.campaign,2)('Obnovit navigaci');
    assert.deepEqual(f.host.worldMap.waypoint,{x:471,z:293});
    buttons(f.host,f.campaign,2)('Ukončit misi');
    assert.deepEqual(f.host.worldMap.waypoint,{x:2,z:3});
    assert.equal(f.campaign().stage,'train');
    assert.deepEqual(f.events,['police','mount 2','dispose 2']);
  });
}

test('completed campaign directs every replay to its start without touching the result',t=>{
  const f=fixture(t,'life',{story:{through:9,ending:'save'},interlude:true,past:2,returned:true,trainReturn:true});
  f.route('Navigovat k Paláci · opakovat odvoz',PAVEMENT);
  f.route('Navigovat k autům v Přelouči',cars);
  for (const [id,label] of [[4,'Ještě jeden odvoz'],[5,'Noční směna'],[6,'Ani hnout'],[7,'Cos mi neřekl?'],
    ['7A','Poslední vlak'],['7B','Pod Kunětickou horou'],[8,'Návnada'],[9,'Poslední sázka']])
    f.route(id+'. '+label,storyStart(f.host,id));
  f.route('Zpátky u Vaška',storyStart(f.host,'garage'));
  assert.deepEqual(f.events,[]);
});

for (const past of [0,1,2]) {
  test('memory checkpoint '+past+' waits at the present-day garage',async t=>{
    const f=fixture(t,'life',{story:{through:7},interlude:true,past});
    const story=f.campaign().continuation;
    assert.equal(story.navigate(8),false);
    if (!past) assert.equal(story.past.navigate(2),false);
    if (past<2) assert.equal(story.navigate('garage'),false);
    const at=storyStart(f.host,'garage');
    const label=past===2?'Navigovat k Vaškovi':'Navigovat k Vaškově garáži';
    f.route(label,at);
    await f.arrive(at);
    f.route(label,at);
    assert.ok(f.game.use());
    await Promise.resolve();
    f.frame();
    assert.deepEqual(f.events,past===2 ? ['police','mount garage'] : ['memory '+(past+1)]);
  });
}

test('unavailable campaign and standalone Kolín chapters use separate phone actions',()=>{
  const host={phone:{setHome(){}}}, places=[];
  const empty=buttons(host,()=>null,2,{classic:()=>null});
  assert.throws(()=>empty('Navigovat ke Kubovi'));
  const pick=buttons(host,()=>null,2,{
    classic:()=>[{id:'part1',done:true},{id:'part2',done:false}],
    navigateClassic:id=>places.push(id),
  });
  pick('Navigovat na start opakování');
  pick('Navigovat na start');
  assert.deepEqual(places,['part1','part2']);
});
