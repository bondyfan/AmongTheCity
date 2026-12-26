import { el } from '../panel.js';
import { canDress, closet, dress } from '../career.js';
import { garments, slots, togglePiece } from '../characters/clothes.js';
import { money, canPay } from '../wallet.js';
import { kc } from '../prices.js';
import { relaxed } from '../playrules.js';
import { seller, visits } from './clothing.js';
import { frontage, passage, threshold } from './boutique-door.js';
import { slideFront } from './clothing-signs.js';
import { fittingWalk } from './fitting-walk.js';

let visit;
export const shopping = () => !!visit;
export const shopRoom = () => visit?.room;
export function checkShop() {
  visit?.check();
}
export function shopFrame(dt) {
  visit?.frame(dt);
}
export const shopFillsView = () => !!visit?.full;
export function drawShop(gpu) {
  visit?.draw(gpu);
}

if (typeof window !== 'undefined') {
  for (const name of ['keydown', 'keyup'])
    window.addEventListener(
      name,
      (e) => {
        if (!visit) return;
        e.stopImmediatePropagation();
        if (e.metaKey || e.ctrlKey) return;
        if (e.key === 'Escape' || e.code === 'KeyE' || e.code === 'KeyY' || e.code.startsWith('Arrow'))
          e.preventDefault();
        visit.key(e);
      },
      true,
    );
}

function node(parent, tag, cls, label = '') {
  const b = el(tag, cls, label);
  parent.append(b);
  return b;
}

function stopInput(input) {
  input.keys.clear();
  input.cancelCombat();
  input.mouse.left = input.mouse.right = input.leftPressed = input.leftReleased = false;
  input.wheelSteps = input.dragX = input.dragY = input.touch.mx = input.touch.mz = 0;
}

export function enterBoutique(player, world, input, renderer, toast, warm, city, camera) {
  const shop = seller(player, world);
  if (!shop || visit || !canDress() || !player._cit?.human) return false;
  const dialog = el('dialog', 'atc-boutique panel');
  dialog.setAttribute('aria-label', shop.name);
  const controller = new AbortController(),
    { signal } = controller;
  const listen = (target, type, fn) => target.addEventListener(type, fn, { signal });
  const keys = new Set();
  const path = passage(frontage(world.city, shop, player.pos), player);
  if (!path.clearApproach(world)) {
    toast('Postav se přímo před dveře prodejny.', 'info');
    return true;
  }
  const s = fittingWalk(closet().worn, shop, path);
  s.stride = player.walkT;
  const canvas = renderer.domElement;
  const locked = !!document.pointerLockElement;
  const previous = document.activeElement;
  document.exitPointerLock?.();
  document.body.dataset.panelOpen = '1';
  document.body.append(dialog);
  dialog.showModal();
  player.speed = 0;
  stopInput(input);
  const guide = node(dialog, 'div', 'bt-guide');
  node(guide, 'div', 'bt-place', shop.name);
  node(guide, 'small', 'bt-help', 'W A S D  ·  pohyb');
  const leave = node(guide, 'button', 'bt-exit', 'K východu');
  const booths = node(guide, 'button', 'bt-booths', 'Ke kabinkám');
  booths.hidden = true;
  const action = node(guide, 'button', 'bt-action', 'Vcházíš do prodejny…');
  action.disabled = leave.disabled = true;
  const veil = node(dialog, 'div', 'bt-veil');
  veil.hidden = true;
  const card = node(veil, 'section', 'bt-card atc-fitting');
  card.setAttribute('role', 'dialog');
  card.setAttribute('aria-label', 'Zkušební kabinka');
  const head = node(card, 'header', '');
  node(head, 'b', '', shop.name);
  const balance = node(head, 'span', '');
  const close = node(head, 'button', 'bt-close', '×');
  close.setAttribute('aria-label', 'Opustit kabinku');
  node(card, 'h2', '', 'Zkušební kabinka');
  const tabs = node(card, 'div', 'fit-tabs');
  const list = node(card, 'div', 'fit-list');
  const rotate = node(card, 'div', 'bt-turn');
  const left = node(rotate, 'button', '', '↶  Doleva');
  const right = node(rotate, 'button', '', 'Doprava  ↷');
  const status = node(card, 'div', 'fit-status');
  status.setAttribute('aria-live', 'polite');
  const buy = node(card, 'button', 'fit-buy');
  const back = node(card, 'button', 'bt-back', 'Zpět do prodejny  ·  Esc');
  let room,
    slot = 0,
    selected = null,
    turn = 0,
    spin = 0,
    last = '',
    pointer = null,
    up = false,
    returning = false;
  function dispose() {
    if (signal.aborted) return;
    controller.abort();
    visit = null;
    visits.delete(player);
    slideFront(shop, 0);
    if (!displaced) path.restore();
    s.phase = 'outside';
    dialog.close();
    dialog.remove();
    stopInput(input);
    delete document.body.dataset.panelOpen;
    room?.dispose();
    previous?.focus?.({ preventScroll: true });
    if (!displaced && locked && !document.hidden) canvas.requestPointerLock?.()?.catch(() => {});
  }
  function failed(err) {
    dispose();
    console.error('Prodejna', err);
    toast('Prodejnu se nepodařilo otevřít.', 'info');
  }
  function exitBooth() {
    if (veil.hidden) return;
    veil.hidden = true;
    keys.clear();
    selected = null;
    spin = turn = 0;
    s.cancel(closet().worn);
    dialog.focus();
  }
  function escape() {
    if (!veil.hidden) exitBooth();
    else {
      if (s.fitting) s.cancel(closet().worn);
      leaveShop();
    }
  }
  listen(window, 'pagehide', dispose);
  listen(window, 'blur', () => keys.clear());
  listen(dialog, 'cancel', (e) => {
    e.preventDefault();
    escape();
  });
  for (const type of [
    'mousedown',
    'mouseup',
    'mousemove',
    'pointerdown',
    'pointerup',
    'click',
    'touchstart',
    'touchend',
    'touchmove',
    'wheel',
  ])
    listen(dialog, type, (e) => e.stopPropagation());
  function hit(e) {
    return e.target === veil && document.elementFromPoint(e.clientX, e.clientY) === veil;
  }
  veil.onpointerdown = (e) => {
    pointer = e.button === 0 && hit(e) ? e.pointerId : null;
    up = false;
  };
  veil.onpointerup = (e) => {
    up = pointer === e.pointerId && hit(e);
  };
  veil.onpointercancel = () => {
    pointer = null;
    up = false;
  };
  veil.onclick = (e) => {
    if (up && e.target === veil) exitBooth();
    pointer = null;
    up = false;
  };
  close.onclick = back.onclick = exitBooth;
  function leaveShop() {
    keys.clear();
    returning = true;
    if (s.atExit) s.use();
    else s.guide(true);
  }
  leave.onclick = leaveShop;
  booths.onclick = () => {
    keys.clear();
    s.guide();
  };
  left.onclick = () => (spin -= Math.PI / 4);
  right.onclick = () => (spin += Math.PI / 4);

  const price = (g) => (relaxed ? 'Zdarma' : kc(g.price));
  function paint() {
    const { worn, owned } = closet(),
      busy = s.phase !== 'pose',
      g = selected;
    const on = g && !!(worn & g.bit),
      mine = g && !!(owned & g.bit);
    balance.textContent = relaxed ? 'Volná hra' : kc(money());
    for (const [i, t] of Array.from(tabs.children).entries()) {
      t.setAttribute('aria-pressed', String(i === slot));
      t.disabled = busy;
    }
    list.replaceChildren();
    for (const piece of garments.filter((a) => a.slot === slot)) {
      const row = node(list, 'button', 'fit-piece');
      row.setAttribute('aria-pressed', String(g === piece));
      node(row, 'i', '').style.background = '#' + piece.color.toString(16).padStart(6, '0');
      node(row, 'span', '', piece.name);
      node(row, 'small', '', worn & piece.bit ? 'Sundat' : owned & piece.bit ? 'V šatníku' : price(piece));
      row.disabled = busy || g === piece;
      row.onclick = () => {
        if (s.phase !== 'pose') return;
        selected = piece;
        s.yaw = Math.atan2(Math.sin(s.yaw + turn), Math.cos(s.yaw + turn));
        spin = turn = 0;
        s.tryOn(togglePiece(closet().worn, piece));
        paint();
      };
    }
    left.disabled = right.disabled = busy;
    status.textContent = busy
      ? 'Převlékáš se…'
      : !g
        ? 'Vyber si kousek k vyzkoušení.'
        : on
          ? 'Sundat · ' + g.name
          : 'Zkoušíš si · ' + g.name;
    buy.disabled = !!(busy || !g || (!mine && !canPay(g.price)));
    buy.textContent = busy
      ? 'Chvilku strpení…'
      : !g
        ? 'Vyber oblečení'
        : on
          ? 'Sundat'
          : mine
            ? 'Obléct'
            : !canPay(g.price)
              ? 'Nemáš dost peněz'
              : relaxed
                ? 'Vzít a obléct'
                : 'Koupit a obléct · ' + price(g);
  }
  slots.forEach((title, i) => {
    const tab = node(tabs, 'button', '', title);
    tab.onclick = () => {
      slot = i;
      paint();
    };
  });
  buy.onclick = () => {
    if (veil.hidden || !selected || s.phase !== 'pose' || s.shown !== togglePiece(closet().worn, selected)) return;
    if (!check()) return;
    const g = selected;
    const err = dress(g, s);
    if (err) {
      status.textContent = err;
      return;
    }
    selected = null;
    paint();
    status.textContent = (closet().worn & g.bit ? 'Oblečeno' : 'Sundáno') + ' · ' + g.name + ' · uloženo';
  };
  function use() {
    if (s.phase === 'approach' || s.phase === 'enter') return leaveShop();
    if (s.phase !== 'walk' || returning) return;
    keys.clear();
    if (s.atBooth || s.atExit) s.use();
    else s.guide();
  }
  action.onclick = use;
  function key(e) {
    if (e.type === 'keyup') {
      keys.delete(e.code);
      return;
    }
    if (e.repeat) return;
    if (e.key === 'Escape') {
      escape();
      return;
    }
    if (!veil.hidden) {
      if (s.phase === 'pose' && e.code === 'ArrowLeft') left.click();
      if (s.phase === 'pose' && e.code === 'ArrowRight') right.click();
      return;
    }
    if (e.code === 'KeyE' || e.code === 'KeyY') {
      use();
      return;
    }
    keys.add(e.code);
  }
  const down = (a, b) => Number(keys.has(a) || keys.has(b));
  let displaced = false;
  function check() {
    // A respawn or another controller can take ownership of the player.
    // Preserve the new position instead of rewinding it to the entrance.
    displaced = shop !== seller(player, world);
    if (!displaced && canDress()) return true;
    dispose();
    return false;
  }
  function frame(dt) {
    if (!room) return;
    try {
      if (s.z < threshold) warm(dt);
      const old = s.phase;
      const dx = down('KeyD', 'ArrowRight') - down('KeyA', 'ArrowLeft');
      const dz = down('KeyS', 'ArrowDown') - down('KeyW', 'ArrowUp');
      if (s.phase === 'walk' && (dx || dz)) returning = false;
      s.step(dt, dx, dz);
      if (returning && s.phase === 'walk') {
        if (s.atExit) s.use();
        else if (!s.walking) s.guide(true);
      }
      if (s.phase === 'outside') {
        dispose();
        return;
      }
      path.place(s);
      slideFront(shop, path.open);
      if (s.phase === 'pose' && old !== 'pose') {
        veil.hidden = false;
        paint();
        if (old === 'align') tabs.children[slot].focus({ preventScroll: true });
      }
      guide.hidden = s.fitting;
      const key = [s.phase, s.atBooth, s.atExit, s.walking, returning].join();
      if (last !== key) {
        last = key;
        dialog.dataset.phase = s.phase;
        leave.disabled = s.phase !== 'walk' || returning;
        booths.hidden = !s.atExit || returning || s.walking;
        action.disabled = leave.disabled || (s.walking && !s.atBooth);
        action.textContent =
          s.phase === 'enter' || s.phase === 'approach'
            ? 'Vcházíš do prodejny…'
            : returning || s.phase === 'line' || s.phase === 'exit' || s.phase === 'return'
              ? 'Odcházíš…'
              : s.atBooth
                ? 'E  ·  Zkusit oblečení'
                : s.atExit && !s.walking
                  ? 'E  ·  Vyjít ven'
                  : s.walking
                    ? 'Jdeš ke kabinkám…'
                    : 'E  ·  Dojít ke kabinkám';
      }
      turn += (spin - turn) * (1 - Math.exp(-11 * dt));
      room.move(
        dt,
        s,
        window.innerWidth < 690 && window.innerWidth < window.innerHeight ? card.offsetHeight : card.offsetWidth,
        turn,
      );
    } catch (err) {
      failed(err);
    }
  }
  visit = {
    frame, key, check,
    get room() { return s.z < threshold ? path.room : null; },
    get full() { return room?.full; },
    draw(gpu) {
      try { room?.render(s, gpu); }
      catch (err) { failed(err); }
    },
  };
  visits.set(player, { world, path, s });
  import('./boutique-scene.js')
    .then(({ boutiqueScene }) => {
      if (!signal.aborted) room = boutiqueScene(renderer, player, shop.name, city, camera, path);
    })
    .catch((err) => {
      if (!signal.aborted) failed(err);
    });
  return true;
}
