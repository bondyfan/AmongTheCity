import { petStore } from './model.js';

function walking(ctx, steppingDown = false) {
  const { player: p, game } = ctx;
  return p && (p.grounded || steppingDown) && !p.gone && !p.inCar && !p.boarding && !p.exiting &&
    !p.ragdoll && p.held == null && !p.bike && !p.transitRide && !p.swimming &&
    !p.vault && !p.doorAnim && !game.car && !game.heli && !game.jet &&
    !ctx.waterPlay?.active && !ctx.trains?.riding && !ctx.inInterior?.() &&
    !ctx.vitals?.down() && Number.isFinite(p.pos?.x) && Number.isFinite(p.pos?.z) &&
    Number.isFinite(p.y) && Number.isFinite(p.heading) && Number.isFinite(p.speed);
}

const returned = 'Pes je v bezpečí doma.';
const noSpace = 'Tady není dost místa. Zkus volné místo na chodníku nebo v parku.';

export function companion(ctx, { access, homes, storage, events, loadBody = () => import('./dog.js') }) {
  const profile = ctx.profileKey();
  const region = ctx.regionId();
  const store = petStore(profile, storage);
  let { pet, error } = store.read();
  let body = null, mode = 'home', attached = null;
  let closed = false, pending = null, elapsed = 0, review = 0, arrival = 0, airborne = 0;
  let note = '';

  function current() {
    return !closed && !ctx.signal?.aborted && !!profile && ctx.profileKey() === profile && ctx.regionId() === region;
  }

  function home() {
    if (!current() || !access.hasPremium()) return null;
    const selected = homes.activeHome();
    if (selected?.region !== region || !selected.id) return null;
    return homes.ownedHomes().find(h => h.id === selected.id && h.region === region) ?? null;
  }

  function inside(id) {
    const here = homes.insideHome();
    return !!here && here.id === id && here.region === region &&
      (!homes.containsPlayer || homes.containsPlayer(ctx.world.interiors, ctx.player, here));
  }

  function inRoom(h) {
    return homes.containsPlayer && inside(h.id)
      ? candidate => homes.containsPlayer(ctx.world.interiors, candidate, h) : null;
  }

  function view() {
    if (!current()) return { error: 'Otevři mobil v aktivním profilu.' };
    return { pet, error, mode, note, loading: !!pending, home: home(), premium: access.hasPremium(),
      ready: access.premiumStatus().ready, busy: ctx.isBusy() };
  }

  function reset(message = '') {
    pending = null;
    arrival = elapsed = review = airborne = 0;
    body?.dispose();
    body = attached = null;
    mode = 'home';
    note = message;
  }

  function visit() {
    if (!current()) return reset();
    if (!pet || mode !== 'home') return;
    const h = home();
    if (!h || !inside(h.id)) return reset(note);
    if (attached !== h.id && !pending) arrival = .2;
  }

  function save(draft) {
    if (!current() || error || ctx.graphicsApi !== 'webgpu' || ctx.isBusy() || !home() || pending)
      return 'Teď nelze údaje změnit.';
    if (pet && draft.breed) return 'V profilu už máš psa.';
    const problem = store.save(pet ? { ...pet, name: draft.name } : draft);
    if (problem) return problem;
    ({ pet, error } = store.read());
    note = '';
    visit();
    return error;
  }

  async function summon(target, id) {
    arrival = 0;
    const token = pending = {};
    let createBody;
    try {
      ({ createBody } = await loadBody());
    } catch {
      if (pending === token) {
        reset();
        return 'Model psa se nepodařilo načíst. Zkus to znovu.';
      }
      return;
    }
    if (pending !== token) return;
    pending = null;
    const h = home();
    if (!pet || h?.id !== id || ctx.isBusy() || !walking(ctx) ||
        ctx.graphicsApi !== 'webgpu' || (target === 'home' && !inside(id))) return 'Pes zůstal doma.';
    try {
      body = createBody(ctx, pet, inRoom(h));
    } catch (error) {
      console.warn('[pets]', error);
      return 'Psa se teď nepodařilo přivolat.';
    }
    if (!body) {
      if (target === 'home') note = noSpace;
      return noSpace;
    }
    mode = target;
    attached = id;
    note = '';
  }

  function command(action) {
    if (!current() || !pet) return 'Pes není v tomto profilu dostupný.';
    const h = home();
    if (action === 'home') {
      const check = h && inRoom(h);
      if (body && check && attached === h.id && body.isInside(check)) mode = 'home';
      else {
        reset(returned);
        if (h && inside(h.id)) visit();
      }
      return;
    }
    if (!h || pending || ctx.isBusy() || !walking(ctx) || ctx.graphicsApi !== 'webgpu')
      return 'Povely můžeš dávat při volné chůzi s aktivním Premium.';
    if (attached && h.id !== attached) reset();
    if (action === 'wait' && mode === 'follow') mode = 'wait';
    if (action === 'call') {
      if (!body) return summon('follow', h.id);
      mode = 'follow';
    }
    note = '';
  }

  function step(dt) {
    if (!body && !arrival) return;
    if (!current() || ctx.graphicsApi !== 'webgpu') return reset();
    if (!body) {
      arrival = Math.max(0, arrival - dt);
      if (arrival === 0) {
        const h = home();
        if (h && inside(h.id)) {
          if (ctx.isBusy() || !walking(ctx)) arrival = .6;
          else void summon('home', h.id);
        }
      }
      return;
    }
    elapsed += dt;
    if (elapsed < (mode === 'follow' ? 1 / 30 : .1)) return;
    const t = Math.min(elapsed, mode === 'follow' ? .067 : .15);
    elapsed = 0;
    // The walk controller briefly clears grounded when stepping off a kerb.
    airborne = ctx.player?.grounded ? 0 : airborne + t;
    if (ctx.isBusy({ except: 'studio' }) || !walking(ctx, airborne < .35)) {
      reset(returned);
      // Editing the flat can replace the furniture around a resting dog.
      // Find a new spot after the edit, if the owner is still in the flat.
      visit();
      return;
    }
    review -= t;
    if (review <= 0) {
      review = .5;
      // Let an existing walk finish after expiry. Only the safe trip home
      // remains available, and no new dog can appear without revalidation.
      if ((access.hasPremium() && home()?.id !== attached) ||
          (mode === 'home' && !inside(attached))) return reset(returned);
    }
    if (!body.step(t, mode)) reset(returned);
  }

  function leave() {
    if (mode === 'home') reset();
  }
  function changed() {
    if (!current() || (attached && access.hasPremium() && home()?.id !== attached)) reset();
    visit();
  }
  function reload(e) {
    if (e.key != null && e.key !== store.key) return;
    reset();
    if (!current()) return;
    ({ pet, error } = store.read());
    visit();
  }

  const handlers = { 'atc:home-enter': visit, 'atc:home-leave': leave, 'atc:homes-change': changed, storage: reload };
  for (const [type, fn] of Object.entries(handlers)) events.addEventListener(type, fn);
  const unsubscribe = access.onPremiumChange(changed);
  visit();

  function dispose() {
    if (closed) return;
    closed = true;
    unsubscribe();
    for (const [type, fn] of Object.entries(handlers)) events.removeEventListener(type, fn);
    reset();
  }
  return { view, save, command, step, dispose, current };
}
