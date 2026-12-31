import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindPremiumAccount } from '../js/premium/access.js';
import { FREE_RAIL_POLICY, canTravelByRail } from '../js/premium/rail/policy.js';
import { boardingMode } from '../js/premium/rail/boarding.js';
import * as wallet from '../js/wallet.js';
import { Tickets, CHECK_AFTER, fare } from '../js/tickets.js';
import { ticketApp, ticketScreen } from '../js/phone-tickets.js';
import { setPlayRules } from '../js/playrules.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Trains } = await import('../js/trains.js');
const { toWorld, locate, FLOOR } = await import('../js/traindeck.js');
const { service } = await import('../js/railops/services.js');
const { install } = await import('../js/premium/rail/install.js');

const origin = 'Pardubice hlavní nádraží';
const local = { id: 21, halted: false };
const express = { id: 22, halted: false, express: 10 };

// Exercise the real access module against a test response only. No account
// request leaves the test and no production code accepts a local override.
async function account(t, premium = false) {
  const uid = 'test-passenger';
  t.mock.method(globalThis, 'fetch', async url => {
    assert.equal(url, '/account/premium/status');
    return Response.json({ uid, mode: 'test', active: true, plan: 'monthly',
      serverTime: Date.now(), expiresAt: Date.now() + 60000 });
  });
  t.after(() => bindPremiumAccount(null, false));
  const set = async active => {
    await bindPremiumAccount(active ? uid : null, active);
    assert.equal(canTravelByRail(), active);
  };
  await set(premium);
  return set;
}

function world(t, extra = {}) {
  setPlayRules({ mode: 'single', freeroam: true, realistic: true });
  const charges = [], events = [];
  const tickets = new Tickets({
    pay: (n, label) => { charges.push([n, label]); return true; },
    say: event => events.push(event),
  });
  const player = { pos: { x: 25, z: -122 }, y: 0, heading: 0, grounded: true };
  const trains = new Trains({ add() {}, remove() {} }, {
    rails: [{ t: 'rail', _id: 1, p: [[-5000,0],[5000,0]] }],
    pois: [{ t: 'station', n: origin, p: [-900,7] }, { t: 'station', n: 'Kolín', p: [1200,7] }],
  }, { player, canBoard: train => tickets.canBoard(train), onBoard: train => tickets.board(train), onAlight: () => tickets.alight() });
  const ctx = {
    tickets, trains, player, game: { mode: 'play' }, graphicsApi: 'webgpu',
    career: { isFreePlay: () => true }, regionId: () => 'cz', profileKey: () => 'solo',
    isBusy: () => false, signal: new AbortController().signal, hint: assert.fail,
    express: {},
    ...extra,
  };
  tickets.baseRailMode = train => boardingMode(ctx.net, ctx.express.connection, train);
  const binding = install(ctx);
  t.after(() => binding.dispose?.());
  const screen = () => ticketScreen({ tickets, trains, ...player.pos, money: 500 });
  return { ctx, tickets, trains, player, charges, events, screen, binding };
}

function platform({ trains }, family = 'rychlik') {
  trains._ingest();
  const r = trains.routes[0], station = r.stops[0];
  const train = trains._spawn(r, station.s, 1, 0, service(family, true));
  train.s = trains.stopS(train, station);
  trains._place(train, 0);
  trains._halt(train, station, 18);
  trains._doors(train, 0);
  const frame = train.frames.find(f => f.enabled?.includes(true));
  const u = frame.spec.doors[frame.enabled.indexOf(true)];
  const door = v => toWorld(frame, u, v * frame.side);
  function walk(v) {
    Object.assign(trains.player.pos, door(v));
    trains.player.y = frame.y + FLOOR;
    trains._rideBefore();
  }
  return { train, frame, door, walk };
}

test('Free cannot use campaign cards, a replay or a missing service to unlock the train', async t => {
  await account(t);
  const { ctx, tickets, screen, binding } = world(t);
  assert.equal(FREE_RAIL_POLICY, 'premium-only');
  tickets.restore({ os:2, r:1 });
  for (const stage of ['train','drive','pickup','race','ringing','done']) {
    ctx.welcome = { campaign: () => ({ stage, replaying:true, continuation:{ number:2 } }) };
    ctx.career.replayOf = () => 'part1';
    ctx.storyTrain = () => true;
    ctx.missionActive = () => true;
    assert.equal(tickets.buy('os').reason, 'restricted');
    assert.equal(tickets.board(express), false);
    assert.deepEqual(screen().offers, []);
    assert.match(screen().status, /vlakové mise/);
  }
  tickets.baseRailMode = null;
  assert.equal(tickets.fareMode(), 'restricted');
  binding.dispose();
  assert.equal(tickets.fareMode(), 'restricted');
  assert.equal(tickets.board(local),false);
  assert.equal(tickets.buy('r').reason,'restricted');
  assert.deepEqual(tickets.snapshot(), { os:2, r:1 });
});

test('Free is barred at the door, in physics and through scripts', async t => {
  await account(t);
  const g = world(t);
  const { tickets, trains, screen } = g;
  const { train, door, frame, walk } = platform(g);
  train.express = 1;
  tickets.restore({ os:1, r:0 });
  assert.equal(tickets.buy('r').reason, 'restricted');
  assert.equal(screen().offers.length, 0);
  assert.match(screen().note, /Osobní vlak × 1/);
  assert.match(tickets.hintNear(train), /Premium/);
  assert.equal(tickets.board(train), false);
  assert.equal(trains.board(train), false);
  const p = door(1.46);
  assert.equal(trains.deck.support(p.x, p.z, Infinity), -Infinity);
  assert.equal(trains.deck.boarding(p.x, p.z), false);
  assert.equal(trains.deck.collide({ ...p }, .3, { interior:true, yLo:frame.y, yHi:frame.y+2 }), true);
  walk(.7);
  assert.equal(trains.riding, null);
  assert.equal(tickets.ride, null);
  assert.deepEqual(g.charges, []);
  assert.equal(tickets.count('os'), 1);
  g.binding.dispose();
  assert.equal(trains.board(train),false);
});

test('a saved ticket or a stamp never opens the doors to Free outside the rail mission', async t => {
  await account(t);
  const g = world(t);
  const { tickets, trains, charges, events } = g;
  const { train, walk, door } = platform(g);
  tickets.restore({ os:1, r:1 });
  train.express = 5;
  tickets.validOn = train.id;
  const p = door(2);
  assert.equal(trains.deck.boarding(p.x, p.z), false);
  walk(.7);
  assert.equal(trains.riding, null);
  assert.equal(trains.board(train), false);
  assert.equal(tickets.canBoard(local), false);
  assert.deepEqual(tickets.snapshot(), { os:1, r:1 });
  assert.deepEqual(charges, []);
  assert.deepEqual(events, []);
});

test('Premium pays the regular fare in solo and multiplayer, including relaxed worlds', async t => {
  const set = await account(t, true);
  t.after(() => { setPlayRules(null); wallet.reset(); });
  for (const online of [false, true]) {
    for (const realistic of [true, false]) {
      setPlayRules(online ? { mode:'server', world:realistic ? 'realistic' : 'relaxed' } :
        { mode:'single', freeroam:true, realistic });
      wallet.setMoney(fare('os') + fare('r'));
      const tickets = new Tickets();
      // No optional UI service, as in multiplayer. Ignore stale solo mission data.
      const connection = online ? { fare: () => 'tickets' } : undefined;
      tickets.baseRailMode = train => boardingMode(online, connection, train);
      assert.equal(tickets.board(local), false);
      assert.ok(tickets.buy('os').ok);
      assert.equal(wallet.money(),fare('r'));
      assert.equal(tickets.canBoard(express),false);
      assert.ok(tickets.buy('r').ok);
      assert.equal(wallet.money(),0);
      assert.equal(tickets.buy('os').reason,'money');
      for (const train of [local,express]) {
        assert.ok(tickets.board(train));
        assert.ok(tickets.paidRide(train));
        assert.equal(tickets.paidRide({...train}),false);
        tickets.update(CHECK_AFTER,train);
        tickets.alight();
      }
      assert.deepEqual(tickets.snapshot(),{os:0,r:0});
      await set(false);
      assert.equal(tickets.canBoard(express),false);
      assert.equal(tickets.buy('r').reason,'restricted');
      await set(true);
    }
  }
});

test('Premium boards first class with an R ticket and alights safely on expiry', async t => {
  const set = await account(t, true);
  const g = world(t);
  const { tickets, trains, charges, player, screen } = g;
  const { train, walk, door } = platform(g);
  train.express = 1;
  Object.assign(player.pos,door(3));
  assert.deepEqual(screen().offers.map(o => o.kind), ['r','os']);
  assert.ok(tickets.buy('os').ok);
  assert.match(tickets.hintNear(train), /169/);
  assert.equal(trains.board(train),false);
  walk(.8);
  assert.equal(trains.riding,null);
  assert.ok(tickets.buy('r').ok);
  walk(.8);
  assert.equal(trains.riding, train);
  assert.ok(tickets.paidRide(train));
  assert.equal(tickets.ride.state,'open');
  const first = train.frames.find(f => f.spec.role === 'first');
  Object.assign(player.pos, toWorld(first, first.spec.seats[0], 0));
  const mesh = { position: { set() {} }, rotation: {} };
  const parts = Object.fromEntries(['torso','armR','head'].map(k => [k,{ rotation:{ x:0 } }]));
  Object.assign(player, { mesh, _sit() {}, _stand() {}, _cit:{ parts } });
  trains._rideBefore();
  assert.equal(trains.seatAction, 'sit');
  assert.ok(trains.use());
  trains.posePlayer(1.3);
  assert.ok(trains.seated);
  assert.ok(screen().lines.includes('1. třída · vůz 2 od čela'));
  trains._doors(train, 1);
  trains._depart(train);
  await set(false);
  assert.equal(trains.alight(), false);
  tickets.update(45, train);
  assert.equal(tickets.ride.state, 'valid');
  assert.match(screen().status, /vystupuješ/);
  assert.equal(tickets.paidRide(train),false);
  assert.equal(screen().offers.length, 0);
  trains._halt(train, null, 2);
  assert.equal(trains.alight(), false);
  const station = train.route.stops[1];
  train.s = trains.stopS(train, station);
  trains._place(train, 0);
  trains._halt(train, station, 15);
  assert.equal(trains.alight(), false);
  trains._doors(train, 0);
  tickets.update(.1, train, () => trains.alight());
  assert.equal(trains.riding,null);
  assert.equal(locate(train.frames, player.pos.x, player.pos.z), null);
  assert.deepEqual(tickets.snapshot(), { os:1, r:0 });
  assert.deepEqual(charges, [[fare('os'),'jízdenka'], [fare('r'),'jízdenka']]);
  assert.equal(tickets.validOn, train.id);
  assert.equal(trains.board(train), false);
});

test('pending status, late verification and a stale account response cannot grant a free fare', async t => {
  const uid = 'pending-passenger';
  let release;
  t.mock.method(globalThis, 'fetch', () => new Promise(resolve => {
    release = () => resolve(Response.json({ uid, mode:'test', active:true, plan:'monthly',
      serverTime:Date.now(), expiresAt:Date.now()+60000 }));
  }));
  t.after(() => bindPremiumAccount(null,false));
  const { tickets, ctx, screen, charges } = world(t);
  const pending = bindPremiumAccount(uid,true);
  tickets.restore({os:2,r:1});
  assert.equal(tickets.board(local),false);
  assert.equal(tickets.buy('os').reason,'restricted');
  assert.deepEqual(screen().offers,[]);
  ctx.express.connection = {fare:train => !train || train === express ? 'tickets' : 'restricted'};
  assert.ok(tickets.board(express));
  ctx.express.connection = null;
  assert.equal(tickets.buy('r').reason,'restricted');
  release();
  await pending;
  assert.equal(tickets.ride.state,'open');
  tickets.update(CHECK_AFTER,express);
  assert.equal(tickets.ride.state,'valid');
  assert.deepEqual(tickets.snapshot(),{os:2,r:0});
  assert.deepEqual(charges,[]);
  tickets.alight();
  await bindPremiumAccount(null,false);
  const stale = bindPremiumAccount(uid,true);
  await bindPremiumAccount(null,false);
  release();
  await stale;
  assert.equal(tickets.board(express),false);
  assert.equal(tickets.buy('r').reason,'restricted');
});

test('restoring unused fares cannot leave a passenger riding without a boarding record', async t => {
  await account(t,true);
  const { tickets } = world(t);
  const train = {id:24, halted:false};
  tickets.restore({os:1});
  assert.ok(tickets.board(train));
  tickets.restore({os:1});
  assert.equal(tickets.paidRide(train),false);
  tickets.update(2, train, assert.fail);
  Object.assign(train,{halted:true,station:{},closed:1});
  tickets.update(1, train, assert.fail);
  train.closed = 0;
  let alighted = false;
  tickets.update(1, train, () => alighted = true);
  assert.ok(alighted);
  assert.equal(tickets.count('os'),1);
});

test('a late rejection at the threshold cancels both scripted and walking entry', async t => {
  await account(t,true);
  const g = world(t);
  const { train, walk } = platform(g);
  g.tickets.restore({r:1});
  g.trains.opts.onBoard = () => false;
  assert.equal(g.trains.board(train),false);
  walk(.8);
  assert.equal(g.trains.riding,null);
  assert.equal(g.tickets.count('r'),1);
});

test('first class directions follow the pushed train and the actual markings', async t => {
  await account(t, true);
  const g = world(t);
  const { train } = platform(g, 'regiojet');
  g.trains.riding = train;
  assert.ok(g.tickets.buy('r').ok);
  assert.ok(g.tickets.board(train));
  assert.match(g.screen().lines.at(-1), /Relax · vozy 3, 4, 5 od čela/);
  train.flip = 1;
  assert.match(g.screen().lines.at(-1), /Relax · vozy 1, 2, 3 od čela/);
});

test('an open phone rechecks every purchase even before its next refresh', async t => {
  const set = await account(t,true);
  const { ctx, tickets, charges } = world(t);
  const previous = globalThis.document;
  t.after(() => { if (previous) globalThis.document = previous; else delete globalThis.document; });
  class Element extends EventTarget {
    children = [];
    style = {};
    classList = { add() {}, remove() {}, toggle() {} };
    setAttribute() {}
    append(...items) { this.children.push(...items); }
    replaceChildren(...items) { this.children = items; }
    click() { if (!this.disabled) this.dispatchEvent(new Event('click')); }
  }
  globalThis.document = { createElement: () => new Element() };
  const app = ticketApp({ ...ctx, money: () => 500 });
  const body = new Element();
  app.build(body);
  app.refresh();
  const [, , list] = body.children;
  assert.equal(list.children.length, 2);
  assert.ok(app.key(1));
  assert.equal(tickets.count('os'), 1);
  const stale = list.children[1].children.at(-1).children.at(-1);
  await set(false);
  app.key(2);
  stale.click();
  app.refresh();
  assert.equal(list.children.length, 0);
  assert.equal(app.key(1), false);
  assert.deepEqual(tickets.snapshot(), {os:1,r:0});
  assert.deepEqual(charges,[[fare('os'),'jízdenka']]);
  await set(true);
  app.refresh();
  assert.equal(list.children.length,2);
  assert.ok(app.key(2));
  assert.equal(tickets.count('r'),1);
});
