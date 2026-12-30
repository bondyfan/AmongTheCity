import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindPremiumAccount } from '../js/premium/access.js';
import { FREE_RAIL_POLICY, canTravelByRail } from '../js/premium/rail/policy.js';
import { connectRail } from '../js/premium/rail/service.js';
import { Tickets, CHECK_AFTER, fare } from '../js/tickets.js';
import { ticketApp, ticketScreen } from '../js/phone-tickets.js';
import { setPlayRules } from '../js/playrules.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { Trains } = await import('../js/trains.js');
const { toWorld, locate, FLOOR } = await import('../js/traindeck.js');
const { service } = await import('../js/railops/services.js');
const { install } = await import('../js/premium/rail/install.js');
const { railDestinations, bindJourney } = await import('../js/premium/travel/journey.js');

const only = 'premium-only';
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

function world(t, policy, extra = {}) {
  setPlayRules({ mode: 'single', freeroam: true, realistic: true });
  const charges = [], events = [], selected = [];
  const tickets = new Tickets({
    pay: (n, label) => { charges.push([n, label]); return true; },
    say: event => events.push(event),
  });
  const player = { pos: { x: 25, z: -122 }, y: 0, heading: 0, grounded: true };
  const trains = new Trains({ add() {}, remove() {} }, {
    rails: [{ t: 'rail', _id: 1, p: [[-5000,0],[5000,0]] }],
    pois: [{ t: 'station', n: origin, p: [-900,7] }, { t: 'station', n: 'Kolín', p: [1200,7] }],
  }, { player, onBoard: train => tickets.board(train), onAlight: () => tickets.alight() });
  const ctx = {
    tickets, trains, player, game: { mode: 'play' }, graphicsApi: 'webgpu',
    career: { isFreePlay: () => true }, regionId: () => 'cz', profileKey: () => 'solo',
    isBusy: () => false, signal: new AbortController().signal, hint: assert.fail,
    phone: { close: () => selected.push('close') },
    express: { skip: async () => { selected.push('skip'); return true; } },
    ...extra,
  };
  const deps = { railDestinations, requestTrip: async d => { selected.push(d); return true; },
    offerPremium: (...args) => selected.push(args) };
  const binding = policy ? connectRail(ctx, deps, policy) : install(ctx);
  t.after(() => binding.dispose?.());
  const screen = () => ticketScreen({ tickets, trains, ...player.pos, money: 500 });
  return { ctx, tickets, trains, player, charges, events, selected, screen, binding };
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

test('campaign keeps ordinary fares, relaxed rules and ticket stocks', async t => {
  await account(t);
  const { tickets, screen, charges } = world(t, only, {storyTrain:()=>true});
  assert.equal(FREE_RAIL_POLICY, 'premium-only');
  assert.deepEqual(screen().offers.map(o => o.kind), ['os', 'r']);
  assert.ok(tickets.canBoard(express));
  assert.ok(tickets.buy('os').ok);
  tickets.board(local);
  tickets.update(CHECK_AFTER, local);
  assert.deepEqual(charges, [[fare('os'), 'jízdenka']]);
  assert.equal(tickets.count('os'), 0);
  tickets.alight();
  setPlayRules({ mode:'single', freeroam:true, realistic:false });
  tickets.restore({ os:2, r:1 });
  tickets.board(express);
  tickets.update(20, express);
  assert.equal(tickets.ride.state, 'valid');
  assert.deepEqual(tickets.snapshot(), { os:2, r:1 });
  assert.equal(screen().offers.length, 0);
  assert.match(screen().status, /zdarma/);
});

test('premium-only denies only fresh boarding at the door, in physics and through scripts', async t => {
  await account(t);
  const g = world(t, only);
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
  assert.ok(trains.board(train));
});

test('a saved fare never opens the doors outside a campaign', async t => {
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

test('the mission, its continuation and the story stay independent of the free-play switch', async t => {
  await account(t);
  const { ctx, tickets, screen, trains, charges } = world(t, only);
  for (const card of [{ stage:'pickup' }, { stage:'drive' }, { replaying:true }, { continuation:{ number:7 } }]) {
    ctx.welcome = { campaign: () => card };
    assert.ok(tickets.canBoard(local));
    assert.deepEqual(screen().actions, []);
  }
  ctx.welcome = null;
  ctx.storyTrain = () => true;
  assert.ok(tickets.canBoard(local));
  ctx.storyTrain = () => false;
  ctx.missionActive = () => true;
  assert.equal(tickets.canBoard(express),false);
  ctx.storyTrain = () => true;
  tickets.board(express);
  ctx.storyTrain = () => false;
  trains.riding = express;
  ctx.missionActive = () => false;
  assert.deepEqual(screen().offers.map(x => x.kind), ['r']);
  assert.equal(tickets.buy('os').reason, 'restricted');
  assert.ok(tickets.buy('r').ok);
  assert.equal(tickets.buy('r').reason, 'restricted');
  tickets.update(8, express);
  assert.deepEqual(charges, [[fare('r'), 'jízdenka']]);
  tickets.alight();
  trains.riding = null;
  assert.equal(tickets.canBoard(local), false);
  ctx.net = {};
  assert.equal(tickets.fareMode(), 'restricted');
  assert.deepEqual(screen().actions, []);
});

test('Premium covers first class, expiry and a safe exit without marking a ticket', async t => {
  const set = await account(t, true);
  const g = world(t, only);
  const { tickets, trains, charges, player, screen } = g;
  tickets.restore({ os:2, r:0 });
  const { train, walk } = platform(g);
  train.express = 1;
  assert.equal(tickets.buy('os').reason, 'free');
  assert.match(tickets.hintNear(train), /1\. třídě/);
  walk(.8);
  assert.equal(trains.riding, train);
  assert.equal(tickets.ride.pass, true);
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
  assert.match(screen().status, /až do vystoupení/);
  assert.equal(screen().offers.length, 0);
  trains._halt(train, null, 2);
  assert.equal(trains.alight(), false);
  const station = train.route.stops[1];
  train.s = trains.stopS(train, station);
  trains._place(train, 0);
  trains._halt(train, station, 15);
  assert.equal(trains.alight(), false);
  trains._doors(train, 0);
  assert.ok(trains.alight());
  assert.equal(locate(train.frames, player.pos.x, player.pos.z), null);
  assert.deepEqual(tickets.snapshot(), { os:2, r:0 });
  assert.deepEqual(charges, []);
  assert.equal(tickets.validOn, null);
  assert.equal(trains.board(train), false);
});

test('a verified pass before inspection protects held tickets, including after logout', async t => {
  const set = await account(t);
  const { tickets, charges, ctx } = world(t);
  tickets.restore({ os:2, r:1 });
  ctx.storyTrain = () => true;
  tickets.board(local);
  ctx.storyTrain = () => false;
  await set(true);
  assert.ok(tickets.ride.pass);
  await set(false);
  tickets.update(20, local);
  assert.deepEqual(charges, []);
  assert.deepEqual(tickets.snapshot(), { os:2, r:1 });
  tickets.alight();
  assert.equal(tickets.board(express),false);
  tickets.update(20, express);
  assert.deepEqual(tickets.snapshot(), { os:2, r:1 });
});

test('instant choices use travel destinations and journey API and recheck conditions on selection', async t => {
  const set = await account(t, true);
  const { ctx, tickets, screen, player } = world(t);
  const requests = [];
  const unbind = bindJourney({ request(d) { requests.push(d); return true; }, dispose() {} });
  t.after(unbind);
  assert.equal(screen().offers.length, 0);
  const [prague] = screen().actions;
  assert.equal(prague.id, 'trip/praha');
  assert.equal(screen().actions.length, 1);
  assert.ok(await tickets.rail.choose(prague.id));
  // Only the selection fields are part of the shared contract. Travel can
  // also carry landing metadata (e.g. the player's heading).
  const selection = ({ kind,id,name,x,z,region }) => ({ kind,id,name,x,z,region });
  const target = railDestinations().find(d => d.id === 'praha');
  assert.deepEqual(requests.map(selection), [selection(target)]);
  const { x,z } = target;
  Object.assign(player.pos, { x,z });
  assert.equal(screen().actions[0].id, 'trip/pardubice');
  assert.equal(await tickets.rail.choose(prague.id), false);
  Object.assign(player.pos, { x:2000, z:3000 });
  assert.equal(screen().actions.length, 2);
  ctx.isBusy = () => true;
  assert.equal(await tickets.rail.choose(prague.id), false);
  ctx.isBusy = () => false;
  ctx.missionActive = () => true;
  assert.deepEqual(screen().actions, []);
  ctx.missionActive = () => false;
  player.inCar = {};
  assert.equal(await tickets.rail.choose(prague.id), false);
  player.inCar = null;
  await set(false);
  assert.equal(await tickets.rail.choose(prague.id), false);
  assert.equal(requests.length, 1);
  assert.equal(screen().offers.length, 0);
});

test('Free sees no automatic offer, can skip one physical leg and cannot use stale buttons', async t => {
  await account(t);
  const { tickets, screen, selected, trains, ctx } = world(t, 'tickets');
  const [offer] = screen().actions;
  assert.deepEqual(selected, []);
  assert.equal(await tickets.rail.choose('trip/praha'), false);
  assert.equal(await tickets.rail.choose(offer.id, 'button'), false);
  assert.deepEqual(selected.pop(), ['rail', { source:'rail/instant', anchor:'button' }]);
  ctx.storyTrain = () => true;
  tickets.board(local);
  ctx.storyTrain = () => false;
  trains.riding = local;
  const [skip] = screen().actions;
  assert.equal(skip.id, 'skip/21');
  assert.equal(await tickets.rail.choose(offer.id), false);
  const started = tickets.rail.choose(skip.id);
  assert.equal(await tickets.rail.choose(skip.id), false);
  assert.ok(await started);
  assert.deepEqual(selected, ['close','skip']);
  ctx.express.skipping = true;
  assert.equal(await tickets.rail.choose(skip.id), false);
  ctx.express.skipping = false;
  trains.riding = express;
  assert.equal(await tickets.rail.choose(skip.id), false);
  ctx.profileKey = () => null;
  assert.deepEqual(screen().actions, []);
});

test('first class directions follow the pushed train and the actual markings', async t => {
  await account(t, true);
  const g = world(t);
  const { train } = platform(g, 'regiojet');
  g.trains.riding = train;
  g.tickets.board(train);
  assert.match(g.screen().lines.at(-1), /Relax · vozy 3, 4, 5 od čela/);
  train.flip = 1;
  assert.match(g.screen().lines.at(-1), /Relax · vozy 1, 2, 3 od čela/);
});

test('open phone refresh removes stale purchase controls and keeps shortcuts distinct from trips', async t => {
  const set = await account(t);
  const { ctx, tickets, selected, charges } = world(t, 'tickets');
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
  ctx.storyTrain = () => true;
  const body = new Element();
  app.build(body);
  app.refresh();
  const [, , list, actions] = body.children;
  assert.equal(list.children.length, 2);
  assert.ok(app.key(1));
  assert.equal(tickets.count('os'), 1);
  const before = tickets.snapshot();
  ctx.storyTrain = () => false;
  await set(true);
  assert.equal(app.key(2), true); // the old button was still visible
  assert.deepEqual(tickets.snapshot(), before);
  app.refresh();
  assert.equal(list.children.length, 0);
  assert.equal(app.key(1), false);
  const destination = actions.children.at(-1);
  app.refresh();
  assert.equal(actions.children.at(-1), destination);
  assert.ok(app.key(3));
  assert.equal(selected[0].id, 'praha');
  await set(false);
  destination.click();
  app.refresh();
  assert.equal(list.children.length, 0);
  destination.click();
  assert.equal(selected.length, 1);
  assert.equal(charges.length, 1);
});
