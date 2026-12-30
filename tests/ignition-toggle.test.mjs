import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
import { bindIgnition, crankTime, ignitionHint, ignitionStep, releaseWheel, takeWheel, toggleIgnition } from '../js/ignition.js';
import { toggleHeadlights } from '../js/car-lights.js';
import { fill } from '../js/fuel.js';
import { carMix, passengerAudio } from '../js/netcaraudio.js';
import { CarRadio } from '../js/carradio.js';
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

function controls(car, pump = null, radio) {
  const events = {}, edges = [], taps = [];
  let time;
  const target = { addEventListener(name, fn) { events[name] = fn; } };
  const key = bindIgnition(target, () => car, () => pump, c => edges.push(toggleIgnition(c, time, radio)),
    c => { toggleHeadlights(c, 0); taps.push(c.headlights); });
  const send = (type, ms, extra) => {
    time = ms;
    events[type]({ code:'KeyF', timeStamp:ms, ...extra });
  };
  return { key, edges, taps, send, step:ms=>key.step(time=ms),
    down:(...args)=>send('keydown',...args), up:(...args)=>send('keyup',...args) };
}

test('F acts once at 600 ms, never flashes, ignores repeats through firing and handles a late frame', () => {
  const car = seated(), { down, up, step, taps, edges } = controls(car);
  down(0); step(599);
  assert.equal(car.ignition, 'off');
  step(600);
  assert.equal(car.ignition, 'cranking');
  assert.equal(car.fireAt, 600 + crankTime(car.kind));
  down(800,{ repeat:true });
  assert.equal(ignitionStep(car, car.fireAt), 'start');
  down(1600); step(2500); up(2510);
  assert.match(ignitionHint(car, true), /Podrž.*vypnutí motoru/);
  down(3000); up(3600);
  assert.equal(car.ignition, 'off');
  assert.equal(car.flare, 0);
  assert.equal(ignitionStep(car, 4000), undefined);
  down(4100); step(4700); step(4800); up(5100);
  assert.deepEqual(edges, ['crank', 'stop', 'crank']);
  assert.deepEqual(taps, []);
});

test('holding F cuts the lights and the current car radio only when the motor stops', () => {
  const car = running(), radio = new CarRadio(() => null);
  const { down, up, step } = controls(car, null, radio);
  let stops = 0;
  radio.playLocal(car, { level() {}, stop() { stops++; } });
  down(0); up(100);
  car.speed = 2;
  down(200); step(800); up(850);
  car.speed = 0;
  down(1000); step(1599);
  assert.equal(car.headlights, true);
  assert.equal(radio.car, car);
  step(1600); up(1900);
  assert.equal(car.ignition, 'off');
  assert.equal(car.headlights, false);
  assert.equal(radio.car, null);
  assert.equal(radio.status, 'off');
  assert.equal(stops, 1);
  down(2000); up(2700);
  assert.equal(ignitionStep(car, car.fireAt), 'start');
  assert.equal(car.headlights, false);
  assert.equal(radio.status, 'off');

  const other = seated('tesla');
  radio.enter(car);
  assert.equal(toggleIgnition(other, 5000, radio), 'stop');
  assert.equal(other.headlights, false);
  assert.equal(radio.car, car);
});

test('moving F taps affect lights only, a hold stays invalid after braking or sliding', () => {
  for (const motion of [{speed:-3}, {speed:.15}, {vGround:1}, {_lat:4}, {yaw:.3}, {air:1}]) {
    const car=running(), { down, up, step, taps, edges }=controls(car);
    Object.assign(car,motion);
    down(100);step(698);
    assert.equal(car.headlights,undefined);
    up(699);
    assert.equal(car.headlights,true);
    down(1000);
    Object.assign(car,{speed:0,vGround:0,_lat:0,yaw:0,air:0});
    step(1700);up(2000);
    down(2100);Object.assign(car,motion);step(2200);
    assert.equal(toggleIgnition(car, 2200),undefined);
    Object.assign(car,{speed:0,vGround:0,_lat:0,yaw:0,air:0});
    up(2750);
    assert.equal(car.headlights,true);
    down(2800);up(2850);
    assert.deepEqual(taps,[true,false]);
    assert.deepEqual(edges,[]);
    assert.equal(car.ignition,'running');
  }
});

test('only U fills at the original pump and F takes precedence in either order', () => {
  const car=running(), pump={}, u={code:'KeyU'};
  const {down, up, step, taps, edges}=controls(car,pump);
  down(100);up(145);
  down(200);down(250,u);assert.ok(!step(800));up(900);up(950,u);
  assert.equal(car.ignition,'off');
  down(1000,u);assert.ok(!step(1349));assert.equal(step(1350),pump);
  down(1400);assert.ok(!step(1750));up(1780,u);up(2000);
  assert.deepEqual(edges,['stop','crank']);
  assert.deepEqual(taps,[true]);
  down(2100,u);assert.ok(!step(2500));up(2600,u);
  assert.equal(ignitionStep(car,car.fireAt),'start');
  down(4000,u);car._lat=.5;step(4020);car._lat=0;
  assert.ok(!step(4600));up(4700,u);
});

test('typing, focus changes, cancellation and another input source cannot complete a gesture', () => {
  const car = running(), { down, up, key, send, edges, taps } = controls(car, {});
  const edit = { target:{ tagName:'INPUT' } };
  for (const flag of [edit, {target:{isContentEditable:true}}, {isComposing:true}, {ctrlKey:true},
    {altKey:true}, {metaKey:true}, {defaultPrevented:true}, {code:'KeyE'}]) {
    down(0, flag); up(50);
  }
  down(100); send('focusin', 120, edit); up(550);
  down(600); up(700, edit);
  down(800); send('blur', 850); up(900);
  down(1000); send('pagehide',1050);up(1900);
  down(2000);down(2010,{code:'Escape'});up(2900);
  key.press('KeyF',3000,'touch');up(3040);key.release('KeyF',3200,'touch',true);
  down(3400);key.release('KeyF',3440,'touch');key.cancel();up(4500);
  assert.deepEqual([edges,taps],[[],[]]);
  assert.equal(car.ignition, 'running');
});

test('all manually started cars retain their chosen state across seats, electric cars switch without a starter', () => {
  for (const kind of [...CAR_KINDS, 'semi', 'trolleybus', 'roadster']) {
    const car = seated(kind);
    if (kind === 'tesla' || kind === 'roadster') {
      assert.equal(car.ignition,'running');
      assert.equal(toggleIgnition(car,0),'stop');
      assert.equal(toggleIgnition(car,700),'start');
      assert.equal(car.fireAt,0);
      continue;
    }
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
    const {down,up,step,taps,edges}=controls(car,{});
    down(0);up(50);down(100);step(900);up(940);
    down(1200,{code:'KeyU'});assert.ok(!step(1900));
    assert.deepEqual([taps,edges],[[],[]]);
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
  assert.equal(toggleIgnition(car, 3000), undefined);
  car._fuel=0;
  assert.equal(ignitionStep(car,3001),'stop');
  fill(car,Infinity);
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
  assert.equal(toggleIgnition(car,4100),undefined);
  drive({gas:-1},240);
  assert.equal(toggleIgnition(car, 8100), 'crank');
  assert.equal(gauge(null, 1/60).rpm, 225);
  ignitionStep(car, car.fireAt);
  drive({gas:1}, 30);
  assert.ok(car.driveLoad > 0 && gauge(null, 1/60).rpm > 800);
});

test('passenger keeps rolling sound, loses radio and lights on shutdown and hears one new crank', () => {
  const car = running(), ghosts = makeGhostCars(new Scene()), events = [], frames = [];
  const radio = new CarRadio(() => null);
  radio.enter(car, () => .75);
  const frame = passengerAudio({
    start:()=>events.push('start'), crank:()=>events.push('crank'),
    stop:()=>events.push('leave'), coast:()=>events.push('coast'),
    drive:(_, seat, load, brake)=>frames.push([seat.ignition, seat.speed, load, brake, seat.station]),
    radio:{ follow(){} },
  });
  function packet() {
    const mix = carMix(car, radio);
    ghosts.sync('driver', { k:'car', kd:car.kind, st:0, x:0, z:0, h:0, sp:12, mix });
    ghosts.update(.03);
    const seat = ghosts.proxyOf('driver');
    assert.equal(seat.ignition, car.ignition);
    assert.equal(seat.headlights, car.headlights);
    frame(.03, seat);
  }
  try {
    car.driveLoad = .75;
    packet(); packet();
    assert.equal(frames.at(-1)[4], 2);
    toggleIgnition(car, 2000, radio);
    car._serviceBrake = 1;
    packet(); packet();
    assert.deepEqual(frames.at(-1), ['off', 12, 0, -1, 0]);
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
