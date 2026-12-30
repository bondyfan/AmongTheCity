import { available, atDoor } from '../garages/model.js';
import { directions, grantPass } from './guest.js';

export function address(home) {
  const door = home.number ? ' · ' + (home.floor + 1) + '. podlaží · byt ' + home.number : '';
  return (home.address || home.name) + door;
}

export function createSite(ctx, { rooms, homes, garage, decor, hasPremium }) {
  let garageId, exit;
  const { player } = ctx;
  const profile = () => ctx.graphicsApi === 'webgpu' && !ctx.signal.aborted &&
    rooms.currentRoom()?.region === ctx.regionId() && ctx.profileKey();
  const busy = () => ctx.isBusy();
  const lookup = id => homes.homeById(id);
  const indoors = home => homes.containsPlayer(ctx.world.interiors, player, home);
  const venue = () => {
    const space = garage.garageSpace();
    if (space) {
      const home = !space.guest && lookup(garageId);
      return home ? { place:'garage', home } : null;
    }
    const home = homes.insideHome();
    return home && indoors(home) ? { place:'home', home } : null;
  };
  function present(row) {
    if (row.place === 'garage') return garage.garageSpace()?.guest === true;
    return indoors(row.home);
  }

  function valid(row, host) {
    if (!profile()) return false;
    if (host) {
      const here = venue();
      return here?.place === row.place && here.home.id === row.home.id;
    }
    return row.phase !== 'inside' || present(row);
  }

  function canHost(row) {
    return hasPremium() && valid(row, true) && row.home.region === ctx.regionId() &&
      homes.ownedHomes().some(h => h.id === row.home.id);
  }

  function nearby(row) {
    const peer = rooms.roomPeer(row.id);
    const p = peer?.state ?? peer;
    if (!p || p.veh) return false;
    const h = row.home;
    if (row.place === 'home') {
      return homes.containsPlayer(ctx.world.interiors, { pos:p, y:p.y }, h);
    }
    return Math.hypot(p.x - h.x, p.z - h.z) <= 6 && Math.abs(p.y - player.y) < 2;
  }

  function atEntrance(row) {
    if (!available(ctx) || ctx.inInterior?.() || !profile() || ctx.player.swimming ||
        ctx.player.transitRide || ctx.waterPlay?.active || ctx.hunting?.held) return false;
    if (row.place === 'garage') return Math.abs(player.speed) < .5 && atDoor(ctx, row.home);
    return indoors(row.home);
  }

  function route(row) {
    const { home, place, controller } = row;
    if (controller.signal.aborted) return;
    const key = ctx.profileKey();
    const nav = directions(ctx.worldMap, home);
    row.navigate = nav.show;
    row.restore = nav.clear;
    const release = place === 'home' && grantPass(player, home);
    controller.signal.addEventListener('abort', () => {
      nav.clear();
      if (!release) return;
      if (!ctx.signal.aborted && key === ctx.profileKey() && indoors(home)) {
        release(true);
        exit = { home, release, key, until:Date.now() + 30000 };
        ctx.hint('Můžeš v klidu vyjít stejnými dveřmi.');
      } else release();
    }, { once:true });
    if (!atEntrance(row) && !ctx.worldMap?.waypoint) nav.show();
    ctx.hint((place === 'garage' ? 'Garáž · ' : '') + address(home));
  }

  async function enter(row, data, onExit) {
    const adapter = row.place === 'garage' ? garage : decor;
    const { signal } = row.controller;
    if (signal.aborted || !atEntrance(row)) return false;
    row.restore();
    return adapter.enterGuest(data, { home:row.home, signal, onExit });
  }

  return {
    venue, profile, lookup, busy, valid, canHost, route, nearby, present, enter,
    atDoor:atEntrance,
    garageId(id) { garageId = id; },
    pose() {
      const s = garage.garageSpace();
      return s && [s.pos.x, s.pos.z, s.yaw % (2 * Math.PI)];
    },
    async snapshot(row) {
      const adapter = row.place === 'garage' ? garage : decor;
      if (!row.controller.signal.aborted && canHost(row)) return adapter.hostSnapshot(row.home);
    },
    step() {
      if (exit && (exit.key !== ctx.profileKey() || exit.until <= Date.now() || !indoors(exit.home))) {
        exit.release();
        exit = null;
      }
    },
    dispose() { exit?.release(); exit = null; },
  };
}
