import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { createJobs } from '../js/premium/jobs/game.js';
import { puzzle, ROLES, REWARD, STOPS } from '../js/premium/jobs/contract.js';
import { activityRegistry } from '../js/premium/runtime.js';
import { catalog } from '../js/premium/homes/catalog.js';
import { createBus } from '../js/premium/rooms/bus.js';
import { DEFAULTS } from '../js/premium/rooms/protocol.js';
import { createSession } from '../js/premium/visits/session.js';

register(new URL('./three-alias.mjs', import.meta.url));
const { install } = await import('../js/premium/jobs/install.js');
const { createRelay } = await import('../js/premium/rooms/server/relay.js');
const home = catalog[0];
function local(premium = true) {
  const who = { premium, profile: 'save1', inside: true, physical: true, busy: false, owned: true,
    earnings: [], hints: [], offers: [], space: true };
  const registry = activityRegistry();
  const controller = new AbortController();
  const ctx = {
    game: {}, player: { pos: { x:home.x, z:home.z }, grounded:true, y:200 },
    world: { terrain: { heightAt: () => 200 } },
    worldMap: { setWaypoint(x,z) { this.waypoint = x === null ? null : {x,z}; } },
    phone: { close() {} },
    wallet: { canEarn: n => n === REWARD && who.space, earn: (n,t) => who.earnings.push([n,t]) },
    hint: text => who.hints.push(text), isBusy: ({ except }) => who.busy || registry.busy(except),
    profileKey: () => who.profile, regionId: () => 'cz', signal:controller.signal,
    registerActivity: registry.register,
  };
  const services = {
    access: { hasPremium: () => who.premium, premiumStatus: () => ({ready:true}) },
    homes: { activeHome: () => who.owned && home, ownedHomes: () => who.owned ? [home] : [],
      insideHome: () => who.inside && home, containsPlayer: () => who.physical },
    offerPremium: (...args) => who.offers.push(args),
  };
  const bus = createBus();
  const listeners = new Set();
  const visits = {
    currentVisit: () => who.visit?.current() ?? null,
    onVisitChange: fn => { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const game = createJobs(ctx, { ...services, rooms:bus.api, visits });
  const off = ctx.registerActivity('jobs', game.active);
  const act = (action, value) => game.act(game.view(), action, value);
  const move = pos => { who.inside = false; ctx.player.pos = { x:pos.x, z:pos.z }; };
  function solve() {
    const v = game.view();
    assert.equal(v.page, 'run');
    assert.equal(v.here, true);
    let at = Number(v.start);
    for (const sign of v.arrows) {
      at += [-3,1,3,-1][ROLES[v.role].signs.indexOf(sign)];
      act('tap', at);
    }
  }
  return Object.assign(who, { game, bus, ctx, act, move, solve, view: game.view, registry, controller,
    change: () => listeners.forEach(fn => fn()), dispose() { off(); game.dispose(); who.visit?.dispose(); } });
}

test('all pad variants have distinct, adjacent, visible cells and role-correct arrows', () => {
  for (let seed=0; seed<8; seed++) for (let role=0; role<3; role++) for (let leg=0; leg<2; leg++) {
    const { start, solution, arrows } = puzzle(seed.toString(16).padStart(4,'0'),leg,role);
    const path = [start,...solution].map(Number);
    assert.equal(new Set(path).size, leg ? 7 : 5);
    for (let i=1; i<path.length; i++) {
      const diff = path[i]-path[i-1];
      assert.equal(arrows[i-1], ROLES[role].signs[[-3,1,3,-1].indexOf(diff)]);
      assert.ok(arrows[i-1]);
      if (Math.abs(diff) === 1) assert.equal(Math.ceil(path[i]/3), Math.ceil(path[i-1]/3));
    }
  }
});

test('phone entry and activity unregister on abort, no installation outside WebGPU', async () => {
  const p = local();
  const { ctx } = p;
  let app, shown;
  ctx.phoneHome = { registerApp(a) { app = a; return () => { app = null; }; } };
  ctx.showPhone = s => { shown = s; };
  assert.equal(install(ctx), undefined);
  ctx.graphicsApi = 'webgpu';
  ctx.phone.isOpen = true;
  const entry = install(ctx);
  assert.equal(app.id, 'jobs');
  await app.open();
  assert.equal(shown.title, 'Zakázky');
  p.controller.abort();
  entry.dispose();
  assert.equal(app, null);
  p.dispose();
});

test('Free cannot start, explicit offer only, host needs own actual home at prepare and start', () => {
  const p = local(false);
  p.act('prepare');
  assert.equal(p.view().page, 'intro');
  assert.equal(p.offers.length, 0);
  p.act('offer');
  assert.equal(p.offers[0][0], 'jobs');
  p.premium = true;
  p.physical = false;
  p.act('prepare');
  assert.equal(p.view().page, 'intro');
  p.physical = true;
  p.owned = false;
  p.act('prepare');
  assert.equal(p.view().page, 'intro');
  p.owned = true;
  p.act('prepare');
  p.inside = false;
  p.act('start');
  assert.equal(p.view().page, 'plan');
  p.inside = true;
  p.premium = false;
  p.act('start');
  assert.equal(p.game.active(), false);
  p.dispose();
});

test('solo, reverse route, pause, wrong tile, expire during play, wallet ceiling, restart', () => {
  const p = local(), { act, ctx, view } = p;
  act('prepare'); act('role', 2); act('route', 1); act('start');
  assert.ok(p.registry.mission());
  assert.equal(view().role, 2);
  assert.equal(view().target, STOPS[1]);
  const stale = view();
  act('tap', 1);
  assert.equal(view().trace, '');
  p.move(view().target);
  p.premium = false;
  const first = Number(puzzle(stale.id, 0, 2).solution[0]);
  ctx.player.y += 15;
  act('tap', first);
  ctx.player.y -= 15;
  ctx.game.car = {};
  act('tap', first);
  ctx.game.car = null;
  p.busy = true;
  act('tap', first);
  assert.equal(view().trace, '');
  p.busy = false;
  act('tap', Number(view().start));
  assert.match(view().notice, /zhasla/);
  p.solve();
  assert.equal(view().target, STOPS[0]);
  assert.equal(p.earnings.length, 0);
  p.move(view().target);
  p.space = false;
  p.solve();
  assert.equal(view().page, 'result');
  assert.equal(p.registry.mission(), false);
  assert.equal(view().paid, false);
  p.space = true;
  p.game.step(.5);
  assert.equal(view().paid, true);
  p.game.act(stale,'cancel');
  assert.equal(view().page, 'result');
  act('cancel'); act('prepare');
  assert.equal(view().page, 'intro');
  p.inside = p.premium = true;
  act('prepare'); act('start');
  assert.notEqual(view().id, stale.id);
  assert.equal(view().leg, 0);
  act('cancel');
  assert.deepEqual(p.earnings, [[REWARD,'Loupež světla']]);
  p.dispose();
});

test('navigation keeps user replacements, stale buttons, profile changes and disposal cannot pay', () => {
  const p = local(), { ctx, act, view } = p;
  ctx.worldMap.setWaypoint(77,88);
  act('prepare'); act('start'); act('pin');
  assert.equal(ctx.worldMap.waypoint.x, STOPS[0].x);
  p.move(view().target); p.solve();
  assert.deepEqual(ctx.worldMap.waypoint, {x:77,z:88});
  act('pin');
  ctx.worldMap.setWaypoint(50,60);
  const stale = view();
  p.profile = 'other';
  p.game.act(stale,'tap',1);
  assert.equal(view().page, 'unavailable');
  assert.deepEqual(ctx.worldMap.waypoint, {x:50,z:60});
  p.profile = 'save1';
  assert.equal(view().page, 'intro');
  p.dispose();
  assert.equal(p.game.active(), false);
  assert.equal(p.earnings.length, 0);
});

// Real 18 message bus, private relay, entitlement check and 03 visit handshake.
// Replace the network sockets, account binding, scene and clocks in memory.
async function party(t, count = 2) {
  const people = Array.from({length: count}, (_, i) => Object.assign(local(i === 0), {
    uid: 'p' + String(i + 1).repeat(32), username: 'Player' + i, frames: [], motions: new Map(),
  }));
  const [host] = people;
  let time = 100000;
  const now = () => time;
  const flush = async () => { await new Promise(resolve => setImmediate(resolve)); time += 1100; };
  const env = { PREMIUM_ACCOUNTS: { getByName: uid => ({
    status: () => ({ uid, mode:'test', active:uid === host.uid && host.premium,
      plan:'monthly', expiresAt:Date.now()+60000 }),
  }) } };
  const relay = createRelay({ env, now });
  t.after(() => {
    for (const p of people) { p.dispose(); p.link.dispose(); }
    relay.close();
  });
  for (const p of people) {
    p.inside = p.owned = p === host;
    const site = {
      busy: () => p.busy, profile: () => p.profile, valid: () => p.physical,
      canHost: () => p.owned && p.premium, venue: () => ({ place:'home', home }),
      lookup: id => id === home.id && home, route() {}, atDoor: () => p.physical,
      present: () => p.physical, nearby: () => true, enter: async () => true, snapshot: async () => ({}),
    };
    p.visit = createSession({ site, rooms:p.bus.api, now, hint:p.ctx.hint, change:p.change });
    p.link = p.bus.bind({ peer:id => p.motions.get(id), send: packet => {
      if (packet.channel === 'jobs') assert.ok(packet.toId, 'no room broadcasts');
      p.send(packet);
      return true;
    } });
    const socket = {
      readyState:1, close() {},
      send(data) {
        const m = JSON.parse(data);
        p.frames.push(m);
        if (m.type === 'view') { p.link.publish(m.room); p.inbox = m.inbox; }
        if (m.type === 'message' && !(p.dropStates && m.channel === 'jobs' && m.payload.type === 'state')) p.link.receive(m);
        if (m.type === 'motion') p.motions.set(m.fromId, { state:m.state });
      },
    };
    const link = relay.connect(socket, {
      uid:p.uid, name:p.username, checkSession: () => true,
      contacts: () => people.filter(other => other !== p),
    });
    let seq = 0;
    p.send = packet => link.receive(JSON.stringify({seq:++seq,...packet}));
    p.room = p.bus.api.currentRoom;
    p.walk = pos => {
      p.move(pos);
      p.send({type:'motion',roomId:p.room().id,state:{...p.ctx.player.pos,y:200}});
    };
  }
  host.send({type:'create',region:'cz',settings:DEFAULTS});
  await flush();
  host.id = host.room().selfId;
  for (const p of people.slice(1)) {
    host.send({type:'invite',roomId:host.room().id,uid:p.uid});
    await flush();
    p.send({type:'join',key:p.inbox[0].key,region:'cz'});
    await flush();
    p.id = p.room().selfId;
    assert.equal(p.room().isHost, false);
  }
  async function visit(p) {
    assert.ok(host.visit.invite(p.id));
    await flush();
    assert.ok(p.visit.accept());
    await flush();
    assert.ok(p.visit.arrive());
    await flush();
    assert.equal(p.visit.current().place,'home');
  }
  async function start() {
    const guest = people[1];
    await visit(guest);
    host.act('prepare');
    host.act('invite',guest.id);
    await flush();
    guest.act('join',1);
    await flush();
    host.act('start');
    await flush();
    assert.equal(guest.view().leg,0);
    host.visit.clear();
    host.inside = false;
    await flush();
  }
  async function audit() {
    time += 31000;
    await relay.sweep();
  }
  return { people, visit, start, flush, audit };
}

test('two Free guests choose roles, solve both group stages and earn the same exactly once', async t => {
  const { people, visit, flush } = await party(t,3);
  const [h,a,b] = people;
  h.act('prepare');
  h.act('invite',a.id);
  assert.equal(h.view().linked,false,'room membership does not consent to a visit');
  await visit(a); await visit(b);
  h.act('invite',a.id); h.act('invite',b.id);
  h.act('start');
  assert.equal(h.view().page,'plan','unconfirmed players cannot be started');
  await flush();
  assert.ok(a.game.badge());
  assert.equal(a.view().page,'invite');
  a.act('join',1); b.act('join',1);
  await flush();
  const late = a.view().confirmed ? b : a;
  assert.equal(late.view().role,null);
  assert.deepEqual(late.view().taken,[0,1]);
  late.act('join',2);
  await flush();
  assert.ok(a.view().confirmed && b.view().confirmed);
  h.act('start');
  await flush();
  h.visit.clear();
  await flush();
  for (const p of people) {
    assert.ok(p.registry.mission());
    assert.equal(p.visit.current(),null);
    p.walk(STOPS[0]);
  }
  a.solve(); h.solve();
  await flush();
  assert.equal(h.view().solved,true);
  assert.equal(h.view().leg,0);
  assert.equal(b.view().group.filter(m => m.done).length,2);
  b.solve();
  await flush();
  assert.deepEqual(people.map(p => p.view().leg), [1,1,1]);
  for (const p of people) { p.walk(STOPS[1]); p.solve(); }
  await flush();
  for (const p of people) {
    assert.equal(p.view().page,'result');
    const frame = p.frames.find(m => m.channel === 'jobs' && m.payload.type === (p === h ? 'solve' : 'state'));
    p.link.receive(frame);
    p.game.step(.5);
    assert.deepEqual(p.earnings,[[REWARD,'Loupež světla']]);
    assert.equal(p.registry.mission(),false);
  }
  a.act('cancel'); a.act('prepare');
  assert.equal(a.view().page,'intro');
  assert.equal(a.premium,false);
});

test('wrong sender, stale invitations, malformed advances and unverified proximity do not count', async t => {
  const { people:[h,a,b], start, flush } = await party(t,3);
  await start();
  const state = a.frames.find(m => m.channel === 'jobs' && m.payload.type === 'state' && m.payload.leg === 0);
  const forged = extra => ({ ...state, payload:{...state.payload, rev:99, ...extra} });
  a.link.receive(forged({ leg:1 }));
  a.link.receive(forged({ leg:2, amount:10000 }));
  a.link.receive(forged({ roster:[null] }));
  a.link.receive({ ...state, fromId:b.id, isHost:false, payload:{...state.payload,type:'leave'} });
  a.link.receive({ ...state, roomId:'wrong', payload:{...state.payload,type:'leave'} });
  assert.equal(a.view().leg,0);
  assert.equal(a.view().linked,true);
  assert.equal(a.earnings.length,0);
  h.walk(STOPS[0]); h.solve();
  a.walk(STOPS[1]);
  const { id, pass } = state.payload;
  const solve = { v:1, id, pass, type:'solve', leg:0, trace:puzzle(id,0,1).solution };
  a.bus.api.sendRoomMessage('jobs',solve,h.id);
  b.bus.api.sendRoomMessage('jobs',solve,h.id);
  await flush();
  assert.equal(h.view().leg,0);
  a.walk(STOPS[0]);
  a.bus.api.sendRoomMessage('jobs',{...solve,trace:'9999'},h.id);
  await flush();
  assert.equal(h.view().leg,0);
  a.solve();
  await flush();
  assert.equal(a.view().leg,1);
  assert.equal(h.view().leg,1);
  a.act('cancel');
  await flush();
  const invite = a.frames.find(m => m.channel === 'jobs' && m.payload.type === 'invite');
  a.link.receive(invite);
  assert.equal(a.view().page,'intro');
  assert.equal(h.view().linked,false);
  h.walk(STOPS[1]); h.solve();
  assert.equal(h.earnings.length,1);
  assert.equal(a.earnings.length,0);
});

test('disband after the first solution retains personal progress only, no guest hosting', async t => {
  const { people:[h,a], start, flush } = await party(t);
  await start();
  a.walk(STOPS[0]); a.solve();
  await flush();
  assert.equal(a.view().solved,true);
  h.send({type:'leave',roomId:h.room().id});
  await flush();
  assert.equal(a.view().linked,false);
  assert.equal(a.view().leg,1);
  assert.equal(h.view().leg,0);
  assert.equal(h.view().linked,false);
  a.move(STOPS[1]); a.solve();
  assert.equal(a.earnings.length,1);
  a.act('cancel'); a.act('prepare');
  assert.equal(a.view().page,'intro');
  assert.equal(h.earnings.length,0);
});

test('a visit ending before launch removes the invitation and cannot grant Premium', async t => {
  const { people:[h,a], visit, flush } = await party(t);
  await visit(a);
  h.act('prepare'); h.act('invite',a.id);
  await flush();
  a.visit.clear();
  await flush();
  assert.equal(a.view().page,'intro');
  assert.equal(h.view().group.length,0);
  assert.equal(a.premium,false);
  assert.equal(a.earnings.length,0);
});

test('a guest can recover a lost launch with or without the prior confirmation', async t => {
  const { people:[h,a,b], visit, flush } = await party(t,3);
  await visit(a); await visit(b);
  h.act('prepare'); h.act('invite',a.id); h.act('invite',b.id);
  await flush();
  a.dropStates = true;
  a.act('join',1); b.act('join',2);
  await flush();
  assert.equal(a.view().confirmed,false);
  assert.equal(b.view().confirmed,true);
  b.dropStates = true;
  h.act('start');
  await flush();
  for (const p of [a,b]) {
    assert.equal(p.view().page,'invite');
    p.dropStates = false;
    p.act('sync');
    await flush();
    assert.equal(p.view().leg,0);
    assert.equal(p.view().linked,true);
    assert.equal(p.earnings.length,0);
  }
});

test('after expiry the relay permits this started job to finish together, without a new launch', async t => {
  const { people:[h,a], start, flush, audit } = await party(t);
  await start();
  h.premium = false;
  await audit();
  assert.equal(h.room().isHost,false);
  assert.equal(h.view().linked,true);
  for (const stop of STOPS) {
    for (const p of [h,a]) { p.walk(stop); p.solve(); }
    await flush();
  }
  for (const p of [h,a]) {
    assert.deepEqual(p.earnings,[[REWARD,'Loupež světla']]);
    p.act('cancel');
    p.inside = true;
    p.act('prepare');
    assert.equal(p.view().page,'intro');
  }
});
