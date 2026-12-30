import { el, makePanel } from '../panel.js';
import { relaxed } from '../playrules.js';
import { renderDeal } from '../premium/fleet/deal.js';
import { onPremiumChange } from '../premium/access.js';
import { carLabel, carSubtitle } from '../vehicles.js';
import { FINISH, packLook } from '../carlook.js';
import { fuelTypeOf } from '../fuel.js';
import { PRICE, kc } from '../prices.js';
import { SHOW_CARS } from './showlayout.js';
import { SHOW_NAME } from './showtags.js';
import { showroomPreview } from '../premium/fleet/preview.js';

const paints = [[0xeceee9,'Bílá'],[0x262b32,'Grafitová'],[0x2868a8,'Modrá'],[0xb32732,'Červená'],[0x367062,'Zelená']];
const models = Object.keys(PRICE.showroom).sort((a,b)=>PRICE.showroom[a].price-PRICE.showroom[b].price);
const price = n => relaxed ? 'Zdarma' : kc(n);
function button(cls, label, action) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = action;
  return b;
}

export function showPanel({ garage, wallet, initial, exhibit, tryCar, purchase, closed, canPurchase }) {
  let selected = models.includes(initial) ? initial : models[0], color, look, view, unsubscribe;
  const panel = makePanel({ title: SHOW_NAME, onClose() {
    window.removeEventListener('keydown', protect, true);
    unsubscribe?.();
    view?.dispose();
    panel.root.remove();
    closed?.();
  }});
  function protect(e) {
    if (e.target?.closest?.('dialog.atc-offer,dialog.atc-premium')) return;
    if (e.key === 'Escape') return; // common panel handler
    if (e.code === 'KeyB') panel.close();
    if (e.target === view?.canvas && e.key.startsWith('Arrow')) return;
    if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopPropagation();
  }
  panel.root.addEventListener('keydown', e => e.stopPropagation());
  panel.card.classList.add('show-panel');
  panel.card.setAttribute('aria-label', SHOW_NAME);
  const list = el('div', 'show-list');
  list.setAttribute('aria-label','Všechny modely');
  panel.setTitle(SHOW_NAME+' · '+models.length+' vozů');
  const detail = el('div', 'show-detail');
  const studio = el('div', 'show-studio');
  const display = el('div','show-display-row');
  const result = el('small','show-message');
  result.setAttribute('role','status');
  if (exhibit) display.append(button('show-display','Vystavit tady',()=>{
    if (!panel.isOpen) return;
    if (exhibit(selected,color,look)) panel.close();
    else result.textContent = 'Žádné volné stání. Odstup od auta nebo to zkus za chvíli.';
  }));
  display.append(result);
  const name = el('h3'), spec = el('p'), swatches = el('div','show-paints');
  const note = el('div','show-note'), trade = el('div','show-trade');
  const test = el('div','show-test');
  if (tryCar) {
    const info = 'Brno · okruh 3,7 km zdarma. Za opuštění areálu dostaneš 6 hvězd.';
    const status = el('small','',info);
    status.setAttribute('role','status');
    const drive = button('show-try','Vyzkoušet',async () => {
      if (!panel.isOpen || drive.disabled) return;
      const kind=selected, paint=color, finish=look;
      const valid=()=>panel.isOpen && kind===selected && color===paint && canPurchase();
      drive.disabled=true;
      status.textContent='Připravuji okruh…';
      try {
        const error=await tryCar(kind,paint,finish,valid);
        if (!error && panel.isOpen && kind===selected && color===paint) panel.close();
        else status.textContent=error || info;
      } catch (e) {
        console.warn('[test-drive]',e);
        status.textContent='Jízdu se nepodařilo spustit.';
      } finally { drive.disabled=false; }
    });
    test.append(drive,status);
  }
  const update = () => {
    panel.sub.textContent = relaxed ? 'Volná jízda' : 'Zůstatek  ' + kc(wallet.money());
    renderDeal({ root:trade, garage, money:wallet.money, price:PRICE.showroom[selected].price, source:'dealer',
      valid:() => panel.isOpen && canPurchase(),
      purchase:quote => {
        const failure = purchase(selected, color, look, quote);
        if (!failure) panel.close();
        return failure;
      },
    });
  };
  const pick = kind => {
    selected = kind;
    for (const b of list.children) b.setAttribute('aria-pressed', b.dataset.model === kind);
    name.textContent = carLabel(kind);
    spec.textContent = carSubtitle(kind);
    note.textContent = 'Po nákupu najdeš vůz '+(fuelTypeOf(kind) === 'elektro' ? 's plně nabitou baterií' : 's plnou nádrží') +
      ' venku u značky na mapě.';
    swatches.replaceChildren();
    const choose = (hex, index) => {
      result.textContent = '';
      color = hex;
      look = packLook(FINISH.GLOSS, 0, index, false);
      for (const [i,b] of [...swatches.children].entries()) b.setAttribute('aria-pressed', i === index);
      view?.select(selected,color,look);
    };
    const colors = kind === 'roadster' ? [[SHOW_CARS[kind].color,'Ano White']]
      : [[SHOW_CARS[kind].color,'Výstavní lak'], ...paints];
    colors.forEach(([hex,title],i) => {
      const b = button('','',()=>choose(hex,i));
      b.style.backgroundColor = '#' + hex.toString(16).padStart(6,'0');
      b.title = title;
      b.setAttribute('aria-label', title);
      swatches.append(b);
    });
    choose(colors[0][0],0);
    update();
  };
  for (const kind of models) {
    const b = button('', carLabel(kind), () => pick(kind));
    b.dataset.model = kind;
    b.append(el('span','',price(PRICE.showroom[kind].price)));
    list.append(b);
  }
  detail.append(name,spec,studio,display,test,trade,note);
  display.prepend(swatches);
  panel.body.append(list,detail);
  panel.open();
  window.addEventListener('keydown', protect, true);
  view = showroomPreview(studio);
  pick(selected);
  unsubscribe = onPremiumChange(update);
  const current = list.querySelector('[aria-pressed=true]');
  current.focus({preventScroll:true});
  current.scrollIntoView({block:'nearest'});
  let balance = wallet.money(), active = garage.car;
  panel.refresh = () => {
    if (balance === wallet.money() && active === garage.car) return;
    balance = wallet.money();
    active = garage.car;
    update();
  };
  return panel;
}
