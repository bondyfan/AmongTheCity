import { NetGame } from '../../netcity.js';
import { makeGhostCars } from '../../netvehicles.js';
import { setLookFor } from '../../characters/appearance.js';
import { setOutfit } from '../../characters/clothes.js';
import { applyRoomRules } from './environment.js';
import { WORLD } from '../../worldsettings.js';
import { motion } from './motion.js';

// Reuse the game's avatar interpolation and seats without opening CityNetWS,
// taking over its event queue or installing a second fleet on Vehicles.
export function privateStreet(ctx, room, send, serverTime) {
  const { traffic, scene } = ctx;
  const patrolP = traffic.patrolP;
  const ghosts = makeGhostCars(scene);
  ghosts.world = ctx.world;
  let inbound, pin;
  const map = ctx.worldMap;
  const wire = {
    online: true, uid: () => room.selfId, peers: new Set(),
    onPeerState(fn) { inbound = fn; },
    onEvent() {}, onClose() {}, onStatus() {}, leave() {},
    sendState(raw) {
      const state = motion(raw, room.region);
      if (state) send({ type: 'motion', roomId: room.id, state });
    },
  };
  const game = new NetGame(wire);
  game.onRemoteVehicle = (uid, v) => ghosts.seatAnchor(uid, v.st);
  const context = { scene, camera: ctx.camera, player: ctx.player, game: ctx.game,
    world: ctx.world, trains: ctx.trains ?? {} };
  function drop(uid) {
    if (pin?.uid === uid) {
      if (map.waypoint === pin.point && !map.followUid) map.setWaypoint(null);
      pin = null;
    }
    inbound(uid, null);
    ghosts.drop(uid);
    setLookFor(uid, '');
    setOutfit(uid, 0);
    wire.peers.delete(uid);
  }
  function sync(next, now) {
    for (const id of wire.peers) if (!next.members.some(p => p.id === id)) drop(id);
    for (const p of next.members) if (p.id !== room.selfId) wire.peers.add(p.id);
    applyRoomRules(next.settings, now);
    traffic.patrolP = next.settings.police ? WORLD.police : 0;
  }
  sync(room, serverTime);
  return {
    sync,
    peer: id => game.remotes.get(id),
    locate(uid) {
      const peer = game.remotes.get(uid);
      if (!peer || !Number.isFinite(peer.state?.x) || !Number.isFinite(peer.state?.z) ||
          performance.now() - peer.lastSeen > 5000) return 'Čekám na polohu hráče.';
      if (!map?.setWaypoint || map.followUid || (map.waypoint && map.waypoint !== pin?.point))
        return 'Nejdřív zruš současný cíl na mapě.';
      map.setWaypoint(peer.state.x, peer.state.z);
      pin = { uid, point: map.waypoint };
      return 'Na mapě je poslední poloha hráče.';
    },
    receive({ fromId, state }) {
      if (!wire.peers.has(fromId) || !state || state.rg !== room.region ||
          !Number.isFinite(state.x) || !Number.isFinite(state.z)) return;
      inbound(fromId, state);
      ghosts.sync(fromId, state.veh ?? null);
    },
    step(dt) {
      ghosts.update(dt);
      game.update(dt, context);
    },
    dispose() {
      traffic.patrolP = patrolP;
      applyRoomRules(null);
      for (const id of wire.peers) drop(id);
      game.dispose();
      ghosts.dispose();
    },
  };
}
