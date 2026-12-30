import { el } from '../../panel.js';
import { kc } from '../../prices.js';
import { canPay, money } from '../../wallet.js';
import { TOOLS } from './tools.js';

export function button(text,cls,click) {
  const b = el('button',cls,text);
  b.type = 'button';
  b.addEventListener('click',click);
  return b;
}

export function mountShop(panel,dealer,tools,contracts) {
  let active = 'weapons', previous, workshop;
  const tabs = el('div','tt-tabs');
  const weapons = button('Zbraně','',() => select('weapons'));
  const gear = button('Nářadí','',() => select('gear'));
  tabs.append(weapons,gear);
  const items = el('section','tt-items');
  const summary = el('div','tt-summary');
  summary.setAttribute('aria-live','polite');
  items.append(summary);
  const rows = TOOLS.map(tool => {
    const row = el('div','tt-item');
    const info = el('div');
    const state = el('small');
    const bar = el('i','tt-meter');
    bar.append(el('i'));
    info.append(el('strong','',tool.name),state,bar);
    const buy = button('','tt-buy',() => {
      if (active !== 'gear' || !dealer.ready || !contracts.available()) return;
      const ok = tools.buy(tool);
      previous = null;
      dealer.shop.refresh();
      summary.textContent = ok
        ? tool.name + ' · stav 100 %'
        : 'Nákup se nezdařil. Zkontroluj batoh a peněženku.';
    });
    row.append(info,buy);
    items.append(row);
    return { tool, state, buy, bar };
  });
  panel.body.prepend(tabs);
  panel.body.append(items);

  function select(next) {
    if (!dealer.ready || !contracts.available()) return;
    active = next;
    panel.body.scrollTop = 0;
    previous = null;
    refresh();
  }
  function closeWorkshop() {
    if (!workshop || workshop.body.hidden) return;
    workshop.close?.();
    workshop.close = null;
    workshop.body.replaceChildren();
    workshop.body.hidden = true;
  }
  function reset() {
    closeWorkshop();
    active = 'weapons';
    previous = null;
  }
  function attachWorkshop(open) {
    const tab = button('Dílna','',() => select('workshop'));
    const body = el('section');
    body.hidden = true;
    tabs.append(tab);
    panel.body.append(body);
    workshop = { tab, body, open };
    previous = null;
    return () => {
      if (workshop?.tab !== tab) return;
      closeWorkshop();
      workshop = null;
      tab.remove();
      body.remove();
      if (active === 'workshop') active = 'gear';
      previous = null;
      if (panel.isOpen) refresh();
    };
  }
  function refresh() {
    const enabled = contracts.available();
    if (!enabled) active = 'weapons';
    const key = [enabled,active,dealer.ready,tools.trust,money()].join('/');
    if (key === previous) return;
    previous = key;
    tabs.hidden = !enabled;
    gear.disabled = weapons.disabled = !dealer.ready;
    gear.setAttribute('aria-pressed',String(active === 'gear'));
    weapons.setAttribute('aria-pressed',String(active === 'weapons'));
    panel.root.classList.toggle('tt-open',active !== 'weapons');
    items.hidden = active !== 'gear';
    if (workshop) {
      const show = active === 'workshop';
      workshop.tab.disabled = !dealer.ready;
      workshop.tab.setAttribute('aria-pressed',String(show));
      if (show && workshop.body.hidden) workshop.close = workshop.open(workshop.body,() => {
        select('gear');
        gear.focus({preventScroll:true});
      });
      if (!show) closeWorkshop();
      workshop.body.hidden = !show;
    }
    if (items.hidden) return;
    summary.textContent = 'Důvěra ' + tools.trust + ' · Za každé předané auto získáš 1 bod.';
    for (const {tool,buy,state,bar} of rows) {
      const {health,cost,unlocked} = tools.quote(tool);
      const short = !canPay(cost);
      bar.hidden = !health;
      bar.firstChild.style.width = health + '%';
      state.textContent = tool.use + (health ? ' · ' + health + ' %' : '') +
        (!unlocked ? ' · Důvěra ' + tools.trust + '/' + tool.trust :
          short && health !== 100 ? ' · Chybí ' + kc(cost-money()) : '');
      buy.disabled = !unlocked || short || health === 100 || !dealer.ready;
      buy.textContent = health === 100 ? 'Ve výbavě' : (health ? 'Opravit' : unlocked ? 'Koupit' : 'Zamčeno');
      if (health !== 100) buy.append(el('span','',kc(cost)));
      buy.setAttribute('aria-label',tool.name + ' · ' + buy.innerText.replace(/\s+/g,' '));
    }
  }
  return { refresh, reset, attachWorkshop };
}
