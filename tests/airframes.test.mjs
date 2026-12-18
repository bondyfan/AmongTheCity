import test from 'node:test';
import assert from 'node:assert/strict';
import { register } from 'node:module';
register(new URL('./three-alias.mjs', import.meta.url));
const T = await import('three');
const { buildAirfields } = await import('../js/airfield.js');
const { Helicopter, seatAnchor } = await import('../js/helicopter.js');
const { Fighter } = await import('../js/aircraft.js');
const { createAircraftMix, windLoop } = await import('../js/airframes/sound.js');

const flat = { heightAt: () => 0, collide: () => false };
const step = (vehicle, t, ctl = {}) => {
  for (let i = 0; i < 60 * t; i++) vehicle.update(1 / 60, ctl, flat);
};

test('both airports reuse finite geometry, including the rotor shafts and gear', () => {
  const { helis, fighters } = buildAirfields(new T.Scene(), flat);
  for (const [a, b, name] of [
    [helis[0], helis[1], 'R22 airframe'],
    [fighters[0], fighters.at(-1), 'JAS 39C airframe'],
  ]) {
    const get = v => v.mesh.getObjectByName(name);
    assert.ok(get(a).geometry.attributes.position.count > 1000);
    assert.equal(get(a).geometry, get(b).geometry);
    assert.equal(get(a).material, get(b).material);
    assert.equal(get(a).castShadow, true);
    a.mesh.traverse(m => {
      if (!m.isMesh) return;
      for (const attr of Object.values(m.geometry.attributes)) assert.ok(attr.array.every(Number.isFinite), m.name);
    });
    a.model.quality(true);
    const lod = a._body.children.find(m => m.isLOD);
    assert.equal(lod.getObjectForDistance(32), lod.levels[1].object);
    a.model.quality(false);
    assert.equal(lod.getObjectForDistance(32), lod.levels[0].object);
    assert.equal(lod.getObjectForDistance(3000).children.length, 0);
  }
  assert.notEqual(helis[0]._blades.material, helis[1]._blades.material);
  assert.notEqual(fighters[0]._burner.material, fighters[1]._burner.material);
});

test('parked after tile load, the skids meet the pad and both seats keep their offsets', () => {
  const h = buildAirfields(new T.Scene(), flat).helis[0];
  h.update(1 / 60, null, { ...flat, heightAt: () => 225 });
  assert.equal(h.pad.position.y, 225);
  assert.equal(h.y, h.pad.position.y + h.pad.children[0].position.y);
  assert.equal(h._body.position.y, 0);
  assert.deepEqual(seatAnchor(h, 0), { x: -1.62 * 0.26, y: 0.72, z: -0.38 });
  assert.deepEqual(seatAnchor(h, 1), { x: 1.62 * 0.26, y: 0.72, z: -0.38 });
});

test('the rotor coasts through overlap into a complete stop, even after getting out', () => {
  const h = new Helicopter(new T.Scene(), 0, 0);
  step(h, 3);
  assert.equal(h.rotorSpeed, 0);
  h.seats = [{}];
  step(h, 1.3, { lift: 1 });
  assert.ok(h._disc.visible && h._blades.visible);
  assert.ok(h._disc.material.opacity > 0 && h._disc.material.opacity < 1);
  assert.equal(h._tail.getObjectByName('Blades').visible, false);
  step(h, 2, { lift: 1 });
  assert.ok(h.airborne && !h._blades.visible);
  step(h, 4, { lift: -1 });
  assert.equal(h.airborne, false);
  h.seats[0] = null;
  step(h, 8);
  assert.equal(h.rotorSpeed, 0);
  assert.ok(!h._disc.visible && h._blades.visible);
});

test('jet tyres meet the ground and retraction, position lights and reheat respond to flight', () => {
  const j = new Fighter(new T.Scene(), 0, 0);
  j.mesh.updateMatrixWorld(true);
  for (const wheel of j._gear.children.filter(m => m.name !== 'Bay door')) {
    const bb = new T.Box3().setFromObject(wheel, true);
    assert.ok(Math.abs(bb.min.y) < 0.004);
  }
  const lamp = j.mesh.getObjectByName('Position lights');
  assert.equal(lamp.visible, false);
  Object.assign(j, { y: 146, speed: 165, airborne: true });
  step(j, 0.5, { throttle: 1 });
  assert.ok(j._gear.visible && Math.abs(j._gear.children[0].rotation.x) > 0.1);
  step(j, 1.5, { throttle: 1 });
  assert.ok(!j._gear.visible && j._burner.visible && lamp.visible);
  j.y = 1.35;
  j.airborne = false;
  step(j, 1);
  assert.ok(j._gear.visible && !j._burner.visible);
  assert.equal(j._gear.children[0].rotation.x, 0);
});

function buffer(ch, len, rate) {
  const data = Array.from({ length: ch }, () => new Float32Array(len));
  return { length: len, numberOfChannels: ch, sampleRate: rate, getChannelData: i => data[i] };
}
test('wind crossfade is continuous on both channels and cached', () => {
  const b = buffer(2, 1000, 100);
  for (let i = 0; i < 1000; i++) {
    b.getChannelData(0)[i] = i;
    b.getChannelData(1)[i] = -i;
  }
  const ctx = { sampleRate: 100, createBuffer: buffer };
  const w = windLoop(ctx, b);
  assert.equal(w, windLoop(ctx, b));
  for (let i = 0; i < 2; i++) {
    const a = w.getChannelData(i);
    assert.equal(Math.abs(a[0] - a.at(-1)), 1);
  }
});

test('late decodes do not start abandoned voices, a re-entry owns one starter and no sources survive', async () => {
  const playing = new Set();
  const param = () => ({
    setTargetAtTime(v) {
      assert.ok(Number.isFinite(v));
    },
    cancelScheduledValues() {},
  });
  const node = () => ({
    connect() {},
    disconnect() {},
    setPeriodicWave() {},
    start() {
      playing.add(this);
    },
    stop() {
      playing.delete(this);
    },
    gain: param(),
    pan: param(),
    frequency: param(),
    Q: param(),
    playbackRate: param(),
  });
  const ctx = {
    sampleRate: 100,
    currentTime: 0,
    createGain: node,
    createOscillator: node,
    createPeriodicWave: node,
    createBufferSource: node,
    createBuffer: buffer,
    createStereoPanner: node,
    createBiquadFilter: node,
  };
  const b = buffer(1, 1000, 100);
  b.duration = 10;
  let resolve;
  const delayed = new Promise(r => (resolve = r));
  const mix = createAircraftMix(
    { ctx, master: node(), exterior: node() },
    () => delayed,
    buffer(1, 100, 100),
    () => {}
  );
  const camera = new T.PerspectiveCamera(),
    heli = new Helicopter(new T.Scene(), 0, 0);
  mix(heli, false, camera);
  mix(null, false, camera);
  assert.equal(playing.size, 0);
  mix(heli, true, camera);
  resolve(b);
  await delayed;
  mix(heli, false, camera);
  assert.equal([...playing].filter(n => n.buffer === b).length, 1);
  mix(new Fighter(new T.Scene(), 0, 0), false, camera);
  await delayed;
  mix(null, false, camera);
  assert.equal(playing.size, 0);
});
