import { el, makePanel } from '../panel.js';
import { collect, collected, findId } from '../hunting/trunk-finds.js';
import { goodById } from '../stores/catalog.js';
import { hash32 } from '../seeded.js';

const places = ['Přihrádka spolujezdce','Středová konzole','Kapsa ve dveřích'];
const snacks = ['susenky','cokolada','voda','kola','dzus'];

// Reuse the bag's one-write collection ledger. Recreating the car, changing
// seats or loading the save cannot produce a second item for this spot.
export function cabinFind(car) {
  const spot = findId(car);
  if (!spot || car.securityCopy || !car.theftAccess) return null;
  const id = 'cabin|' + spot;
  const roll = hash32(id);
  return { id, slot:roll % places.length, good:goodById(snacks[(roll >>> 8) % snacks.length]) };
}

export function canSearch(bag,car) {
  const spot = findId(car);
  return !!(bag && spot && car.theftAccess && !car.securityCopy && !collected(bag,'cabin|' + spot));
}

export function takeFind(bag,find) {
  if (!find || bag.full(find.good.id) || bag.changing || bag.store?.finds?.size >= 8192) return false;
  return collect(bag,find.id,() => {
    const key = find.good.id, count = bag.items.get(key) ?? 0;
    bag.items.set(key,count+1);
    if (bag.save()) return true;
    if (count) bag.items.set(key,count);
    else bag.items.delete(key);
    return false;
  });
}

export function searchCabin({bag,notify}, car, valid, finish) {
  const find = cabinFind(car);
  if (!find || collected(bag,find.id)) {
    notify('V kabině už nic není.');
    return;
  }
  const panel = makePanel({ title:'Prohledat vůz', narrow:true, onClose() {
    panel.root.remove();
    finish();
  }});
  const note = el('p','atc-pn-note','Kam se podíváš?');
  panel.body.append(note);
  panel.sub.textContent = 'Kabina';
  const actions = el('div');
  actions.style.cssText = 'display:grid;gap:8px';
  panel.body.append(actions);
  for (const [i,name] of places.entries()) {
    const button = el('button','atc-btn ghost',name);
    button.type = 'button';
    button.style.minHeight = '44px';
    button.onclick = () => {
      if (!panel.isOpen || !valid()) return panel.close();
      if (i !== find.slot) {
        button.textContent = name + ' · prázdná';
        button.disabled = true;
        return;
      }
      if (!takeFind(bag,find)) {
        note.textContent = bag.full(find.good.id) ? 'V tašce už není místo.' : 'Nález se nepodařilo uložit.';
        return;
      }
      panel.close();
      notify('V tašce přibylo · ' + find.good.name);
    };
    actions.append(button);
  }
  panel.open();
  return panel;
}
