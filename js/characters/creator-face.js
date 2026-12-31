import { el } from '../panel.js';
import { neutralFace, neutralBody, randomFace } from './face-code.js';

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

const shortcuts = ['Oči','Víčka','Nos','Špička','Rty','Tváře','Čelist','Brada','Čelo','Uši'];
const bodyGroups = [
  ['Horní část těla',[[0,'Šířka ramen'],[1,'Objem hrudníku']]],
  ['Pas a boky',[[2,'Obvod pasu'],[3,'Šířka boků']]],
];

// Every section is in the same scrolling list. The shortcuts only move
// the viewport, so keyboard navigation and a touch scroll reach every row.
export function shapeEditor(box, draft, body, changed) {
  const {locks} = draft;
  const button = (text,action) => {
    const b = el('button','',text);
    b.type = 'button';
    b.onclick = action;
    return b;
  };
  const host = el('div','atc-face');
  const actions = el('div','atc-face-row');
  const menu = el('nav','atc-face-nav');
  menu.setAttribute('aria-label','Části obličeje');
  const list = el('div','atc-face-list');
  const rows = [];
  function refresh() {
    for (const show of rows) show();
  }
  function apply(values, event) {
    draft.values=values;
    refresh();
    changed(values,event?.currentTarget);
  }
  const random = event => apply(randomFace(draft.values,locks),event);
  const reset = event => apply(draft.values.map((v,i)=>locks.has(i) ? v : 0),event);
  if (!body) actions.append(button('Náhodná tvář',random));
  actions.append(button('Vynulovat',reset));
  host.append(actions);
  if (!body) host.append(menu);
  const groups = body ? bodyGroups : faceGroups;
  for (const [part,[heading,fields]] of groups.entries()) {
    const title = el('h4','atc-face-group',heading);
    list.append(title);
    if (!body) {
      const shortcut = button(shortcuts[part],() => {
        title.scrollIntoView({block:'start'});
        title.focus({preventScroll:true});
      });
      shortcut.setAttribute('aria-label',heading);
      title.tabIndex=-1;
      menu.append(shortcut);
    }
    for (const [index,text] of fields) {
      const line = el('div','atc-face-row');
      const label = el('label'), number = el('output'), input = el('input');
      input.type='range';
      input.min='-3';
      input.max='3';
      input.step='1';
      input.setAttribute('aria-label',text);
      input.dataset[body ? 'bodyField' : 'face']=index;
      const show = () => {
        input.value=draft.values[index];
        number.value=(input.valueAsNumber>0 ? '+' : '')+input.value;
        input.style.setProperty('--level',((input.valueAsNumber+3)/6*100)+'%');
      };
      rows.push(show);
      input.oninput = () => {
        draft.values[index]=input.valueAsNumber;
        show();
        changed(draft.values,input);
      };
      show();
      label.append(number,el('span','',text),input);
      const lock = button('',() => {
        if (locks.has(index)) locks.delete(index); else locks.add(index);
        sync();
      });
      function sync() {
        const locked = locks.has(index);
        lock.textContent = locked ? 'Odemknout' : 'Zamknout';
        lock.setAttribute('aria-label',lock.textContent+' · '+text);
        lock.setAttribute('aria-pressed',String(locked));
        input.disabled=locked;
      }
      sync();
      line.append(label,lock);
      list.append(line);
    }
  }
  host.append(list,el('p','atc-cr-note','Zamčené hodnoty se nezmění ani při vynulování.'));
  box.append(host);
  if (body) return {refresh};
  const scroll=box.closest('.fp-scroll,.atc-cr-list');
  const headings=[...list.querySelectorAll('.atc-face-group')];
  let active;
  function highlight() {
    const top=Math.max(scroll.getBoundingClientRect().top,menu.getBoundingClientRect().bottom)+32;
    const end=scroll.scrollHeight-scroll.scrollTop-scroll.clientHeight<2;
    let index=0;
    while (index+1<headings.length && (end || headings[index+1].getBoundingClientRect().top<=top)) index++;
    const current=menu.children[index];
    if (active===current) return;
    active?.removeAttribute('aria-current');
    current.setAttribute('aria-current','location');
    active=current;
  }
  scroll.addEventListener('scroll',highlight,{passive:true});
  highlight();
  return {refresh,dispose:()=>scroll.removeEventListener('scroll',highlight)};
}

export function shapeDraft(look) {
  return {
    face:{values:look.face?.slice() ?? neutralFace(),locks:new Set()},
    body:{values:look.proportions?.slice() ?? neutralBody(),locks:new Set()},
  };
}
