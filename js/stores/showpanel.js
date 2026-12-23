import { el, makePanel } from '../panel.js';
import { relaxed, charge } from '../playrules.js';
import { carLabel, carSubtitle } from '../vehicles.js';
import { FINISH, packLook } from '../carlook.js';
import { fuelTypeOf } from '../fuel.js';
import { PRICE, kc } from '../prices.js';
import { SHOW_CARS } from './showlayout.js';
import { SHOW_NAME } from './showtags.js';
import { previewCar } from './showpreview.js';

const paints = [[0xeceee9,'Bílá'],[0x262b32,'Grafitová'],[0x2868a8,'Modrá'],[0xb32732,'Červená'],[0x367062,'Zelená']];
const models = Object.keys(PRICE.showroom);
const price = n => relaxed ? 'Zdarma' : kc(n);
function button(cls, label, action) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = action;
  return b;
}

export function showPanel({ garage, wallet, initial, purchase, closed }) {
  let selected = initial ?? models[0], color, look, view;
  const panel = makePanel({ title: SHOW_NAME, onClose() {
    window.removeEventListener('keydown', protect, true);
    view?.dispose();
    panel.root.remove();
    closed?.();
  }});
  function protect(e) {
    if (e.key === 'Escape') return; // common panel handler
    if (e.code === 'KeyB') panel.close();
    if (e.target === view?.canvas && e.key.startsWith('Arrow')) return;
    if (e.key !== 'Tab' && e.key !== 'Enter' && e.key !== ' ') e.stopPropagation();
  }
  panel.root.addEventListener('keydown', e => e.stopPropagation());
  panel.card.classList.add('show-panel');
  panel.card.setAttribute('aria-label', SHOW_NAME);
  const list = el('div', 'show-list');
  const detail = el('div', 'show-detail');
  const studio = el('div', 'show-studio');
  const name = el('h3'), spec = el('p'), swatches = el('div','show-paints');
  const note = el('div','show-note'), message = el('div','show-message');
  message.setAttribute('role','status');
  const buy = button('show-buy', '', () => {
    if (!panel.isOpen || buy.disabled) return;
    buy.disabled = true;
    const failure = purchase(selected, color, look, quote);
    if (!failure) { panel.close(); return; }
    update();
    message.textContent = failure;
  });
  const trade = el('p','show-trade');
  let quote;
  const update = () => {
    const balance = wallet.money(), credit = garage.tradeInValue();
    quote = Math.max(0, PRICE.showroom[selected].price - credit);
    panel.sub.textContent = relaxed ? 'Volná jízda' : 'Zůstatek  ' + kc(balance);
    trade.textContent = garage.car ? 'Nahradíš vůz ' + carLabel(garage.car) +
      (relaxed ? '' : ' · protiúčet ' + kc(credit)) : '';
    buy.disabled = !wallet.canPay(quote);
    buy.textContent = relaxed ? 'Převzít zdarma' : 'Koupit za ' + kc(quote);
    message.textContent = buy.disabled ? 'Chybí ti ' + kc(charge(quote)-balance) : '';
  };
  const pick = kind => {
    selected = kind;
    for (const b of list.children) b.setAttribute('aria-pressed', b.dataset.model === kind);
    name.textContent = carLabel(kind);
    spec.textContent = carSubtitle(kind);
    note.textContent = (fuelTypeOf(kind) === 'elektro' ? 'Plně nabitá baterie' : 'Plná nádrž') +
      ' · Vůz tě čeká venku u značky na mapě. Hra ho uloží při příštím automatickém uložení.';
    swatches.replaceChildren();
    const choose = (hex, index) => {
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
  detail.append(name,spec,studio,swatches,trade,buy,message,note);
  panel.body.append(list,detail);
  panel.open();
  window.addEventListener('keydown', protect, true);
  try {
    view = previewCar();
    studio.append(view.canvas,el('small','','Tažením otočíš vůz'));
  } catch {
    studio.append(el('small','','3D náhled není k dispozici'));
  }
  pick(selected);
  const current = list.querySelector('[aria-pressed=true]');
  current.focus({preventScroll:true});
  current.scrollIntoView({block:'nearest'});
  let balance = wallet.money();
  panel.refresh = () => {
    if (balance === wallet.money()) return;
    balance = wallet.money();
    update();
  };
  return panel;
}
