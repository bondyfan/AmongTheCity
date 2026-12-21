import { makePanel } from '../panel.js';
import { makeStage } from './creatorstage.js';
import { lookOf } from './appearance.js';
import { garments, slots, togglePiece } from './clothes.js';
import { clothingPlaces } from '../stores/clothing.js';
import { closet, dress, canDress } from '../career.js';

function node(parent, tag, cls, label = '') {
  const e = document.createElement(tag);
  e.className = cls;
  e.textContent = label;
  parent.append(e);
  return e;
}

export function fittingRoom(player) {
  if (!canDress()) return;
  let stage;
  const panel = makePanel({
    title: 'Šatník',
    onClose() {
      stage?.dispose();
      window.removeEventListener('keydown', capture, true);
      panel.root.remove();
    },
  });
  function capture(e) {
    if (e.key !== 'Escape' && !e.metaKey && !e.ctrlKey) e.stopImmediatePropagation();
  }
  window.addEventListener('keydown', capture, true);
  panel.card.classList.add('atc-fitting');
  const view = node(panel.body, 'div', 'fit-view');
  const canvas = node(view, 'canvas', '');
  node(view, 'small', '', 'Tažením otočíš postavu');
  const right = node(panel.body, 'div', 'fit-right');
  const tabs = node(right, 'div', 'fit-tabs');
  const list = node(right, 'div', 'fit-list');
  const status = node(right, 'div', 'fit-status');
  status.setAttribute('aria-live', 'polite');
  const button = node(right, 'button', 'fit-buy');
  const foot = node(right, 'div', 'fit-foot');
  panel.open();
  stage = makeStage(canvas, true);
  const look = lookOf(player.baseUid);
  const current = (slot) => garments.find((g) => g.slot === slot && closet().worn & g.bit);
  let selected = current(2) ?? garments.find((g) => g.bit & closet().worn) ?? garments[7];
  let preview = false;
  let shown;
  function paint() {
    const { worn, owned } = closet(),
      g = selected;
    const mine = !!(owned & g.bit),
      on = !!(worn & g.bit);
    panel.sub.textContent = 'Vlastní oblečení';
    for (const [i, t] of Array.from(tabs.children).entries()) t.setAttribute('aria-pressed', String(i === g.slot));
    list.replaceChildren();
    for (const piece of garments.filter((p) => p.slot === g.slot)) {
      const row = node(list, 'button', 'fit-piece');
      row.setAttribute('aria-pressed', String(piece === g));
      node(row, 'i', '').style.background = '#' + piece.color.toString(16).padStart(6, '0');
      node(row, 'span', '', piece.name);
      node(row, 'small', '', worn & piece.bit ? 'Na sobě' : owned & piece.bit ? 'V šatníku' : 'V prodejně');
      row.onclick = () => {
        selected = piece;
        preview = true;
        paint();
      };
    }
    const next = on || !preview || !mine ? worn : togglePiece(worn, g);
    if (shown !== next) {
      stage.setLook({ ...look, worn: next });
      shown = next;
    }
    status.textContent = on ? 'Máš na sobě' : 'Zkoušíš si';
    status.textContent += ' · ' + g.name;
    if (!preview && !on) status.textContent = worn ? 'Aktuální oblečení' : 'Na sobě máš původní oblečení.';
    button.textContent = on ? 'Sundat' : mine ? 'Obléct' : 'Vyzkoušej v kabince';
    button.disabled = !mine;
    foot.textContent = 'Každá změna uloží hru.';
    if (!mine) {
      status.textContent = 'K dostání v prodejně';
      const d = (p) => Math.hypot(player.pos.x - p.x, player.pos.z - p.z);
      const near = clothingPlaces().reduce((a, p) => (!a || d(p) < d(a) ? p : a), null);
      foot.textContent = near
        ? 'Nejblíž je ' + near.label + ' · ' + Math.round(d(near)) + ' m. U vchodu stiskni E a dojdi ke kabinkám.'
        : 'V tomto regionu nejsou prodejny. Oblečení si můžeš přivézt.';
    }
  }
  slots.forEach((s, i) => {
    const t = node(tabs, 'button', '', s);
    t.onclick = () => {
      selected = current(i) ?? garments.find((g) => g.slot === i);
      preview = true;
      paint();
    };
  });
  button.onclick = () => {
    const error = dress(selected);
    if (error) status.textContent = error;
    else {
      preview = false;
      paint();
    }
  };
  paint();
}
