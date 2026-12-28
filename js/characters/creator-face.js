import { el } from '../panel.js';
import { neutralFace, randomFace } from './face-code.js';

// Indices refer to the immutable HGF1 columns. Keep related controls next to
// each other even when the underlying mesh channels are stored separately.
export const faceGroups = [
  ['Oči', [[44,'Velikost očí'],[13,'Rozestup očí'],[14,'Výška očí'],[12,'Hloubka očí'],
    [17,'Sklon očí'],[18,'Šířka očí'],[15,'Otevření očí'],[16,'Velikost očnic']]],
  ['Víčka', [[19,'Plnost víček'],[20,'Sklon víček'],[21,'Posun víček do stran'],[22,'Výška víček']]],
  ['Nos', [[36,'Výška nosu'],[37,'Poloha nosu'],[33,'Sklon nosu'],[34,'Výška hřbetu'],[35,'Šířka hřbetu']]],
  ['Špička nosu a nosní dírky', [[41,'Délka špičky'],[43,'Šířka špičky'],[42,'Velikost špičky'],
    [40,'Sklon špičky'],[38,'Rozšíření nosních dírek'],[39,'Sklon nosních dírek']]],
  ['Ústa a rty', [[32,'Šířka úst'],[29,'Výška rtů'],[28,'Oblouk horního rtu'],[31,'Přesah rtů'],
    [30,'Poloha rtů'],[26,'Vysunutí úst'],[27,'Výška úst']]],
  ['Tváře', [[0,'Plnost tváří'],[1,'Lícní kosti'],[2,'Lícní oblouky']]],
  ['Čelist', [[25,'Šířka čelisti'],[23,'Vysunutí čelisti'],[24,'Výška čelisti']]],
  ['Brada', [[6,'Šířka brady'],[4,'Výška brady'],[5,'Velikost brady'],[3,'Důlek na bradě']]],
  ['Čelo a obočí', [[48,'Velikost čela'],[49,'Šířka spánků'],[47,'Výška nadočnic'],
    [46,'Vystouplost nadočnic'],[45,'Kořen nosu mezi obočím']]],
  ['Uši', [[10,'Odstávání uší'],[11,'Šířka uší'],[8,'Výška uší'],[9,'Velikost lalůčků'],[7,'Vnitřní záhyb ucha']]],
];

export function faceEditor(box, draft, label, changed, back) {
  const {locks} = draft;
  const button = (text,action) => {
    const b = el('button','',text);
    b.type = 'button';
    b.onclick = action;
    return b;
  };
  const host = el('div','atc-face');
  const header = el('div','atc-face-row');
  header.append(button('‹ Postavy',back),el('strong','',label));
  const groups = el('select');
  groups.setAttribute('aria-label','Část obličeje');
  for (const [title] of faceGroups) groups.append(el('option','',title));
  groups.selectedIndex = draft.group;
  const list = el('div','atc-face-list');
  const actions = el('div','atc-face-row');
  function apply(values) {
    draft.values=values;
    changed(values);
    rows();
  }
  const random = () => apply(randomFace(draft.values,locks));
  const reset = () => apply(draft.values.map((v,i)=>locks.has(i) ? v : 0));
  actions.append(button('Náhodná tvář',random),button('Vynulovat',reset));
  function rows() {
    list.replaceChildren();
    for (const [index,title] of faceGroups[draft.group][1]) {
      const line = el('div','atc-face-row');
      const label = el('label'), number = el('output'), input = el('input');
      input.type='range';
      input.min='-3';
      input.max='3';
      input.step='1';
      input.value=draft.values[index];
      input.setAttribute('aria-label',title);
      input.dataset.face=index;
      const show = () => { number.value=(input.valueAsNumber>0 ? '+' : '')+input.value; };
      input.oninput = () => {
        draft.values[index]=input.valueAsNumber;
        show();
        changed(draft.values);
      };
      show();
      label.append(number,el('span','',title),input);
      const lock = button('',() => {
        if (locks.has(index)) locks.delete(index); else locks.add(index);
        sync();
      });
      function sync() {
        const locked = locks.has(index);
        lock.textContent = locked ? 'Odemknout' : 'Zamknout';
        lock.setAttribute('aria-label',lock.textContent+' · '+title);
        lock.setAttribute('aria-pressed',String(locked));
        input.disabled=locked;
      }
      sync();
      line.append(label,lock);
      list.append(line);
    }
  }
  groups.onchange = () => { draft.group=groups.selectedIndex; rows(); };
  host.append(header,groups,actions,el('p','atc-cr-note','Zamčené rysy zůstanou i při náhodném výběru a vynulování.'),list);
  box.replaceChildren(host);
  rows();
  groups.focus({preventScroll:true});
  box.closest('.fp-scroll,.atc-cr-list')?.scrollTo(0,0);
  return {random};
}

export function faceDraft(values) {
  return {values:values?.slice() ?? neutralFace(),locks:new Set(),group:0};
}
