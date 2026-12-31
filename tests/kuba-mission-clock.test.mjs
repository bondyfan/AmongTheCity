import { beforeEach, test } from 'node:test';
import assert from 'node:assert/strict';
import { DAY_LENGTH } from '../js/config.js';
import { applyRoomRules } from '../js/premium/rooms/environment.js';
import { missionDay } from '../js/race/arrival.js';
import { NOON, raceTraffic } from '../js/race/traffic.js';
import { createStory } from '../js/welcome/story/controller.js';
import { morning } from '../js/welcome/story/m9/ending.js';
import {
  automaticTod, devTimeMode, isSynced, missionClock, overrideSky, overrideTod, pauseDevTime,
  resetClock, setDevTime, setEpoch, setRaceTime, setSoloTime, skyTod, tod, worldT,
} from '../js/worldclock.js';

let ms;
beforeEach(t => {
  ms = 0;
  t.mock.method(performance,'now',() => ms);
  t.mock.method(Date,'now',() => Date.UTC(2026,11,31) + ms);
  applyRoomRules(null);
  overrideTod(null);
  overrideSky(null);
  resetClock();
  setSoloTime(.5);
});

function sameTime(expected) {
  for (const value of [tod(), skyTod(), automaticTod()]) {
    const gap = Math.abs(value - expected);
    assert.ok(Math.min(gap, 1-gap) < 1e-8, value+' vs '+expected);
  }
}

test('night survives scene cleanup, the mission checkpoint and the next free minute', async () => {
  const start = {x:100,z:200};
  let end, saved;
  const ctx = {
    active:true, phase:'life', state:{next:{story:{through:4}}},
    game:{}, player:{pos:start}, phone:{close(){}},
    save() { saved = automaticTod(); return true; },
  };
  const story = createStory(ctx,{'./m5/index.js':async () => ({
    start,
    mount(host, mission) {
      const clock = missionClock(23.35/24,1800);
      return {
        update(dt) { clock.tick(dt); end = tod(); mission.complete(); },
        dispose:clock.dispose,
      };
    },
  })});
  assert.ok(await story.select(5));
  sameTime(.5);
  story.update(128);
  assert.equal(end,23.35/24+128/86400);
  assert.equal(devTimeMode(),'auto');
  assert.equal(ctx.state.next.story.through,5);
  assert.ok(Math.abs(saved-end)<1e-8);
  sameTime(end);
  story.dispose();
  ms += 1000;
  sameTime(end+1/DAY_LENGTH);
});

test('story jumps to dawn and the final sunrise continue from their last frame', () => {
  const dawn = missionClock(4.5/24,864);
  dawn.tick(910);
  const end = 4.5/24+.01;
  sameTime(end);
  dawn.dispose();
  sameTime(end);
  const release = morning();
  const sunrise = tod();
  assert.ok(sunrise > 0 && sunrise < .5);
  release();
  ms += 1500;
  release();
  dawn.tick(30);
  dawn.dispose();
  sameTime(sunrise + 1.5/DAY_LENGTH);
});

test('a later owner wins even when it takes the exact same minute', () => {
  const night = missionClock(.95,1800);
  overrideTod(.95);
  night.tick(150);
  night.dispose();
  assert.equal(devTimeMode(),'script');
  sameTime(.95);
  overrideTod(null);
  sameTime(.5);
  const another = missionClock(.95);
  setEpoch(Date.now());
  another.dispose();
  assert.ok(isSynced());
  assert.equal(devTimeMode(),'shared');
  assert.equal(missionClock(0),null);
  assert.notEqual(tod(),.95);
});

test('no campaign override of a preview, room, cinematic sky or timed race', () => {
  setDevTime(1,30);
  pauseDevTime(true);
  assert.equal(missionClock(.7),null);
  assert.equal(tod(),1.5/24);
  resetClock();
  applyRoomRules({hour:20});
  assert.equal(missionClock(.7),null);
  assert.equal(tod(),20/24);
  applyRoomRules(null);
  overrideSky(.9);
  assert.equal(morning(),undefined);
  assert.equal(skyTod(),.9);
  overrideSky(null);
  setRaceTime(NOON);
  assert.equal(missionClock(.7),null);
});

test('M3 keeps midnight on screen while the reproducible traffic still starts at noon', () => {
  const solar = {noon:12};
  assert.equal(missionDay({organizerBet:{mission:false}},0,solar),null);
  assert.equal(missionDay({live:{}},0,solar),null);
  const day = missionDay({organizerBet:{mission:true}},0,solar);
  assert.equal(day.solar,solar);
  overrideTod(day.hour);
  const parking = [], city = [];
  const flow = raceTraffic(
    {resetTrips(){}, setViewer(){}, update(){}},
    {buses:{resetRace(){}}, update(dt,car,time){city.push(time);}, trafficK:()=>1},
    {resetRace(){}, update(dt,car,time){parking.push(time);}},
    () => [],
  );
  for (let attempt=0;attempt<2;attempt++) {
    flow.reset();
    flow.advance(100,{x:0,z:0,heading:0});
    assert.equal(worldT(),NOON+.1);
    assert.equal(city.at(-3),.5);
    assert.ok(Math.abs(city.at(-1)-.5-.1/DAY_LENGTH)<1e-10);
    assert.deepEqual(city,parking);
    sameTime(0);
  }
});
