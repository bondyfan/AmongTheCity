import { el } from '../../panel.js';
import { storyRecording } from '../../audio.js';
import { MOBILE } from '../../mobile.js';
import { FARE } from './route.js';

const button = (label,style,hit) => {
  const b = el('button','kb-action '+style,label);
  b.type = 'button';
  b.addEventListener('click',hit);
  return b;
};

// A notification leaves steering and pointer lock alone. Only answering
// opens the shared phone, whose panel handles Escape and backdrop gestures.
export function incoming(ctx, decide) {
  let banner, ring, connected = false, ended = false;
  const mute = () => { ring?.stop(); ring = null; };
  const quiet = () => { mute(); banner?.remove(); banner = null; };
  function onVisibility() {
    if (!document.hidden) return;
    quiet();
  }
  const accept = () => finish(true);
  const decline = () => finish(false);
  const owns = () => ctx.phone?.isOpen && ctx.phone.screen === screen;
  function finish(yes) {
    if (ended) return;
    ended = true;
    quiet();
    if (connected && owns()) ctx.phone.close();
    decide(yes);
  }
  const screen = {
    title:'Hovor s Kubou',
    build(body) {
      const call = el('div','kb-line');
      const photo = el('div','kb-avatar','K');
      photo.setAttribute('aria-hidden','true');
      const fare = ctx.state.kuba.paid ? '' : ' Dám ti '+FARE+' Kč.';
      const text = el('p','', '„Čau! Seš v Pardubicích? Čekám u Paláce. Hodíš mě na hlavák? Chci ti tam něco ukázat.'+fare+'“');
      const actions = el('div','kb-actions');
      actions.append(button('Přijedu','kb-yes',accept),button('Teď ne','kb-no',decline));
      call.append(photo,el('strong','','Kuba'),el('small','','Palackého třída  →  Hlavní nádraží'),text,actions);
      if (!MOBILE) call.append(el('small','kb-keys','1 Přijedu     2 Teď ne'));
      body.append(call);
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
    if (connected || ended || !ctx.active || ctx.phase!=='explore') return false;
    ctx.showPhone(screen);
    if (!owns()) return false;
    connected = true;
    quiet();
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
      button('Teď ne','kb-no',()=>{ if (ctx.active) decline(); }));
    ring = storyRecording('phone-ring',{level:.58,loop:true});
    document.body.append(banner);
  }
  document.addEventListener('visibilitychange',onVisibility);
  return {
    show, answer,
    get ringing() { return !!banner; },
    get talking() { return connected && owns(); },
    dispose() {
      ended = true;
      quiet();
      document.removeEventListener('visibilitychange',onVisibility);
      if (connected && owns()) ctx.phone.close();
    },
  };
}
