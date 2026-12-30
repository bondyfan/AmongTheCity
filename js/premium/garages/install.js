import { hasPremium } from '../access.js';
import { ownedHomes, homeById, insideHome } from '../homes/model.js';
import { currentVisit } from '../visits/api.js';
import * as fleet from '../fleet/model.js';
import { readAppearance, normalizeAppearance } from '../tuning/model.js';
import { atDoor, available, fleetRows, guestRows, publicCars } from './model.js';
import { attachGarages } from './visits.js';
import { garageStyle } from './hud.js';

const emit = (type, home) => window.dispatchEvent(new CustomEvent(type, { detail: { home } }));
const panel = ctx => document.body.dataset.panelOpen || ctx.worldMap?.open || ctx.phone?.isOpen || ctx.dealer?.open;

export function install(ctx) {
  const profile = ctx.profileKey();
  if (!profile || ctx.signal.aborted) return {};
  let live = true, elapsed = 0, sign, loadingSign = false, releaseStyle, session, loading = false;
  const valid = () => live && !ctx.signal.aborted && ctx.profileKey() === profile && ctx.graphicsApi === 'webgpu';
  const owns = home => hasPremium() && ownedHomes().some(h => h.id === home.id);
  const ownerHere = home => !insideHome() && owns(home) && !currentVisit();
  const canEnter = (home, guest) => valid() && !ctx.inInterior() && !panel(ctx) &&
    available(ctx) && atDoor(ctx, home) && (guest ? Math.abs(ctx.player.speed) < .5 : ownerHere(home));

  function hide() {
    sign?.dispose();
    sign = null;
  }

  async function enter(home, invitation) {
    const guest = !!invitation;
    const signal = invitation?.signal;
    if (loading || session || !home || signal?.aborted || !canEnter(home, guest)) return false;
    loading = true;
    let visit;
    try {
      const { createWalk } = await import('./walk.js');
      if (signal?.aborted || !canEnter(home, guest)) return false;
      const rows = guest ? guestRows(invitation.snapshot, normalizeAppearance)
        : fleetRows(fleet).map(row => ({ ...row, appearance: readAppearance(profile, row) }));
      if (!rows) return false;
      releaseStyle ??= garageStyle();
      const state = {
        home, rows, guest, fleet,
        valid: () => session === state && valid() && !signal?.aborted,
        authorized: () => !guest && state.valid() && available(ctx) && owns(home) && atDoor(ctx, home),
      };
      const abort = () => visit.dispose();
      visit = createWalk(ctx, state, () => {
        signal?.removeEventListener('abort', abort);
        if (session !== state) return;
        session = null;
        if (!guest) emit('atc:garage-leave', home);
        else if (!signal.aborted) invitation.onExit?.();
      });
      if (!ctx.openInterior(visit)) {
        visit.dispose();
        return false;
      }
      session = state;
      state.visit = visit;
      hide();
      visit.start();
      signal?.addEventListener('abort', abort, { once: true });
      if (!guest) emit('atc:garage-enter', home);
      return state.valid();
    } catch (error) {
      visit?.dispose();
      console.warn('Vstup do garáže', error);
      return false;
    } finally { loading = false; elapsed = 0; }
  }

  async function enterOwn() {
    const home = sign?.home;
    if (loading || !home || !canEnter(home, false)) return;
    if (!await enter(home) && valid()) ctx.hint('Teď nejde vstoupit do garáže.');
  }

  const detach = attachGarages({
    space: () => session?.visit.space,
    snapshot(home) {
      if (!session || home?.id !== session.home.id || !session.authorized()) return null;
      const current = fleetRows(fleet);
      if (current.length !== session.rows.length ||
          !session.rows.every(row => current.some(car => car.id === row.id))) return null;
      return publicCars(session.rows, normalizeAppearance);
    },
    enter(snapshot, options) {
      return enter(homeById(options.home?.id), { ...options, snapshot });
    },
  });

  function key(e) {
    if (!sign || e.code !== 'Enter' || e.repeat || e.isComposing || e.ctrlKey || e.metaKey || e.altKey ||
        e.target?.closest?.('input,textarea,button,select,[contenteditable]') || !canEnter(sign.home, false)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    void enterOwn();
  }

  async function approach(home) {
    loadingSign = true;
    try {
      const { entrySign } = await import('./entry.js');
      if (!valid() || session || !ownerHere(home) || ctx.isBusy() || ctx.inInterior()) return;
      const { x, z } = ctx.game.car || ctx.player.pos;
      if (Math.hypot(home.x - x, home.z - z) > 40) return;
      releaseStyle ??= garageStyle();
      sign = entrySign(ctx, home, enterOwn);
      update();
    } catch (error) {
      hide();
      console.warn('Vchod do garáže', error);
    } finally { loadingSign = false; }
  }

  function update() {
    if (!valid() || !hasPremium() || ctx.inInterior() || ctx.isBusy() || insideHome() ||
        currentVisit() || ctx.game.jet || ctx.game.heli || ctx.trains?.riding || panel(ctx)) return hide();
    const { x, z } = ctx.game.car || ctx.player.pos;
    let home, d = 40;
    for (const candidate of ownedHomes()) {
      if (candidate.region !== ctx.regionId()) continue;
      const r = Math.hypot(x - candidate.x, z - candidate.z);
      if (r < d) { home = candidate; d = r; }
    }
    if (!home || home.id !== sign?.home.id) hide();
    if (!home) return;
    if (!sign && !loadingSign) void approach(home);
    sign?.update(d, d <= 5 && canEnter(home, false), loading);
  }

  function dispose() {
    if (!live) return;
    live = false;
    window.removeEventListener('keydown', key, true);
    ctx.signal.removeEventListener('abort', dispose);
    session?.visit.dispose();
    hide();
    detach();
    releaseStyle?.();
  }

  window.addEventListener('keydown', key, true);
  ctx.signal.addEventListener('abort', dispose, { once: true });
  return {
    step(dt) {
      if (!live || session) return;
      sign?.face();
      elapsed -= dt;
      if (elapsed > 0) return;
      elapsed = sign ? .15 : .45;
      update();
    },
    dispose,
  };
}
