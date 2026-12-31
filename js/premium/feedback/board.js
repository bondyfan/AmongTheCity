import { account, onAccountChange, request, restoreAccount } from '../../account.js';
import { el, makePanel } from '../../panel.js';
import { adminPremiumEnabled, hasPremium, onPremiumChange, premiumStatus, refreshPremium } from '../access.js';
import { button, card, composer, icon, invalid } from './view.js';
import { styles } from './style.js';

const title = 'Návrhy do hry';
const filters = [['all','Vše'],['idea','Nápady'],['bug','Chyby']];

export async function openFeedback(owner) {
  if (!owner || account()?.uid !== owner) return;
  const controller = new AbortController();
  const { signal } = controller;
  let finish;
  const closed = new Promise(resolve => { finish = resolve; });
  const panel = makePanel({ title, onClose() {
    controller.abort();
    offAccount();
    offPremium();
    panel.root.remove();
    finish();
  }});
  panel.root.classList.add('atc-cities','atc-feedback');
  panel.card.setAttribute('aria-label',title);
  panel.root.prepend(el('style','',styles));
  panel.card.querySelector('h2').prepend(icon('chat'));
  const intro = el('div','fb-intro');
  const add = button('primary','',compose);
  intro.append(el('p','','Návrhy s nejvíc hlasy mají při plánování přednost.'), add);
  const tabs = el('div','fb-tabs');
  tabs.setAttribute('role','group');
  tabs.setAttribute('aria-label','Filtrovat návrhy');
  const bar = el('div','fb-bar');
  const refresh = button('refresh','',() => load());
  refresh.title = 'Obnovit návrhy';
  refresh.setAttribute('aria-label',refresh.title);
  refresh.append(icon('refresh'));
  bar.append(tabs,el('small','','Podle hlasů'),refresh);
  const list = el('ol','fb-list');
  const pages = el('div','fb-pages');
  const status = el('div','fb-status');
  status.setAttribute('role','status');
  const board = el('div','fb-board');
  const { form, reset } = composer(submit, () => edit(false), notify);
  board.append(intro,bar,list,pages);
  panel.body.append(status,board,form);
  form.hidden = true;
  let busy = false, filter = 'all', page = 1, stale = false;
  for (const [key,label] of filters) {
    const tab = button('tab', label, () => load(key,1));
    tab.value = key;
    tabs.append(tab);
  }

  function notify(message = '', error = true) {
    status.classList.toggle('fb-error',error);
    status.textContent = message;
    if (error && message) panel.body.scrollTop = 0;
  }
  function access() {
    const state = premiumStatus();
    add.replaceChildren(icon(state.active ? 'add' : 'lock'), state.active ? 'Přidat návrh' :
      state.ready ? 'Přidat s Premium' : 'Ověřit Premium');
    add.setAttribute('aria-haspopup', state.ready && !state.active ? 'dialog' : 'false');
    if (!state.active && !form.hidden) {
      edit(false);
      notify('Pro přidání návrhu potřebuješ aktivní Premium.');
    }
  }
  function edit(active) {
    form.hidden = !active;
    board.hidden = active;
    const label = active ? 'Nový návrh' : title;
    panel.setTitle(label);
    panel.card.querySelector('h2').prepend(icon('chat'));
    panel.card.setAttribute('aria-label',label);
    notify();
    panel.body.scrollTop = 0;
    (active ? form.querySelector('input') : add).focus({preventScroll:true});
  }
  const valid = () => !signal.aborted && !stale && account()?.uid === owner;
  function accountChanged() {
    if (valid()) return;
    stale = true;
    form.remove();
    board.remove();
    notify('Přihlášení už neplatí. Zavři návrhy a otevři účet znovu.');
  }
  async function compose() {
    if (busy || !valid()) return;
    if (hasPremium()) return edit(true);
    add.disabled = true;
    try {
      if (!premiumStatus().ready) {
        await refreshPremium();
        if (!valid()) return;
        if (hasPremium()) return edit(true);
        if (!premiumStatus().ready) return notify('Premium se nepodařilo ověřit. Zkus to znovu.');
      }
      const { openPricing } = await import('../pricing/open.js');
      if (!valid()) return;
      if (!await openPricing({ feature:'feedback', source:'feedback', signal })) throw Error();
    } catch {
      if (valid()) notify('Nabídku Premium se nepodařilo otevřít. Zkus to znovu.');
    } finally {
      add.disabled = false;
      if (valid() && form.hidden) add.focus({preventScroll:true});
    }
  }
  function submit(data) {
    if (valid() && !busy && hasPremium()) void send({op:'create', ...data, adminEnabled:adminPremiumEnabled(owner) === true});
  }
  function load(nextFilter = filter, nextPage = page) {
    return send({op:'list',filter:nextFilter,page:nextPage});
  }
  function display(result) {
    const { items, total, changed } = result;
    filter = result.filter;
    page = result.page;
    for (const tab of tabs.children) tab.setAttribute('aria-pressed',String(tab.value === filter));
    const rows = items.map(item => card(item,send));
    list.replaceChildren(...rows);
    if (!total) list.append(el('li','fb-empty',filter === 'all' ?
      'Zatím tu nejsou žádné návrhy.' : 'V této kategorii zatím nic není.'));
    pages.replaceChildren();
    if (result.pages > 1) {
      if (page > 1) pages.append(button('prev','Předchozí',() => load(filter,page-1)));
      pages.append(el('span','',page + ' / ' + result.pages));
      if (page < result.pages) pages.append(button('next','Další',() => load(filter,page+1)));
    }
    const row = rows[items.findIndex(item => item.id === changed)];
    if (row) {
      row.querySelector('button').focus({preventScroll:true});
      row.scrollIntoView({block:'nearest'});
    } else panel.body.scrollTop = 0;
  }
  async function send(command) {
    if (!valid() || busy) return;
    const creating = command.op === 'create';
    busy = true;
    panel.body.setAttribute('aria-busy','true');
    const controls = panel.body.querySelectorAll('button,input,textarea');
    for (const control of controls) control.disabled = true;
    notify(creating ? 'Odesílám návrh…' : !list.childElementCount ? 'Načítám návrhy…' : '',false);
    try {
      const result = await request('feedback',{uid:owner,filter,...command});
      if (!valid()) return;
      if (!Array.isArray(result?.items)) throw Error();
      if (creating) {
        reset();
        edit(false);
      }
      notify(creating ? 'Návrh je na nástěnce.' : '',false);
      display(result);
    } catch (error) {
      if (!valid()) return;
      if (error.status === 409) {
        stale = true;
        accountChanged();
        void restoreAccount(true);
        return;
      }
      const message = {
        403:'Přidání se nepodařilo. Ověř, že máš aktivní Premium.',
        404:'Návrh už není k dispozici. Obnov seznam.',
        422:invalid,
        429:creating ? 'Můžeš přidat jeden návrh za minutu a nejvýš pět za 24 hodin.' : 'Zkus to prosím za minutu.',
      }[error.status];
      notify(message || (creating ? 'Odeslání se nepodařilo potvrdit. Zkus návrh odeslat znovu.' :
        'Návrhy se nepodařilo aktualizovat. Zkontroluj připojení a obnov seznam.'));
      if (error.status === 403) void refreshPremium();
    } finally {
      busy = false;
      panel.body.removeAttribute('aria-busy');
      for (const control of controls) control.disabled = false;
    }
  }

  const offAccount = onAccountChange(accountChanged);
  const offPremium = onPremiumChange(access);
  panel.open();
  panel.card.querySelector('.atc-pn-close').focus();
  access();
  void load();
  return closed;
}
