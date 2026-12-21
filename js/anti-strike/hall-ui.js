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

function props() {
  const graphic=el('div','as-props');
  // Orange nose and cyan inserts identify the loaned training replica.
  graphic.innerHTML='<svg viewBox="0 0 256 84" fill="none" aria-hidden="true">'+
    '<path d="M5 22h28l15 5h11v18H25L6 62H2zM67 42l18 3-10 30-17-4zM93 41l18-3 10 29-20 6z" fill="#6a94a0"/>'+
    '<path d="M36 21h100l24 7v15H36zM67 13h28v8H67zM142 31h37v9h-37z" fill="#b5f2ee"/>'+
    '<path d="M51 27h47v9H51zm57 0h5v9h-5zm11 0h5v9h-5zm11 0h5v9h-5z" fill="#143a44"/>'+
    '<path d="M172 29h14v13h-14zM6 22h6v31l-6 6zM72 14h18v6H72z" fill="#ff864a"/>'+
    '<g transform="translate(203 57) rotate(-43)"><rect width="52" height="23" rx="11.5" fill="#ecf8ed"/>'+
    '<path d="M26 0h14.5a11.5 11.5 0 1 1 0 23H26z" fill="#ff7845"/><path d="M8 5h31" stroke="#fff" stroke-width="3" opacity=".55"/></g></svg>';
  return graphic;
}

export function ticketPanel(tickets,{onClose,onBuy,onReady}) {
  const panel=makePanel({title:HALL.label,onClose});
  panel.root.classList.add('as-hall');
  panel.card.classList.add('as-pass');
  const top=el('div','as-top');
  top.append(el('strong','','VSTUP  /  01'),el('span','',HALL.town+'  ·  '+HALL.street));
  const lead=el('h3');
  const choices=el('div','as-choices'), modes=[];
  for (const [mode,game] of Object.entries(MODES)) {
    const b=button('as-option','',()=>{ if (tickets.choose(mode)) refresh(); });
    b.append(el('strong','',game.name),el('span','',game.detail));
    modes.push({mode,b});
    choices.append(b);
  }
  const kit=el('div','as-kit');
  const info=el('div');
  info.append(el('strong','','Tréninková maketa + kapsle'),el('span','','Herní kapsle změní halu v arénu. Výbavu po zápase vrátíš.'));
  kit.append(props(),info);
  const visitors=el('div','as-visitors');
  const status=el('p','as-status');
  status.setAttribute('role','status');
  const confirm=button('as-confirm','',()=>{
    if (!tickets.paid) { if (tickets.buy()) onBuy(); }
    else if (tickets.ready()) onReady();
    refresh();
  });
  const note=el('div','as-note');
  const exit=button('as-return','',()=>panel.close());
  const actions=el('div','as-actions');
  actions.append(exit,confirm);
  panel.body.append(top,lead,choices,kit,visitors,status,actions,note);
  let prev;
  function refresh(message='') {
    if (!panel.isOpen || tickets.phase==='dream') return;
    const others=tickets.nearby();
    const {mode,online,paid,waiting,phase,price,affordable,bank}=tickets;
    const key=JSON.stringify([message,mode,online,phase,bank.money(),others.map(p=>[p.uid,p.name,p.vote?.mode,p.vote?.ready])]);
    if (key===prev) return;
    prev=key;
    panel.sub.textContent='Peněženka  '+kc(bank.money());
    lead.textContent=paid ? (waiting ? 'Čekáme u brány' : 'Výdej vybavení') : 'Vyberte si stejnou hru';
    choices.hidden=paid;
    kit.hidden=!paid;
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
    const group=tickets.group();
    status.textContent=message || (!online ? 'Připoj se do hry více hráčů. Na zápas potřebuješ alespoň jednoho kamaráda.'
      : !others.length ? 'Přiveď k pokladně ještě jednoho hráče ze stejného serveru.'
      : !paid && !affordable ? 'Na vstupenku ti chybí '+kc(price-bank.money())+'.'
      : !paid ? 'Každý si kupuje vlastní lístek. Vyhrává tým, který získá dvě kola.'
      : !waiting ? 'Vstupenka platí. Až budete připravení, společně projdete dveřmi.'
      : !group.includes(tickets.net.uid) ? 'První skupina je plná. Počkej na další.'
      : group.length<2 ? 'Čekáme, až si spoluhráč vybere stejný režim a převezme vybavení.'
      : 'Skupina je připravená. Za chvíli se otevřou dveře.');
    exit.textContent=paid ? 'Vrátit lístek' : 'Zavřít';
    confirm.disabled=!online || !others.length || waiting || (!paid && !affordable);
    confirm.textContent=!paid ? (price ? 'Koupit za '+kc(price) : 'Vzít vstupenku zdarma')
      : waiting ? 'Připraveno' : 'Vzít maketu a kapsli';
    note.textContent=price ? 'Do vstupu do arény můžeš zavřít okno a dostaneš vstupné zpět.'
      : 'Na tomto serveru je vstup zdarma.';
  }
  // The ticket panel stays mounted through the transition so Escape and
  // a real backdrop click go through the same cancellation/refund path.
  const gate=el('div','as-gate');
  gate.setAttribute('aria-hidden','true');
  gate.innerHTML='<div><b>ANTI STRIKE • 01</b><i></i><i></i></div>';
  panel.root.append(gate);
  return {
    panel,refresh,
    show(){ prev=null; panel.open(); refresh(); },
    dream(on){ panel.root.classList.toggle('as-dream',on); },
  };
}
