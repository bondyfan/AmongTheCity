import { el, makePanel } from '../../panel.js';
import { cuts } from '../../characters/appearance.js';

export function appointment(visit, onClose) {
  function key(e) {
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
    if (cut === visit.original) choice.append(el('small','','Teď'));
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
    visit.start();
    paint();
    cancel.focus();
  };
  cancel.onclick = panel.close;
  body.append(stylist,title,list,views,status,bar,confirm,cancel);
  function paint() {
    const choosing = visit.phase === 'choose';
    root.dataset.phase = visit.phase;
    for (const b of buttons) b.setAttribute('aria-pressed',String(b.dataset.cut === visit.choice));
    confirm.disabled = !choosing || visit.original === visit.choice;
    confirm.textContent = visit.choice ? 'Nechat se ostříhat' : 'Vrátit původní účes';
    status.textContent = choosing ? 'Potvrzením se účes uloží.' :
      visit.phase==='cut' ? 'Stříhání' : visit.phase==='leave' ? 'Hotovo' : 'Usazování';
    bar.value = 0;
  }
  document.body.classList.add('in-coco');
  panel.open();
  window.addEventListener('keydown',key,true);
  paint();
  return { close:panel.close, bar, card, status, paint,
    ready() { paint(); buttons.find(b=>b.dataset.cut===visit.choice)?.focus({preventScroll:true}); } };
}
