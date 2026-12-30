import { isChallengeActive } from './challenges/state.js';

// Only the small entry points belong here. Load editors, models and other
// assets inside the feature when a player actually opens it.
const files = import.meta.env?.MODE ? import.meta.glob('./*/install.js') : {};

// This identifies local game data, never a proof of subscription. Keep the
// identity stable for a world, even if another tab switches accounts.
export function profileKeyFor(career, region, relaxed) {
  const multiplayer = career.multiplayerKey();
  const owner = multiplayer || (career.isFreePlay() && career.freeBagKey());
  if (!owner || career.freeOpening() === 'replay') return null;
  return [region, relaxed ? 'relaxed' : 'realistic', owner].join(':');
}

export function travelBlocked(card, except) {
  return !!(card?.continuation?.number || card?.stage === 'pickup' ||
    card?.stage === 'drive' || card?.stage === 'ringing' || card?.replaying ||
    (except !== 'challenges' && isChallengeActive()));
}

// A camera or a journey can own the controls without being a story mission.
// The owner must be able to check for other activities while it is running.
export function activityRegistry() {
  const entries = new Set();
  return {
    register(id, active) {
      const entry = { id, active };
      entries.add(entry);
      return () => entries.delete(entry);
    },
    busy(except) {
      for (const entry of entries) if (entry.id !== except && entry.active()) return true;
      return false;
    },
    mission() {
      for (const entry of entries) if (entry.id === 'jobs' && entry.active()) return true;
      return false;
    },
  };
}

// A world or an in-place race can replace this host during a dynamic import.
// Keep disposal synchronous and isolate a failed module from the game loop.
export function createPremiumRuntime(host, modules = files, warn = console.warn) {
  const live = [];
  const updates = [];
  let closed = false;

  function release(entry) {
    entry.controller.abort();
    try { entry.instance?.dispose?.(); }
    catch (error) { warn('[premium] dispose', entry.path, error); }
  }

  async function load() {
    for (const [path, loadModule] of Object.entries(modules)) {
      if (closed) break;
      const controller = new AbortController();
      try {
        const mod = await loadModule();
        if (closed) break;
        const context = Object.defineProperties({}, Object.getOwnPropertyDescriptors(host));
        context.signal = controller.signal;
        if (host.profileKey) context.profileKey = () => context.signal.aborted ? null : host.profileKey();
        const owner = path.split('/').at(-2);
        if (host.isBusy) context.isBusy = (options = { except:owner }) =>
          context.signal.aborted || host.isBusy(options);
        if (host.registerActivity) context.registerActivity = (id, active) => {
          if (context.signal.aborted) return () => {};
          const off = host.registerActivity(id, active);
          context.signal.addEventListener('abort', off, { once:true });
          return off;
        };
        const instance = mod.install(context);
        const entry = { path, controller, instance };
        if (closed) { release(entry); break; }
        live.push(entry);
        if (instance?.step) updates.push(entry);
      } catch (error) {
        controller.abort();
        if (!closed) warn('[premium] install', path, error);
      }
    }
  }

  return {
    ready: load(),
    step(dt) {
      for (let i = 0; i < updates.length; i++) {
        const entry = updates[i];
        try { entry.instance.step(dt); }
        catch (error) {
          if (closed) break;
          updates.splice(i--, 1);
          live.splice(live.indexOf(entry), 1);
          release(entry);
          warn('[premium] step', entry.path, error);
        }
      }
    },
    dispose() {
      if (closed) return;
      closed = true;
      updates.length = 0;
      while (live.length) release(live.pop());
    },
  };
}
