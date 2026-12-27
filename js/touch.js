import { makePanel, el } from './panel.js';
import { ARMS } from './armory.js';

// Normalise diagonals, keep a quiet centre and leave the outer edge for running.
export function stickVector(x, y, radius) {
  const d = Math.hypot(x, y);
  const gain = Math.min(1, Math.max(0, (d / radius - .13) / .87)) / (d || 1);
  return { mx: x * gain, mz: y * gain, sprint: d > radius * 1.15 };
}

const icons = {
  camera: '<path d="M3 7h4l2-3h6l2 3h4v13H3Z"/><circle cx="12" cy="13" r="4"/>',
  more: '<path d="M5 6h14M5 12h14M5 18h14"/>',
  use: '<path d="M10 12V4a1.5 1.5 0 0 1 3 0v7-3a1.5 1.5 0 0 1 3 0v3-1a1.5 1.5 0 0 1 3 0v5q0 6-6 6h-1q-3 0-5-3l-4-6q1-2 3-1l4 4z"/>',
  jump: '<path d="M12 17V4m-7 7 7-7 7 7M5 21h14"/>',
  brake: '<circle cx="12" cy="12" r="7"/><path d="M4 5q-5 7 0 14M20 5q5 7 0 14M12 8v5m0 3v.1"/>',
  attack: '<circle cx="12" cy="12" r="7"/><path d="M12 2v5m0 10v5M2 12h5m10 0h5"/>',
  engine: '<path d="M12 3v9m-5-6a8 8 0 1 0 10 0"/>',
  exit: '<path d="M12 4H4v16h8M9 12h12l-5-5m5 5-5 5"/>',
};
const svg = key => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">' + icons[key] + '</svg>';

function shortcuts(input, arms, driving) {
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
    ['G','Přehled'], ['H','Klakson / pomoc'], ['K','Zaklepat'], ['N','Rychlík'], ['T','Přeskočit'], ['X','Vynechat úvod'],
  ]) add('Key' + key, name);
  if (arms) {
    add('Digit1', driving ? 'Schovat zbraň' : 'Pěsti');
    for (let k = 2; k <= (driving ? 7 : 8); k++) {
      const slot = arms.selectGroup(k);
      if (slot) add('Digit' + k, ARMS[slot].label);
    }
    if (arms.gun) add(driving ? 'KeyQ' : 'KeyR', 'Přebít');
  }
  panel.body.append(grid, el('p', 'atc-pn-note',
    'Tažením po scéně otočíš kameru. Pro sprint posuň páčku za okraj. V autě přidej plyn pohybem nahoru, dolů brzdíš a couváš.'));
  panel.open();
}

export function installTouch({ hud, canvas, input, ignition, arms, blocked }) {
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
  function allowed() {
    return !document.hidden && !document.body.dataset.panelOpen && !blocked();
  }
  // Each finger owns a single control until release, even if it leaves it.
  function bind(node, start, move, end) {
    node.addEventListener('pointerdown', e => {
      if ((e.pointerType === 'mouse' && node === canvas) || e.button !== 0 || !allowed() || held.has(node)) return;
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
    node.classList.remove('pressed');
    finger.end(cancel);
  }
  function reset() {
    for (const node of held.keys()) release(node, true);
    input.dragX = input.dragY = 0;
    input.touch.jump = false;
  }
  canvas.addEventListener('webglcontextlost', reset);
  for (const type of ['blur', 'pagehide', 'orientationchange']) window.addEventListener(type, reset);
  document.addEventListener('visibilitychange', reset);
  const observe = new MutationObserver(() => { if (!allowed()) reset(); });
  observe.observe(document.body, { attributes: true, attributeFilter: ['data-panel-open', 'class'] });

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
    node.onclick = () => { if (allowed()) fn(); };
  }
  tap(button(tools, 'KeyC', 'Kamera', 'camera'), () => input.trigger('KeyC'));
  tap(button(tools, 'more', 'Další', 'more'), () =>
    shortcuts(input, ['foot','armed','car','passenger'].includes(mode) ? arms : null, mode==='car'||mode==='passenger'));
  const map = button(root, 'KeyM', 'Mapa');
  tap(map, () => input.trigger('KeyM'));

  function hold(code, label, icon) {
    const b = button(actions, code, label, icon);
    bind(b, () => {
      if (code === 'attack') input.touchAttack = input.leftPressed = true;
      else if (code === 'aim') input.mouse.right = true;
      else if (code === 'KeyF') ignition.press(performance.now());
      else {
        if (code === 'Space' && (mode === 'foot' || mode === 'armed')) input.touch.jump = true;
        input.keys.add(code);
        input.trigger(code);
      }
    }, null, cancel => {
      if (code === 'attack') {
        input.touchAttack = false;
        if (cancel) input.leftPressed = false;
        else input.leftReleased = true;
      } else if (code === 'aim') input.mouse.right = false;
      else if (code === 'KeyF') cancel ? ignition.cancel() : ignition.release(performance.now());
      else {
        input.keys.delete(code);
        if (cancel && code === 'Space') input.touch.jump = false;
      }
    });
  }
  let armedDriver=false;
  function layout(next, ready) {
    reset();
    mode = next;
    armedDriver = ready;
    root.classList.toggle('armed-driver',ready);
    actions.replaceChildren();
    root.dataset.mode = mode;
    const riding = ['car', 'ride', 'moto', 'heli', 'jet', 'seat', 'passenger'].includes(mode);
    if (mode === 'foot' || mode === 'armed') {
      hold('attack', arms.gun ? 'Palba' : 'Úder', 'attack');
      hold('Space', 'Skok', 'jump');
      hold(arms.gun ? 'aim' : 'KeyV', arms.gun ? 'Mířit' : 'Kryt');
    } else if (mode === 'passenger') {
      if (armedDriver) {
        hold('aim', 'Mířit');
        hold('attack', 'Palba', 'attack');
      }
    } else if (mode === 'moto') {
      hold('Space', 'Smyk', 'brake');
      hold('ShiftRight', 'Po zadním', 'jump');
    } else if (mode === 'car' || mode === 'ride') {
      if (armedDriver) {
        hold('aim', 'Mířit');
        hold('attack', 'Palba', 'attack');
      }
      hold('Space', 'Brzda', 'brake');
      if (mode === 'car') hold('KeyF', 'Motor', 'engine');
      hold('KeyH', 'Troubit');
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
  return next => {
    if (!allowed()) {
      if (!root.hidden) { reset(); root.hidden = true; }
      return;
    }
    if (root.hidden) root.hidden = false;
    const ready=(next==='car'||next==='passenger') && !!arms?.gun && !arms.gun.rocket;
    if (next !== mode || ready!==armedDriver) layout(next,ready);
  };
}

const labels = {
  E: 'Akce', F: 'Motor', M: 'Mapa', P: 'Mobil', C: 'Kamera', H: 'Klakson', L: 'Jízdenky',
  G: 'Přehled', I: 'Taška', Y: 'Šatník', K: 'Zaklepat', B: 'Auto', V: 'Raketa',
  WASD: 'Páčka', Shift: 'Páčka za okraj', Space: 'Skok', T: 'Přeskočit', N: 'Rychlík',
};
export function touchHint(hint, riding) {
  for (const key of hint.querySelectorAll('kbd')) {
    if (riding && key.textContent === 'E') key.textContent = 'Ven';
    else if (Object.hasOwn(labels, key.textContent)) key.textContent = labels[key.textContent];
  }
}
