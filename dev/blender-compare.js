// Local Vite only. Open /?devmode&blenderAB=1 and press F7 in a solo game.
// Compare the visible first-person P12.
function target(a) {
  if (!a || a.game.mode !== 'play' || a.net || document.body.dataset.panelOpen) return;
  if (a.cam().armFoot && a.footCombat?.arms.gun?.label === 'P12') {
    return window.__p12AB;
  }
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
  let busy = false, errorUntil = 0;
  function refresh() {
    const a = window.__atc;
    const hook = target(a);
    button.hidden = !hook;
    if (!hook) return;
    const status = busy ? 'Načítám…' : performance.now() < errorUntil ? 'Model není dostupný' :
      hook.enabled ? 'Po · Blender' : 'Před · Původní';
    button.textContent = ['P12', status, a.fps + ' FPS', 'F7 přepnout'].join('   ·   ');
    button.setAttribute('aria-pressed', String(hook.enabled));
  }
  async function toggle() {
    const hook = target(window.__atc);
    if (busy || !hook) return;
    const next = !hook.enabled;
    busy = true;
    errorUntil = 0;
    refresh();
    try {
      await hook.set(next);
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
