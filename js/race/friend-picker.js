import { el } from '../panel.js';
import * as channel from '../social/channel.js';
import { validId } from '../../server-city/races/course.js';
import { errorText, replay, raceProfile } from './client.js';
import { hostInvite } from './invite.js';

export function friendPicker({button,prepare,launch,select,modeChanged,lock,refresh}) {
  const tabs=el('div','db-modes'), pane=el('div','db-friends');
  const status=el('div','db-note db-social-status');
  status.setAttribute('role','status');
  const list=el('div','db-friend-list');
  const copy=el('div','db-note');
  const cancel=button('Zrušit pozvánku',()=>invite.cancel());
  cancel.hidden=true;
  pane.append(copy,status,cancel,list);
  let mode='solo', generation=0, closing=false, profile=raceProfile(), rider=profile.rider;
  const options=[['solo','Sólo'],['live','Závodit naživo'],['ghost','Duch přítele']];
  const invite=hostInvite(channel,{
    waiting(name,left) {
      const text=left==null ? 'Posílám pozvánku…' : 'Čekám na odpověď · '+name+' · '+left+' s';
      if (status.textContent!==text) status.textContent=text;
      if (cancel.hidden) {
        lock(true);
        tabs.inert=true;
        cancel.hidden=false;
        list.hidden=true;
        cancel.focus({preventScroll:true});
        cancel.scrollIntoView({block:'nearest'});
      }
    },
    ended(text) {
      if (closing) return;
      tabs.inert=false;
      lock(false);
      cancel.hidden=true;
      status.textContent=text;
      draw(channel.socialState());
    },
    accepted(match,choice) {
      if (closing || profile!==raceProfile() || mode!=='live') return false;
      if (launch({...choice,live:match,rival:null})) return true;
      tabs.inert=false;
      lock(false);
      cancel.hidden=true;
      status.textContent='Souboj se nepodařilo spustit.';
      draw(channel.socialState());
      return false;
    },
  });
  async function ghost(friend) {
    const request=++generation;
    const current=()=>request===generation && raceProfile()===profile && !closing;
    status.textContent='Hledám nejlepší jízdu · '+friend.name;
    status.scrollIntoView({block:'nearest'});
    try {
      const {best}=await channel.socialAction('best',{uid:friend.uid});
      if (!current()) return;
      if (best===null) {
        status.textContent=friend.name+' nemá za posledních 30 dní žádný platný dojezd.';
        return;
      }
      if (!validId(best?.id)) throw Error('Rekord se nepodařilo ověřit.');
      const run=await replay(best.id);
      if (!current()) return;
      if (!channel.socialState().friends.some(f=>f.uid===friend.uid) || run.ms!==best.ms)
        throw Error('Jízda už není dostupná. Zkus výběr znovu.');
      change('solo');
      select(run.id,run);
    } catch (e) {
      if (current()) status.textContent=errorText(e);
    }
  }
  function draw(s) {
    if (closing || invite.busy || mode==='solo') return;
    const live=mode==='live';
    list.replaceChildren();
    list.hidden=false;
    if (!s.uid) copy.textContent='Přihlas se v hlavní nabídce. Bez účtu můžeš jet sólo nebo vyzvat jezdce ze žebříčku.';
    else if (!s.connected || !s.rider) copy.textContent='Čekám na spojení se serverem přátel. Sólo můžeš jet hned.';
    else if (!s.friends.length) copy.textContent='Zatím nemáš potvrzené přátele. Přidej si někoho v nabídce Přátelé.';
    else {
      copy.textContent=live ? (s.friends.some(f=>f.online)
        ? 'Po přijetí pozvánky oba rovnou odstartujete. Přítel může odmítnout.'
        : 'Nikdo z přátel není online. Můžeš vyhledat jejich nejlepší jízdu.')
        : 'Nejlepší platný čas za posledních 30 dní ze sóla i živých závodů. Přítel může být offline.';
      for (const f of [...s.friends].sort((a,b)=>Number(b.online)-Number(a.online))) {
        const row=el('div','db-friend');
        const person=el('div');
        person.append(el('strong','',f.name),el('small',f.online?'db-online':'',f.online?'Online':'Offline'));
        const action=button(live?'Pozvat přítele':'Jet proti duchovi',()=>{
          if (live) invite.send(f.uid,prepare);
          else ghost(f);
        });
        action.setAttribute('aria-label',action.textContent+' · '+f.name);
        action.disabled=live && !f.online;
        row.append(person,action);
        list.append(row);
      }
    }
  }
  function change(next) {
    if (closing || invite.busy) return;
    generation++;
    mode=next;
    status.textContent='';
    for (const [i,[value]] of options.entries())
      tabs.children[i].setAttribute('aria-pressed',String(mode===value));
    pane.hidden=mode==='solo';
    modeChanged(mode);
    draw(channel.socialState());
    if (mode!=='solo' && tabs.parentElement.clientHeight<460)
      tabs.scrollIntoView({block:'start'});
  }
  for (const [value,text] of options) tabs.append(button(text,()=>change(value)));
  const unsubscribe=channel.onSocial(s=>{
    const changed=profile!==raceProfile();
    if (changed || (s.uid && rider!==s.rider && s.rider)) {
      generation++;
      profile=raceProfile();
      rider=profile.rider;
      refresh(changed);
      if (changed && mode!=='solo') status.textContent='Účet se změnil. Zvol přítele znovu.';
    }
    if (!s.connected) {
      generation++;
      if (mode==='ghost' && !changed) status.textContent='';
    }
    draw(s);
  });
  const leave=()=>invite.cancel('Pozvánka skončila.');
  window.addEventListener('pagehide',leave);
  change(mode);
  return {tabs,pane,get solo(){return mode==='solo';},dispose(){
    closing=true;
    unsubscribe();
    window.removeEventListener('pagehide',leave);
    invite.dispose();
  }};
}
