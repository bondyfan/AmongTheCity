import { el, makePanel } from '../panel.js';
import { formatTime, validId, validName } from '../../server-city/races/course.js';
import { raceName, remember, challengeLink, leaderboard, replay, errorText, raceProfile, selectProfile } from './client.js';
import { musicChoice } from './music-choice.js';
import { friendPicker } from './friend-picker.js';
import { FIRST_WIN, ORGANIZER_MS } from '../welcome/return.js';
import { kc } from '../prices.js';

export function button(label,fn,primary=false) {
  const b=el('button',primary?'db-btn db-primary':'db-btn',label);
  b.type='button';
  b.addEventListener('click',fn);
  return b;
}
export function racePanel(title,onClose) {
  const panel=makePanel({title,onClose});
  panel.card.classList.add('db-card');
  return panel;
}
const note=text=>el('div','db-note',text);
const announce=text=>{
  const e=note(text);
  e.setAttribute('role','status');
  return e;
};
export { errorText };
function share(id) {
  const link=challengeLink(id);
  const box=el('div','db-share');
  const feedback=announce('');
  const copy=button('Vyzvat kamaráda · Kopírovat odkaz',async () => {
    try {
      await navigator.clipboard.writeText(link);
      feedback.textContent='Odkaz zkopírován. Kamarád pojede proti záznamu této jízdy.';
    } catch {
      const field=el('input','db-input');
      field.readOnly=true;
      field.value=link;
      field.setAttribute('aria-label','Odkaz na výzvu');
      feedback.replaceChildren('Zkopíruj tento odkaz',field);
      field.focus(); field.select();
    }
  });
  box.append(copy,feedback);
  return box;
}

export function drawBoard(box,board,select) {
  box.replaceChildren(el('h3','','Nejlepší časy · 30 dní'));
  const {best,top}=board;
  if (best) {
    box.append(el('div','db-pb','Tvůj rekord · '+formatTime(best.ms)+' · '+best.rank+'. místo'));
    if (select) box.append(share(best.id));
  }
  if (!top.length && board.finisherCount===0) box.append(note('Zatím žádný čas. Zapiš se jako první!'));
  let rank=0;
  for (const [i,r] of top.entries()) {
    if (!i || r.ms!==top[i-1].ms) rank=i+1;
    const row=el('div','db-row'+(r.id===best?.id?' db-mine':''));
    row.append(el('span','',rank+'.'),el('strong','',r.name),el('time','',formatTime(r.ms)));
    if (select && r.id!==best?.id) {
      const b=button('Vyzvat',()=>select(r.id));
      b.setAttribute('aria-label','Vyzvat hráče '+r.name);
      row.append(b);
    } else if (select) row.append(el('span','','Ty'));
    box.append(row);
  }
}

export function chooseRace(id, start, kuba = null) {
  let rival=null, version=0, personal, starting=false, generation=0;
  const music=musicChoice(button);
  // Keep the map, phone and movement shortcuts out of the open picker.
  // Escape is handled first by makePanel's window capture listener.
  const holdKeys=e=>{ if (panel.isOpen) e.stopPropagation(); };
  const dispose=()=>{
    document.removeEventListener('keydown',holdKeys);
    picker.dispose();
    version++;
    if (!starting) generation++;
    music.close();
    panel.root.remove();
  };
  const panel=racePanel('Na Dubinu!',()=>{ if (!starting) dispose(); });
  panel.card.setAttribute('aria-label','Na Dubinu!');
  const title=el('div','db-route');
  const total=el('strong','db-finishers');
  total.setAttribute('role','status');
  title.append(el('b','','Hlavní nádraží → Lidl Dubina'),el('span','','Pardubice · 4,4 km · Škoda Octavia · volná trasa'));
  const offer = el('p','db-challenge');
  if (kuba) title.append(offer);
  function showChallenge() {
    if (!kuba) return;
    const goal = rival ? 'Překonej čas soupeře ' + formatTime(rival.ms)
      : 'Můj čas je ' + formatTime(ORGANIZER_MS) + '. Zkus ho překonat';
    const prize = kuba.prizePaid ? 'Teď už jedeme o čas.' : 'Za první výhru máš ' + kc(FIRST_WIN) + '.';
    offer.textContent = '„' + goal + '. ' + prize + '“';
  }
  showChallenge();
  const unknown='Počet jezdců v cíli za posledních 30 dní není dostupný.';
  const field=el('input','db-input');
  field.value=raceName(); field.maxLength=14; field.autocomplete='off';
  field.setAttribute('aria-label','Závodní přezdívka');
  field.addEventListener('keydown',e=>{ if(e.key==='Enter' && !e.repeat && !e.isComposing) go.click(); e.stopPropagation(); });
  const label=el('label','db-label','Závodní přezdívka');
  label.append(field);
  const challenge=announce(''), error=announce(''), own=announce('');
  own.classList.add('db-personal');
  function prepare() {
    if (!panel.isOpen || starting) return;
    const name=field.value.trim();
    if (!validName(name)) {
      error.textContent='Použij až 14 znaků. Začni písmenem nebo číslem. Povolené jsou i mezery, tečky, pomlčky a podtržítka.';
      field.focus(); return;
    }
    error.textContent='';
    const soundtrack=music.prepare();
    return {name,rival,personal,soundtrack,musicMode:soundtrack?'speed':'radio',kubaRace:!!kuba};
  }
  function launch(choice) {
    if (!panel.isOpen || starting || !choice) return false;
    remember(choice.name);
    const undo=selectProfile();
    starting=true;
    panel.close();
    // Both the menu and the in-world handoff require a closed panel.
    // Keep the live form until the host confirms it has taken control.
    try {
      if (start(choice)!==false) { dispose(); return true; }
    } catch (e) { console.warn('[race] start',e); }
    undo();
    starting=false;
    if (!choice.live) error.textContent='Start se nezdařil. Zkontroluj, zda se hra může uložit.';
    panel.open();
    if (picker.solo) go.focus();
    return false;
  }
  const go=button('Start závodu',()=>{ if (picker.solo) launch(prepare()); },true);
  function clearRival() {
    version++; rival=null; challenge.textContent=''; clear.hidden=true;
    showChallenge();
    go.disabled=false; go.textContent='Start závodu';
  }
  const clear=button('Jet bez soupeře',clearRival);
  clear.hidden=true;
  const actions=el('div','db-actions');
  actions.append(go,clear);
  const entry=el('div','db-entry-actions');
  const privacy=note('Přezdívka, čas a trasa jsou veřejné 30 dní. Platí nejlepší čas napříč režimy. Účet se počítá jednou, host podle prohlížeče.');
  const livePrivacy=note(privacy.textContent);
  entry.append(privacy,actions);
  const board=el('div','db-board');
  async function select(run,loaded) {
    const current=++version;
    go.disabled=true; clear.hidden=false; rival=null;
    challenge.textContent='Načítám jízdu soupeře…';
    panel.body.scrollTop=0;
    try {
      if (!validId(run)) throw new Error('Neplatný odkaz na závod.');
      const result=loaded ?? await replay(run);
      if (current!==version) return;
      rival=result;
      showChallenge();
      challenge.textContent='Soupeř · '+rival.name+' · Jízda '+formatTime(rival.ms)+
        (rival.bestMs ? ' · Rekord '+formatTime(rival.bestMs) : '');
      go.textContent=loaded ? 'Start · '+rival.name : 'Závodit proti '+rival.name;
      go.disabled=false;
    } catch (e) {
      if (current===version) challenge.replaceChildren(errorText(e)+' ',button('Zkusit znovu',()=>select(run)));
    }
    if (current===version && panel.isOpen) {
      // On a short screen the sticky Start row can cover the opponent's time.
      const gap=challenge.getBoundingClientRect().bottom+8-entry.getBoundingClientRect().top;
      if (gap>0) panel.body.scrollTop+=gap;
    }
  }
  async function load(n,owner) {
    const stale=()=>n!==generation || owner!==raceProfile();
    total.textContent='Načítám počet jezdců v cíli…';
    board.replaceChildren(note('Načítám žebříček…'));
    let scores;
    try { scores=await leaderboard(); }
    catch (e) {
      if (stale()) return null;
      own.textContent='';
      total.textContent=unknown+' Můžeš jet trénink.';
      board.replaceChildren(note(errorText(e)),button('Obnovit žebříček',refresh));
      return null;
    }
    if (stale()) return null;
    total.textContent=scores.finisherCount===null ? unknown :
      'Jezdci v cíli za posledních 30 dní · '+scores.finisherCount.toLocaleString('cs-CZ');
    drawBoard(board,scores,select);
    if (owner.uid && !owner.rider) own.textContent='Profil závodníka je offline. Bez připojení pojedeš trénink.';
    if (!scores.best) return null;
    // Start can be pressed before the board arrives. Pass this promise
    // through to the race without delaying the countdown or a friend's run.
    own.textContent='Načítám tvého ducha…';
    try {
      const run=await replay(scores.best.id);
      if (stale()) return null;
      own.textContent='● Tvůj duch · '+formatTime(run.ms)+' · pojede s tebou';
      return run;
    } catch {
      if (!stale()) own.replaceChildren('Tvého ducha se nepodařilo načíst. ',button('Zkusit znovu',refresh));
      return null;
    }
  }
  function refresh() {
    const owner=raceProfile();
    own.textContent=owner.uid && !owner.rider ? 'Připojuji závodní profil…' : '';
    personal=load(++generation,owner);
  }
  const tip=note('Auta i semafory začínají při každém pokusu stejně. Z kruháče na Husově odboč na parkoviště k Lidlu. Cílem je zelená brána. Časový limit je 10 minut.');
  const picker=friendPicker({
    button,prepare,launch,select,
    refresh(changed) {
      if (changed) { field.value=raceName(); clearRival(); error.textContent=''; }
      refresh();
    },
    lock(value) { field.disabled=value; music.root.inert=value; },
    modeChanged(mode) {
      const solo=mode==='solo';
      if (!solo) clearRival();
      offer.hidden=!solo;
      livePrivacy.hidden=mode!=='live';
      entry.hidden=board.hidden=tip.hidden=own.hidden=!solo;
      error.textContent='';
      panel.body.scrollTop=0;
    },
  });
  picker.pane.prepend(livePrivacy);
  panel.body.append(title,total,picker.tabs,label,music.root,error,own,challenge,picker.pane,entry,tip,board);
  document.addEventListener('keydown',holdKeys);
  panel.open();
  if (id) select(id);
  refresh();
  return panel;
}

export function finishContent(body,time,rival,reason,actions,previous) {
  body.replaceChildren();
  if (reason) body.append(note(reason));
  else {
    body.append(el('strong','db-time',formatTime(time)));
    if (previous) {
      const diff=time-previous.ms;
      const text=diff===0?'Vyrovnaný osobní rekord':(diff<0?'Osobní rekord vylepšen o ':'Na osobní rekord chybělo ')+formatTime(Math.abs(diff));
      body.append(el('div','db-personal',text));
    }
    if (rival) {
      const diff=time-rival.ms;
      const label=diff===0?'Shodný čas':(diff<0?'Výhra':'Prohra')+' o '+formatTime(Math.abs(diff));
      body.append(note(label+' · '+rival.name+' · Jízda '+formatTime(rival.ms)+
        (rival.bestMs ? ' · Osobní rekord '+formatTime(rival.bestMs) : '')));
    }
  }
  const status=announce(''), board=el('div','db-board');
  body.append(actions,status,board);
  return {
    message(text,retry) {
      status.replaceChildren(text);
      if (retry) status.append(button('Odeslat znovu',retry));
    },
    success(result) {
      status.replaceChildren(share(result.runId));
      if (!previous && result.best?.id===result.runId)
        status.prepend(el('div','db-personal','Tvůj rekord je uložený. Příště můžeš jet proti svému duchovi.'));
      drawBoard(board,result);
    }
  };
}
