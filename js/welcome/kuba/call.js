import { el } from '../../panel.js';
import { storyRecording } from '../../audio.js';
import { MOBILE } from '../../mobile.js';
import { FARE } from './route.js';
import { canInteract } from '../activity.js';
import { speak, warmSpeech } from './speech.js';

const button = (label,style,hit) => {
  const b = el('button','kb-action '+style,label);
  b.type = 'button';
  b.addEventListener('click',hit);
  return b;
};
const pad = n => String(n).padStart(2,'0');

// A notification leaves steering and pointer lock alone. Only answering
// opens the shared phone, whose panel handles Escape and backdrop gestures.
export function incoming(ctx, decide) {
  const paid = !!ctx.state.kuba.paid;
  const intro = paid ? 'callback' : 'call';
  let banner, ring, speech, connected = false, ended = false;
  let speaker, words, clock, started;
  const owns = () => ctx.phone?.isOpen && ctx.phone.screen === screen;
  function quiet() {
    ring?.stop();
    ring = null;
    banner?.remove();
    banner = null;
  }
  function onVisibility() {
    if (document.hidden) quiet();
  }
  const accept = () => finish(true);
  const decline = () => finish(false);
  function dispose() {
    if (ended) return;
    ended = true;
    const close = connected && owns();
    connected = false;
    quiet();
    document.removeEventListener('visibilitychange',onVisibility);
    speech?.stop();
    speech = null;
    if (close) ctx.phone.close();
  }
  function finish(yes) {
    if (ended) return;
    const answered = connected;
    dispose();
    // The trip checks the driver again. Start hands-free only after it sets the route.
    decide(yes);
    if (yes && ctx.phase === 'kuba') speak('accepted');
    else if (!yes && answered) speak('declined');
  }
  function caption(who, text) {
    if (!connected) return;
    speaker.textContent = who;
    words.textContent = text || 'Svezeš Kubu?';
  }
  const screen = {
    title:'Hovor s Kubou',
    build(body) {
      const call = el('div','kb-line');
      const photo = el('div','kb-avatar','K');
      photo.setAttribute('aria-hidden','true');
      clock = el('small','kb-clock','00:00');
      const dialogue = el('div','kb-dialogue');
      dialogue.setAttribute('role','status');
      dialogue.setAttribute('aria-atomic','true');
      speaker = el('span','kb-speaker');
      words = el('p','kb-words');
      dialogue.append(speaker,words);
      const route = el('div','kb-route','Palác → hlavní nádraží');
      if (!paid) route.append(el('b','',FARE+' Kč'));
      const actions = el('div','kb-actions');
      actions.append(button('Přijedu','kb-yes',accept),button('Teď ne','kb-no',decline));
      call.append(photo,el('strong','','Kuba'),clock,dialogue,route,actions);
      if (!MOBILE) call.append(el('small','kb-keys','1 Přijedu     2 Teď ne'));
      body.append(call);
    },
    refresh() {
      if (!connected) return;
      const seconds = Math.floor((performance.now() - started) / 1000);
      const time = pad(Math.floor(seconds / 60)) + ':' + pad(seconds % 60);
      if (clock.textContent !== time) clock.textContent = time;
    },
    key(n) {
      if (n!==1 && n!==2) return false;
      finish(n===1);
      return true;
    },
    leave() {
      if (!connected) return;
      connected = false;
      decline();
    },
  };

  function answer() {
    if (connected || ended || !canInteract(ctx) || ctx.phase!=='explore') return false;
    ctx.showPhone(screen);
    if (!owns()) return false;
    connected = true;
    quiet();
    started = performance.now();
    speech = speak(intro,{caption});
    warmSpeech('accepted','declined');
    return true;
  }
  function show() {
    if (banner || connected || ended) return;
    banner = el('div','panel kb-banner');
    banner.setAttribute('role','status');
    const who = el('div','kb-who');
    who.append(el('strong','','Kuba'),el('small','','Příchozí hovor'));
    banner.append(el('span','kb-avatar','K'),who,
      button(MOBILE ? 'Zvednout' : 'P · Zvednout','kb-yes',answer),
      button('Teď ne','kb-no',()=>{ if (canInteract(ctx)) decline(); }));
    ring = ctx.phone?.ring?.() ?? storyRecording('phone-ring',{level:.58,loop:true});
    document.body.append(banner);
    warmSpeech(intro);
  }
  document.addEventListener('visibilitychange',onVisibility);
  return {
    show, answer, dispose,
    get ringing() { return !!banner; },
    get talking() { return connected && owns(); },
  };
}
