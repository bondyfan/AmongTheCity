import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindIgnition, crankTime, ignitionHint, ignitionStep, releaseWheel, takeWheel, toggleIgnition } from '../js/ignition.js';
import { fill } from '../js/fuel.js';
import { carMix, passengerAudio } from '../js/netcaraudio.js';
import { CarVoices } from '../js/carvoices.js';
import { CarMixer } from '../public/worklets/carmixer.js';
import './car-canvas.mjs';

register(new URL('./three-alias.mjs', import.meta.url));
const { driveStep, kindOf, CAR_KINDS } = await import('../js/vehicles.js');
const { gaugeDrive } = await import('../js/classic-gauges.js');
const { makeGhostCars } = await import('../js/netvehicles.js');
const { Scene } = await import('three');

function seated(kind = 'octavia') {
  const { len, wid } = kindOf(kind);
  const car = { kind, len, wid, x:0, z:0, y:0, heading:0, speed:0, steer:0, offroad:0 };
  fill(car, Infinity);
  takeWheel(car);
  return car;
}

function running() {
  const car = seated();
  toggleIgnition(car, 0);
  ignitionStep(car, car.fireAt);
  return car;
}

function controls(car, pump = false) {
  const events = {}, edges = [];
  let time;
  const target = { addEventListener(name, fn) { events[name] = fn; } };
  const key = bindIgnition(target, () => car, () => pump, c => edges.push(toggleIgnition(c, time)));
  const send = (type, ms, extra) => {
    time = ms;
    events[type]({ code:'KeyF', timeStamp:ms, ...extra });
  };
  return { key, edges, send, down:(...args)=>send('keydown',...args), up:(...args)=>send('keyup',...args) };
}

test('one press survives repeats past first firing, stop and a fresh restart', () => {
  const car = seated(), { down, up, edges } = controls(car);
  down(0);
  down(100, { repeat:true });
  assert.equal(ignitionStep(car, car.fireAt), 'start');
  down(1500, { repeat:true });
  down(1600);
  up(1700);
  assert.equal(car.ignition, 'running');
  assert.match(ignitionHint(car, true), /vypnout motor/);
  down(1800);
  down(2200, { repeat:true });
  up(2300);
  assert.equal(car.ignition, 'off');
  assert.equal(car.flare, 0);
  assert.equal(ignitionStep(car, 4000), undefined);
  down(4100); up(4140);
  down(4200); up(4300);
  assert.deepEqual(edges, ['crank', 'stop', 'crank']);
  assert.equal(car.fireAt, 4100 + crankTime(car.kind));
  assert.equal(ignitionStep(car, car.fireAt), 'start');
});

test('F at a pump toggles on a tap only, with the same boundary for both states', () => {
  const car = running(), { down, up, key, edges } = controls(car, true);
  for (const before of ['running', 'off']) {
    down(1000);
    assert.equal(key.filling(1349), false);
    assert.equal(key.filling(1350), true);
    down(1500, {repeat:true});
    assert.equal(key.filling(2000), true);
    up(2100);
    assert.equal(key.filling(2100), false);
    down(2200); up(2550);
    down(3000);
    assert.equal(car.ignition, before);
    up(3349);
    assert.equal(car.ignition, before === 'running' ? 'off' : 'cranking');
  }
  assert.deepEqual(edges, ['stop', 'crank']);
});

test('typing, interrupted pump presses and other controls never toggle a running engine', () => {
  const car = running(), { down, up, key, send, edges } = controls(car, true);
  const edit = { target:{ tagName:'INPUT' } };
  for (const flag of [edit, {target:{isContentEditable:true}}, {isComposing:true}, {ctrlKey:true},
    {altKey:true}, {metaKey:true}, {defaultPrevented:true}, {code:'KeyE'}]) {
    down(0, flag); up(50);
  }
  down(100); send('focusin', 120, edit);
  assert.equal(key.filling(500), false);
  up(550);
  down(600); up(700, edit);
  down(800); send('blur', 850); up(900);
  key.press(950); key.cancel(); key.release(980);
  down(1000); car.speed = 2; up(1010);
  assert.deepEqual(edges, []);
  assert.equal(car.ignition, 'running');
});

test('all manually started cars retain their chosen state across seats, automatic motors stay ready', () => {
  for (const kind of [...CAR_KINDS, 'semi', 'trolleybus', 'roadster']) {
    const car = seated(kind);
    if (!crankTime(kind)) {
      assert.equal(toggleIgnition(car, 0), undefined);
      assert.equal(car.ignition, 'running');
      assert.equal(ignitionHint(car, true), '');
      continue;
    }
    assert.equal(toggleIgnition(car, 0), 'crank', kind);
    assert.equal(ignitionStep(car, car.fireAt), 'start');
    releaseWheel(car);
    assert.ok(takeWheel(car));
    assert.equal(toggleIgnition(car, 2000), 'stop');
    releaseWheel(car);
    assert.equal(takeWheel(car), false);
    assert.equal(toggleIgnition(car, 3000), 'crank');
    releaseWheel(car);
    assert.equal(ignitionStep(car, 5000), undefined);
    assert.equal(takeWheel(car), false);
  }
});

test('a dry tank, damage and scripted or remote cars keep their ignition rules', () => {
  for (const blocked of [{_fuel:0}, {damage:1}]) {
    const car = Object.assign(running(), blocked);
    assert.equal(ignitionStep(car, 2000), 'stop');
    assert.equal(toggleIgnition(car, 2100), undefined);
    assert.equal(car.ignition, 'off');
    assert.doesNotMatch(ignitionHint(car, true), /kbd/);
  }
  for (const flag of ['hotwire', 'scriptedIgnition', 'proxy', 'sinking']) {
    const car = Object.assign(running(), { [flag]:true });
    assert.equal(toggleIgnition(car, 2000), undefined);
    assert.equal(car.ignition, 'running');
  }
});

test('cutting power preserves momentum, steering and both brakes, with a dead tachometer', () => {
  const world = { collide:()=>false, surfaceY:()=>({y:0,road:true}) };
  const car = running(), gauge = gaugeDrive(car);
  function drive(ctl, n) {
    for (let i=0; i<n; i++) driveStep(car, ctl, 1/60, world);
  }
  drive({gas:1}, 126);
  const speed = car.speed, dial = gauge(null, 1/60);
  assert.ok(speed > 10 && dial.rpm > 800 && car.driveLoad > 0);
  toggleIgnition(car, 3000);
  assert.equal(car.speed, speed);
  assert.equal(car.driveLoad, 0);
  drive({gas:1, steer:.45, throttle:()=>assert.fail('powered while off')}, 24);
  assert.ok(car.speed > speed*.8 && car.speed < speed && Math.abs(car.heading) > .01);
  assert.equal(gauge(dial, 1/60).rpm, 0);
  const rolling = car.speed;
  drive({gas:-1}, 10);
  assert.ok(car._serviceBrake && car.speed < rolling - 1);
  const slowing = car.speed;
  drive({brake:true}, 10);
  assert.ok(car._hbPrev && car.speed < slowing);
  assert.equal(toggleIgnition(car, 4100), 'crank');
  assert.equal(gauge(null, 1/60).rpm, 225);
  ignitionStep(car, car.fireAt);
  drive({gas:1}, 30);
  assert.ok(car.driveLoad > 0 && gauge(null, 1/60).rpm > 800);
});

test('passenger keeps rolling sound and radio across repeated driver packets and hears one new crank', () => {
  const car = running(), ghosts = makeGhostCars(new Scene()), events = [], frames = [];
  const frame = passengerAudio({
    start:()=>events.push('start'), crank:()=>events.push('crank'),
    stop:()=>events.push('leave'), coast:()=>events.push('coast'),
    drive:(_, seat, load, brake)=>frames.push([seat.ignition, seat.speed, load, brake, seat.station]),
    radio:{ follow(){} },
  });
  function packet() {
    const mix = carMix(car, { car, index:1 });
    ghosts.sync('driver', { k:'car', kd:car.kind, st:0, x:0, z:0, h:0, sp:12, mix });
    ghosts.update(.03);
    const seat = ghosts.proxyOf('driver');
    assert.equal(seat.ignition, car.ignition);
    frame(.03, seat);
  }
  try {
    car.driveLoad = .75;
    packet(); packet();
    toggleIgnition(car, 2000);
    car._serviceBrake = 1;
    packet(); packet();
    assert.deepEqual(frames.at(-1), ['off', 12, 0, -1, 2]);
    toggleIgnition(car, performance.now());
    packet(); packet();
    ignitionStep(car, car.fireAt);
    packet(); packet();
    toggleIgnition(car, car.fireAt + 500);
    packet();
    frame(.03, null);
    assert.deepEqual(events, ['start', 'coast', 'crank', 'start', 'coast', 'leave']);
  } finally { ghosts.dispose(); }
});

test('the mixer fades only combustion, then brakes and road noise remain on the same voice', () => {
  const mix = new CarMixer(48000), voices = new CarVoices(m=>mix.message(m));
  const state = {speed:0, throttle:0, brake:0, cobble:0};
  function peak() {
    voices.frame(1/60, state, 1, [], null);
    const l = new Float32Array(128), r = new Float32Array(128);
    let high = 0;
    for (let i=0; i<80; i++) {
      l.fill(0); r.fill(0);
      mix.process(l, r, 128);
      if (i>=60) for (const sample of l) high = Math.max(high, Math.abs(sample));
    }
    return high;
  }
  voices.playerStart('octavia');
  const road = mix.voices[0].road;
  assert.ok(peak() > .001);
  voices.playerCoast();
  assert.equal(voices.player, null);
  assert.equal(peak(), 0);
  assert.equal(mix.voices[0].eng, null);
  assert.equal(mix.voices[0].road, road);
  state.speed = 14; state.cobble = 1;
  assert.ok(peak() > .001);
  state.cobble = 0; state.brake = 1;
  assert.ok(peak() > .001);
  state.speed = state.brake = 0;
  voices.playerStart('octavia');
  assert.ok(peak() > .001 && voices.player.rpm > 0);
});

test('after the engine fades the surrounding traffic matches a traffic-only render sample for sample', () => {
  function render(withEngine) {
    const mix = new CarMixer(48000), voices = new CarVoices(m=>mix.message(m));
    const traffic = [{id:'van', kind:'van', speed:10, x:7, z:4}];
    const ears = {x:0, z:0, dx:0, dz:1};
    const player = withEngine ? {speed:0, throttle:0} : null;
    const l = new Float32Array(128), r = new Float32Array(128);
    if (withEngine) voices.playerStart('octavia');
    for (let frame=0; frame<25; frame++) {
      if (frame===10 && withEngine) voices.playerCoast();
      voices.frame(.016, player, 1, traffic, ears);
      for (let block=0; block<6; block++) {
        l.fill(0); r.fill(0);
        mix.process(l, r, 128);
      }
    }
    return [l, r];
  }
  const traffic = render(false);
  assert.ok(traffic.every(channel=>channel.some(v=>Math.abs(v)>.001)));
  assert.deepEqual(render(true), traffic);
});
