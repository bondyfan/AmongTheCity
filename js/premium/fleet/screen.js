import { el } from '../../panel.js';
import { carLabel } from '../../vehicles.js';
import { premiumStatus } from '../access.js';
import { readAppearance } from '../tuning/model.js';
import { fleetProfile } from './model.js';

export function action(label, run, cls = 'atc-btn') {
  const b = el('button', cls, label);
  b.type = 'button';
  b.style.minHeight = '40px';
  b.style.whiteSpace = 'normal';
  b.onclick = run;
  return b;
}

function paintChip(color) {
  const chip = el('span');
  chip.style.cssText = 'display:inline-block;width:15px;height:15px;margin-right:8px;vertical-align:middle;border:1px solid #fff9;border-radius:50%';
  chip.style.backgroundColor = '#' + (color & 0xffffff).toString(16).padStart(6,'0');
  return chip;
}

export function identity(garage, c, cars) {
  const {paint,plate} = readAppearance(fleetProfile(garage),c);
  const twice = cars.some(other => other.kind === c.kind && other.id !== c.id);
  const tag = plate || (twice ? c.id.slice(-4).toUpperCase() : '');
  const name = carLabel(c.kind) + (tag ? ' · ' + tag : '');
  return { name, chip:paintChip(paint ? parseInt(paint.slice(1),16) : c.color) };
}

export function renderFleet(body, garage, changed, confirmId = null) {
  const cars = garage.listCars(), choosing = garage.choosing;
  const { active,ready } = premiumStatus();
  body.replaceChildren();
  if (!cars.length) {
    body.append(el('p','atc-pn-empty', garage.unplaced
      ? 'Auto máš uložené. Dokud ho nepůjde bezpečně vrátit na mapu, nákup a výměna počkají.'
      : 'Zatím nemáš auto. Kup si ho v autosalonu nebo stiskni B u zaparkovaného vozu.'));
    return;
  }
  const status = el('p','atc-pn-note');
  status.setAttribute('role','status');
  const message = choosing
    ? 'Vyber si jedno auto pro Free. Ostatní zůstanou v archivu do obnovení Premium. Do výběru můžeš jezdit aktivním autem.'
    : active ? 'V garáži máš ' + cars.length + ' z ' + garage.capacity + ' aut. Vybraný vůz bude stát na místě aktivního auta.'
    : !ready && cars.length > 1 ? 'Členství nelze ověřit. Další auta jsou bezpečně uložená.'
    : cars.length > 1 ? 'Ve Free máš jedno auto. Po obnovení Premium se všechna ostatní vrátí z archivu.'
    : 'Aktivní vůz najdeš na mapě. U auta otevřeš opravy klávesou B.';
  body.append(el('p','atc-pn-note',message));
  let focus;
  for (const car of cars) {
    const row = el('div','atc-pn-row' + (car.active ? ' active' : ''));
    row.style.flexWrap = 'wrap';
    const {name,chip} = identity(garage,car,cars);
    const title = el('div','pr-title',name);
    title.prepend(chip);
    const main = el('div','pr-main');
    const label = car.active ? 'Aktivní' : choosing ? 'K výběru' : car.archived ? 'Archiv' : 'V garáži';
    main.append(title,el('div','pr-line',label + ' · stav ' + Math.round(100*Math.max(0,1-car.damage)) + ' %'));
    row.append(main);
    const select = () => {
      if (choosing !== garage.choosing || !garage.selectCar(car.id, choosing)) {
        status.textContent = 'Změna se nezdařila. Vystup, vylož náklad a zkontroluj volné místo i stav členství.';
        row.after(status);
        return;
      }
      changed(car);
    };
    if (choosing && confirmId === car.id) {
      const review = el('div','pr-line','Ponechat ' + name + ' pro Free a ostatní archivovat?');
      review.style.width = '100%';
      focus = action('Zpět', () => renderFleet(body,garage,changed), 'atc-btn ghost');
      row.append(review,focus,action('Potvrdit výběr',select));
    } else if (choosing || (!car.archived && !car.active)) {
      row.append(action(choosing ? 'Ponechat' : 'Aktivovat', choosing
        ? () => renderFleet(body,garage,changed,car.id) : select));
    }
    body.append(row);
  }
  body.append(status,el('p','atc-pn-note','Změny se uloží při příštím automatickém uložení.'));
  focus?.focus();
}

export function fleetScreen(garage) {
  let body, last;
  const state = () => [garage.count, garage.car?.fleetId, garage.freeId, garage.capacity, premiumStatus().ready].join('|');
  const draw = () => {
    last = state();
    renderFleet(body,garage,car => {
      draw();
      const status = body.querySelector('[role=status]');
      status.textContent = carLabel(car.kind) + ' je teď aktivní. Najdeš ho na mapě.';
    });
  };
  return {
    title:'Moje auta',
    build(root) { body = root; draw(); },
    enter:draw,
    refresh() { if (last !== state()) draw(); },
  };
}
