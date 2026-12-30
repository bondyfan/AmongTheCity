import test from 'node:test';
import assert from 'node:assert/strict';
import { createBus } from '../js/premium/rooms/bus.js';
import { DEFAULTS, readRoom } from '../js/premium/rooms/protocol.js';
import { createRelay } from '../js/premium/rooms/server/relay.js';
import { containsPlayer, homeById } from '../js/premium/homes/model.js';
import { guestLayout, visual } from '../js/premium/decor/model.js';
import { guestRows, publicCars } from '../js/premium/garages/model.js';
import { createSession } from '../js/premium/visits/session.js';
import { createSite } from '../js/premium/visits/site.js';
import { visitAccess } from '../js/premium/visits/guest.js';

const home = homeById('stavarov-96-3');
const door = { id:home.flat, num:home.number, v:0, fi:1 };
const flat = { u0:0, u1:4, v0:0, v1:5, side:1, door };
const plan = {
  id:home.buildingId, entrance:{ x:home.x, z:home.z+1.78, nx:0, nz:-1 },
  fr:{ cx:home.x, cz:home.z, ux:1, uz:0, vx:0, vz:1 },
  y0:200, top:225, floors:[{ y:200 }, { y:203, units:[flat] }],
};
const model = { plan, interiorBuilt:true };
const interiors = {
  models:new Map([[plan.id, model]]),
  modelAt:(x,z) => z > home.z && z < home.z+6 && Math.abs(x-home.x) < 5 ? model : null,
};
const hasPass = p => visitAccess(p.ctx.player, plan.id, 'flats', 1, door.id);
const layout = { floor:1, wall:0, light:2, items:[
  { type:'portrait', u:2, v:3, r:0, photo:'private-album' },
  { type:'lamp', u:2, v:3, r:1, stored:true },
] };
const outside = { x:home.x+10, z:home.z, y:200 };
const atDoor = { x:home.x, z:home.z, y:200 };
const inside = { x:home.x+2, z:home.z+2, y:203 };
const flush = () => new Promise(resolve => setImmediate(resolve));

// Run the room bus, relay, entitlement check, membership and movement protocol
// in process. Stand-ins are limited to accounts, sockets and the 3D scenes.
async function party(t, place = 'home') {
  let time = Date.now(), seq = 0;
  const now = () => time;
  const advance = ms => { time += ms; };
  const clients = ['Ada','Ema','Jan'].map((name,i) => ({
    name, uid:'p'+String(i+1).repeat(32), bus:createBus(), messages:[], peers:new Map(),
    paid:i === 0, serverPaid:i === 0, owned:i === 0, entered:0, left:0, busy:false,
  }));
  const [a,b,c] = clients;
  const env = { PREMIUM_ACCOUNTS:{ getByName:uid => ({
    status:async () => ({ uid, mode:'test', active:clients.find(p => p.uid === uid).serverPaid,
      plan:'monthly', expiresAt:Date.now()+60000 }),
  }) } };
  const relay = createRelay({ env, now });
  for (const p of clients) {
    const link = p.bus.bind({
      send(frame) { p.connection.receive(JSON.stringify(frame)); return true; },
      peer:id => p.peers.get(id),
    });
    const socket = {
      readyState:1, close:() => link.dispose(),
      send(raw) {
        const m = JSON.parse(raw);
        if (m.type === 'view') { p.view = m; link.publish(m.room && readRoom(m.room)); }
        if (m.type === 'message') { p.messages.push(m); link.receive(m); }
        if (m.type === 'motion') p.peers.set(m.fromId, { state:m.state });
      },
    };
    p.connection = relay.connect(socket, {
      uid:p.uid, name:p.name, checkSession:async () => true,
      contacts:() => clients.filter(q => q !== p).map(q => ({ uid:q.uid, username:q.name })),
    });
    p.send = m => p.connection.receive(JSON.stringify({ seq:++seq, roomId:p.view.room?.id, ...m }));
  }
  t.after(() => {
    for (const p of clients) { p.session?.dispose(); p.site?.dispose(); }
    relay.close();
  });
  await b.send({ type:'create', settings:DEFAULTS, region:'cz' });
  assert.equal(b.view.room, null, 'Free cannot create the world');
  await a.send({ type:'create', settings:DEFAULTS, region:'cz' });
  for (const p of [b,c]) {
    await a.send({ type:'invite', uid:p.uid });
    await p.send({ type:'join', key:p.view.inbox[0].key, region:'cz' });
  }
  for (const p of clients) {
    p.id = p.view.room.selfId;
    p.ctx = {
      player:{ speed:0, grounded:true }, game:{ mode:'play' }, world:{ interiors },
      graphicsApi:'webgpu', profileKey:() => p.uid, regionId:() => 'cz',
      worldMap:{ setWaypoint(x,z) { this.waypoint = x === null ? null : {x,z}; } },
      signal:new AbortController().signal, hint() {}, isBusy:() => p.busy,
    };
    p.move = state => {
      Object.assign(p.ctx.player, { pos:{x:state.x,z:state.z}, y:state.y });
      p.send({ type:'motion', state });
    };
    p.move(p === a ? (place === 'garage' ? atDoor : inside) : outside);
    const homes = {
      containsPlayer, homeById, insideHome:() => p === a && place === 'home' ? home : null,
      ownedHomes:() => p.owned ? [home] : [],
    };
    function enterGuest(data, options) {
      p.data = options.home === home && (place === 'garage' ? guestRows(data, () => null) : guestLayout(data, home));
      if (!p.data || options.signal.aborted) return false;
      p.entered++;
      p.exit = options.onExit;
      if (place === 'garage') p.space = { guest:true, pos:{x:1,z:-3}, yaw:-.5 };
      options.signal.addEventListener('abort', () => { p.left++; p.space = null; });
      return p.loading ?? true;
    }
    const decor = { hostSnapshot:() => visual(home,1,layout), enterGuest };
    if (p === a && place === 'garage') p.space = { guest:false, pos:{x:0,z:-2}, yaw:.5 };
    const garage = {
      garageSpace:() => p.space,
      hostSnapshot:() => publicCars([], () => null), enterGuest,
    };
    const rooms = p.bus.api;
    p.site = createSite(p.ctx, { rooms, homes, garage, decor, hasPremium:() => p.paid });
    if (p.space) p.site.garageId(home.id);
    p.session = createSession({ site:p.site, rooms, now, hint() {}, change() {} });
  }
  async function accept(p = b) {
    assert.ok(a.session.invite(p.id));
    await flush();
    assert.ok(p.session.accept());
    await flush();
    assert.equal(p.session.guest.phase, 'route');
  }
  async function arrive(p = b) {
    p.move(place === 'garage' ? atDoor : inside);
    assert.ok(p.session.arrive());
    await flush();
  }
  return { a,b,c,advance,accept,arrive,relay };
}

test('two levels of consent, Free guest, matching flat and successful entry before roster', async t => {
  const { a,b,c } = await party(t);
  assert.equal(b.session.invite(c.id), false);
  assert.equal(a.session.invite(a.id), false);
  assert.equal(a.session.invite('not-a-member'), false);
  assert.ok(a.session.invite(b.id));
  await flush();
  assert.equal(b.entered, 0);
  assert.deepEqual(Object.keys(b.messages[0].payload).sort(), ['place','token','type']);
  assert.equal(hasPass(b), false);
  assert.equal(a.session.current(), null);
  b.busy = true;
  assert.equal(b.session.accept(), false);
  b.busy = false;
  assert.ok(b.session.accept());
  await flush();
  assert.deepEqual(b.ctx.worldMap.waypoint, { x:home.x, z:home.z });
  assert.equal(hasPass(b), true);
  assert.equal(visitAccess(b.ctx.player, plan.id, 'flats', 0, door.id), false);
  assert.equal(visitAccess(b.ctx.player, plan.id, 'flats', 1, 'other'), false);
  assert.equal(visitAccess(b.ctx.player, plan.id, 'office', 1, door.id), false);
  assert.equal(b.ctx.player.home, undefined);
  assert.equal(b.session.arrive(), false);
  b.move({ ...inside, y:200 });
  assert.equal(b.session.arrive(), false);
  assert.equal(b.messages.some(m => m.payload.type === 'open'), false);
  b.move(inside);
  b.session.tick();
  await flush();
  assert.equal(b.entered, 1);
  assert.equal(b.ctx.worldMap.waypoint, null);
  assert.equal(b.data.items.length, 1);
  assert.equal(JSON.stringify(b.messages).includes('private-album'), false);
  assert.equal(b.session.current().isHost, false);
  assert.deepEqual(a.session.current().guests, [{ id:b.id, name:b.name }]);
  assert.equal(c.messages.length, 0);
  assert.ok(a.session.stop(b.id));
  await flush();
  assert.equal(b.left, 1);
  assert.equal(b.session.current(), null);
  assert.ok(hasPass(b), 'grace to walk out, no visitor data');
  assert.equal(b.view.room.id, a.view.room.id);
  b.move(outside);
  b.site.step();
  assert.equal(hasPass(b), false);
});

test('wrong sender and wrong token cannot admit a guest, revive an old visit or see other rooms', async t => {
  const { a,b,c,advance } = await party(t);
  assert.ok(a.session.invite(b.id));
  await flush();
  const invite = b.messages[0].payload;
  const send = (p,id,type,token) => p.bus.api.sendRoomMessage('visits',
    { ...invite, type, token, isHost:true, fromId:a.id, homeId:home.id, data:{} }, id);
  send(c, b.id, 'open', invite.token);
  send(c, a.id, 'accept', invite.token);
  send(b, a.id, 'accept', crypto.randomUUID());
  await flush();
  assert.equal(b.entered, 0);
  assert.equal(a.session.phase(b.id), 'invited');
  assert.equal(c.session.current(), null);
  b.session.clear();
  await flush();
  assert.equal(a.session.size, 0);
  assert.ok(a.session.invite(b.id));
  await flush();
  send(b, a.id, 'accept', invite.token);
  await flush();
  assert.equal(a.session.phase(b.id), 'invited');
  advance(90001);
  assert.equal(b.session.accept(), false);
  a.session.tick();
  assert.equal(a.session.size, 0);
  assert.equal(hasPass(b), false);
});

test('no host control outside owned home, no local premium override, no arrival from a fabricated knock', async t => {
  const { a,b,accept,advance } = await party(t);
  a.paid = false;
  assert.equal(a.session.invite(b.id), false);
  a.paid = true;
  a.owned = false;
  assert.equal(a.session.invite(b.id), false);
  a.owned = true;
  a.move(outside);
  assert.equal(a.session.invite(b.id), false);
  a.move(inside);
  await accept();
  b.bus.api.sendRoomMessage('visits', { type:'knock', token:b.session.guest.token }, a.id);
  await flush();
  assert.equal(a.session.phase(b.id), 'knock');
  assert.equal(b.messages.some(m => m.payload.type === 'open'), false);
  advance(21000);
  a.session.tick();
  await flush();
  assert.equal(a.session.size, 0);
  assert.equal(hasPass(b), false);
});

test('revocation while opening and a late successful import cannot strand the guest', async t => {
  const { a,b,accept,arrive } = await party(t);
  let resolve;
  b.loading = new Promise(done => { resolve = done; });
  await accept();
  await arrive();
  assert.equal(b.session.guest.phase, 'loading');
  assert.equal(a.session.current(), null);
  a.move(outside);
  a.session.tick();
  await flush();
  resolve(true);
  await flush();
  assert.equal(b.left, 1);
  assert.equal(b.session.current(), null);
  assert.equal(a.session.size, 0);
});

test('garage requires explicit confirmation at the door, only current guests receive local poses', async t => {
  const { a,b,c,accept,arrive,advance } = await party(t, 'garage');
  await accept();
  assert.equal(hasPass(b), false);
  b.move(atDoor);
  b.session.tick();
  assert.equal(b.entered, 0);
  b.ctx.player.inCar = true;
  assert.equal(b.session.arrive(), false);
  b.ctx.player.inCar = false;
  await arrive();
  assert.equal(a.session.current().place, 'garage');
  assert.deepEqual(b.data, []);
  advance(1100);
  b.session.tick();
  await flush();
  a.session.tick();
  await flush();
  assert.deepEqual(a.session.peers()[0].pose, [1,-3,-.5]);
  assert.deepEqual(b.session.peers()[0].pose, [0,-2,.5]);
  assert.equal(c.messages.length, 0);
  b.exit();
  await flush();
  assert.equal(b.left, 1);
  assert.equal(a.session.current(), null);
  assert.deepEqual(b.ctx.player.pos, { x:atDoor.x, z:atDoor.z });
});

test('room disconnect removes only the lost participant, then returns all on host loss', async t => {
  const { a,b,c,advance,accept,arrive } = await party(t);
  await accept();
  await arrive();
  advance(1200);
  await accept(c);
  await arrive(c);
  assert.equal(a.session.current().guests.length, 2);
  b.connection.close();
  assert.deepEqual(a.session.current().guests.map(g => g.id), [c.id]);
  assert.equal(b.left, 1);
  assert.equal(c.left, 0);
  a.connection.close();
  assert.equal(c.left, 1);
  assert.equal(c.session.current(), null);
  assert.equal(c.view.room, null);
});

test('subscription loss blocks additions, a silent peer times out, later player navigation survives', async t => {
  const { a,b,c,advance,accept,arrive } = await party(t);
  await accept();
  b.ctx.worldMap.setWaypoint(15,4);
  await arrive();
  a.paid = false;
  a.session.tick();
  assert.equal(a.session.current().guests.length, 1);
  assert.equal(a.session.invite(c.id), false);
  advance(19000);
  b.session.tick();
  assert.equal(b.session.current(), null);
  assert.equal(b.left, 1);
  assert.deepEqual(b.ctx.worldMap.waypoint, {x:15,z:4});
});

test('server renewal check preserves an ongoing visit and the right to leave, never a new invite', async t => {
  const { a,b,c,advance,accept,arrive,relay } = await party(t);
  await accept();
  await arrive();
  advance(15000);
  a.session.tick();
  b.session.tick();
  await flush();
  a.serverPaid = false;
  advance(15001);
  await relay.sweep();
  assert.equal(a.view.room.isHost, false);
  assert.equal(a.session.invite(c.id), false);
  a.session.tick();
  b.session.tick();
  await flush();
  advance(10000);
  b.session.sync();
  assert.ok(b.session.current());
  a.session.stop(b.id);
  await flush();
  assert.equal(b.left, 1);
  assert.equal(c.messages.length, 0);
});

test('phone entry point keeps consent explicit across stale buttons, cancellation and profile changes', async t => {
  const { install } = await import('../js/premium/visits/install.js');
  const { openVisits, currentVisit, visitingHome } = await import('../js/premium/visits/api.js');
  const { rooms } = await import('../js/premium/rooms/bus.js');
  const controller = new AbortController();
  const hostId = 'owner', selfId = 'friend', roomId = 'private';
  const outgoing = [];
  const link = rooms.bind({ send(m) { outgoing.push(m); return true; } });
  const doc = { createElement:() => new Element() };
  class Element extends EventTarget {
    ownerDocument = doc;
    dataset = {};
    style = {};
    children = [];
    get isConnected() { return body.contains(this); }
    contains(node) { return this === node || this.children.some(c => c.contains(node)); }
    replaceChildren(...children) { this.children = children; }
    append(...children) { this.children.push(...children); }
    find(label) {
      return this.textContent === label ? this : this.children.map(c => c.find(label)).find(Boolean);
    }
  }
  const body = new Element();
  const original = { window:globalThis.window, document:globalThis.document };
  globalThis.window = new EventTarget();
  globalThis.document = doc;
  t.after(() => {
    controller.abort();
    link.dispose();
    for (const [k,v] of Object.entries(original)) {
      if (v === undefined) delete globalThis[k];
      else globalThis[k] = v;
    }
  });
  let app, profile = 'guest';
  const ctx = {
    graphicsApi:'webgpu', signal:controller.signal, profileKey:() => profile,
    regionId:() => 'cz', player:{ pos:outside, y:200, grounded:true }, game:{mode:'play'},
    world:{interiors}, isBusy:() => false, hint() {},
    phoneHome:{ registerApp(a) { app = a; return () => { app = null; }; } },
    phone:{ close() { this.isOpen = false; this.screen.leave(); } },
    showPhone(screen) { Object.assign(this.phone, {screen,isOpen:true}); screen.build(body); screen.refresh(); },
  };
  install(ctx);
  assert.equal(app.id, 'visits');
  assert.equal(openVisits(), true);
  assert.ok(body.find('Otevřít Světy'));
  link.publish(readRoom({
    id:roomId, selfId, hostId, region:'cz', isHost:false, settings:DEFAULTS,
    members:[{id:selfId,name:'Ema'},{id:hostId,name:'Ada'}],
  }));
  function receive(type, token, extra = {}) {
    link.receive({ roomId, fromId:hostId, channel:'visits', isHost:true,
      payload:{type,token,place:'home',...extra} });
  }
  const first = crypto.randomUUID(), next = crypto.randomUUID();
  receive('invite', first);
  assert.ok(app.badge());
  ctx.phone.screen.refresh();
  const stale = body.find('Přijmout pozvání');
  receive('end', first);
  receive('invite', next);
  stale.dispatchEvent(new Event('click'));
  assert.equal(outgoing.length, 0);
  ctx.phone.screen.refresh();
  body.find('Přijmout pozvání').dispatchEvent(new Event('click'));
  assert.equal(outgoing[0].toId, hostId);
  assert.equal(outgoing[0].payload.token, next);
  assert.equal(outgoing[0].payload.type, 'accept');
  receive('route', next, {homeId:home.id});
  assert.equal(visitingHome(home.id), true);
  assert.equal(currentVisit(), null);
  profile = null;
  ctx.phone.screen.refresh();
  assert.equal(visitingHome(home.id), false);
  assert.equal(hasPass({ ctx }), false);
  controller.abort();
  assert.equal(app, null);
  assert.equal(ctx.phone.isOpen, false);
  assert.equal(openVisits(), false);
});
