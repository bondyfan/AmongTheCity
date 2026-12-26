import { el, makePanel } from '../panel.js';
import { formatTime, validId, validName } from '../../server-city/races/course.js';
import { raceName, remember, challengeLink, leaderboard, replay } from './client.js';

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
export function errorText(error) {
  return error?.constructor===Error ? error.message : 'Spojení se serverem závodu se nezdařilo.';
}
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
  if (!top.length) box.append(note('Zatím žádný čas. Zapiš se jako první!'));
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

export function chooseRace(id, start) {
  let rival=null, version=0, personal;
  const panel=racePanel('Na Dubinu!',()=>{ version++; panel.root.remove(); });
  const title=el('div','db-route');
  title.append(el('b','','Pardubice hl. n. → Lidl Dubina'),el('span','','4,4 km · Škoda Octavia · volná trasa · běžný provoz'));
  const field=el('input','db-input');
  field.value=raceName(); field.maxLength=14; field.autocomplete='off';
  field.setAttribute('aria-label','Závodní přezdívka');
  field.addEventListener('keydown',e=>{ if(e.key==='Enter') go.click(); e.stopPropagation(); });
  const label=el('label','db-label','Závodní přezdívka');
  label.append(field);
  const challenge=announce(''), error=announce(''), own=announce('');
  own.classList.add('db-personal');
  const go=button('Start závodu',()=>{
    const name=field.value.trim();
    if (!validName(name)) {
      error.textContent='Použij až 14 znaků. Začni písmenem nebo číslem. Povolené jsou i mezery, tečky, pomlčky a podtržítka.';
      field.focus(); return;
    }
    remember(name);
    panel.close();
    start({name,rival,personal});
  },true);
  const clear=button('Jet bez soupeře',()=>{
    version++; rival=null; challenge.textContent=''; clear.hidden=true;
    go.disabled=false; go.textContent='Start závodu';
  });
  clear.hidden=true;
  const actions=el('div','db-actions');
  actions.append(go,clear);
  const board=el('div','db-board');
  async function select(run) {
    const current=++version;
    go.disabled=true; clear.hidden=false; rival=null;
    challenge.textContent='Načítám jízdu soupeře…';
    panel.body.scrollTop=0;
    try {
      if (!validId(run)) throw new Error('Neplatný odkaz na závod.');
      const result=await replay(run);
      if (current!==version) return;
      rival=result;
      challenge.textContent='Soupeř · '+rival.name+' · Jízda '+formatTime(rival.ms)+
        (rival.bestMs ? ' · Rekord '+formatTime(rival.bestMs) : '');
      go.textContent='Závodit proti '+rival.name;
      go.disabled=false;
    } catch (e) {
      if (current===version) challenge.replaceChildren(errorText(e)+' ',button('Zkusit znovu',()=>select(run)));
    }
  }
  async function load() {
    board.replaceChildren(note('Načítám žebříček…'));
    let scores;
    try { scores=await leaderboard(); }
    catch (e) {
      board.replaceChildren(note(errorText(e)),button('Obnovit žebříček',refresh));
      return null;
    }
    drawBoard(board,scores,select);
    if (!scores.best) return null;
    // Start can be pressed before the board arrives. Pass this promise
    // through to the race without delaying the countdown or a friend's run.
    own.textContent='Načítám tvého ducha…';
    try {
      const run=await replay(scores.best.id);
      own.textContent='● Tvůj duch · '+formatTime(run.ms)+' · pojede s tebou';
      return run;
    } catch {
      own.replaceChildren('Tvého ducha se nepodařilo načíst. ',button('Zkusit znovu',refresh));
      return null;
    }
  }
  function refresh() { own.textContent=''; personal=load(); }
  panel.body.append(title,note('Auta i semafory začínají při každém pokusu stejně. Z kruháče na Husově odboč na parkoviště k Lidlu. Cílem je zelená brána. Časový limit je 10 minut.'),
    label,note('Přezdívka, čas a záznam trasy budou veřejné 30 dní. Počítá se nejlepší jízda z tohoto prohlížeče.'),
    error,own,challenge,actions,board);
  panel.open();
  if (id) select(id);
  refresh();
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
    } else body.append(el('div','db-personal','Při další jízdě uvidíš svého zlatého ducha.'));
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
      drawBoard(board,result);
    }
  };
}
