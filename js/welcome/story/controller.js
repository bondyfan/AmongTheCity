import { directions, distance } from '../kuba/route.js';
import { cleanStart, watchPolice } from '../police-rule.js';
import { missionStart, returnToStart, stopMissionDeath } from '../mission-return.js';
import { clearWalk, releaseFailed } from '../kuba/walk-away.js';
import { missionCredit, missionPassed } from '../../mission-passed.js';
import { clearFailure, missionFailed } from '../../mission-failed.js';
import { chapter, memories, progress } from './chapters.js';
import { replayKuba } from '../campaign.js';
import { nextStory, storyStart } from './starts.js';
import { meeting } from './waiting.js';

// Keep M2 and its imports with the running game. A deployment during M1
// can retire the old chunk before the player reaches Kuba. Loading code
// doesn't mount the encounter or start its clock.
const files = import.meta.env?.MODE ? import.meta.glob(['./m*/index.js','!./m2/index.js','./m7/return.js']) : {};
if (import.meta.env?.MODE) {
  const path = './m2/index.js';
  const trip = import.meta.glob('./m2/index.js', { eager:true })[path];
  files[path] = async () => trip;
}
const title = n => chapter(n)[1];

function objective(n) {
  if (typeof document === 'undefined') return () => {};
  const box = document.createElement('div');
  box.className = 'kb-objective';
  const heading = document.createElement('b'), copy = document.createElement('span');
  heading.textContent = n === 'garage' ? 'Pardubice' : 'Mise ' + n;
  copy.setAttribute('aria-live','polite');
  box.append(heading, copy);
  return text => {
    if (!text) return box.remove();
    if (copy.textContent !== text) copy.textContent = text;
    if (!box.isConnected) document.body.append(box);
  };
}

function canBegin({ player, game, trains, vitals }, start) {
  if (player.bike || game.heli || game.jet || trains?.riding || player.transitRide || player.vault ||
      player.doorAnim || vitals?.down?.() || (player.inCar && !game.car)) return false;
  const car = game.car;
  return (!car || (!car.airborne && !car.air && Math.hypot(car.speed, car._lat ?? 0) < 1.5)) &&
    distance(car ?? player.pos, start) < 12;
}

export function createStory(ctx, loaders = files) {
  const nav = directions(ctx);
  const retiring = new Map();
  let current = null, disposed = false;
  let chosen, pending, paused, pickup;
  const loader = n => loaders[n === 'garage' ? './m7/return.js' : './m' + n + '/index.js'];
  function unlocked(n) {
    if (disposed) return false;
    if (n === 1) return ctx.phase === 'explore' || ctx.phase === 'life';
    if (n === 2) return (ctx.phase === 'station' || ctx.phase === 'life') && ctx.state.kuba.outcome === 'delivered';
    if (ctx.phase !== 'life') return false;
    const { through } = progress(ctx.state);
    if (n === '7A' || n === '7B') return through >= 7 && (n === '7A' || memories(ctx.state).completed >= 1);
    if (n === 'garage') return through >= 7 && memories(ctx.state).completed === 2;
    if (n === 8 && memories(ctx.state).required) return false;
    return Number.isInteger(n) && n >= 4 && n <= Math.min(9, through + 1);
  }

  function clearMeeting() {
    const old = pending;
    pending = null;
    old?.dispose();
  }

  function prepare(n) {
    if (current || !unlocked(n)) return false;
    if (pending?.n !== n) clearMeeting();
    else pending.show();
    chosen = n === nextStory(ctx) ? null : n;
    paused = null;
    return true;
  }

  function approach(dt) {
    if (pickup && ctx.phase !== 'kuba') { pickup.dispose(); pickup = null; }
    if (chosen && !unlocked(chosen)) chosen = null;
    const going = ctx.phase === 'explore' && ctx.state.kuba?.enRoute;
    const n = going ? 1 : chosen ?? nextStory(ctx);
    const pos = ctx.player?.pos;
    if (!pos || !n || !unlocked(n)) return clearMeeting();
    if (paused) {
      if (distance(pos,paused) < 70) return;
      paused = null;
    }
    const start = storyStart(ctx,n);
    if (pending && (pending.n !== n || distance(pending.start,start) > 1 || distance(pos,start) > 145))
      clearMeeting();
    if (!pending && ctx.active && distance(pos,start) < 105) {
      const load = n === 1 ? () => import('../kuba/passenger.js') :
        loader(n === '7A' || n === '7B' ? 'garage' : n);
      if (load) pending = meeting(ctx,n,start,load);
    }
    pending?.update(dt);
    // Only an accepted lift is automatic. A map pin alone still asks for E.
    if (going && ctx.game.car && pending?.offer()?.ready) beginHere();
  }

  function beginHere() {
    const offer = pending?.offer();
    if (!offer?.ready || !unlocked(offer.n) || !cleanStart(ctx)) return false;
    const { n, at } = offer;
    if (n === 1 || n === '7A' || n === '7B') {
      if (n === 1) {
        nav.clear();
        if (!replayKuba(ctx)) {
          clearMeeting();
          chosen = null;
          return true;
        }
        pickup = pending.take()?.takeKuba?.();
      } else if (!ctx.past?.start(n === '7A' ? 1 : 2)) return true;
      clearMeeting();
      chosen = null;
      nav.clear();
    } else select(n,false,at);
    return true;
  }

  // Only manual cancellation while moving needs a delayed exit.
  function collectCars() {
    const { player, game } = ctx;
    for (const [car, remove] of retiring) {
      if (!disposed && !car.sinking && (game.car === car || player.inCar === car ||
          player.exiting?.veh === car || player.boarding?.veh === car || player.doorAnim?.veh === car)) continue;
      retiring.delete(car);
      remove(ctx, car);
    }
  }

  function release() {
    const run = current;
    if (!run) return;
    current = null;
    for (const cleanup of [() => run.police?.dispose(), () => run.line?.stop(),
      () => run.display(''), () => nav.clear(), () => run.scene?.dispose?.(), () => run.waiting?.dispose?.()]) {
      try { cleanup(); }
      catch (err) { console.warn('[welcome] dispose', run.n, err); }
    }
  }

  // The canonical ending and the wallet share one welcome checkpoint.
  // Replays, including a different decision, leave both of them intact.
  function settle(run) {
    if (current !== run || !run.result || run.police?.check()) return;
    const { n, result } = run;
    let amount = 0;
    run.passed = !result.failure;
    if (run.passed) release();
    else releaseFailed(ctx,release);
    const next = ctx.state.next;
    if (result.failure) {
      paused = { ...ctx.player.pos };
      // An express skip has an asynchronous jump and a position pin.
      // Releasing this ride invalidates both before the panel opens.
      if (n === 2 && ctx.express?.skipping && ctx.trains?.riding) ctx.trains.eject();
      // The train writes a mid-mission save. Undo only this attempt's
      // transfer, preserving a previously resumed leg or completed replay.
      if (run.transfer) {
        for (const key of ['transfer','trainReturn']) {
          if (run.transfer[key] === undefined) delete next[key];
          else next[key] = run.transfer[key];
        }
      }
      stopMissionDeath(ctx);
      if (!ctx.save()) ctx.hint('Konec pokusu se nepodařilo uložit.');
      let restarting;
      return missionFailed(n, result.failure, {
        ctx,
        restore() {
          clearWalk(ctx);
          if (returnToStart(ctx,run.origin) && !ctx.save()) ctx.hint('Návrat se nepodařilo uložit.');
        },
        retry() {
          const loading = select(n,true,run.here ? run.origin : null);
          restarting = current;
          return loading;
        },
        cancel() {
          if (current && current === restarting && !current.scene) release();
        },
      });
    }
    const replay = n === 2 ? next.transfer === 'done' :
      n === 'garage' ? !!next.returned : progress(ctx.state).through >= n;
    if (n === 2) {
      delete next.trainReturn;
      next.transfer = 'done';
    } else if (n === 'garage') next.returned = true;
    else if (!replay) {
      next.story = { through:n, ending:result.ending };
      if (n === 7) next.interlude = true;
      if (result.ending === 'betray') amount = missionCredit(ctx.wallet,250000,'Poslední sázka');
    }
    const saved = ctx.save({passed:true});
    const detail = !saved ? 'Postup se nepodařilo uložit.' :
      replay ? 'Opakování dokončeno. Původní výsledek zůstává.' :
      n === 2 ? 'Oslov pořadatele u aut, až budeš chtít závodit.' :
      n === 7 ? 'Další mise · 7A · Poslední vlak' :
      n === 'garage' ? 'Další mise · Návnada' :
      n < 9 ? 'Další mise · ' + title(n + 1) :
      result.ending === 'save' ? 'Kuba je v bezpečí.' : 'Přijal jsi nabídku pořadatele.';
    missionPassed(title(n),{amount,detail});
  }

  function controls(run) {
    const live = () => current === run && !run.result;
    return {
      get waiting() { return run.waiting; },
      deferCar(car, remove, handOver) {
        if (run.passed) return handOver(ctx, run.n, car);
        if (disposed || !run.cancelled) return false;
        const exiting = ctx.player.exiting?.veh === car;
        if (!exiting && ctx.game.car !== car && ctx.player.inCar !== car) return false;
        if (!exiting && !car.air && !car.airborne &&
            Math.hypot(car.speed, car._lat ?? 0) < .45) return false;
        retiring.set(car, remove);
        return true;
      },
      hint(text) {
        if (!live() || run.hint === text) return;
        run.hint = text;
        run.display(text);
      },
      target(at, label) {
        if (!live()) return;
        if (at == null) {
          nav.clear();
          run.marker = run.pinned = null;
          return;
        }
        const { x, z } = at;
        if (!Number.isFinite(x) || !Number.isFinite(z)) return;
        const name = label || title(run.n);
        if (x === run.marker?.x && z === run.marker?.z && name === run.marker?.label) return;
        run.marker = { x, z, kind:'story', label:name, rim:false };
        // A slow tracker moves only centimetres per frame. Measure from
        // the last route request, not the last rendered position.
        if (!run.pinned || run.pinned.label !== name || distance(run.pinned, at) >= 5) {
          nav.point(run.marker, !run.pinned);
          run.pinned = run.marker;
        }
      },
      say(id, who, words, done, { meter = false } = {}) {
        if (!live()) return { stop() {} };
        const bank = run.n === 'garage' ? 7 : run.n;
        run.line = ctx.speakClip('dubina/m' + bank + '/' + id, [[0, who, words]], {
          transient:true, meter,
          done() { if (live() && !run.police?.check()) done?.(); },
        });
        return run.line;
      },
      complete(ending) {
        if (!live()) return;
        if (run.n === 9 && ending !== 'save' && ending !== 'betray') {
          run.result = { failure:'Chybí volba u výjezdu.' };
          return;
        }
        run.result = { ending:run.n === 9 ? ending : null };
      },
      fail(reason) {
        if (live()) run.result = { failure:reason || 'Misi se nepodařilo dokončit.' };
      },
    };
  }

  async function select(n,retry = false,at = null) {
    if (current || !unlocked(n) || !loader(n) || !cleanStart(ctx)) return false;
    ctx.phone.close();
    if (!cleanStart(ctx) || current || !unlocked(n)) return false;
    if (!retry) clearFailure();
    clearWalk(ctx);
    const waiting = pending?.n === n ? pending.take() : null;
    clearMeeting();
    chosen = paused = null;
    const run = current = { n, display:objective(n), marker:null, waiting, here:!!at };
    run.police = watchPolice(ctx.wanted, () => {
      // A star on the completion frame takes precedence over a payout.
      run.result = { failure:'Hledá tě policie.' };
      settle(run);
    }, () => !!run.scene?.allowsPursuit?.());
    if (run.police.check()) return false;
    // A refused start must not save or move the player.
    run.origin = missionStart(ctx);
    run.api = controls(run);
    run.api.hint('Načítám · ' + title(n));
    let module;
    try {
      module = await loader(n)();
      if (current !== run || run.police?.check()) return false;
      const start = module.entry?.(ctx) ?? module.start;
      if (!Number.isFinite(start?.x) || !Number.isFinite(start?.z) || typeof module.mount !== 'function')
        throw new Error('Neplatný začátek mise ' + n);
      // The speaker or a free bay can be well away from the nominal pin.
      run.start = at ?? (retry && run.origin ? run.origin : start);
      run.module = module;
      // Rebuild the encounter under cover. The normal handoff takes
      // these same actors on the first live frame, with no second cast.
      if (retry && ctx.scene && !run.waiting && module.stage) {
        run.waiting = module.stage(ctx);
        run.waiting?.update?.(0);
        // The two cars in Přelouč are prepared one bay at a time.
        if (run.waiting?.takeCars) run.waiting.update(0);
      }
      if (at || retry) return true;
      run.api.target(start, start.label);
      run.api.hint('Zastav na místě · ' + start.label);
      return true;
    } catch (err) {
      if (current === run && !run.police?.check()) {
        console.warn(module ? '[welcome] entry' : '[welcome] import', n, err);
        // No scene started. Don't eject the player or overwrite a resumed save.
        paused = { ...ctx.player.pos };
        release();
        ctx.hint(module ? 'Začátek mise se nepodařilo připravit.' :
          'Misi se nepodařilo načíst. Zkontroluj připojení a obnov hru.');
      }
      return false;
    }
  }

  function step(method, dt) {
    const run = current;
    if (!run) return false;
    if (run.police?.check()) return false;
    if (!unlocked(run.n)) run.api.fail('Tahle část příběhu už není dostupná.');
    else if (ctx.vitals?.down?.()) run.api.fail('Kvůli zranění nemůžeš pokračovat.');
    else if (ctx.player.held != null) run.api.fail('Zadržela tě policie.');
    if (run.result) { settle(run); return false; }
    if (!run.module) return false;
    let used = false;
    try {
      if (!run.scene && method === 'update' && ctx.active && canBegin(ctx, run.start)) {
        run.origin = missionStart(ctx);
        if (run.n === 2) {
          const {transfer,trainReturn} = ctx.state.next;
          run.transfer = {transfer,trainReturn};
        }
        run.api.target(null);
        run.api.hint('');
        run.scene = run.module.mount(ctx, run.api);
        if (run.police.check()) return false;
        if (!run.scene) run.api.fail('Misi se nepodařilo spustit.');
        // The same press talks to Kuba or Tereza, or knocks on the door.
        else if (run.here && !run.result && [5,7,'garage'].includes(run.n)) run.scene.use?.();
      }
      if (!run.result && !run.police.check()) used = run.scene?.[method]?.(dt) === true;
    } catch (err) {
      console.warn('[welcome] mission', run.n, method, err);
      run.api.fail('Misi se nepodařilo dokončit.');
    }
    settle(run);
    return used;
  }

  // The phone can choose which encounter waits in the world. Only an
  // interaction there enters select(), even when we're already at the pin.
  function navigate(n) {
    if (current || !unlocked(n) || !ctx.worldMap?.setWaypoint) return false;
    const start = storyStart(ctx, n);
    if (!Number.isFinite(start?.x) || !Number.isFinite(start?.z) || !prepare(n)) return false;
    ctx.phone.close();
    nav.point(start, true);
    ctx.hint('Navigace · ' + start.label + ' · Na místě zvol Začít.');
    return true;
  }

  function pastCard() {
    const allowed = () => !disposed && !current && ctx.phase === 'life' && progress(ctx.state).through >= 7;
    if (!allowed()) return null;
    const past = memories(ctx.state);
    const known = () => ctx.past?.known() ?? 0;
    return {
      ...past, known,
      navigate(part) {
        if (!allowed() || ![1,2].includes(part) || part > memories(ctx.state).completed + 1) return false;
        return navigate(part === 1 ? '7A' : '7B');
      },
      skip() {
        if (!allowed() || !cleanStart(ctx)) return false;
        const completed = memories(ctx.state).completed;
        const seen = known();
        if (![1,2].includes(seen) || seen <= completed) return false;
        ctx.state.next.past = seen;
        if (!ctx.save()) {
          ctx.state.next.past = completed;
          ctx.hint('Přeskočení se nepodařilo uložit.');
          return false;
        }
        return true;
      },
    };
  }

  function card() {
    if (disposed || (ctx.phase !== 'life' && ctx.phase !== 'station' && ctx.phase !== 'explore')) return null;
    const { through, ending } = progress(ctx.state);
    const run = current;
    return {
      through, ending, past:pastCard(), number:run?.n, hint:run?.hint, ready:!!run?.marker,
      available:n => unlocked(n) && (n === 1 || n === '7A' || n === '7B' || !!loader(n)),
      navigate, select,
      route() {
        if (!run || current !== run || !run.marker) return;
        ctx.phone.close();
        nav.point(run.marker, true);
        run.pinned = run.marker;
      },
      cancel() {
        if (!run || current !== run) return;
        ctx.phone.close();
        if (run.police?.check()) return;
        if (run.result) return settle(run);
        run.cancelled = true;
        release();
        ctx.hint('Misi můžeš začít znovu na místě. Trasu najdeš v mobilu v Kampaních.');
      },
    };
  }

  return {
    get active() { return !!current; },
    checkAttempt: () => current?.police?.check() ?? false,
    get marker() { return current?.marker ?? null; },
    get kubaPosition() { return current?.result ? null : current?.scene?.kubaPosition?.() ?? null; },
    update(dt) {
      // Sprinting on the way to meet Kuba already teaches the keyboard gesture.
      if (ctx.player?.sprinting && !ctx.state.next.sprintHintDone && ctx.active && !ctx.input?.touch?.active)
        ctx.state.next.sprintHintDone = true;
      if (retiring.size) collectCars();
      if (current) return step('update', dt);
      approach(dt);
    },
    afterCamera: dt => step('afterCamera', dt),
    use: () => current ? step('use') : beginHere(),
    offer: () => pending?.offer(),
    dismiss: () => pending?.dismiss(),
    takePickup() { const actor = pickup; pickup = null; return actor; },
    finishPickup() {
      pickup?.dispose();
      pickup = null;
      if (pending?.n === 1) clearMeeting();
      nav.clear();
      chosen = null;
    },
    takePassenger: () => current?.waiting?.takeKuba?.(),
    prepare,
    select,
    card,
    dispose() {
      disposed = true;
      clearMeeting();
      pickup?.dispose();
      pickup = null;
      release();
      collectCars();
      clearFailure();
    },
  };
}
