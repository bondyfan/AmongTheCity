import { el, makePanel } from '../panel.js';
import { missionPassed } from '../mission-passed.js';
import { kc } from '../prices.js';
import { validStake } from '../welcome/organizer-bet.js';
import { hostQuote, resultLine } from './organizer-speech.js';

function action(label,fn,primary=false) {
  const b=el('button',primary ? 'db-btn db-primary' : 'db-btn',label);
  b.type='button';
  b.addEventListener('click',fn);
  return b;
}

function heading({mission,outcome}) {
  switch (outcome) {
    case 'win': return mission ? 'Mise splněna' : 'Sázka vyhrána';
    case 'loss': return mission ? 'Mise nesplněna' : 'Sázka prohrána';
    case 'forfeit': return mission ? 'Mise nesplněna' : 'Závod vzdán';
    case 'draw': return 'Remíza';
    default: return 'Technická chyba';
  }
}
function report(result) {
  const {outcome,stake,balance,mission}=result;
  switch (outcome) {
    case 'win': return stake ? 'Pořadatel ti předal výhru.' : 'Porazil jsi pořadatele. Jízda o postup byla bez sázky.';
    case 'draw': return 'Do cíle jste dojeli současně. Zůstatek se nemění.';
    case 'loss':
    case 'forfeit': {
      if (!stake) return outcome==='forfeit' ? 'Jízdu o postup jsi vzdal.' : 'Pořadatel dojel první. Peníze se nemění.';
      const why=outcome==='forfeit' ? 'Závod jsi vzdal.' : 'Pořadatel dojel první.';
      if (balance>0) return why+' Přišel jsi o vsazenou částku.';
      return why+(mission ? ' Odvetu můžeš jet bez sázky.' : ' Na další sázku potřebuješ aspoň 1 Kč.');
    }
    case 'cancel': return 'Závod se nepodařilo dokončit. Sázka se neodečetla.';
    default: return 'Výsledek se nepodařilo ověřit. Zkontroluj uloženou hru.';
  }
}

export function finalePanel(receipt,{skip,proceed,retry,leave}) {
  const result=receipt ?? {};
  const {mission,outcome,balance,stake,delta}=result;
  const won=outcome==='win';
  const failed=mission && (outcome==='loss' || outcome==='forfeit');
  let returnIn=0;
  const countdown=failed && el('div','db-note');
  let victory;
  const again=['loss','forfeit','draw'].includes(outcome) && (mission || balance>0);
  let picking=false, closed=false, hiding=false, voice;
  const panel=makePanel({onClose(){
    if (closed || hiding) return;
    if (picking) return show();
    if (won) proceed();
    else exit();
  }});
  const {root,body,card}=panel;
  root.classList.add('db-receipt');
  card.classList.add('db-card');
  const film=el('div','db-ceremony panel');
  const caption=el('div','db-line');
  caption.setAttribute('role','status');
  film.append(caption,action('Přeskočit',skip));
  if (won) {
    document.exitPointerLock?.();
    document.body.append(film);
    window.addEventListener('keydown',key,true);
  }
  function key(e) {
    if (e.key!=='Escape' || !film.isConnected) return;
    e.stopImmediatePropagation();
    e.preventDefault();
    skip();
  }
  function title(text,id,play=true) {
    voice?.stop();
    panel.setTitle(text);
    card.setAttribute('aria-label',text);
    body.replaceChildren(el('div','db-race-kicker',mission ? 'První jízda' : 'Na Dubinu!'));
    if (id) {
      const quote=el('div','db-host-quote');
      quote.setAttribute('role','status');
      body.append(quote);
      voice=hostQuote(quote,id,play);
    }
  }
  const alert=el('div','db-return-error');
  alert.setAttribute('role','alert');
  function exit() {
    returnIn=0;
    voice?.stop();
    if (leave()===false) show('Návrat se nezdařil. Zkus to znovu.');
  }
  function show(error='') {
    if (closed) return;
    film.remove();
    window.removeEventListener('keydown',key,true);
    // Returning from the stake picker must not replay the result.
    title(heading(result),resultLine(outcome,stake),!picking && !error);
    picking=false;
    root.dataset.outcome=outcome ?? 'error';
    if (mission && won) {
      // Reopening this panel after a failed return must not play another fanfare.
      if (!victory) {
        body.replaceChildren();
        missionPassed('První jízda',{amount:delta,into:body});
        victory=body.firstElementChild;
      } else body.replaceChildren(victory);
    } else body.append(el('div','db-note',report(result)));
    if (failed && !error) {
      returnIn=6;
      countdown.textContent='Návrat k nádraží za 6 s';
      body.append(countdown);
    }
    if (receipt && Number.isSafeInteger(balance)) {
      const ledger=el('dl','db-reckoning');
      for (const [label,value] of [
        ['Sázka',kc(stake)],['Změna',(delta>0 ? '+' : '')+kc(delta)],['Zůstatek',kc(balance)],
      ]) ledger.append(el('dt','',label),el('dd','',value));
      body.append(ledger);
    }
    const row=el('div','db-actions');
    if (won) {
      row.append(action('Pokračovat ve městě',proceed,true));
      if (error) row.append(action('Odejít ze závodu',exit));
    } else {
      if (again) row.append(action(mission ? 'Hrát znovu' : 'Nová sázka',choose,true));
      row.append(action(mission ? 'Odejít z mise' : 'Odejít ze závodu',exit,!again));
    }
    alert.textContent=error;
    body.append(alert,row);
    panel.open();
    row.firstChild.focus({preventScroll:true});
  }
  function choose() {
    if (closed) return;
    returnIn=0;
    picking=true;
    const zero=mission && balance<=0;
    title(zero ? 'Odveta o postup' : 'Nová sázka',zero ? 'retryFree' : 'bet');
    const entry=el('input','db-input');
    entry.inputMode='numeric';
    entry.autocomplete='off';
    entry.enterKeyHint='done';
    entry.addEventListener('keydown',e=>{ if (e.key==='Enter') entry.blur(); });
    entry.placeholder='1 až '+kc(balance);
    if (mission) {
      body.append(el('div','db-note',zero ?
        'Pojedeš bez vkladu. Výhra dokončí misi, zůstatek se nezmění.' :
        'V sázce je celý zůstatek '+kc(balance)+'. Při prohře ti zbude 0 Kč.'));
    } else {
      const label=el('label','db-label','Kolik vsadíš? Máš '+kc(balance)+'.');
      label.append(entry);
      body.append(label,action('Vsadit vše',()=>{
        entry.value=String(balance);
        refresh();
      }));
    }
    const note=el('div','db-note');
    const row=el('div','db-actions');
    function read() {
      if (mission) return Math.max(0,balance);
      const digits=entry.value.replace(/[ \u00a0\u202f]/g,'');
      return /^\d+$/.test(digits) ? Number(digits) : NaN;
    }
    const confirm=action('',()=>{
      const amount=read();
      if (closed || !picking || confirm.disabled || !validStake(amount,mission,balance)) return;
      confirm.disabled=true;
      voice?.stop();
      if (!retry(amount) && !closed) {
        alert.textContent='Sázku se nepodařilo potvrdit. Zkontroluj zůstatek a zkus to znovu.';
        refresh();
      }
    },true);
    function refresh() {
      const amount=read();
      confirm.disabled=!validStake(amount,mission,balance);
      confirm.textContent=zero ? 'Jet bez sázky' : confirm.disabled ? 'Potvrdit sázku' : 'Vsadit '+kc(amount)+' a jet';
      note.textContent=zero || confirm.disabled ? '' : 'Výhra +'+kc(amount)+' · Prohra −'+kc(amount);
    }
    alert.textContent='';
    entry.addEventListener('input',refresh);
    refresh();
    row.append(confirm,action('Zpět',()=>show()));
    body.append(note,alert,row);
    body.scrollTop=0;
    (mission ? row.lastChild : entry).focus();
  }
  function hide() {
    voice?.stop();
    hiding=true;
    panel.close();
    hiding=false;
  }
  return {
    show,hide,
    update(dt) {
      if (!returnIn || picking || closed) return;
      const before=Math.ceil(returnIn);
      returnIn=Math.max(0,returnIn-dt);
      if (!returnIn) exit();
      else if (Math.ceil(returnIn)!==before) countdown.textContent='Návrat k nádraží za '+Math.ceil(returnIn)+' s';
    },
    caption(text) { if (text!==caption.textContent) caption.textContent=text; },
    dispose() {
      closed=true;
      hide();
      window.removeEventListener('keydown',key,true);
      film.remove();
      root.remove();
    },
  };
}
