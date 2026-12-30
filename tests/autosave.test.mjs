// Saving only at autosave points (Frank, 20 Nov 2026: "To se musí ukládat
// jenom jako na autosavy"). Each test is one rule of js/autosave.js:
//   playing, closing the tab and hiding it write nothing;
//   a mission's end writes, says "Uloženo", and a reload stands you THERE,
//   not where you were when the tab was closed;
//   the campaign writes nothing before its end, and its end is a point;
//   'sleep' is a point already (for the flat that comes later), as is a completed clothing change;
//   a save from before the points forgets where the tab was closed.
import test, { mock } from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));

// ---- a browser thin enough for js/career.js (as in fix-game.test.mjs) -------
// ...with one difference: every listener added to window or document is kept,
// so the test can close the tab the way a browser does and see what it writes.
const disk = new Map();
Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: {
  getItem: (k) => (disk.has(k) ? disk.get(k) : null),
  setItem: (k, v) => { disk.set(k, String(v)); },
  removeItem: (k) => { disk.delete(k); },
} });
const said = [];
const listeners = [];
const dom = new Proxy(function () {}, {
  get: (t, k) => (k === Symbol.toPrimitive ? () => '' : k === Symbol.iterator ? function* () {} : k === 'length' ? 0
    : k === 'addEventListener' ? (type, fn) => listeners.push([type, fn])
    : k === 'hidden' ? true : dom),
  set: (t, k, v) => { if ((k === 'textContent' || k === 'innerHTML') && typeof v === 'string') said.push(v); return true; },
  apply: () => dom, construct: () => dom,
});
globalThis.document = dom;
globalThis.window = dom;

let clock = 0;
mock.timers.enable({ apis: ['setTimeout'] });
Object.defineProperty(globalThis.performance, 'now', { configurable: true, value: () => clock });
const flushToasts = () => { for (let i = 0; i < 6; i++) { clock += 60000; mock.timers.tick(400); } };

/** Close the tab: everything a browser fires on the way out, in its order. */
function quit() {
  for (const type of ['visibilitychange', 'beforeunload', 'pagehide', 'freeze', 'unload'])
    for (const [t, fn] of listeners) if (t === type) { try { fn({ type, persisted: false }); } catch { /* not ours */ } }
}

const { SAVE_KEY, FREE_SAVE_KEY, parse } = await import('../js/savegame.js');
const { POINTS, isPoint, notice, PART_ONE_END } = await import('../js/autosave.js');
const wallet = await import('../js/wallet.js');
const vitals = await import('../js/vitals.js');
const wanted = await import('../js/wanted.js');

const host = () => ({ game: { mode: 'play', car: null }, input: { keys: new Set(), onKey(code) { this.keys.add(code); } }, parked: [], parkedFleet: [],
  player: { pos: { x: 10, z: 20 }, heading: 0, y: 0, grounded: true }, world: { city: { pois: [], paved: [] } },
  vehicles: { add: (kind, x, z, heading, color) => ({ kind, x, z, heading, color }), remove() {} } });
const onDisk = () => JSON.parse(disk.get(SAVE_KEY));
let loads = 0;
/** A page load: a fresh copy of career.js reads the save and stands you where it says. */
async function session(choice = { mode: 'single' }) {
  wanted.clear(); vitals.reset(); wallet.setMoney(wallet.START);
  const c = await import('../js/career.js?autosave=' + (++loads));
  c.choose(choice);
  const h = host();
  const sp = c.startPoint();
  await c.spawn(h.player, {});
  h.minimap = {};
  h.worldMap = {};
  h.world.city.pois.push({ t: 'fuel', p: [h.player.pos.x, h.player.pos.z] });
  c.attach(h);
  flushToasts();
  said.length = 0;
  c.update(1 / 60);              // the first step applies the save
  return { c, h, sp };
}
const play = (c, h, s, walk = 0) => {
  for (let i = 0; i < s * 60; i++) { h.player.pos.x += walk / 60; c.update(1 / 60); }
};

test('free play skips the story and saves separately, including after a region handover', async () => {
  disk.clear();
  const campaign = JSON.stringify({ v: 3, savedAt: 1234, money: 65000, point: 'mission',
    prologue: 'done', pos: { x: -95668, z: -6192, h: 0 } });
  disk.set(SAVE_KEY, campaign);
  const { c, h, sp } = await session({ mode: 'single', freeroam: true, start: 'brno' });
  assert.equal(sp.place.id, 'brno');
  assert.equal(c.activeStory(), null);
  assert.equal(c.nextPart(), null);
  assert.ok(c.debug.onboarding.done);
  assert.equal(c.debug.store.key, FREE_SAVE_KEY);
  assert.equal(disk.has(FREE_SAVE_KEY), false);
  const to = { x: sp.x + 800, z: sp.z };
  Object.assign(h.player.pos, to);
  assert.ok(c.autosave('clothing'));
  const roam = JSON.parse(disk.get(FREE_SAVE_KEY));
  assert.equal(roam.money, wallet.money());
  assert.equal('jobs' in roam, false);
  assert.equal(disk.get(SAVE_KEY), campaign);
  const resume = await session(c.live().choice);
  assert.equal(resume.sp.x, to.x);
  assert.equal(resume.c.debug.store.key, FREE_SAVE_KEY);
  assert.equal(resume.c.activeStory(), null);
  assert.equal(wallet.money(), roam.money);
  const story = await session({ mode: 'single', campaign: true, start: null });
  assert.equal(story.sp.x, -95668);
  assert.equal(story.c.nextPart().id, 'part2');
  assert.equal(wallet.money(), 65000);
  assert.equal(disk.get(SAVE_KEY), campaign);
});

test('old jobs cannot resume or mark either map, while pumps and story progress remain', async () => {
  const { MARK_COLOR } = await import('../js/mapmarks.js');
  for (const kind of ['taxi', 'courier', 'haul']) {
    disk.clear();
    disk.set(SAVE_KEY, JSON.stringify({ v: 3, savedAt: 1234, money: 65000,
      prologue: 'done', pos: { x: 254.5, z: -103.6, h: 0 }, onb: { step: 3 },
      jobs: { active: { state: 'toPickup', job: { id: 'legacy', kind,
        from: { x: 254, z: -104 }, to: { x: 800, z: 100 }, distM: 600 } } } }));
    const { c, h } = await session();
    play(c, h, 2);
    assert.ok(c.debug.onboarding.done);
    assert.equal(c.nextPart().id, 'part2');
    assert.equal(wallet.money(), 65000);
    assert.equal(h.input.keys.has('KeyJ'), false);
    assert.equal('jobs' in c.debug.snapshot(), false);
    assert.equal(kind in MARK_COLOR, false);
    for (const map of [h.minimap, h.worldMap]) {
      assert.ok(map.markers.some(m => m.kind === 'fuel'));
      assert.ok(!map.markers.some(m => ['taxi', 'courier', 'haul'].includes(m.kind)));
    }
  }
});

test('free play defaults to realistic, preserves both choices on flights and clears wanted on opt-out', async () => {
  disk.clear();
  const free = { mode: 'single', freeroam: true, start: 'brno' };
  const hard = await session(free);
  assert.equal(hard.c.live().choice.realistic, true);
  assert.equal(wallet.canPay(20000), false);
  wanted.add(70, 'krádež');
  assert.ok(hard.c.autosave('mission'));
  const paidTrip = await session(hard.c.live().choice);
  assert.ok(wanted.stars() > 0);
  assert.equal(wallet.canPay(20000), false);
  const easy = await session({ ...free, realistic: false });
  assert.equal(wanted.stars(), 0);
  assert.equal(wallet.canPay(20000), true);
  const freeTrip = await session(easy.c.live().choice);
  assert.equal(freeTrip.c.live().choice.realistic, false);
  assert.equal(wallet.canPay(20000), true);
  assert.equal(wanted.add(80, 'krádež'), 0);
  await session({ mode: 'server', freeroam: true });
  assert.equal(wallet.canPay(20000), false);
  assert.ok(wanted.add(80, 'krádež') > 0);
  disk.clear();
});

test('play and quitting write nothing; a mission\'s end does, and a reload stands you there', async () => {
  disk.clear();
  let { c, h } = await session();
  wallet.setMoney(7300);
  play(c, h, 90, 1.4);           // a minute and a half of walking: no timer writes
  quit();
  assert.equal(disk.has(SAVE_KEY), false, 'the game was written without an autosave point');

  // the mission is over, the player stands where its last scene left him
  Object.assign(h.player.pos, { x: 1200, z: 1448 });
  h.player.heading = -Math.PI / 2; h.player.y = 225.5;
  const money = wallet.money();
  assert.equal(c.autosave('mission'), true);
  const s = onDisk();
  assert.equal(s.point, 'mission');
  assert.equal(s.money, money);
  assert.deepEqual([s.pos.x, s.pos.z, s.pos.y], [1200, 1448, 225.5], 'the point took last frame\'s spot, not this one');
  flushToasts();
  assert.ok(said.includes('Uloženo'), 'no "Uloženo" at the autosave point');
  assert.ok(said.includes('Mise splněna'));
  assert.ok(!said.join(' ').includes(String.fromCharCode(0x2014)), 'an em dash in UI text');

  // and then he carries on: earns, walks off, hides the tab, closes it
  const written = disk.get(SAVE_KEY);
  wallet.setMoney(99000);
  play(c, h, 45, 3);
  quit();
  assert.equal(disk.get(SAVE_KEY), written, 'quitting moved the save');

  let sp;
  ({ c, h, sp } = await session());
  assert.equal(sp.saved, true);
  assert.deepEqual([h.player.pos.x, h.player.pos.z], [1200, 1448], 'the reload stood him where he quit, not at the point');
  assert.equal(wallet.money(), money, 'money made after the point survived the reload');
  assert.ok(said.some((t) => t.includes('od posledního uložení')));
});

test('the campaign writes nothing before its end, and its end is the mission point', async () => {
  disk.clear();
  const campaign = { mode: 'single', start: 'pardubice' };
  let { c, h } = await session(campaign);
  assert.equal(c.activeStory(), 'bridge');
  for (const stage of ['station', 'coach', 'arrival', 'forecourt']) {
    c.checkpointStory(stage);
    play(c, h, 5, 2);
    assert.equal(c.autosave('mission'), false, 'an autosave in the middle of ' + stage);
  }
  quit();
  assert.equal(disk.has(SAVE_KEY), false, 'a chapter of the campaign was saved');

  // part one ends at Vašek's door (js/prologue-parking.js): that is the point
  Object.assign(h.player.pos, { x: 1213, z: 1448 });
  c.checkpointStory('done');
  assert.equal(onDisk().prologue, 'done');
  assert.equal(onDisk().point, 'mission');
  assert.deepEqual([onDisk().pos.x, onDisk().pos.z], [1213, 1448]);

  play(c, h, 30, 4);
  quit();
  ({ c, h } = await session(campaign));
  assert.equal(c.activeStory(), 'done', 'the finished campaign started again');
  assert.deepEqual([h.player.pos.x, h.player.pos.z], [1213, 1448]);

  // part two (js/heist.js) waits at its start by Vašek's door (Frank, 25 Nov
  // 2026: a part never begins by itself); once started nothing is written while
  // it runs, and its end is the next mission point
  assert.equal(c.heistPending(), false, 'part two started by itself');
  assert.equal(c.nextPart()?.id, 'part2');
  assert.deepEqual(c.beginPart('part2'), { x: 1213.6, z: 1448, h: -Math.PI / 2 });
  assert.equal(c.heistPending(), true);
  play(c, h, 10, 3);
  assert.equal(c.autosave('mission'), false, 'an autosave in the middle of part two');
  assert.equal(onDisk().heist, null);
  Object.assign(h.player.pos, { x: 2400, z: -900 });
  c.completeHeist();
  assert.equal(onDisk().heist, 'done');
  assert.equal(onDisk().point, 'mission');
  assert.deepEqual([onDisk().pos.x, onDisk().pos.z], [2400, -900]);
});

test('autosave after a mission, sleep, outfit change, haircut or port transaction', async () => {
  assert.deepEqual(Object.keys(POINTS), ['clothing', 'haircut', 'mission', 'sleep', 'ventures', 'homes', 'equipment']);
  for (const p of Object.keys(POINTS)) {
    assert.equal(isPoint(p), true);
    const n = notice(p);
    assert.equal(n.text, 'Uloženo');
    assert.ok(n.sub && !n.sub.includes(String.fromCharCode(0x2014)), p);
  }
  for (const p of ['quit', 'pagehide', 'timer', '', 'toString', '__proto__', null, undefined, 3]) assert.equal(isPoint(p), false, String(p));

  disk.clear();
  const { c, h } = await session();
  for (const p of ['quit', 'timer', 'toString', undefined]) assert.equal(c.autosave(p), false, String(p));
  assert.equal(disk.has(SAVE_KEY), false, 'a point that is not one wrote the save');
  // the flat is not built yet; its bed will make exactly this call
  Object.assign(h.player.pos, { x: 300, z: -40 });
  assert.equal(c.autosave('sleep'), true);
  assert.equal(onDisk().point, 'sleep');
  flushToasts();
  assert.ok(said.includes('Vyspal ses doma'));
});

test('a save from before the points forgets where the tab was closed, and keeps the rest', async () => {
  const v2 = (extra) => JSON.stringify({ v: 2, money: 41000, played: 3600, tod: 0.83,
    pos: { x: 640.2, z: -310.4, h: 2 }, car: { kind: 'fabia', color: 0x3a63a8, x: 700, z: -300, h: 0 },
    stats: { jobsCourier: 9 }, ...extra });
  // part one finished: back at its end, where a mission point would have left him
  const done = parse(v2({ prologue: 'done' }));
  assert.equal(done.ok, true);
  assert.equal(done.migrated, true);
  assert.deepEqual(done.state.pos, { x: 1213.7, z: 1448, h: -1.571 });
  assert.equal(done.state.tod, null, 'the hour the tab was closed came back');
  assert.equal(done.state.point, '');
  assert.equal(done.state.money, 41000);
  assert.equal(done.state.car.kind, 'fabia');
  assert.equal(done.state.stats.jobsCourier, 9);
  // never in the campaign (an older player, co-op): the square of the city
  assert.equal(parse(v2({})).state.pos, null);
  // written on the death card: that spot is the hospital, and the bill is open
  const card = parse(v2({ owed: { stars: 2 } }));
  assert.deepEqual(card.state.pos, { x: 640.2, z: -310.4, h: 2 });
  assert.deepEqual(card.state.owed, { stars: 2 });
  // a point that is not one, hand-edited in, reads as none
  assert.equal(parse(JSON.stringify({ v: 3, point: 'quit' })).state.point, '');

  // PART_ONE_END is where js/prologue-parking.js stands him when part one ends
  const { doorAt } = await import('../js/prologue-house.js');
  const door = doorAt(0, -1.8);
  assert.ok(Math.abs(door.x - PART_ONE_END.x) < 1e-9 && Math.abs(door.z - PART_ONE_END.z) < 1e-9, JSON.stringify(door));
});

// Take the same route as the on-screen purchase, including the closed curtain.
import { fittingWalk } from '../js/stores/fitting-walk.js';
import { seller } from '../js/stores/clothing.js';
import { togglePiece } from '../js/characters/clothes.js';

function tryAndBuy(c,h,piece) {
  Object.assign(h.player.pos,{x:1645.4,z:880});
  h.world.walkY=()=>h.player.y;
  const shop=seller(h.player,h.world);
  assert.equal(shop.name,'KiK');
  const worn=c.closet().worn, visit=fittingWalk(worn,shop);
  const wait=phase=>{
    for(let i=0;i<120 && visit.phase!==phase;i++)visit.step(.05);
    assert.equal(visit.phase,phase);
  };
  wait('walk');
  assert.match(c.dress(piece,visit),/kabince/);
  visit.guide();
  for(let i=0;i<110&&visit.walking;i++)visit.step(.05);
  visit.use();
  wait('pose');
  assert.ok(visit.tryOn(togglePiece(worn,piece)));
  visit.step(.05);
  assert.match(c.dress(piece,visit),/kabince/);
  wait('pose');
  return c.dress(piece,visit);
}

test('outfits and payments persist together, independently per owner and ruleset',async()=>{
  disk.clear();
  const {garments}=await import('../js/characters/clothes.js');
  const coat=garments[7], scarf=garments[10];
  const choice={mode:'single',freeroam:true,realistic:true,start:'pardubice'};
  const {c,h}=await session(choice);
  Object.assign(h.player,{canReskin:()=>true,reskin(){}});
  assert.ok(c.dress(coat,false));
  assert.match(c.dress(coat,true),/kabince/);
  wallet.setMoney(10);
  assert.ok(tryAndBuy(c,h,coat));
  assert.equal(wallet.money(),10);
  assert.equal(c.closet().owned,0);
  wallet.setMoney(1500);
  assert.equal(tryAndBuy(c,h,coat),'');
  assert.equal(tryAndBuy(c,h,scarf),'');
  assert.equal(c.dress(coat,false),'');
  assert.equal(wallet.money(),1500-coat.price-scarf.price);
  const loaded=await session(choice);
  assert.deepEqual(loaded.c.closet(),{owned:coat.bit|scarf.bit,worn:scarf.bit});
  assert.equal(wallet.money(),1500-coat.price-scarf.price);
  const free=await session({...choice,realistic:false});
  assert.equal(free.c.closet().owned,0);
  play(free.c,free.h,1,1);
  Object.assign(free.h.player,{canReskin:()=>true,reskin(){}});
  assert.equal(tryAndBuy(free.c,free.h,garments[2]),'');
  assert.equal(wallet.money(),1500-coat.price-scarf.price);
  assert.equal((await session(choice)).c.closet().owned,coat.bit|scarf.bit);
  const mp={mode:'server',world:'realistic',uid:'p1'};
  const online=await session(mp);
  Object.assign(online.h.player,{canReskin:()=>true,reskin(){}});
  assert.equal(tryAndBuy(online.c,online.h,coat),'');
  assert.equal((await session({...mp,uid:'p2'})).c.closet().owned,0);
  assert.equal((await session(mp)).c.closet().worn,coat.bit);
});

test('a failed clothing save keeps the purchase and payment out of the game',async()=>{
  disk.clear();
  const {garments}=await import('../js/characters/clothes.js');
  const {c,h}=await session({mode:'single',freeroam:true,realistic:true});
  Object.assign(h.player,{canReskin:()=>true,reskin(){assert.fail('unexpected reskin');}});
  disk.set(FREE_SAVE_KEY,JSON.stringify({v:9999}));
  const balance=wallet.money();
  assert.match(tryAndBuy(c,h,garments[0]),/zrušena/);
  assert.deepEqual(c.closet(),{owned:0,worn:0});
  assert.equal(wallet.money(),balance);
  assert.equal(JSON.parse(disk.get(FREE_SAVE_KEY)).v,9999);
});

test('winter integration pauses on load or menu, warms up in a car or room, and resumes outdoors',async()=>{
  disk.clear();
  const c=await import('../js/career.js');
  const {climate}=await import('../js/climate.js');
  const {winterStep}=await import('../js/characters/winter.js');
  const h=host();
  h.player._cit={human:true};
  h.player.canReskin=()=>true;
  h.world.interiors={modelAt:()=>null};
  c.choose({mode:'single',freeroam:true,realistic:true});
  h.minimap = {};
  h.worldMap = {};
  h.world.city.pois.push({ t: 'fuel', p: [h.player.pos.x, h.player.pos.z] });
  c.attach(h);
  c.update(.05);
  const old=globalThis.document, bare=climate.bare;
  let loading=true;
  const badges=[];
  globalThis.document={body:{append:el=>badges.push(el)},getElementById:()=>loading,
    createElement:()=>({setAttribute(){},style:{getPropertyValue(){},setProperty(){}}})};
  try {
    vitals.restore({hp:100,energy:100,armour:50});
    climate.bare=true;
    const run=(seconds,paused=false,car=null)=>{
      for(let i=0;i<seconds*20;i++)winterStep(.05,h.player,h.world,paused,car);
    };
    run(130);
    loading=false;
    run(130,true);
    run(130,false,{kind:'sedan'});
    h.world.interiors.modelAt=()=>({});
    run(130);
    assert.equal(vitals.hp(),100);
    h.world.interiors.modelAt=()=>null;
    run(22);
    assert.equal(badges[1].hidden,false);
    assert.match(badges[1].textContent,/Je ti zima/);
    run(95);
    const hp=vitals.hp();
    assert.ok(hp<100);
    run(30,false,{kind:'sedan'});
    assert.equal(vitals.hp(),hp);
    assert.equal(badges[1].hidden,true);
    run(10);
    climate.bare=false;
    run(180);
    assert.equal(vitals.hp(),hp);
  } finally {globalThis.document=old;climate.bare=bare;}
});

test('a haircut commits together with the solo save or the versioned profile',async()=>{
  disk.clear();
  const {readFileSync}=await import('node:fs');
  const {setCatalog}=await import('../js/characters/cast.js');
  const {saveMyLook,loadMyLook}=await import('../js/characters/appearance.js');
  setCatalog(JSON.parse(readFileSync(new URL('../public/assets/people/manifest.json',import.meta.url))).avatars);
  const {c,h}=await session({mode:'single',freeroam:true});
  h.player.canReskin=()=>true;
  saveMyLook('1-m01-m01');
  disk.set(FREE_SAVE_KEY,JSON.stringify({v:9999}));
  assert.equal(await c.saveHaircut('2-m01-m01-wave'),false);
  assert.equal(loadMyLook(),'1-m01-m01');
  assert.equal(JSON.parse(disk.get(FREE_SAVE_KEY)).v,9999);
  disk.delete(FREE_SAVE_KEY);
  const solo=await session({mode:'single',freeroam:true});
  solo.h.player.canReskin=()=>true;
  assert.equal(await solo.c.saveHaircut('2-m01-m01-wave'),true);
  const save=JSON.parse(disk.get(FREE_SAVE_KEY));
  assert.equal(save.look,'2-m01-m01-wave');
  assert.equal(save.point,'haircut');
  const net=await session({mode:'server',uid:'p1',world:'relaxed',version:7});
  net.h.player.canReskin=()=>true;
  await assert.rejects(net.c.saveHaircut('2-f01-f01-crop',async()=>{throw Error('conflict');}),/conflict/);
  assert.equal(net.c.live().choice.version,7);
  assert.equal(await net.c.saveHaircut('2-f01-f01-crop',async(version,look)=>{
    assert.equal(version,7);
    assert.equal(look,'2-f01-f01-crop');
    return {version:8,look};
  }),true);
  assert.equal(net.c.live().choice.version,8);
  assert.equal(loadMyLook(),save.look);
  assert.deepEqual(JSON.parse(disk.get(FREE_SAVE_KEY)),save);
});

test('a returning customer can use the salon once the saved deck is present',async()=>{
  disk.clear();
  disk.set(FREE_SAVE_KEY,JSON.stringify({v:3,point:'haircut',savedAt:1234,
    pos:{x:929.54,z:-518.5,y:226.76,h:1.76},look:'2-m01-m01-wave'}));
  const {c,h}=await session({mode:'single',freeroam:true});
  h.player.canReskin=()=>true;
  h.world.interiors={palac:{covered:()=>true,floor:()=>221.56}};
  c.update(1/60);
  assert.equal(c.canDress(),false);
  h.world.interiors.palac.floor=()=>226.76;
  c.update(1/60);
  assert.equal(c.canDress(),true);
  assert.equal(h.player.y,226.76);
});
