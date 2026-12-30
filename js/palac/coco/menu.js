import { el, makePanel } from '../../panel.js';
import { cuts } from '../../characters/appearance.js';
import { hasPremium, onPremiumChange } from '../../premium/access.js';
import { hasCut, salonCuts } from '../../premium/style/catalog.js';
import { wardrobeActions } from '../../premium/style/actions.js';
import { styleSession } from '../../premium/style/install.js';

export function appointment(visit, onClose) {
  const actions = wardrobeActions(visit.player);
  const signal = styleSession(visit.player)?.signal;
  function key(e) {
    if (e.target?.closest?.('dialog.atc-offer,dialog.atc-premium')) return;
    if (e.key === 'Escape' || e.metaKey || e.ctrlKey) return;
    e.stopImmediatePropagation();
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      visit.turn(e.key === 'ArrowLeft' ? -1 : 1);
    }
    if (e.key === 'Tab') {
      const controls = [...panel.card.querySelectorAll('button:enabled')].filter(b=>b.offsetWidth);
      const n = controls.length;
      e.preventDefault();
      controls[(controls.indexOf(document.activeElement)+(e.shiftKey?-1:1)+n)%n]?.focus();
    }
  }
  const panel = makePanel({
    title: 'COCO',
    onClose() {
      unsubscribe();
      signal?.removeEventListener('abort', panel.close);
      window.removeEventListener('keydown', key, true);
      document.body.classList.remove('in-coco');
      panel.root.remove();
      onClose();
    },
  });
  const {root, card, sub, body} = panel;
  root.classList.add('coco-visit');
  card.setAttribute('aria-label','COCO Barbershop');
  sub.textContent = 'Barbershop';
  const stylist = el('div','coco-stylist','Stříhá '+visit.barber.name);
  const title = el('h3','','Vyber si střih');
  const list = el('div','coco-list');
  const views = el('div','coco-views');
  const status = el('div','coco-status');
  status.setAttribute('aria-live','polite');
  const bar = el('progress','');
  const confirm = el('button','coco-confirm','Nechat se ostříhat');
  const cancel = el('button','coco-back','Zrušit');
  const options = [['','Původní účes'], ...Object.entries(cuts)];
  const buttons = options.map(([cut,label],i)=>{
    const choice = el('button','coco-option');
    choice.dataset.cut = cut;
    choice.append(el('small','','0'+(i+1)),el('span','',label));
    choice.append(el('small',''));
    choice.onclick = () => {
      if (visit.phase !== 'choose') return;
      visit.preview(cut);
      paint();
    };
    list.append(choice);
    return choice;
  });
  for (const [label,step] of [['‹',-1],['Zepředu',0],['›',1]]) {
    const b = el('button','',label);
    b.setAttribute('aria-label',step===0 ? label : step<0 ? 'Otočit doleva' : 'Otočit doprava');
    b.onclick = () => visit.turn(step);
    views.append(b);
  }
  confirm.onclick = () => {
    if (visit.phase !== 'choose' || visit.original === visit.choice) return;
    if (!actions.current()) return panel.close();
    if (!hasCut(actions.owner, visit.choice)) {
      if (!hasPremium()) return void actions.offer('coco', confirm, status);
      const error = actions.apply({ kind:'cut', id:visit.choice });
      paint();
      status.textContent = error || 'Střih máš v COCO napořád. Teď ho můžeš potvrdit.';
      return;
    }
    visit.start();
    paint();
    cancel.focus();
  };
  cancel.onclick = panel.close;
  body.append(stylist,title,list,views,status,bar,confirm,cancel);
  function paint() {
    const choosing = visit.phase === 'choose';
    root.dataset.phase = visit.phase;
    const premium = hasPremium();
    for (const b of buttons) {
      const cut = b.dataset.cut;
      b.setAttribute('aria-pressed',String(cut === visit.choice));
      b.lastChild.textContent = cut === visit.original ? 'Teď' :
        !Object.hasOwn(salonCuts,cut) ? 'Zdarma' : hasCut(actions.owner,cut) ? 'Tvůj' : 'Premium';
    }
    const locked = !hasCut(actions.owner,visit.choice) && visit.original !== visit.choice;
    confirm.disabled = !choosing || visit.original === visit.choice;
    confirm.textContent = locked ? (premium ? 'Přidat střih do COCO' : 'Střih s Premium') :
      visit.choice ? 'Nechat se ostříhat' : 'Vrátit původní účes';
    status.textContent = choosing ? (locked ? 'Náhled · Získaný střih ti zůstane i po skončení Premium.' : 'Potvrzením se účes uloží.') :
      visit.phase==='cut' ? 'Stříhání' : visit.phase==='leave' ? 'Hotovo' : 'Usazování';
    bar.value = 0;
  }
  document.body.classList.add('in-coco');
  const unsubscribe = onPremiumChange(() => { if (visit.phase === 'choose') paint(); });
  signal?.addEventListener('abort', panel.close, { once:true });
  panel.open();
  window.addEventListener('keydown',key,true);
  paint();
  return { close:panel.close, bar, card, status, paint,
    ready() { paint(); buttons.find(b=>b.dataset.cut===visit.choice)?.focus({preventScroll:true}); } };
}
