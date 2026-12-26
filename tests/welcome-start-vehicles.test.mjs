import assert from 'node:assert/strict';
import test from 'node:test';
import { register } from 'node:module';

register(new URL('./three-alias.mjs', import.meta.url));
const { Scene } = await import('three');
const { START_PLACES, HOSPITALS } = await import('../js/config.js');
const { REGIONS } = await import('../js/regions.js');
const { PlayerBikes } = await import('../js/playerbike.js');
const { BikeRoom } = await import('../js/bikeroom.js');
const { RoomChanges } = await import('../js/room-changes.js');
const { MX, YZ } = await import('../js/motocross/spec.js');

function fleet(starts) {
  const world = { city: { chunkIndex: new Map() }, heightAt: () => 0,
    supportY: () => 0, collide: () => false };
  const player = { pos: {}, y: 0, canReskin: () => true };
  return new PlayerBikes(new Scene(), world, player, null, null, null, assert.fail, assert.fail, starts);
}

test('starts, respawns and return visits do not supply a bicycle or a motorcycle', () => {
  for (const region of Object.values(REGIONS)) {
    const bikes = fleet(region.czech ? START_PLACES : []);
    const places = region.czech ? [...START_PLACES, ...HOSPITALS] :
      [...Object.values(region.spawns), ...(region.hospitals ?? [])];
    for (const p of [...places, places[0]]) {
      Object.assign(bikes.player.pos, { x: p.x, z: p.z });
      bikes.draw(.4, 0);
      assert.deepEqual(bikes.shown, [], p.id ?? p.name);
      assert.equal(bikes.motos.count, 0);
      assert.equal(bikes.fleet.count, 0);
      assert.equal(bikes.hint(), '');
      assert.equal(bikes.use(), false);
      assert.deepEqual(bikes.room.packet(null), {});
    }
  }
});

test('old city IDs cannot return via riders, periodic parking or a late join snapshot', () => {
  const room = new BikeRoom(), changes = new RoomChanges({ uid: 'local' });
  room.share(changes);
  for (const { id, x, z } of START_PLACES) {
    for (const [key, type] of [['mx:' + id, MX], ['start:' + id + ':0', 0], ['start:' + id + ':1', 2]]) {
      const paint = type === MX ? YZ.paint : 0xe84523;
      const bike = [key, 3, type, paint, 0, 0, 0, 0, 1, 0];
      const bikePark = [key, 2, type, paint, x, 0, z, 0, 0, 0];
      room.sync(new Map([['peer', { uid: 'peer', state: { bike, bikePark } }]]), null, 'local');
      assert.equal(room.taken.has(key), false, key);
      assert.equal(room.parked.has(key), false, key);
      assert.equal(changes.accept(['bike', key, 1, 'peer', bikePark], false, true), false, key);
    }
  }
});

test('manually placed machines retain their IDs across visits and a peer snapshot', () => {
  const bikes = fleet(), room = new BikeRoom();
  const changes = new RoomChanges({ uid: 'peer' });
  room.share(changes);
  bikes.room.share(new RoomChanges({ uid: 'local', net: {
    sendEvent({ row }) { assert.ok(changes.accept(structuredClone(row), false, true)); },
  } }));
  const [station, away] = START_PLACES;
  Object.assign(bikes.player.pos, station);
  const bike = bikes.spawn({ ...station, y: 0, kind: 'bike' });
  const moto = bikes.spawn({ ...station, x: station.x + 4, y: 0, kind: YZ.key });
  Object.assign(bikes.player.pos, away);
  bikes.draw(.4, 0);
  assert.deepEqual(bikes.shown, []);
  Object.assign(bikes.player.pos, station);
  bikes.draw(.4, 0);
  assert.deepEqual(bikes.shown, [bike, moto]);
  assert.deepEqual([...room.parked.keys()], [bike.id, moto.id]);
  assert.equal(bikes.nearest(), bike);
});
