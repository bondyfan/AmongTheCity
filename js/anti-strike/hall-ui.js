import { el, makePanel } from '../panel.js';
import { kc } from '../prices.js';
import { MODES } from './hall-tickets.js';
import { HALL } from './hall-site.js';

function button(cls,text,onClick) {
  const b=el('button',cls,text);
  b.type='button';
  b.addEventListener('click',onClick);
  return b;
}

export function ticketPanel(tickets,{onClose,onBuy}) {
  const panel=makePanel({title:HALL.label,onClose});
  panel.root.classList.add('as-hall');
  panel.card.classList.add('as-pass');
  const top=el('div','as-top');
  top.append(el('strong','',tickets.map.number+'  /  '+tickets.map.name.toUpperCase()),el('span','',HALL.town+'  ·  '+HALL.street));
  const lead=el('h3');
  const choices=el('div','as-choices'), modes=[];
  for (const mode of tickets.map.modes) {
    const game=MODES[mode];
    const b=button('as-option','',()=>{ if (tickets.choose(mode)) refresh(); });
    b.append(el('strong','',game.name),el('span','',game.detail));
    modes.push({mode,b});
    choices.append(b);
  }
  const visitors=el('div','as-visitors');
  const status=el('p','as-status');
  status.setAttribute('role','status');
  const confirm=button('as-confirm','',()=>{
    if (tickets.buy()) { panel.close(); onBuy(); }
    else refresh();
  });
  const note=el('div','as-note');
  const exit=button('as-return','',()=>panel.close());
  const actions=el('div','as-actions');
  actions.append(exit,confirm);
  panel.body.append(top,lead,choices,visitors,status,actions,note);
  let prev;
  function refresh(message='') {
    if (!panel.isOpen) return;
    const others=tickets.nearby();
    const {mode,online,phase,price,affordable,bank}=tickets;
    const key=JSON.stringify([message,mode,online,phase,bank.money(),others.map(p=>[p.uid,p.name,p.vote?.mode,p.vote?.ready])]);
    if (key===prev) return;
    prev=key;
    panel.sub.textContent='Peněženka  '+kc(bank.money());
    lead.textContent='Vyberte si stejný režim';
    for (const {mode:m,b} of modes) b.setAttribute('aria-pressed',String(m===mode));
    visitors.replaceChildren();
    const badge=el('b','',MODES[mode].name+'  ·  2–8 hráčů');
    visitors.append(badge);
    for (const p of others) {
      const row=el('div','as-person'), vote=p.vote;
      if (vote?.ready && vote.mode===mode) row.classList.add('ready');
      row.append(el('span','',p.name),el('span','',!vote ? 'U vstupu' :
        MODES[vote.mode].name+' · '+(vote.ready ? 'Připraveno' : 'Vstupenka')));
      visitors.append(row);
    }
    status.textContent=message || (!online ? 'Připoj se do hry více hráčů.'
      : !others.length ? 'Přiveď do haly ještě jednoho hráče ze stejného serveru.'
      : !affordable ? 'Na vstupenku ti chybí '+kc(price-bank.money())+'.'
      : 'Po nákupu vezmi kapsli ze zásuvky. Použij ji až u stanice v čekárně.');
    exit.textContent='Zavřít';
    confirm.disabled=!online || !others.length || !affordable;
    confirm.textContent=price ? 'Koupit za '+kc(price) : 'Vzít vstupenku zdarma';
    note.textContent=price ? 'Před vstupem do arény vrátíš lístek klávesou Esc nebo odchodem z haly.'
      : 'Na tomto serveru je vstup zdarma.';
  }
  return {panel,refresh,show(){prev=null;panel.open();refresh();}};
}
