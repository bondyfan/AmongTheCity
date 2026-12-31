import { el, makePanel } from '../panel.js';
import { relaxed } from '../playrules.js';
import { renderDeal } from '../premium/fleet/deal.js';
import { onPremiumChange } from '../premium/access.js';
import { carLabel, carSubtitle } from '../vehicles.js';
import { FINISH, packLook } from '../carlook.js';
import { fuelTypeOf } from '../fuel.js';
import { PRICE, kc } from '../prices.js';

const paints = [[0xeceee9,'Bílá'],[0x262b32,'Grafitová'],[0x2868a8,'Modrá'],[0xb32732,'Červená'],[0x367062,'Zelená']];
function button(cls, label, action) {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = action;
  return b;
}

// The vehicle in the game is the preview. Only this vehicle's actions are
// docked beside it. Reuse shared pointer-lock, Escape and backdrop handling.
export function showActions({ garage, wallet, car, tryCar, purchase, closed, canPurchase }) {
  const {kind} = car;
  let color = car.color, look = car.look, unsubscribe, preparing = false;
  const panel = makePanel({ title: carLabel(kind), onClose() {
    window.removeEventListener('keydown', protect, true);
    unsubscribe?.();
    panel.root.remove();
    closed?.();
  }});
  function protect(e) {
    if (e.target?.closest?.('dialog.atc-offer,dialog.atc-premium') || e.key==='Escape') return;
    if (e.code==='KeyB' && !e.repeat) panel.close();
    if (e.key!=='Tab' && e.key!=='Enter' && e.key!==' ') e.stopPropagation();
  }
  panel.root.addEventListener('keydown', e => e.stopPropagation());
  panel.root.classList.add('show-dock');
  panel.card.setAttribute('role','region');
  panel.card.removeAttribute('aria-modal');
  panel.card.setAttribute('aria-label',carLabel(kind));
  const detail = panel.body;
  detail.classList.add('show-detail');
  detail.dataset.kind = kind;
  const swatches = el('div','show-paints'), trade = el('div','show-trade');
  const colors = [[color,'Výstavní lak'], ...(kind==='roadster' ? [] : paints)];
  colors.forEach(([hex,title],i) => {
    const b = button('','',()=>{
      if (!panel.isOpen || preparing) return;
      color = hex;
      look = i ? packLook(FINISH.GLOSS,0,i,false) : car.look;
      for (const other of swatches.children) other.setAttribute('aria-pressed', other===b);
    });
    b.style.backgroundColor = '#' + hex.toString(16).padStart(6,'0');
    b.title = title;
    b.setAttribute('aria-label',title);
    b.setAttribute('aria-pressed',i===0);
    swatches.append(b);
  });
  const valid = () => panel.isOpen && canPurchase();
  detail.append(el('p','show-spec',carSubtitle(kind)),el('div','show-note', 'Barva pro koupi a zkušební jízdu'),swatches);
  if (tryCar) {
    const test = el('div','show-test');
    const info = 'Brno · okruh 3,7 km zdarma. Za opuštění areálu dostaneš 6 hvězd.';
    const status = el('small','',info);
    status.setAttribute('role','status');
    const drive = button('show-try','Vyzkoušet',async () => {
      if (preparing || !valid()) return;
      preparing = drive.disabled = trade.inert = swatches.inert = true;
      status.textContent='Připravuji okruh…';
      try {
        const error=await tryCar(kind,color,look,valid);
        if (!error && panel.isOpen) panel.close();
        else status.textContent=error || info;
      } catch (e) {
        console.warn('[test-drive]',e);
        status.textContent='Jízdu se nepodařilo spustit.';
      } finally { preparing = drive.disabled = trade.inert = swatches.inert = false; }
    });
    test.append(drive,status);
    detail.append(test);
  }
  const fuel = fuelTypeOf(kind)==='elektro' ? 's plně nabitou baterií' : 's plnou nádrží';
  detail.append(trade,el('div','show-note','Zakoupený vůz '+fuel+' najdeš venku u značky na mapě.'));
  const update = () => {
    panel.sub.textContent = relaxed ? 'Volná jízda' : kc(wallet.money());
    renderDeal({ root:trade, garage, money:wallet.money, price:PRICE.showroom[kind].price, source:'dealer',
      valid:() => !preparing && valid(),
      purchase:quote => {
        const failure = purchase(color,look,quote);
        if (!failure) panel.close();
        return failure;
      },
    });
  };
  panel.open();
  window.addEventListener('keydown', protect, true);
  update();
  unsubscribe = onPremiumChange(update);
  swatches.firstElementChild.focus({preventScroll:true});
  let balance = wallet.money(), active = garage.car;
  panel.refresh = () => {
    if (balance===wallet.money() && active===garage.car) return;
    balance = wallet.money();
    active = garage.car;
    update();
  };
  return panel;
}
