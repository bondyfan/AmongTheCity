import { nowMs } from '../../worldclock.js';
import { hasPremium, premiumStatus } from '../access.js';
import * as rooms from '../rooms/api.js';
import { atLounge, clubStore, lounges } from './model.js';
import { createSession } from './session.js';

// Stay subscribed for invitations even when the owner has never opened the app.
// Only the existing phone panel owns keyboard, backdrop and scroll behaviour.
export function install(ctx) {
  const profile = ctx.profileKey();
  if (!profile || ctx.graphicsApi !== 'webgpu' || !ctx.phoneHome) return;
  let closed = false, loading = false, screen, motion, sign;
  const valid = () => !closed && !ctx.signal?.aborted && ctx.profileKey() === profile && ctx.graphicsApi === 'webgpu';
  const available = () => valid() && !ctx.isBusy() && ctx.regionId() === 'cz' && !!ctx.world.clubs;
  const canDance = lounge => available() && !!motion?.standing() &&
    atLounge(ctx.world.clubs, lounge, ctx.player.pos, ctx.player.y);
  const session = createSession({
    rooms, now: nowMs, premium: hasPremium, valid, available, canDance,
    notify(text) { if (valid() && !ctx.isBusy()) ctx.hint(text); },
  });

  async function open() {
    if (loading || !valid()) return;
    const previous = ctx.phone.screen;
    if (!screen) {
      loading = true;
      try {
        const [ui, actions] = await Promise.all([import('./phone.js'), import('./motion.js'), import('./phone.css')]);
        if (!valid()) return;
        motion = actions.createMotion(ctx, session, rooms, nowMs);
        screen = ui.clubScreen({ ctx, session, motion, rooms, valid, available, canDance, now: nowMs,
          store: clubStore(profile), premiumStatus });
      } catch {
        if (valid()) ctx.hint('Kluby se nepodařilo načíst. Zkus to znovu.');
        return;
      } finally { loading = false; }
    }
    if (ctx.phone.isOpen && previous === ctx.phone.screen) ctx.phone.show(screen);
  }

  const unregister = ctx.phoneHome.registerApp({
    id: 'clubs', title: 'Kluby', open, badge: () => session.booking?.role === 'invite',
  });
  let signRequested = false;
  function showSign(b) {
    const lounge = b && session.attending && lounges[b.venue];
    if (!lounge || lounge.site !== ctx.world.clubs?.near?.p) return sign?.clear();
    if (sign) sign.update(ctx.world.clubs, lounge, b);
    else if (!signRequested) {
      signRequested = true;
      import('./sign.js').then(module => {
        if (!valid()) return;
        sign = module.createSign();
        showSign(session.sync());
      }).catch(() => { if (valid()) ctx.hint('Cedule se nenačetla. Rezervace platí.'); });
    }
  }

  function step() {
    if (!session.booking && !motion?.active && !sign?.mounted) return;
    const b = session.sync();
    if (!valid()) {
      motion?.cancel();
      sign?.clear();
      return;
    }
    showSign(b);
    motion?.step();
  }

  function dispose() {
    if (closed) return;
    session.dispose();
    closed = true;
    unregister?.();
    motion?.cancel();
    sign?.clear();
    if (screen && ctx.phone.screen === screen) ctx.phone.close();
  }
  return { step, dispose };
}
