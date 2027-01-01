import { makePanel, el } from './panel.js';
import { ARMS } from './armory.js';
import { needsLandscape } from './mobile-screen.js';

// Normalise diagonals, keep a quiet centre and leave the outer edge for running.
export function stickVector(x, y, radius) {
  const d = Math.hypot(x, y);
  const gain = Math.min(1, Math.max(0, (d / radius - .13) / .87)) / (d || 1);
  return { mx: x * gain, mz: y * gain, sprint: d > radius * 1.15 };
}

const icons = {
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
  more: '<path d="M5 6h14M5 12h14M5 18h14"/>',
  door: '<path d="M4 21h16M6 21V3h12v18M6 3l8 3v15M11 13h.5"/>',
  use: '<path d="M10 12V4a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v3-1a1.5 1.5 0 0 1 3 0v5q0 6-6 6h-1q-3 0-5-3l-4-6q1-2 3-1l4 4z"/>',
  jump: '<path d="M12 17V4m-7 7 7-7 7 7M5 21h14"/>',
  brake: '<circle cx="12" cy="12" r="7"/><path d="M4 5q-5 7 0 14M20 5q5 7 0 14M12 8v5m0 3v.1"/>',
  attack: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  lights: '<path d="M11 5q-3 7 0 14c14 0 14-14 0-14ZM2 9l5-2m-5 7 5-2m-5 7 5-2"/>',
  pump: '<path d="M3 21h12m-10 0V4h8v17M5 10h8m0 3h2q2 0 2 2v2a2 2 0 0 0 4 0V9l-4-4m4 6h-3V7"/>',
  exit: '<path d="M12 4H4v16h8M9 12h12l-5-5m5 5-5 5"/>',
};
const svg = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[key] + '</svg>';

function shortcuts(input, arms, driving, canSkipTrain) {
  const panel = makePanel({ title: 'Rychlé volby', onClose: () => panel.root.remove() });
  const grid = el('div', 'touch-grid');
  function add(code, name) {
    const b = el('button', 'atc-btn ghost', name);
    b.type = 'button';
    b.onclick = () => { panel.close(); input.trigger(code); };
    grid.append(b);
  }
  for (const [key, name] of [
    ['M','Mapa'], ['P','Mobil'], ['L','Jízdenky'], ['B','Auto'], ['I','Taška'], ['Y','Šatník'],
    ['G','Přehled'], ['H','Klakson / pomoc'], ['K','Zaklepat'], ['T','Přeskočit'], ['X','Vynechat úvod'],
  ]) add('Key' + key, name);
  if (canSkipTrain?.()) add('KeyN', 'Zrychlit jízdu vlakem');
  if (arms) {
    add('Digit1', driving ? 'Schovat zbraň' : 'Pěsti');
    for (let k = 2; k <= (driving ? 7 : 8); k++) {
      const slot = arms.selectGroup(k);
      if (slot) add('Digit' + k, ARMS[slot].label);
    }
    if (arms.gun) add(driving ? 'KeyQ' : 'KeyR', 'Přebít');
  }
  panel.body.append(grid, el('p', 'atc-pn-note',
    'Tažením po scéně otočíš kameru. Pro sprint posuň páčku za okraj. V autě přidej plyn pohybem nahoru, dolů brzdíš a couváš. Klepnutím na Světla je přepneš. Když stojíš, podržením stejného tlačítka vypneš nebo nastartuješ motor. U stojanu podrž Doplnit.'));
  panel.open();
}

export function installTouch({ hud, canvas, input, ignition, releaseHorn, arms, blocked, canSkipTrain }) {
  const root = el('div', 'touch-controls');
  const pad = el('div', 'touch-pad');
  const knob = el('i');
  pad.append(knob);
  pad.setAttribute('aria-label', 'Pohyb a řízení');
  const tools = el('div', 'touch-tools');
  const actions = el('div', 'touch-actions');
  root.append(pad, tools, actions);
  hud.append(root);

  function button(parent, code, name, icon) {
    const b = el('button');
    if (icon) b.innerHTML = svg(icon);
    b.append(el('span', '', name));
    b.type = 'button';
    b.dataset.control = code;
    b.setAttribute('aria-label', name);
    parent.append(b);
    return b;
  }

  const held = new Map();
  let mode = '';
  const inCall = () => !!document.body.dataset.phoneCall;
  const steering = node => node === pad ||
    (['car','tank','tactical','army'].includes(mode) && node.dataset.control === 'Space');
  function allowed(node) {
    if (needsLandscape || document.hidden || blocked()) return false;
    return inCall() ? !node || steering(node) : !document.body.dataset.panelOpen;
  }
  // Each finger owns a single control until release, even if it leaves it.
  function bind(node, start, move, end) {
    node.addEventListener('pointerdown', e => {
      if ((e.pointerType === 'mouse' && node === canvas) || e.button !== 0 || !allowed(node) || held.has(node)) return;
      e.preventDefault();
      node.setPointerCapture(e.pointerId);
      held.set(node, { id: e.pointerId, end });
      node.classList.add('pressed');
      start(e);
    });
    if (move) node.addEventListener('pointermove', e => {
      if (held.get(node)?.id === e.pointerId) move(e);
    });
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) {
      node.addEventListener(type, e => {
        if (held.get(node)?.id === e.pointerId) release(node, type !== 'pointerup');
      });
    }
  }
  function release(node, cancel) {
    const finger = held.get(node);
    held.delete(node);
    if (cancel && node.hasPointerCapture?.(finger.id)) node.releasePointerCapture(finger.id);
    node.classList.remove('pressed');
    finger.end(cancel);
  }
  function reset(except) {
    for (const node of held.keys()) if (node !== except) release(node, true);
    input.dragX = input.dragY = 0;
    input.touch.jump = false;
  }
  canvas.addEventListener('webglcontextlost', reset);
  for (const type of ['blur', 'pagehide', 'orientationchange']) window.addEventListener(type, reset);
  window.screen?.orientation?.addEventListener('change', reset);
  document.addEventListener('visibilitychange', reset);
  document.addEventListener('atc:orientation', reset);
  const observe = new MutationObserver(() => {
    if (!allowed()) return reset();
    if (inCall()) {
      for (const node of held.keys()) if (!steering(node)) release(node,true);
      input.touch.jump = false;
    }
  });
  observe.observe(document.body, { attributes: true, attributeFilter: ['data-panel-open', 'data-phone-call', 'class'] });

  let cx, cy, radius;
  function steer(e) {
    const { mx, mz, sprint } = stickVector(e.clientX - cx, e.clientY - cy, radius);
    Object.assign(input.touch, { active: true, mx, mz });
    if (sprint && mode === 'foot') input.keys.add('ShiftLeft');
    else input.keys.delete('ShiftLeft');
    knob.style.transform = 'translate(' + mx * radius + 'px,' + mz * radius + 'px)';
    pad.classList.toggle('running', sprint && mode === 'foot');
  }
  bind(pad, e => {
    const rect = pad.getBoundingClientRect();
    cx = rect.left + rect.width / 2;
    cy = rect.top + rect.height / 2;
    radius = rect.width * .33;
    steer(e);
  }, steer, () => {
    Object.assign(input.touch, { active: false, mx: 0, mz: 0 });
    input.keys.delete('ShiftLeft');
    knob.style.transform = '';
    pad.classList.remove('running');
  });

  let x, y;
  bind(canvas, e => { x = e.clientX; y = e.clientY; }, e => {
    input.dragX += (e.clientX - x) * 1.5;
    input.dragY += (e.clientY - y) * 1.5;
    x = e.clientX; y = e.clientY;
  }, () => {});

  function tap(node, fn) {
    node.onclick = () => { if (allowed(node)) fn(); };
  }
  tap(button(tools, 'KeyC', 'Kamera', 'camera'), () => input.trigger('KeyC'));
  tap(button(tools, 'more', 'Další', 'more'), () =>
    shortcuts(input, ['foot','armed','car','passenger'].includes(mode) ? arms : null, mode==='car'||mode==='passenger', canSkipTrain));
  const map = button(root, 'KeyM', 'Mapa');
  tap(map, () => input.trigger('KeyM'));

  function hold(code, label, icon) {
    const b = button(actions, code, label, icon);
    bind(b, e => {
      if (code === 'attack') input.touchAttack = input.leftPressed = true;
      else if (code === 'aim') input.mouse.right = true;
      else if (code === 'KeyF' || code === 'KeyU') ignition.press(code, performance.now(), b);
      else {
        if (code === 'Space' && (mode === 'foot' || mode === 'armed')) input.touch.jump = true;
        input.keys.add(code);
        input.trigger(code, code === 'KeyH' ? e : undefined);
      }
    }, null, cancel => {
      if (code === 'attack') {
        input.touchAttack = false;
        if (cancel) input.leftPressed = false;
        else input.leftReleased = true;
      } else if (code === 'aim') input.mouse.right = false;
      else if (code === 'KeyF' || code === 'KeyU') ignition.release(code, performance.now(), b, cancel);
      else {
        input.keys.delete(code);
        if (code === 'KeyH') releaseHorn(b,performance.now(),cancel);
        if (cancel && code === 'Space') input.touch.jump = false;
      }
    });
    return b;
  }
  let armedDriver=false, fill, door;
  function layout(next, ready) {
    // The phone stows a gun, but the same finger is still walking.
    reset(inCall() && mode==='armed' && next==='foot' ? pad : null);
    fill = door = null;
    mode = next;
    armedDriver = ready;
    root.classList.toggle('armed-driver',ready);
    actions.replaceChildren();
    root.dataset.mode = mode;
    const heavy = ['tank','tactical','army'].includes(mode);
    const riding = heavy || ['car', 'ride', 'moto', 'heli', 'jet', 'seat', 'passenger'].includes(mode);
    if (mode === 'foot' || mode === 'armed') {
      hold('attack', arms.gun ? 'Palba' : 'Úder', 'attack');
      hold('Space', 'Skok', 'jump');
      hold(arms.gun ? 'aim' : 'KeyV', arms.gun ? 'Mířit' : 'Kryt');
      door=button(actions,'KeyF','Dveře','door');
      tap(door,()=>input.trigger('KeyF'));
    } else if (mode === 'passenger') {
      if (armedDriver) {
        hold('aim', 'Mířit');
        hold('attack', 'Palba', 'attack');
      }
    } else if (mode === 'moto') {
      hold('Space', 'Smyk', 'brake');
      hold('ShiftRight', 'Po zadním', 'jump');
    } else if (heavy || mode === 'car' || mode === 'ride') {
      if (armedDriver) {
        hold('aim', 'Mířit');
        hold('attack', 'Palba', 'attack');
      }
      hold('Space', 'Brzda', 'brake');
      if (heavy || mode === 'car') {
        hold('KeyF', 'Světla', 'lights').setAttribute('aria-label', 'Světla, podržením při stání ovládáš motor');
        fill = hold('KeyU', 'Doplnit', 'pump');
      }
      if (mode==='tank') hold('KeyV','Kanón','attack');
      else hold('KeyH', 'Troubit');
    } else if (mode === 'jet' || mode === 'heli') {
      const jet = mode === 'jet';
      hold(jet ? 'KeyW' : 'ArrowUp', jet ? 'Tah +' : 'Výš');
      hold(jet ? 'KeyS' : 'ArrowDown', jet ? 'Tah −' : 'Níž');
      hold(jet ? 'KeyA' : 'ArrowLeft', 'Vlevo');
      hold(jet ? 'KeyD' : 'ArrowRight', 'Vpravo');
      hold(jet ? 'Space' : 'KeyV', jet ? 'Brzda' : 'Raketa');
    }
    hold('KeyE', riding ? 'Ven' : 'Akce', riding ? 'exit' : 'use');
  }
  return (next, atPump, atDoor) => {
    if (!allowed()) {
      if (!root.hidden) { reset(); root.hidden = true; }
      return;
    }
    if (root.hidden) root.hidden = false;
    const ready=(next==='car'||next==='passenger') && !!arms?.gun && !arms.gun.rocket;
    // Do not replace a held brake to redraw hidden weapon controls.
    if (next !== mode || (!inCall() && ready!==armedDriver)) layout(next,ready);
    if (door && door.hidden!==!atDoor) door.hidden=!atDoor;
    if (fill && fill.hidden !== !atPump) {
      if (!atPump && held.has(fill)) release(fill, true);
      fill.hidden = !atPump;
    }
  };
}

const labels = {
  E: 'Akce', F: 'Světla', U: 'Doplnit', M: 'Mapa', P: 'Mobil', C: 'Kamera', H: 'Klakson', L: 'Jízdenky',
  G: 'Přehled', I: 'Taška', Y: 'Šatník', K: 'Zaklepat', B: 'Auto', V: 'Raketa',
  WASD: 'Páčka', Shift: 'Páčka za okraj', Space: 'Skok', T: 'Přeskočit', N: 'Zrychlit jízdu vlakem',
};
export function touchHint(hint, riding) {
  for (const key of hint.querySelectorAll('kbd')) {
    if (riding && key.textContent === 'E') key.textContent = 'Ven';
    else if (Object.hasOwn(labels, key.textContent)) key.textContent = labels[key.textContent];
  }
}
