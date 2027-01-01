import { el } from '../../panel.js';
import { storyRecording } from '../../audio.js';
import { MOBILE } from '../../mobile.js';
import { FARE } from './route.js';
import { canInteract } from '../activity.js';
import { isPursued } from '../police-rule.js';
import { speak, warmSpeech } from './speech.js';

const pad = n => String(n).padStart(2,'0');
const movement = new Set(['KeyW','KeyA','KeyS','KeyD','ArrowUp','ArrowDown','ArrowLeft','ArrowRight','ShiftLeft','ShiftRight']);
const handset = '<svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor"><path d="M5 2h3l2 5-2.6 2.5a15 15 0 0 0 7.1 7.1L17 14l5 2v3c0 1.7-1.3 3-3 3C10 22 2 14 2 5c0-1.7 1.3-3 3-3Z"/></svg>';

function button(label, style, key, hit, ringing = false) {
  const b = el('button','kb-action '+style);
  b.type = 'button';
  b.setAttribute('aria-label',label);
  b.setAttribute('aria-keyshortcuts',key);
  if (ringing) b.innerHTML = handset;
  b.append(label);
  if (!MOBILE) {
    const hint = el('kbd','',key);
    hint.setAttribute('aria-hidden','true');
    b.append(hint);
  }
  b.addEventListener('click',hit);
  return b;
}

// The same handset stays up from the first ring through the decision.
// Only the trip owns the invitation, the missed-call clock and navigation.
export function incoming(ctx, decide) {
  const paid = !!ctx.state.kuba.paid;
  const intro = paid ? 'callback' : 'call';
  const {phone, input} = ctx;
  let ring, speech, connected = false, ended = false, postponed = false;
  let view, speaker, words, clock, started, hangup, pointer, pickup;
  const owns = () => phone?.isOpen && phone.screen === screen;
  function quiet() {
    ring?.stop();
    ring = null;
  }

  function dispose() {
    if (ended) return;
    ended = true;
    clearTimeout(hangup);
    window.removeEventListener('keydown',keyDown,true);
    if (view) delete document.body.dataset.phoneCall;
    quiet();
    speech?.stop();
    if (owns()) phone.close();
    if (pointer) queueMicrotask(() => {
      if (!document.hidden && document.hasFocus() && !document.body.dataset.panelOpen &&
          !document.pointerLockElement && pointer.isConnected && ctx.active)
        pointer.requestPointerLock?.()?.catch(() => {});
    });
  }

  function finish(yes, explicit = false) {
    if (ended) return;
    if (connected && !postponed && owns() && isPursued(ctx.wanted)) return postpone();
    dispose();
    if (postponed) return decide(false,'wanted');
    const routed = decide(yes);
    if (yes && routed) speak('accepted');
    else if (!yes && connected && explicit) speak('declined');
  }
  function caption(who, text) {
    if (ended || postponed) return;
    speaker.textContent = who;
    words.textContent = text || 'Svezeš Kubu?';
    phone.refresh();
  }
  function postpone() {
    if (postponed || ended) return;
    postponed = true;
    speech?.stop();
    view.classList.add('kb-postponed');
    speaker.textContent = 'Kuba';
    words.textContent = 'Čau, promiň, vidím, že tě hledá policie. Zavolám ti, až tě přestanou hledat.';
    view.querySelector('.kb-route').remove();
    view.querySelector('.kb-actions').replaceChildren(button('Zavěsit','kb-no','X',()=>finish(false)));
    phone.refresh();
    hangup = setTimeout(()=>finish(false),6500);
  }

  function keyDown(e) {
    if (!owns() || e.code==='Tab' || e.key==='Escape') return; // shared dialog
    if (movement.has(e.code) || (e.code==='Space' && ctx.game.car)) {
      if (e.code==='Space' || e.code.startsWith('Arrow')) e.preventDefault();
      return;
    }
    const enter = e.code==='Enter' || e.code==='NumpadEnter';
    const modified = e.ctrlKey || e.altKey || e.metaKey || e.isComposing;
    // Capture before the weapon slots, doors, map, radio and phone launcher.
    e.stopImmediatePropagation();
    if (modified) return;
    e.preventDefault();
    if (e.repeat) return;
    if ((enter || e.code==='Space') && e.target.matches?.('.kb-action')) return e.target.click();
    if (e.code==='KeyX') return finish(false,true);
    if (!connected) {
      if (enter || e.code==='KeyP') answer();
    } else if (e.code==='KeyP') finish(false);
    else if (!postponed && /^(Digit|Numpad)[12]$/.test(e.code)) finish(e.code.endsWith('1'),true);
  }

  function choose(e,yes) {
    // A second tap can land on the newly revealed choice under the finger.
    if (pickup && e.detail && e.timeStamp-pickup.timeStamp<400 &&
        Math.hypot(e.clientX-pickup.clientX,e.clientY-pickup.clientY)<12) return;
    finish(yes,true);
  }

  function draw() {
    const photo = el('div','kb-avatar','K');
    photo.setAttribute('aria-hidden','true');
    const name = el('strong','','Kuba');
    const actions = el('div','kb-actions');
    view.className = connected ? 'kb-line' : 'kb-banner';
    if (!connected) {
      const status = el('small','kb-status','Příchozí hovor');
      status.setAttribute('role','status');
      actions.append(button('Přijmout','kb-yes','Enter',answer,true),
        button('Odmítnout','kb-no','X',()=>finish(false),true));
      view.replaceChildren(status,photo,name,actions);
    } else {
      clock = el('small','kb-clock','00:00');
      const dialogue = el('div','kb-dialogue');
      dialogue.setAttribute('role','status');
      dialogue.setAttribute('aria-atomic','true');
      speaker = el('span','kb-speaker');
      words = el('p','kb-words','Svezeš Kubu?');
      dialogue.append(speaker,words);
      const route = el('div','kb-route','Palác → hlavní nádraží');
      if (!paid) route.append(el('b','',FARE+' Kč'));
      actions.append(button('Přijedu','kb-yes','1',e=>choose(e,true)),
        button('Teď ne','kb-no','2',e=>choose(e,false)));
      view.replaceChildren(photo,name,clock,dialogue,route,actions);
    }
    if (!MOBILE) view.append(el('small','kb-keys',connected ? 'Esc · Zavěsit' : 'Esc · Odmítnout'));
  }

  const screen = {
    title:'Hovor s Kubou', call:true,
    get ringing() { return !connected && !ended; },
    build(body) {
      document.body.dataset.phoneCall = '1';
      view = el('div');
      draw();
      body.append(view);
      window.addEventListener('keydown',keyDown,true);
    },
    refresh() {
      if (!connected || ended) return;
      if (!postponed && isPursued(ctx.wanted)) return postpone();
      const seconds = Math.floor((performance.now() - started) / 1000);
      const time = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
      if (clock.textContent !== time) clock.textContent = time;
    },
    leave() {
      // Backgrounding while ringing is a missed call on the next live frame.
      if (document.hidden && !connected) dispose();
      else finish(false);
    },
  };

  function open() {
    pointer = document.pointerLockElement;
    ctx.showPhone(screen);
    if (!owns()) return false;
    input.keys.delete('KeyV');
    if (!ctx.game.car) input.keys.delete('Space');
    return true;
  }
  function answer(e) {
    if (connected || ended || !canInteract(ctx) || ctx.phase!=='explore') return false;
    if (!owns() && !open()) return false;
    quiet();
    if (e?.detail) pickup = e;
    connected = true;
    started = performance.now();
    draw();
    phone.panel.card.focus({preventScroll:true});
    phone.refresh();
    if (!postponed) {
      speech = speak(intro,{caption});
      warmSpeech('accepted','declined');
    }
    return true;
  }
  function show() {
    if (view || ended || !canInteract(ctx) || !open()) return;
    ring = phone.ring?.() ?? storyRecording('phone-ring',{level:.58,loop:true});
    if (!isPursued(ctx.wanted)) warmSpeech(intro);
  }
  return {
    show, answer, dispose,
    get ringing() { return screen.ringing && owns(); },
    get talking() { return connected && owns(); },
  };
}
