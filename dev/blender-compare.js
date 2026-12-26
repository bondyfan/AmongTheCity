// Local Vite only. Open /?devmode&blenderAB=1 and press F7 in a solo game.
// Prefer the visible first-person prop, then the current or nearest liftback.
function target(a) {
  if (!a || a.game.mode !== 'play' || a.net || document.body.dataset.panelOpen) return;
  if (a.cam().armFoot && a.footCombat?.arms.gun?.label === 'P12') {
    return { name: 'P12', hook: window.__p12AB };
  }
  const driving = a.game.car;
  let car = driving?.kind === 'octavia' ? driving : null;
  if (!driving && a.vehicles) {
    const { x, z } = a.player.pos;
    let best = 12;
    for (const other of a.vehicles.cars) {
      if (other.kind !== 'octavia' || other.ai || !other.mesh.visible) continue;
      const d = Math.hypot(x - other.x, z - other.z);
      if (d < best) { car = other; best = d; }
    }
  }
  if (car) return { name: 'Octavia IV', hook: window.__octaviaAB, car };
}

export function install() {
  if (document.getElementById('blender-compare')) return;
  const button = document.createElement('button');
  button.id = 'blender-compare';
  button.type = 'button';
  button.hidden = true;
  button.setAttribute('aria-keyshortcuts', 'F7');
  button.style.cssText = 'position:fixed;bottom:18px;left:50%;transform:translateX(-50%);z-index:45;' +
    'background:#0b141fee;color:#f2f7ff;border:1px solid #ffffff50;border-radius:10px;' +
    'font:600 13px/1.35 system-ui;font-variant-numeric:tabular-nums;padding:11px 16px;cursor:pointer';
  document.body.append(button);
  let busy = false, currentCar = null, errorUntil = 0;
  const active = t => t.car ? t.car === currentCar : !!t.hook?.enabled;
  function refresh() {
    const a = window.__atc;
    const t = target(a);
    button.hidden = !t;
    if (!t) return;
    const status = busy ? 'Načítám…' : performance.now() < errorUntil ? 'Model není dostupný' :
      active(t) ? 'Po · Blender' : 'Před · Původní';
    button.textContent = [t.name, status, a.fps + ' FPS', 'F7 přepnout'].join('   ·   ');
    button.setAttribute('aria-pressed', String(active(t)));
  }
  async function toggle() {
    const t = target(window.__atc);
    if (busy || !t) return;
    const next = !active(t);
    busy = true;
    errorUntil = 0;
    refresh();
    try {
      if (t.car && currentCar && currentCar !== t.car) {
        await t.hook.set(false, currentCar);
        currentCar = null;
      }
      if (t.car) {
        await t.hook.set(next, t.car);
        currentCar = next ? t.car : null;
      } else {
        await t.hook.set(next);
      }
    } catch (error) {
      console.error('Blender A/B', error);
      errorUntil = performance.now() + 3000;
    } finally {
      busy = false;
      refresh();
    }
  }
  function key(event) {
    if (event.code !== 'F7' || event.repeat || event.altKey || event.ctrlKey || event.metaKey ||
        event.target.closest?.('input,textarea,select,[contenteditable]') || !target(window.__atc)) return;
    event.preventDefault();
    event.stopPropagation();
    toggle();
  }
  button.addEventListener('click', toggle);
  window.addEventListener('keydown', key, true);
  const timer = setInterval(refresh, 300);
  import.meta.hot?.dispose(() => {
    clearInterval(timer);
    window.removeEventListener('keydown', key, true);
    button.remove();
  });
}
