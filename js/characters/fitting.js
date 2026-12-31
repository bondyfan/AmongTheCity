import { el, makePanel } from '../panel.js';
import { makeStage } from './creatorstage.js';
import { lookOf } from './appearance.js';
import { clothingPlaces } from '../stores/clothing.js';
import { dress, canDress, multiplayerKey } from '../career.js';
import { styleSession } from '../premium/style/install.js';
import { wardrobeActions } from '../premium/style/actions.js';
import { wardrobeView } from '../premium/style/view.js';

function shopDirections(player) {
  const d = p => Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
  const near = clothingPlaces().reduce((a, p) => (!a || d(p) < d(a) ? p : a), null);
  return near
    ? 'Nejblíž je ' + near.label + ' · ' + Math.round(d(near)) + ' m. U vchodu stiskni E a dojdi ke kabinkám.'
    : 'V tomto regionu nejsou prodejny. Oblečení si můžeš přivézt.';
}

export function fittingRoom(player) {
  if (!canDress()) return;
  const previous = document.activeElement;
  const signal = styleSession(player)?.signal;
  const actions = wardrobeActions(player);
  let stage, dispose;
  const panel = makePanel({
    title: 'Šatník',
    onClose() {
      signal?.removeEventListener('abort', panel.close);
      dispose?.();
      stage?.dispose();
      window.removeEventListener('keydown', capture, true);
      panel.root.remove();
      if (previous?.isConnected) previous.focus?.({ preventScroll: true });
    },
  });
  function capture(e) {
    if (e.key === 'Escape' || e.target?.closest?.('dialog.atc-offer,dialog.atc-premium')) return;
    if (e.key === 'Tab') {
      const controls = [...panel.card.querySelectorAll('button:enabled,input')].filter(b => b.offsetWidth);
      const i = controls.indexOf(document.activeElement);
      const n = controls.length;
      e.preventDefault();
      controls[(i + (e.shiftKey ? -1 : 1) + n) % n]?.focus();
    }
    e.stopImmediatePropagation();
  }
  window.addEventListener('keydown', capture, true);
  signal?.addEventListener('abort', panel.close, { once: true });
  panel.card.classList.add('atc-fitting', 'atc-style');
  panel.card.setAttribute('aria-label', 'Šatník');
  const view = el('div', 'fit-view');
  const canvas = el('canvas');
  canvas.setAttribute('aria-label', 'Náhled oblečení');
  const edit = el('button', 'style-editor', 'Upravit vzhled postavy');
  edit.onclick = () => {
    if (!actions.current()) return panel.close();
    panel.close();
    window.dispatchEvent(new CustomEvent('atc:look'));
  };
  if (multiplayerKey()) {
    edit.disabled = true;
    edit.textContent = 'Vzhled upravíš v menu Multiplayer';
  }
  const mirror = el('div', 'style-mirror');
  mirror.append(canvas, el('small', '', 'Tažením otočíš postavu'));
  view.append(mirror, edit);
  const right = el('div', 'fit-right');
  panel.body.append(view, right);
  panel.open();
  stage = makeStage(canvas,{fitting:true});
  const look = lookOf(player.baseUid);
  let shown;
  dispose = wardrobeView(right, panel.sub, actions, {
    dress,
    directions: () => shopDirections(player),
    preview(worn) {
      if (shown !== worn) stage.setLook({ ...look, worn });
      shown = worn;
    },
  });
}
