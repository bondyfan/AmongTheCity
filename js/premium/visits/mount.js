import { bindVisits, publishVisit } from './api.js';
import { createSession } from './session.js';
import { createSite } from './site.js';
import { visitScreen } from './screen.js';

export function mount(ctx, adapters) {
  const { rooms, garage, onPremiumChange } = adapters;
  const site = createSite(ctx, adapters);
  let timer, loading, release, disposed = false;
  const events = new AbortController();
  const session = createSession({ site, rooms, hint:ctx.hint, change });
  const screen = visitScreen(ctx, session, site, rooms);

  function change() {
    if (disposed) return;
    if (session.size && !timer) timer = setInterval(session.tick, 250);
    if (!session.size) { clearInterval(timer); timer = null; }
    if (session.current()?.place === 'garage') {
      if (!loading && !release) {
        loading = import('./avatars.js').then(({ garagePeople }) => {
          if (!disposed && session.current()?.place === 'garage')
            release = garagePeople(garage.onGarageStep, session.peers);
        }).catch(() => {
          if (!disposed) ctx.hint('Postavy v garáži se nepodařilo načíst.');
        }).finally(() => { loading = null; });
      }
    } else { release?.(); release = null; }
    screen.invalidate();
    publishVisit();
  }

  function open() {
    if (disposed || !ctx.profileKey() || ctx.graphicsApi !== 'webgpu') return false;
    session.sync();
    if (ctx.phone.screen !== screen || !ctx.phone.isOpen) ctx.showPhone(screen);
    return ctx.phone.isOpen && ctx.phone.screen === screen;
  }

  const unbind = bindVisits({
    current:session.current, get guest() { return session.guest; },
    leave:() => session.clear(), open,
  });
  const unregister = ctx.phoneHome.registerApp({
    id:'visits', title:screen.title, open, badge:() => session.guest?.phase === 'invited',
  });
  function sync() { session.sync(); screen.invalidate(); }
  const offPremium = onPremiumChange(sync);
  const on = (name, fn) => window.addEventListener(name, fn, { signal:events.signal });
  on('atc:garage-enter', e => { site.garageId(e.detail?.home?.id); sync(); });
  on('atc:garage-leave', () => { site.garageId(null); sync(); });
  on('atc:home-enter', sync);
  on('atc:home-leave', sync);
  on('atc:homes-change', sync);
  on('pagehide', () => session.clear());

  function dispose() {
    if (disposed) return;
    disposed = true;
    events.abort();
    ctx.signal.removeEventListener('abort', dispose);
    offPremium();
    clearInterval(timer);
    release?.();
    session.dispose();
    site.dispose();
    unbind();
    unregister();
    if (ctx.phone.screen === screen && ctx.phone.isOpen) ctx.phone.close();
  }
  ctx.signal.addEventListener('abort', dispose, { once:true });
  return { step:site.step, dispose };
}
