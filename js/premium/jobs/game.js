import { Crew, homeVisit } from './crew.js';
import { atStop, distance, isRole, isRoute, onFoot, REWARD } from './contract.js';

function directions(ctx) {
  let pin = null, previous = null;
  function clear() {
    const map = ctx.worldMap;
    if (pin && map?.waypoint === pin && !map.followUid) {
      map.setWaypoint(previous?.x ?? null, previous?.z);
    }
    pin = previous = null;
  }
  return {
    clear,
    go(target) {
      const map = ctx.worldMap;
      if (!map || !Number.isFinite(target?.x) || !Number.isFinite(target?.z)) return;
      if (map.followUid) {
        ctx.hint('Nejdřív v mapě ukonči sledování spoluhráče.');
        return;
      }
      clear();
      previous = map.waypoint;
      map.setWaypoint(target.x, target.z);
      pin = map.waypoint;
      ctx.phone.close();
      ctx.hint('Zakázky · ' + target.name);
    },
  };
}

export function createJobs(ctx, { access, homes, rooms, visits, offerPremium }) {
  const profile = ctx.profileKey(), nav = directions(ctx);
  let crew = null, closed = false, unread = false, elapsed = 0, near = false, lastLeg = -1;
  const valid = () => !closed && !ctx.signal?.aborted && !!profile &&
    ctx.profileKey() === profile && ctx.regionId() === 'cz';
  const busy = () => !valid() || ctx.isBusy({ except: 'jobs' });
  const available = () => !busy() && onFoot(ctx);

  function ownHome() {
    const home = homes.insideHome();
    if (!home || home.region !== 'cz' || visits.currentVisit()?.isHost === false ||
        !homes.containsPlayer(ctx.world.interiors, ctx.player, home)) return null;
    return homes.ownedHomes().find(h => h.id === home.id && h.region === 'cz') ?? null;
  }
  function canPlan() {
    return available() && access.hasPremium() && !!crew?.owner && ownHome()?.id === crew.homeId;
  }
  function reset(notify = true) {
    const old = crew;
    crew = null;
    near = unread = false;
    lastLeg = -1;
    nav.clear();
    old?.split(notify);
  }
  function hint(text) {
    if (!busy()) ctx.hint('Zakázky · ' + text);
  }

  // This is the only payment path. Each local solution must have passed the
  // on-foot and location checks. Do not lose the reward at the wallet ceiling.
  function settle() {
    if (crew?.leg !== 2 || crew.paid || busy()) return;
    if (!ctx.wallet?.canEarn(REWARD)) {
      crew.notice = 'V peněžence není místo na celou odměnu. Vyzvedni ji později v Zakázkách.';
      return;
    }
    crew.paid = true;
    crew.notice = '';
    ctx.wallet.earn(REWARD, 'Loupež světla');
    hint('Hologram je váš! +' + REWARD + ' Kč');
  }

  function update() {
    if (!crew) return;
    if (!valid()) return reset(false);
    if (!crew.reconcile() || (!crew.owner && !crew.linked && crew.leg < 0)) return reset(false);
    if (crew.leg !== lastLeg) {
      nav.clear();
      near = false;
      lastLeg = crew.leg;
      if (crew.active) {
        unread = true;
        hint(crew.target.name + ' · otevři plán v mobilu');
      }
    }
    settle();
  }

  function receive(message) {
    if (!valid()) return;
    update();
    if (!crew) {
      crew = Crew.invited(rooms, visits, message);
      if (crew) {
        unread = true;
        hint('Pozvánka na Loupež světla');
      }
    } else {
      crew.receive(message, crew.leg === -1 && canPlan());
      update();
    }
  }

  const off = [
    rooms.onRoomMessage('jobs', receive),
    rooms.onRoomChange(update),
    visits.onVisitChange(update),
  ];

  function step(dt) {
    if (!crew || (elapsed += dt) < .45) return;
    elapsed = 0;
    if (!valid()) return reset(false);
    if (!crew.active) {
      if (!crew.paid && crew.leg === 2) settle();
      return;
    }
    if (!crew.solved && !busy()) {
      const arrived = atStop(ctx, crew.target);
      if (arrived && !near) hint('Jsi na místě. Otevři v mobilu Zakázky.');
      near = arrived;
    }
  }

  function view() {
    update();
    unread = false;
    if (!valid()) return { page: 'unavailable' };
    const room = rooms.currentRoom();
    const name = id => room?.members.find(m => m.id === id)?.name ?? 'Spoluhráč';
    const common = { busy: busy(), walking: onFoot(ctx) };
    if (!crew) {
      const home = ownHome(), active = homes.activeHome();
      return { ...common, page: 'intro', home: home?.name, address: active?.address || active?.name,
        premium: access.hasPremium(), ready: access.premiumStatus().ready,
        visiting: !!homeVisit(room, visits) && !room.isHost };
    }
    const group = Array.from(crew.others, ([id, m]) => ({ id, name: name(id), role: m.role, done: m.done }));
    const plan = { ...common, id: crew.id, role: crew.role, route: crew.route, leg: crew.leg,
      linked: crew.linked, group, notice: crew.notice, owner: crew.owner };
    if (crew.leg === -1) {
      if (!crew.owner) return { ...plan, page: 'invite', host: name(room.hostId),
        taken: crew.taken, confirmed: crew.confirmed };
      return { ...plan, page: 'plan', allowed: canPlan(), premium: access.hasPremium(),
        visitors: crew.visitors().filter(g => !crew.others.has(g.id)).map(g => ({ id: g.id, name: name(g.id) })),
        host: room?.isHost };
    }
    if (crew.leg === 2) return { ...plan, page: 'result', paid: crew.paid };
    const { start, arrows } = crew.board;
    return { ...plan, page: 'run', target: crew.target, meters: Math.ceil(distance(ctx.player.pos, crew.target)),
      here: atStop(ctx, crew.target), start, arrows, trace: crew.trace, solved: crew.solved,
      visiting: visits.currentVisit()?.isHost === false };
  }

  function act(shown, action, value, anchor) {
    update();
    if (!valid() || shown.id !== crew?.id || shown.leg !== crew?.leg) return;
    if (action === 'cancel') return reset();
    if (action === 'solo' && crew?.active) {
      crew.split();
      return update();
    }
    if (busy()) return;
    if (!crew) {
      if (action === 'offer' && access.premiumStatus().ready && !access.hasPremium()) {
        void offerPremium('jobs', { source: 'phone', anchor });
      }
      if (action === 'visit') visits.openVisits();
      if (action === 'rooms') rooms.openRooms();
      if (action === 'home' && access.hasPremium()) nav.go(homes.activeHome());
      if (action === 'prepare' && available() && access.hasPremium()) {
        const home = ownHome();
        if (home) crew = new Crew(rooms, visits, home.id);
      }
      return;
    }
    crew.notice = '';
    if (crew.leg === -1 && crew.owner && canPlan()) {
      if (action === 'role' && !crew.linked && isRole(value)) crew.role = value;
      if (action === 'route' && !crew.linked && isRoute(value)) crew.route = value;
      if (action === 'visit') visits.openVisits();
      if (action === 'rooms') rooms.openRooms();
      if (action === 'invite') crew.invite(value);
      if (action === 'withdraw') crew.withdraw(value);
      if (action === 'start' && shown.group.length === crew.others.size &&
          shown.group.every(m => m.role !== null && crew.others.get(m.id)?.role === m.role)) crew.start();
    } else if (crew.leg === -1 && !crew.owner && available()) {
      if (action === 'join') crew.join(value);
      if (action === 'sync' && crew.role !== null) crew.sync();
    } else if (crew.active) {
      if (action === 'pin') nav.go(crew.target);
      if (action === 'visit') visits.openVisits();
      if (action === 'sync') crew.sync();
      if (action === 'tap' && shown.trace === crew.trace && atStop(ctx, crew.target) &&
          !homes.insideHome() && !visits.currentVisit()) crew.tap(value);
    }
    update();
  }

  function dispose() {
    if (closed) return;
    closed = true;
    for (const unsubscribe of off) unsubscribe();
    reset();
  }
  return { view, act, step, dispose, badge: () => unread, active: () => !!crew?.active && valid() };
}
