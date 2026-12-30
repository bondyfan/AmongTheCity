import { el } from '../../panel.js';
import { kc } from '../../prices.js';
import { TOOLS, XP_MAX } from './tools.js';
import { button } from './shop.js';
import { distance } from './market.js';
import { RADIUS } from './contracts.js';

const needs = ['','Paklíč','Paklíč','Profi sada a startovací zařízení','Profi sada a dekodér','Dekodér'];
const instructions = {
  find:'Najdi označené auto. Vezmu i stejný model v jiné barvě, ale bez bonusu za lak.',
  start:'Nastartuj označené auto. Pak ti pošlu polohu předání.',
  lost:'Auto už není k dispozici. Zkus jiný vůz stejného modelu nebo si vyber novou zakázku.',
  drive:'Zaparkuj do ' + RADIUS + ' m od značky. Pak vystup a potvrď předání tady v mobilu.',
  return:'Vrať se k autu a dokonči předání.',
  exit:'Zastav, vystup a zůstaň u auta. Předání pak potvrď tady.',
  wait:'Nech auto úplně zastavit, vyprázdni kufr a počkej u dveří, až všichni vystoupí.',
  sell:'Po předání auto zmizí a peníze dostaneš na účet.',
};
const carIcon = '<svg aria-hidden="true" viewBox="0 0 32 32" width="32" height="32" fill="none" stroke="currentColor" stroke-linejoin="round" stroke-width="1.7"><path d="M5 15l3-7h16l3 7 2 2v7h-3v2h-4v-2H10v2H6v-2H3v-7zM5 15h22M3 13h3m20 0h3M7 19h4m10 0h4m-12 2h6"/></svg>';

function model(offer,meta) {
  const line = el('div','tt-model');
  const copy = el('div');
  copy.append(el('strong','',offer.name),el('small','','Třída ' + offer.tier + ' · ' + offer.paint + (meta ? ' · ' + meta : '')));
  const tile = el('span','tt-car');
  tile.style.setProperty('--paint','#'+offer.color.toString(16).padStart(6,'0'));
  tile.innerHTML = carIcon;
  line.append(tile,copy);
  return line;
}
function total(label,value) {
  const pair = el('div','tt-price');
  pair.append(el('span','',label),el('b','',value));
  return pair;
}
function progress(tools) {
  const block = el('div','tt-progress');
  const next = TOOLS.find(t => t.trust>tools.trust);
  const bar = el('div','tt-meter');
  const fill = el('i');
  fill.style.width = Math.round(tools.skill*100)+'%';
  bar.append(fill);
  block.append(total('Důvěra ' + tools.trust,tools.xp + ' / ' + XP_MAX + ' XP'),bar,
    el('small','',next ? 'Od důvěry ' + next.trust + ' · ' + next.name : 'Roman ti nabízí všechno nářadí.'));
  const owned = TOOLS.map(t => ({tool:t,health:tools.quote(t).health})).filter(t => t.health);
  if (owned.length) block.append(el('small','tt-health',owned.map(({tool,health})=>tool.name+' '+health+' %').join(' · ')));
  return block;
}

export function brokerPhone({ dealer, phone, player },tools,contracts) {
  let body, last, meter, actions, receipt, selected;
  const visible = () => phone.isOpen && phone.screen === screen;
  function action(label,fn,primary = false) {
    const b = button(label,primary ? 'ph-primary' : 'ph-secondary',() => {
      if (visible() && b.isConnected) fn();
    });
    actions.push(b);
    return b;
  }
  function roman() { phone.show(dealer.screen); }

  function showOffers(box) {
    const rows = contracts.offers();
    const starter = tools.toolFor(1,'lock');
    if (!starter) {
      const hint = el('div','tt-notice');
      hint.append(el('b','','Začni u Romana'),el('p','','Zavolej mu a kup v kufru dodávky paklíč za ' + kc(TOOLS[0].price) + '. Na první dvě třídy stačí.'),
        action('Otevřít kontakt na Romana',roman,true));
      box.append(hint);
    }
    const head = el('div','tt-heading');
    head.append(el('h3','','Poptávky v okolí'),action('Obnovit',reset));
    box.append(head);
    if (!rows.length) box.append(el('p','tt-note','Teď tu nevidím vhodné auto. Přesuň se blíž k parkovišti a obnov nabídky.'));
    for (const row of rows) {
      const card = el('div','tt-order');
      card.append(model(row,Math.round(row.dist)+' m'));
      if (row.ready) {
        card.append(action('Přijmout · až ' + kc(row.max),() => {
          if (contracts.accept(row)) phone.close();
          else reset();
        },true));
      } else {
        card.append(total('Až ' + kc(row.max),needs[row.tier]));
      }
      box.append(card);
    }
    box.append(el('p','tt-note','Za správnou barvu přidám 15 %. Za auto bez poškození dalších 35 %.'));
    if (starter) box.append(action('Roman · nářadí a opravy',roman));
  }

  function showOrder(box,view) {
    const {job,stage,value} = view;
    const card = el('div','tt-order');
    card.append(model(job,'až ' + kc(job.max)),el('p','',instructions[stage]));
    if (view.at) {
      meter = el('b');
      const place = el('div','tt-price');
      place.append(el('span','',view.at === job.drop ? job.drop.name : 'Poloha auta'),meter);
      card.append(place);
    }
    if (value) {
      const plus = n => (n>0?'+':'')+kc(n);
      card.append(total('Model',kc(value.base)),total('Barva · ' + job.paint,plus(value.colour)),
        total('Stav · ' + value.health + ' %',plus(value.condition)));
    }
    if (stage === 'sell') {
      const failure = el('p');
      failure.setAttribute('role','alert');
      card.append(action('Předat za ' + kc(value.total),() => {
        if (contracts.sell(view)) {
          receipt = { name:job.name, value:value.total };
          reset();
        } else {
          refresh();
          failure.textContent = 'Předání neproběhlo. Zkontroluj kufr, dveře a batoh.';
        }
      },true),failure);
    } else if (view.at) {
      if (value) card.append(total('Výkup nyní',kc(value.total)));
      card.append(action(view.at === job.drop ? 'Navigovat k předání' : 'Navigovat k autu',() => {
        if (contracts.navigate(job)) phone.close();
      },true));
    }
    box.append(card,action('Roman · nářadí a opravy',roman),
      action('Zrušit zakázku',() => { contracts.cancel(job); reset(); }));
  }
  function refresh() {
    const view = contracts.status();
    const key = [contracts.available(),view?.stage,view?.value?.total,tools.trust,tools.xp].join('/');
    if (key !== last || selected !== view?.car) {
      last = key;
      selected = view?.car;
      actions = [];
      meter = null;
      const box = el('section','tt-broker');
      box.append(progress(tools));
      if (!contracts.available()) box.append(el('p','tt-note','Teď nemám práci. Ozvi se později.'));
      else if (receipt) {
        const card = el('div','tt-notice');
        card.append(el('b','','Předáno · ' + receipt.name),
          total('Důvěra +1','+' + kc(receipt.value)),
          action('Další zakázky',() => { receipt = null; reset(); },true));
        box.append(card);
      } else if (view) showOrder(box,view);
      else showOffers(box);
      body.replaceChildren(box);
    }
    if (meter && view?.at) meter.textContent = Math.round(distance(player.pos,view.at))+' m';
  }
  function reset() { last = null; body.scrollTop = 0; refresh(); }
  const screen = {
    title:'Překupník',
    build(root) { body = root; reset(); },
    enter:reset, refresh,
    leave() { receipt = selected = null; actions = []; },
    key(n) {
      const primary = actions.filter(b => b.classList.contains('ph-primary'));
      const b = (primary.length ? primary : actions)[n-1];
      if (!b) return false;
      b.click();
      return true;
    },
  };
  function contact() {
    const b = button('','tt-contact',() => phone.show(screen));
    const badge = el('span','tt-badge');
    badge.innerHTML = carIcon;
    const copy = el('span');
    copy.append(el('b','','Překupník'),el('span','',contracts.active?.name || 'Zakázky na auta'));
    b.append(badge,copy,el('span','','›'));
    return b;
  }
  return { contact, screen };
}
