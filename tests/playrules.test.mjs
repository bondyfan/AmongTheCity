import test from 'node:test';
import assert from 'node:assert/strict';
import { FREE_BAG_KEY, setPlayRules, relaxed, charge, setSoloPoliceOff, soloPoliceOff } from '../js/playrules.js';
import { FreeCar, loanSpot } from '../js/freecar.js';
import { isLocked } from '../js/carlocks.js';
import { frac } from '../js/fuel.js';
import * as wallet from '../js/wallet.js';
import * as wanted from '../js/wanted.js';
import { buyTicket, newTrip, ROUTES } from '../js/flight-trip.js';
import { Tickets } from '../js/tickets.js';
import { ticketScreen } from '../js/phone-tickets.js';
import { Cart, Order, Bag } from '../js/stores/cart.js';
import { GOODS } from '../js/stores/catalog.js';
import { watchDisplay } from '../js/stores/showlayout.js';

const free = { mode: 'single', freeroam: true };
test.afterEach(() => {
  setPlayRules(null);
  wallet.reset();
  wanted.reset();
});

test('solo police switch preserves prices and blocks heat from new crimes and saves', () => {
  setPlayRules(free);
  assert.equal(setSoloPoliceOff(true), true);
  assert.equal(setSoloPoliceOff(true), false);
  assert.equal(relaxed, false);
  assert.equal(charge(350), 350);
  const display = { x:70, z:70, _show:{ o:[[0,0],[1,0],[1,1],[0,1]] } };
  assert.equal(watchDisplay(display, { wanted, toast:assert.fail }), false);
  assert.equal(display._show.gone, true);
  wanted.restore({ heat: 170, crime: 'test' });
  assert.equal(wanted.add(80, 'kradez'), 0);
  assert.equal(wanted.stars(), 0);
  assert.equal(wanted.testDriveTheft(), false);
  assert.equal(wanted.stars(), 6);
  assert.equal(wanted.snapshot().heat, 0);
  for (let i=0; i<600; i++) wanted.update(.02);
  assert.equal(wanted.stars(), 0);
  assert.equal(setSoloPoliceOff(false), true);
  assert.ok(wanted.add(80, 'kradez') > 0);
});

test('online play and races ignore the solo police switch', () => {
  for (const choice of [{mode:'server'}, {...free,race:{}}]) {
    setPlayRules(free);
    setSoloPoliceOff(true);
    setPlayRules(choice);
    assert.equal(soloPoliceOff, false);
    assert.equal(setSoloPoliceOff(true), false);
  }
});

test('solo free play defaults to realistic rules with one stable draw per parked car', () => {
  setPlayRules(free);
  assert.equal(relaxed, false);
  assert.equal(isLocked({ _lockDraw: 0.09999 }), false);
  assert.equal(isLocked({ _lockDraw: 0.10 }), true);
  let open = 0;
  for (let i = 0; i < 40000; i++) {
    const car = { kind: i % 2 ? 'octavia' : 'fabia', x: i * 3.71, z: (i % 97) * 5.3 };
    const locked = isLocked(car);
    if (!locked) open++;
    car.x += 50;
    assert.equal(isLocked(car), locked);
  }
  assert.ok(open > 3700 && open < 4300, `open ${open} of 40000`);
  const parked = { _lockDraw: 0.05 };
  for (const choice of [{...free, realistic:true}, {...free, realistic:false}]) {
    setPlayRules(choice);
    assert.equal(isLocked(parked), false);
  }
  for (const choice of [{mode:'single', campaign:true}, {...free, welcome:true, realistic:true},
    {mode:'server', world:'realistic'}]) {
    setPlayRules(choice);
    assert.equal(isLocked(parked), true);
    assert.equal(isLocked({ _lockDraw: 0.00999 }), false);
  }
});

test('turning off solo free-play rules waives charges and locks, while earnings and input validation still work', () => {
  const locked = { kind: 'octavia', _lockDraw: 0.9 };
  setPlayRules({ ...free, realistic: false });
  wallet.setMoney(0);
  assert.ok(relaxed);
  assert.equal(isLocked(locked), false);
  assert.equal(wanted.add(80, 'krádež'), 0);
  assert.equal(wanted.stars(), 0);
  assert.equal(watchDisplay({ x: 70, z: 70, _show: { o: [[0,0],[1,0],[1,1],[0,1]] } },
    { wanted, toast: () => assert.fail('alarm') }), false);
  for (const n of [-1, NaN, Infinity, '10']) {
    assert.equal(wallet.pay(n), false);
    assert.equal(wallet.canPay(n), false);
  }
  for (const route of Object.values(ROUTES)) {
    const sale = buyTicket(newTrip(), wallet, route.dir);
    assert.ok(sale.ok);
    assert.equal(sale.trip.paid, 0);
    assert.ok(route.fare > 0);
  }
  wallet.earn(100, 'práce');
  assert.ok(wallet.pay(18000, 'auto'));
  assert.equal(wallet.money(), 100);
  const cart = new Cart(), order = new Order();
  cart.add(GOODS[0], 95);
  order.add({ id: 'test', price: 99 });
  assert.equal(cart.total(), 0);
  assert.equal(order.total(), 0);
  for (const choice of [{ ...free, realistic: true }, { mode: 'single', campaign: true }, { mode: 'server', freeroam: true }]) {
    setPlayRules(choice);
    assert.equal(relaxed, false);
    assert.equal(isLocked(locked), true);
    assert.equal(buyTicket(newTrip(), wallet, 'out').why, 'money');
    assert.equal(cart.total(), 95);
    assert.equal(order.total(), 99);
    assert.equal(wallet.pay(18000), false);
    wanted.clear();
    assert.ok(wanted.add(80, 'krádež') > 0);
  }
});

test('a relaxed train mission still covers the ride without consuming stored tickets', () => {
  setPlayRules({ ...free, realistic: false });
  const t = new Tickets({ pay: () => assert.fail('train charge') });
  t.baseRailMode = () => 'tickets';
  const train = { id: 'r1', express: true, halted: false };
  t.restore({ r: 1 });
  t.board(train);
  t.update(120, train, () => assert.fail('put off'));
  assert.equal(t.ride.state, 'valid');
  assert.equal(t.count('r'), 1);
  assert.match(t.hintNear(train), /zdarma/);
  const screen = ticketScreen({ tickets: t, trains: { riding: train } });
  assert.match(screen.status, /zdarma/);
  assert.equal(screen.offers.length, 0);
});

test('free groceries cannot change the campaign bag', () => {
  const disk = new Map(), storage = { getItem: k => disk.get(k), setItem: (k,v) => disk.set(k,v) };
  const id = GOODS.find(g => g.keep !== false).id;
  new Bag(storage).takeAll([{id,n:1}]);
  new Bag(storage, FREE_BAG_KEY).takeAll([{id,n:4}]);
  assert.equal(new Bag(storage).count(), 1);
  assert.equal(new Bag(storage, FREE_BAG_KEY).count(), 4);
});

test('both rule sets provide one unlocked, fuelled Golf IV after streaming and each respawn, protecting owned cars', () => {
  const tile = { tx: 0, tz: 0, state: 1 };
  const world = { city: { manifestTiles: [tile], tile: 4800, chunkIndex: new Map() } };
  const vehicles = { cars: new Set(), add(kind, x, z, heading, color) {
    const car = { kind, x, z, heading, color };
    this.cars.add(car);
    return car;
  }, remove(car) { this.cars.delete(car); } };
  const parked = [], loans = new FreeCar(world, vehicles, parked);
  const at = { x: 100, z: 100 };
  loans.request(at, 0);
  assert.equal(loans.update(1), null);
  tile.state = 2;
  for (const realistic of [true, false]) {
    setPlayRules({ ...free, realistic });
    for (let i=0; i<3; i++) {
      loans.request(at, 0);
      const car = loans.update(1);
      assert.equal(car.kind, 'golf4');
      assert.equal(car.color, 0x2061aa);
      assert.equal(car.parkOrigin, 'loan');
      assert.equal(isLocked(car), false);
      assert.equal(frac(car), 1);
      assert.ok(Math.hypot(car.x-at.x, car.z-at.z) < 3.4);
      assert.equal(vehicles.cars.size, 1);
      assert.deepEqual(parked, [car]);
      assert.equal(loans.update(1), null);
    }
  }
  const bought = loans.car;
  bought.owned = true;
  loans.request(at, 0);
  const next = loans.update(1);
  assert.ok(vehicles.cars.has(bought));
  assert.ok(Math.hypot(next.x-bought.x, next.z-bought.z) >= 5.5);
});

test('a loan car avoids rails, water, traffic and obstacles instead of using a fixed offset', () => {
  const city = { chunkIndex: new Map([['0,0', {
    rails: [{p:[[20,47],[90,47]]}],
    water: [{o:[[30,49],[49,49],[49,70],[30,70]]}],
    roads: [{d:1, w:6, p:[[56,0],[56,100]]}],
  }]]) };
  const at = {x:50,z:50,heading:0};
  const spot = loanSpot({city},at,[]);
  assert.ok(spot);
  assert.ok(Math.abs(spot.z - 47) >= 4.6);
  assert.ok(spot.z < 49 || spot.x > 49);
  assert.ok(spot.x < 53);
});

test('server rules follow the admitted world even on a conflicting free-play choice', () => {
  setPlayRules({ mode: 'server', world: 'relaxed', realistic: true });
  assert.equal(relaxed, true);
  assert.equal(isLocked({ kind: 'octavia', _lockDraw: 0.9 }), false);
  setPlayRules({ mode: 'server', world: 'realistic', freeroam: true, realistic: false });
  assert.equal(relaxed, false);
  assert.equal(isLocked({ kind: 'octavia', _lockDraw: 0.9 }), true);
});
