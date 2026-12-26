import { el, anyPanelOpen } from '../panel.js';
import { validName } from '../../server-city/races/course.js';
import { account } from '../account.js';
import * as channel from '../social/channel.js';
import { raceName,remember,leaderboard,replay,raceProfile,selectProfile } from './client.js';
import { musicChoice,musicAt } from './music-choice.js';
import { button } from './panels.js';
import { incoming,guestConsent,sameDuel } from './guest-consent.js';
import './guest-invite.css';

export function validMatch(live,owner=raceProfile()) {
  const s=channel.socialState();
  return owner===raceProfile() && account()?.uid===owner.uid && !!owner.rider &&
    s.rider===owner.rider && sameDuel(s,owner.uid,live);
}
export function leaveDuel(live) {
  if (live && validMatch(live)) channel.socialAction('leave',{id:live.id}).catch(()=>{});
}

// Keep the verified session through city streaming. A socket which went
// away and reconnected to the same account cannot revive a cancelled start.
export function watchEntry(live,lost) {
  const owner=raceProfile();
  let closed=false;
  const off=channel.onSocial(()=>{ if (!validMatch(live,owner)) stop(true); });
  const offDuel=channel.onDuel(e=>{ if (e.type==='left' && e.id===live.id) stop(true); });
  const timeout=setTimeout(()=>stop(true),180000);
  function stop(failed=false) {
    if (closed) return;
    closed=true;
    off(); offDuel(); clearTimeout(timeout);
    if (failed) lost();
  }
  return stop;
}

async function personal(owner) {
  try {
    const {best}=await leaderboard();
    if (best && owner===raceProfile()) return await replay(best.id);
  } catch { /* a missing replay doesn't block the invitation */ }
  return null;
}

// Inline actions, never a new modal. Don't unlock the pointer, move focus,
// dismiss an unrelated dialog or intercept the player's keyboard.
export function receiveDuels({enabled,begin,notice,multiplayer=false}) {
  let view,ignored,timer,closed=false;
  function source() {
    const s=channel.socialState();
    if (closed || document.hidden || !s.uid || account()?.uid!==s.uid || !s.connected ||
        !s.rider || !enabled() || document.querySelector('.kb-banner,.kb-line')) return null;
    const panel=document.querySelector('.atc-pn-back.atc-open .db-card');
    if (panel?.querySelector('.db-input')) return panel;
    if (anyPanelOpen() || document.body.dataset.panelOpen ||
        document.activeElement?.matches('input,textarea,select,[contenteditable=true]')) return null;
    return document.body;
  }
  function remove() {
    view?.music?.close();
    view?.box.remove();
    view=null;
  }
  const guest=guestConsent(channel,{
    available:where=>source()===where,
    notice(message) {
      ignored=view?.id;
      remove();
      notice(message);
    },
    launch(choice,where) {
      if (!validMatch(choice.live)) return false;
      if (where!==document.body) where.querySelector('.atc-pn-close')?.click();
      if (source()!==document.body) return false;
      const release=selectProfile();
      let taken=false;
      try { taken=begin(choice)===true; }
      finally { if (!taken) release(); }
      if (!taken) return false;
      remember(choice.name);
      remove();
      return true;
    },
  });
  function build(invite,where) {
    const inline=where!==document.body;
    const box=el('section','panel db-invite'+(inline?' db-inline':''));
    box.setAttribute('aria-label','Pozvání k živému závodu');
    const who=el('strong','',invite.name);
    const status=el('small','');
    status.setAttribute('role','status');
    const actions=el('div','db-actions');
    const music=inline ? null : musicChoice(button);
    const nickname=raceName();
    const name=validName(nickname)?nickname:'Jezdec';
    const yes=button('Přijmout',()=>{
      if (view?.box!==box) return;
      const ok=guest.accept(invite.id,where,()=>{
        const field=inline && where.querySelector('.db-input');
        const driver=inline ? field.value.trim() : name;
        if (!validName(driver)) { status.textContent='Oprav závodní přezdívku.'; field?.focus(); return; }
        const control=music ?? musicAt(where.querySelector('.db-music'));
        if (!control) return;
        const soundtrack=control.prepare();
        return {name:driver,personal:personal(raceProfile()),soundtrack,musicMode:soundtrack?'speed':'radio'};
      });
      if (ok) {
        yes.disabled=true;
        no.textContent='Zrušit';
        status.textContent='Potvrzuji účast…';
      }
    },true);
    const no=button('Odmítnout',()=>{
      if (view?.box!==box) return;
      if (guest.waiting) guest.cancel();
      else guest.decline(invite.id);
      ignored=invite.id;
      remove();
    });
    actions.append(yes,no);
    box.append(el('small','db-invite-mode','Pozvání na živý závod  ·  1 na 1'),who,
      el('span','','Na Dubinu!  ·  Nádraží → Lidl  ·  4,4 km'));
    if (!inline) box.append(el('small','','Pojedeš jako '+name+'. Čas a trasa budou veřejné 30 dní.'),music.root);
    if (multiplayer) box.append(el('small','','Přijetím uložíš hru a opustíš místnost.'));
    box.append(actions,status);
    if (inline) where.querySelector('.atc-pn-body').prepend(box);
    else where.append(box);
    return {box,where,music,id:invite.id,status};
  }
  function refresh() {
    clearTimeout(timer);
    if (closed) return;
    guest.check();
    if (closed) return;
    const i=incoming(channel.socialState(),channel.serverNow());
    if (!guest.waiting) {
      if (!i || i.id===ignored) return remove();
      const where=source();
      if (view?.id!==i.id || view?.where!==where) remove();
      if (where && !view) view=build(i,where);
      if (view && document.pointerLockElement) view.status.textContent='Esc uvolní myš';
      else if (view?.status.textContent==='Esc uvolní myš') view.status.textContent='';
    }
    timer=setTimeout(refresh,250);
  }
  const off=channel.onSocial(refresh);
  const offDuel=channel.onDuel(e=>{ if (e.type==='left') guest.left(e.id); });
  refresh();
  return ()=>{
    closed=true;
    off(); offDuel(); clearTimeout(timer);
    guest.close();
    remove();
  };
}
