import { readStand, trade } from './model.js';
import { atPier, berth, counter, distance, dryReturn, findSlip, mooredHere,
  pierHeight, shore, supplier } from './dock.js';

const wait = 'Dokonči současnou činnost a vrať se pěšky na molo.';
const full = 'U mola není volná plavební dráha. Zkus to znovu po uvolnění místa.';
const stale = 'Stav přístavu se změnil. Zkontroluj objednávku.';

export function makePort(ctx, access) {
  const key = ctx.profileKey(), play = ctx.waterPlay;
  let closed = false, boat, cargo, loading = false, near = false, showSlow = false, restored = false;
  const valid = () => !closed && !ctx.signal?.aborted && !!key && ctx.profileKey() === key &&
    ctx.graphicsApi === 'webgpu' && ctx.regionId() === 'cz' && ctx.waterPlay === play &&
    !!play && !ctx.net && !play.room && ctx.career.isFreePlay() && play.p === ctx.player;
  const current = () => valid() ? ctx.career.ventureState() : null;
  const available = () => valid() && !ctx.isBusy() && !ctx.inInterior?.() && !ctx.vitals?.down() &&
    !ctx.hunting?.handsBusy && !ctx.player.huntLoad;
  const canBoard = () => available() && access.hasPremium() && readStand(current())?.boat === 'sport';

  function releaseBoat() {
    cargo = undefined;
    if (!boat) return;
    if (play.ride === boat) {
      // Only a teardown can arrive here while the player is still aboard.
      // Let the usual landing finish before WaterPlay retires this hull.
      boat.canBoard = () => false;
      boat.retireAfterRide = true;
    } else if (play.boats.includes(boat)) play.drop(boat);
    boat = undefined;
  }

  function place(candidate) {
    candidate.canBoard = canBoard;
    play.add(candidate);
    releaseBoat();
    boat = candidate;
    restored = true;
  }

  function status() {
    const raw = current(), stand = readStand(raw);
    const busy = !available(), dock = !busy && atPier(ctx);
    const hull = boat && play.boats.includes(boat) ? boat : null;
    const riding = !!hull && play.ride === hull;
    const loaded = !!hull && !!stand?.ordered && cargo === hull;
    const moored = !!hull && !riding && dock && mooredHere(play, hull);
    return { raw, stand, busy, dock, hull, riding, loaded, moored,
      serving: dock && distance(ctx.player.pos, counter) < 3.6,
      active: access.hasPremium(), ready: access.premiumStatus().ready };
  }

  function perform(view, action, input) {
    const s = status();
    if (loading || !valid() || s.raw !== view.raw || s.hull !== view.hull || s.stand === null) return stale;
    if (!s.dock) return wait;
    if (!s.active && !(action === 'unload' && s.loaded && s.moored)) return 'Správa přístavu vyžaduje aktivní Premium.';
    if (['serve', 'clean', 'style', 'order', 'stand'].includes(action) && !s.serving)
      return 'Přejdi ke stánku na kratším konci mola.';
    if (action === 'recall') {
      if (!s.stand?.boat || s.moored || s.loaded) return stale;
      const slip = findSlip(play, s.hull);
      if (!slip) return full;
      place(slip);
      return;
    }
    const data = { ...input, delivered: s.moored && s.loaded };
    const tx = trade(s.stand, action, data);
    if (tx.error) return tx.error;
    if (tx.cost > 0 && !ctx.wallet.canPay(tx.cost)) return 'V peněžence není dost herních peněz.';
    if (tx.cost < 0 && !ctx.wallet.canEarn(-tx.cost)) return 'V peněžence už není místo na tržbu.';
    const slip = action === 'boat' && findSlip(play);
    if (action === 'boat' && !slip) return full;
    if (action === 'order' && !supplier(play.waters)) return 'Zásobovací bóje teď není dostupná.';
    const safe = dryReturn(ctx);
    if (!safe) return 'Přístupová cesta na břehu není volná.';
    loading = true;
    try {
      if (!ctx.career.saveVenture(s.raw, action, data, safe)) return 'Uložení se nezdařilo. Peníze i stánek zůstaly beze změny.';
      if (action === 'unload') cargo = undefined;
      if (slip) place(slip);
    } finally { loading = false; }
  }

  function navigate(view, target) {
    const s = status();
    if (s.busy || s.raw !== view.raw || !ctx.worldMap?.setWaypoint) return false;
    const dest = target === 'supplier' ? s.stand?.ordered && !s.loaded && supplier(play.waters)
      : target === 'boat' ? s.hull : s.riding ? berth : shore;
    if (!dest) return false;
    ctx.worldMap.setWaypoint(dest.x, dest.z);
    ctx.phone.close();
    return true;
  }

  function step() {
    if (boat && !play.boats.includes(boat)) releaseBoat();
    const stand = readStand(current());
    const riding = boat && boat === play.ride;
    if (boat && !riding && (!stand?.boat || (!access.hasPremium() && !(cargo && mooredHere(play, boat)))))
      releaseBoat();
    const ready = available();
    const dock = ready && atPier(ctx);
    if (!boat && distance(ctx.player.pos, shore) > 140) restored = false;
    if (!restored && dock && !boat && stand?.boat && access.hasPremium()) {
      // One attempt per arrival. An occupied lane stays available to
      // existing traffic. The owner can request the boat again later.
      restored = true;
      const slip = findSlip(play);
      if (slip) place(slip);
    }
    const at = dock && distance(ctx.player.pos, counter) < 3.6;
    if (at && !near && !ctx.phone.isOpen) ctx.hint('Stánek s kávou · Mobil › Přístav');
    near = at;
    if (!ready || !riding || !stand?.ordered || cargo || boat.board) return;
    const dest = supplier(play.waters);
    if (!dest || boat.w !== dest.w || distance(boat, dest) > 7) { showSlow = false; return; }
    if (Math.abs(boat.speed) > 2.3) {
      if (!showSlow) ctx.hint('U žluté bóje zpomal pod 8 km/h');
      showSlow = true;
      return;
    }
    cargo = boat;
    ctx.hint('Káva naložená · Zpět k molu, vystup a vylož ji v mobilu');
  }

  function sceneState() {
    const stand = readStand(current());
    const y = pierHeight(ctx.world);
    const dock = y != null && distance(ctx.player.pos, shore) < 120 && valid();
    const supply = dock && stand?.ordered && !cargo && (access.hasPremium() || boat && boat === play.ride);
    return { dock, y, stand, boat, cargo, buoy: supply && supplier(play.waters) };
  }

  return { status, perform, navigate, step, sceneState,
    get afloat() { return !!boat; },
    dispose() { closed = true; releaseBoat(); },
  };
}
