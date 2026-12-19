import { audioGraph, initAudio, setVolume } from '../audio.js';
import { outside } from './backdrop.js';

const gate = `
<style>
:host{color-scheme:dark;font:16px/1.5 system-ui;color:#fff4ea}
#shade{position:fixed;inset:0;background:#160c21ad;display:grid;place-items:center;overflow:auto;backdrop-filter:blur(5px)}
section{background:linear-gradient(145deg,#451d36,#1f142b);border:1px solid #cc997377;border-radius:20px;box-shadow:0 12px 66px #150518bb;
  padding:clamp(20px,4vw,36px);width:min(420px,80vw);text-align:center;box-sizing:border-box}
small{font-size:13px;letter-spacing:2px;color:#ffce9c}
h2{font:italic 36px Georgia;margin:.3em 0}
p{font-size:15px;line-height:1.55;color:#f6ddd9;margin:12px auto}
button,select{display:block;color:#ffdfbe;font:600 15px system-ui;border:none;border-radius:30px;min-height:44px;
 padding:8px 18px;cursor:pointer;background:transparent;margin:4px auto;max-width:100%}
select{background:#281628;border:1px solid #ffdfbe77;margin:18px auto}
#shared{cursor:pointer;font-size:15px}#shared input{accent-color:#eaaa9b;width:17px;height:17px;vertical-align:middle}
#shared:not([hidden]){display:block;margin:10px auto 16px}
#enter{background:#ffdfbe;color:#38172a}
#decline{margin-bottom:-10px}
button:hover{filter:brightness(1.15);text-decoration:underline}
</style>
<div id="shade"><section>
<small>RUE VARIN · LIÈGE · 18+</small><h2>Maison Sélène</h2>
<p id="warning">Hra obsahuje nahotu a explicitní sexuální scény. Vstup je pouze pro dospělé.</p>
<p>Podnik i dospělé postavy jsou smyšlené. Účast je dobrovolná. Pokoj vidíš a slyšíš jen ty.</p>
<select id="suite" aria-label="Pokoj">
<option>07 · Léa, 29 let</option><option>08 · Iris, 28 let</option><option>09 · Salomé, 31 let</option>
</select>
<label id="shared" hidden><input type="checkbox"> Společný salon s hráči</label>
<p id="info" hidden>Ve stejném pokoji se uvidíte oblečení. Soukromá scéna vyžaduje souhlas obou hráčů.</p>
<button id="enter">Je mi 18 nebo víc · Vstoupit</button>
<button id="decline" autofocus>Zůstat na ulici</button>
<div role="status"></div>
</section></div>`;

let visit = null;
export function visitMessage(event) { visit?.room?.receive?.(event); }
export function visiting() { return visit !== null; }
export function visitFrame(dt) { visit?.frame?.(dt); }

// Install before city shortcuts. The modal owns key input even when a
// button, the canvas or a range control has focus inside the shadow root.
function routeKey(e) {
  if (!visit) return;
  e.stopImmediatePropagation();
  if (e.key === 'Escape') {
    e.preventDefault();
    if (e.type === 'keydown' && !e.repeat && !visit.room?.escape()) visit.close();
  } else visit.keys[e.type].forEach(fn=>fn(e));
}
if (typeof window !== 'undefined') {
  window.addEventListener('keydown',routeKey,true);
  window.addEventListener('keyup',routeKey,true);
}

function stopInput(input) {
  input.keys.clear();
  input.mouse.left = input.mouse.right = input.leftPressed = input.leftReleased = false;
  input.wheelSteps = input.dragX = input.dragY = 0;
  input.touch.mx = input.touch.mz = 0;
  input.touchAttack = input.touchBlock = false;
}

export function enterHouse({input,renderer,settings,hint,net}) {
  if (visit) return;
  const controller = new AbortController();
  const { signal } = controller;
  const dialog = document.createElement('dialog');
  dialog.setAttribute('aria-label','Maison Sélène · 18+');
  dialog.style.cssText='padding:0;border:0;width:100%;height:100%;max-width:none;max-height:none;background:transparent;overflow:hidden';
  const shadow = dialog.appendChild(document.createElement('div')).attachShadow({mode:'open'});
  shadow.innerHTML = gate;
  const $ = sel=>shadow.querySelector(sel);
  const keys = {keydown:[],keyup:[]};
  const disposers = [];
  const cleanup = fn=>disposers.push(fn);
  const listen = (node,key,fn)=>node.addEventListener(key,fn,{signal});
  const locked = !!document.pointerLockElement;
  const previous = document.activeElement;
  function close() {
    if (signal.aborted) return;
    controller.abort();
    for (const dispose of disposers.reverse()) {
      try { dispose(); } catch(err) { console.warn('Sélène',err); }
    }
    visit = null;
    dialog.close();
    dialog.remove();
    stopInput(input);
    previous?.focus?.({preventScroll:true});
    if (locked && settings().mouseLook && !document.hidden)
      renderer.domElement.requestPointerLock()?.catch(()=>{});
  }
  visit = {keys,close};
  stopInput(input);
  if (locked) document.exitPointerLock();
  document.body.append(dialog);
  dialog.showModal();
  listen(dialog,'cancel',e=>{e.preventDefault();close();});
  listen(window,'pagehide',close);
  for (const name of ['wheel','mousedown','mouseup','mousemove','pointerdown','pointerup','click','touchstart','touchend','touchmove'])
    listen(dialog,name,e=>e.stopPropagation());
  outside($('#shade'),el=>el===$('#shade'),close,signal);
  const shared=$('#shared input');
  if (net?.online) {
    $('#shared').hidden=false;
    const privacy=$('#warning').nextElementSibling;
    privacy.textContent='Podnik i dospělé postavy jsou smyšlené. Účast je dobrovolná. Výchozí návštěva je soukromá.';
    shared.onchange=()=>{ $('#info').hidden=!shared.checked; };
  }
  $('#decline').onclick = close;
  $('#enter').onclick = async () => {
    const suite = $('select').selectedIndex;
    const group = shared.checked && net?.online ? net : null;
    $('#enter').disabled = $('select').disabled = shared.disabled = true;
    $('#decline').focus();
    $('[role=status]').textContent = 'Připravuji pokoj…';

    function failed(err) {
      if (signal.aborted) return;
      console.error('Sélène',err);
      close();
      hint('Pokoj se nepodařilo otevřít. Zkus to znovu.');
    }
    try {
      initAudio();
      const graph = audioGraph(true);
      const { loadRoom } = await import('./session.js');
      if (signal.aborted) return;
      const room = await loadRoom({
        suite,group,renderer,shadow,cleanup,listen,close,signal,graph,settings,
        onKey:(key,fn)=>keys[key].push(fn),
      });
      if (signal.aborted) return;
      visit.room = room;
      setVolume(0);
      cleanup(()=>setVolume(settings().volume ?? .8));
      visit.frame = dt=>{
        try { room.tick(dt); } catch (e) { failed(e); }
      };
    } catch (err) { failed(err); }
  };
}
