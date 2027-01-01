import { MOBILE } from '../../../../mobile.js';
import { canInteract } from '../../../activity.js';
import { distance } from '../../../kuba/route.js';
import { trainPending } from '../../../organizer-bet.js';

const movement = ['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowLeft','ArrowDown','ArrowRight'];

// Only the first approach in Pardubice. Keep the flag in this character's
// normal checkpoint, without saving a new position halfway through the walk.
export function sprintHint(ctx) {
  const { player, input, state } = ctx;
  if (MOBILE || !input || !trainPending(state) || state.next.transfer !== 'train' ||
      state.next.sprintHintDone || typeof document === 'undefined') return;

  let tip, target, start, elapsed = 0;
  function hide() {
    tip?.remove();
    tip = target = null;
    elapsed = 0;
  }
  function update(dt,goal) {
    if (!tip && state.next.sprintHintDone) return;
    if (!goal || !canInteract(ctx) || ctx.express.skipping || input.touch?.active ||
        player.sprinting || player.tired > 0 || player.aimLock || player.cover || player.huntLoad ||
        player.vault || player.ragdoll) return hide();

    // The stick also synthesizes Shift. Require actual keyboard movement,
    // and let the player stop to read once the hint has appeared.
    const moving = input.moveX || input.moveZ;
    if (!tip && (!moving || player.grounded === false)) return hide();
    if (moving && !movement.some(code => input.keys.has(code))) return hide();
    if (innerWidth < 640 || innerHeight < 480 || document.querySelector('.kb-subtitle, #hud.show-help'))
      return hide();
    if (tip) {
      if ((elapsed += dt) >= 5) hide();
      return;
    }
    const metres = distance(player.pos,goal);
    if (target !== goal) {
      target = goal;
      start = metres;
      elapsed = 0;
    }
    if ((elapsed += dt) < 1.2 || start-metres < 2) return;
    tip = document.createElement('div');
    tip.className = 'kb-sprint';
    tip.setAttribute('role','status');
    tip.innerHTML = '<b>Běh</b> drž <kbd>Shift</kbd> <b>Sprint</b> rychle 2× <kbd>Shift</kbd>, podruhé drž';
    document.body.append(tip);
    state.next.sprintHintDone = true;
    elapsed = 0;
  }
  return {update,hide};
}
