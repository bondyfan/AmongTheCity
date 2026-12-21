import test from 'node:test';
import assert from 'node:assert/strict';
import { readCloset, validOutfit, garments, togglePiece } from '../js/characters/clothes.js';
import { coldStep, coldRate, indoors } from '../js/characters/cold.js';
import { sampleClimate } from '../js/climate.js';
import { clothingPlaces, seller } from '../js/stores/clothing.js';
import { REGIONS } from '../js/regions.js';
import * as vitals from '../js/vitals.js';

test('only one piece per slot and no unowned items from storage', () => {
  for (const n of [null, {}, '512', 3, 48, 384, 2048, -1, 1.5]) assert.equal(validOutfit(n), 0);
  const outfit = garments.reduce(togglePiece, 0);
  assert.equal(outfit, 4 + 64 + 256 + 512 + 1024);
  assert.deepEqual(readCloset({ owned: 512, worn: outfit }), { owned: 512, worn: 512 });
  assert.equal(togglePiece(outfit, garments[8]), outfit - 256);
});

test('winter warning precedes damage, shelter and pause stop it, shorts chill more slowly', () => {
  const c = { exposure: 0 };
  const winter = sampleClimate(Date.UTC(2026, 0, 10), REGIONS.cz, { season: 'winter' }).bare;
  assert.ok(winter);
  coldStep(c, 200, 0, winter, false, true);
  assert.equal(c.exposure, 0);
  coldStep(c, 20, 0, winter, false, false);
  assert.match(c.warning, /bundu/);
  assert.equal(c.damage, 0);
  coldStep(c, 90, 0, winter, false, false);
  assert.ok(c.damage > 0);
  coldStep(c, 1, 0, winter, true, false);
  assert.equal(c.damage, 0);
  coldStep(c, 1, 128 + 64, winter, false, false);
  assert.match(c.warning, /kraťasy/);
  assert.equal(coldRate(128 + 8), 0);
  assert.ok(coldRate(256 + 64) < coldRate(128 + 64) && coldRate(128 + 64) < coldRate(8));
  assert.ok(coldRate(512) < coldRate(0) && coldRate(1024) < coldRate(0));
  for (const [area, season] of [
    [REGIONS.mahe, 'winter'],
    [REGIONS.cz, 'summer'],
  ]) {
    coldStep(c, 300, 0, sampleClimate(Date.UTC(2026, 0, 10), area, { season }).bare, false, false);
    assert.deepEqual(c, { damage: 0, warning: '', exposure: 0 });
  }
  assert.equal(indoors({ pos: {} }, { interiors: { modelAt: () => ({}) } }), true);
  vitals.restore({ hp: 90, armour: 60, energy: 100 });
  vitals.chill(5);
  assert.equal(vitals.hp(), 85);
  assert.equal(vitals.armour(), 60);
  vitals.chill(1000);
  assert.equal(vitals.hp(), 20);
});

test('indexed counters include seven brands and both New Yorker floors', () => {
  const all = clothingPlaces('cz');
  assert.equal(new Set(all.map((p) => p.name)).size, 7);
  assert.equal(all.length, 669);
  assert.equal(clothingPlaces('be-liege').length, 9);
  for (const pos of all.filter((p) => p.floor != null)) {
    assert.equal(seller({ pos, y: 221.56 + pos.floor * 5.2 }, {}), pos);
    assert.equal(seller({ pos, y: 216.36 }, {}), null);
  }
});

test('room relays outfit changes without sending the closet or replacing the signed look', async () => {
  const { register } = await import('node:module');
  register(new URL('./three-alias.mjs', import.meta.url));
  const { Room } = await import('../server-city/room.js');
  const { Scene } = await import('three');
  const { installDummies } = await import('../js/characters/dummy.js');
  const { setOutfit } = await import('../js/characters/clothes.js');
  installDummies();
  const a = await import('../js/netcity.js?wearA');
  const b = await import('../js/netcity.js?wearB');
  a.CityNetWS._connect = b.CityNetWS._connect = async () => {};
  const admission = { ticket: 'local', character: { look: '1-m01-m01' } };
  const sender = await a.connectCity('A', admission),
    receiver = await b.connectCity('B', admission);
  receiver._scene = new Scene();
  const room = new Room('wardrobe', 'realistic', 0);
  let frame;
  room.restore('alice:tab', { player: { ap: '1-f01-f01', nm: 'Alice' } }, null, 1, true);
  room.restore(
    'bob:tab',
    {
      readyState: 1,
      send: (raw) => {
        frame = JSON.parse(raw);
      },
    },
    null,
    2,
    false,
  );
  sender.net.sendState = (s) => room.onState('alice:tab', s);
  const player = { baseUid: 'alice', walkT: 0, pos: { x: 1, z: 2 }, y: 1 };
  function send(bits) {
    setOutfit('alice', bits);
    sender._sendState({ player });
    assert.equal(frame.state.ap, '1-f01-f01');
    assert.equal(frame.state.owned, undefined);
    // Stand in for a different page with no local choice for Alice.
    if (!receiver.remotes.size) setOutfit('alice', 0);
    receiver._peerState(frame.from, frame.state);
    receiver._updateRemotes(0.01, {});
    return receiver.remotes.get(frame.from).cit;
  }
  const dressed = send(128 + 1024);
  assert.equal(dressed.worn, 1152);
  assert.ok(dressed.group.getObjectByName('Vlněná šála'));
  assert.ok(send(1152) === dressed);
  setOutfit('alice', 1152);
  receiver._peerState('alice:tab', { x: 1, z: 2, wear: 0 });
  receiver._updateRemotes(0.01, {});
  assert.equal(receiver.remotes.get('alice:tab').cit.worn, 0);
  receiver.dispose();
  sender.dispose();
});
