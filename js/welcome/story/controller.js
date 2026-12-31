import { directions, distance } from '../kuba/route.js';
import { watchPolice } from '../police-rule.js';
import { missionStart, returnToStart } from '../mission-return.js';
import { missionCredit, missionPassed } from '../../mission-passed.js';
import { clearFailure, missionFailed } from '../../mission-failed.js';
import { chapter, memories, progress } from './chapters.js';

// Do not fetch a scene, spawn its cast or start a clock on race completion.
const files = import.meta.env?.MODE ? import.meta.glob(['./m*/index.js','./m7/return.js']) : {};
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
  const loader = n => loaders[n === 'garage' ? './m7/return.js' : './m' + n + '/index.js'];
  function unlocked(n) {
    if (disposed) return false;
    if (n === 2) return (ctx.phase === 'station' || ctx.phase === 'life') && ctx.state.kuba.outcome === 'delivered';
    if (ctx.phase !== 'life') return false;
    const { through } = progress(ctx.state);
    if (n === 'garage') return through >= 7 && memories(ctx.state).completed === 2;
    if (n === 8 && memories(ctx.state).required) return false;
    return Number.isInteger(n) && n >= 4 && n <= Math.min(9, through + 1);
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
      () => run.display(''), () => nav.clear(), () => run.scene?.dispose?.()]) {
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
    release();
    const next = ctx.state.next;
    if (result.failure) {
      // The train writes a mid-mission save. Undo only this attempt's
      // transfer, preserving a previously resumed leg or completed replay.
      if (run.transfer) {
        for (const key of ['transfer','trainReturn']) {
          if (run.transfer[key] === undefined) delete next[key];
          else next[key] = run.transfer[key];
        }
      }
      if (returnToStart(ctx,run.origin) && !ctx.save()) ctx.hint('Návrat se nepodařilo uložit.');
      return missionFailed(n, result.failure);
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
    const saved = ctx.save();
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
      deferCar(car, remove) {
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
      say(id, who, words, done) {
        if (!live()) return { stop() {} };
        const bank = run.n === 'garage' ? 7 : run.n;
        run.line = ctx.speakClip('dubina/m' + bank + '/' + id, [[0, who, words]], {
          transient:true,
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

  async function select(n) {
    if (current || !unlocked(n) || !loader(n)) return false;
    ctx.phone.close();
    clearFailure();
    const run = current = { n, display:objective(n), marker:null };
    if (n === 2) {
      run.police = watchPolice(ctx.wanted, () => {
        // A star on the completion frame takes precedence over a payout.
        run.result = { failure:'Hledá tě policie.' };
        settle(run);
      });
      if (run.police.check()) return false;
    }
    // The approach can fail before the mission loads. Until the scene
    // actually starts, use the place where the player chose the mission.
    run.origin = missionStart(ctx);
    run.api = controls(run);
    run.api.hint('Načítám · ' + title(n));
    try {
      const module = await loader(n)();
      if (current !== run || run.police?.check()) return false;
      const start = module.entry?.(ctx) ?? module.start;
      if (!Number.isFinite(start?.x) || !Number.isFinite(start?.z) || typeof module.mount !== 'function')
        throw new Error('Neplatný začátek mise ' + n);
      run.start = start;
      run.module = module;
      run.api.target(start, start.label);
      run.api.hint('Zastav na místě · ' + start.label);
      return true;
    } catch (err) {
      if (current === run) {
        console.warn('[welcome] import', n, err);
        run.api.fail('Misi se nepodařilo načíst.');
        settle(run);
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
        if (!run.scene) run.api.fail('Misi se nepodařilo spustit.');
      }
      if (!run.result) used = run.scene?.[method]?.(dt) === true;
    } catch (err) {
      console.warn('[welcome] mission', run.n, method, err);
      run.api.fail('Misi se nepodařilo dokončit.');
    }
    settle(run);
    return used;
  }

  function pastCard() {
    const allowed = () => !disposed && !current && ctx.phase === 'life' && progress(ctx.state).through >= 7;
    if (!allowed()) return null;
    const past = memories(ctx.state);
    const known = () => ctx.past?.known() ?? 0;
    return {
      ...past, known,
      play(part) {
        if (!allowed() || ![1,2].includes(part) || part > memories(ctx.state).completed + 1) return false;
        ctx.phone.close();
        return ctx.past?.start(part) ?? false;
      },
      skip() {
        if (!allowed()) return false;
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
    if (disposed || (ctx.phase !== 'life' && ctx.phase !== 'station')) return null;
    const { through, ending } = progress(ctx.state);
    const run = current;
    return {
      through, ending, past:pastCard(), number:run?.n, hint:run?.hint, ready:!!run?.marker,
      available:n => unlocked(n) && !!loader(n),
      select,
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
        ctx.hint('Misi můžeš spustit znovu přes Kampaně.');
      },
    };
  }

  return {
    get active() { return !!current; },
    get marker() { return current?.marker ?? null; },
    update(dt) {
      if (retiring.size) collectCars();
      return step('update', dt);
    },
    afterCamera: dt => step('afterCamera', dt),
    use: () => step('use'),
    select,
    card,
    dispose() { disposed = true; release(); collectCars(); clearFailure(); },
  };
}
