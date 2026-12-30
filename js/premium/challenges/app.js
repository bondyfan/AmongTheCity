import { hasPremium } from '../access.js';
import { listRoutes, openRoutes, validateRoute } from '../routes/model.js';
import { currentRoom, openRooms, sendRoomMessage } from '../rooms/api.js';
import { challengeClient } from './client.js';
import { challengeId, challengeLink } from './protocol.js';
import { personalBests, startSession, worldMatches } from './session.js';
import { formatTime, difference } from './race.js';
import { drawScreen } from './screen.js';

export function createApp(ctx, inbox, loadView = () => import('./view.js')) {
  const bests = personalBests(ctx), profile = ctx.profileKey(), uid = ctx.account()?.uid;
  const valid = () => !disposed && !ctx.signal.aborted && profile &&
    ctx.profileKey() === profile && ctx.account()?.uid === uid;
  const visible = () => ctx.phone.isOpen && ctx.phone.screen === screen;
  const screen = {
    title: 'Výzvy',
    build(body) { root = body; draw(); },
    enter: draw,
    leave() {
      if (pending) message = '';
      pending?.abort();
      pending = null;
    },
    refresh() { if (!valid()) ctx.phone.close(); },
  };
  let root, selected, session, pending, disposed = false, input = '', message = '';
  function draw() {
    if (!root || !valid() || ctx.phone.screen !== screen) return;
    drawScreen(root, { entries: inbox.entries(), selected, running: !!session,
      room: currentRoom(), message, input, pending: !!pending }, actions);
  }
  function status(text) {
    message = text;
    if (visible()) draw();
  }
  function select(challenge, roomId) {
    selected = challenge && { ...challenge, roomId, best: bests.load(challenge.route) };
    if (visible() && root) root.scrollTop = 0;
    input = message = '';
  }
  function own(route) {
    return hasPremium() && listRoutes().some(saved => JSON.stringify(saved) === JSON.stringify(route));
  }

  // Never apply a late response to another player, screen, invitation or world.
  async function perform(task) {
    if (pending || !valid() || !visible()) return;
    const job = pending = new AbortController();
    const active = () => valid() && pending === job && !job.signal.aborted && visible();
    status('Chvilku prosím…');
    try {
      await task(active, challengeClient(job.signal));
    } catch (error) {
      if (active()) message = error.message || 'Akce se nezdařila.';
    } finally {
      if (pending === job) {
        pending = null;
        if (visible()) draw();
      }
    }
  }

  function receive(entry) {
    const id = entry?.id ?? challengeId(input, location);
    if (!id) return status('Vlož platný odkaz na výzvu z této hry.');
    return perform(async (active, client) => {
      const result = await client.read(id);
      if (!active()) return;
      if (entry && !inbox.entries().includes(entry)) throw Error('Pozvánka už neplatí.');
      if (result.route.region !== ctx.regionId()) throw Error('Tato výzva je na jiné mapě. Otevři odkaz ve správném regionu.');
      if (entry) inbox.dismiss(entry);
      select(result, entry?.roomId);
    });
  }

  function share(ghost) {
    const item = selected;
    if (!item || session || !valid()) return;
    return perform(async (active, client) => {
      let id;
      if (item.id) {
        if (!ghost || ghost !== item.best) throw Error('Nejdřív dojeď do cíle.');
        id = await client.reply(item.id, ghost);
      } else {
        if (!uid || !own(item.route)) throw Error('Pro nové sdílení potřebuješ uloženou trasu a ověřené Premium.');
        id = await client.create(uid, item.route, ghost);
      }
      if (!active() || selected !== item) return;
      item.shared = { id, link: challengeLink(id, location), ghost };
      message = 'Odkaz je připravený.';
    });
  }
  function invite() {
    const room = currentRoom();
    if (!valid() || !selected?.shared || !room?.isHost || room.selfId !== room.hostId ||
        room.members.length < 2 || !hasPremium() || !worldMatches(selected.route, room))
      return status('Potřebuješ hostit svět se stejnými pravidly a alespoň jedním hostem.');
    const sent = sendRoomMessage('challenges', { v: 1, id: selected.shared.id });
    status(sent ? 'Pozvánka odeslána. Doručení zatím není potvrzené.' : 'Pozvánku se nepodařilo odeslat.');
  }

  function start(ghost) {
    if (session || !selected) return;
    const item = selected;
    return perform(async active => {
      const { makeView } = await loadView();
      if (!active() || selected !== item) return;
      if (!item.id && !own(item.route)) throw Error('K nové jízdě na vlastní trase potřebuješ uloženou trasu a Premium.');
      const room = currentRoom();
      if (item.roomId && room?.id !== item.roomId) throw Error('Soukromý svět už není dostupný.');
      session = startSession(ctx, item.route, ghost, room, makeView, finish);
      message = '';
      ctx.phone.close();
    });
  }
  function finish(reason, run, delta) {
    session = null;
    if (!valid() || !selected) return;
    if (run) {
      const saved = bests.save(selected.route, run);
      if (!selected.best || run.ms < selected.best.ms) {
        selected.best = run;
        if (selected.shared?.ghost) selected.shared = null;
      }
      selected.result = 'Čas ' + formatTime(run.ms) + (delta === null ? '' : ' · proti duchovi ' + difference(delta));
      reason = selected.result + (saved ? ' · Trasy → Výzvy' : ' · Záznam se nepodařilo uložit.');
    }
    status(reason);
    if (!visible()) ctx.hint(reason);
  }

  const actions = {
    edit(value) { input = value; }, receive, share, invite, start,
    dismiss(entry) { inbox.dismiss(entry); status(''); },
    back() { select(null); draw(); },
    stop() { session?.stop('Výzva ukončena.'); },
    async routes() { if (!await openRoutes()) status('Trasy teď nelze otevřít.'); },
    async rooms() { if (!await openRooms()) status('Soukromé světy nejsou dostupné.'); },
  };
  return {
    open(route) {
      if (!valid()) return false;
      if (route && !session) {
        const saved = validateRoute(route);
        if (!saved || saved.region !== ctx.regionId() || !own(saved)) return false;
        select({ route: saved, id: null, ghost: null });
      }
      ctx.showPhone(screen);
      return visible();
    },
    inboxChanged() { if (visible() && !pending && !input && !session) draw(); },
    roomChanged(room) {
      session?.roomChanged(room);
      if (selected?.roomId && selected.roomId !== room?.id) {
        screen.leave();
        select(null);
        status('Pozvánka skončila s odchodem ze světa.');
      } else if (visible() && !pending && !input) draw();
    },
    step(dt) {
      if (session && !valid()) {
        session.stop('', false);
        session = selected = null;
      }
      session?.step(dt);
    },
    stop(reason) { session?.stop(reason); },
    dispose() {
      disposed = true;
      screen.leave();
      session?.stop('', false);
      if (visible()) ctx.phone.close();
      root = selected = session = null;
    },
  };
}
