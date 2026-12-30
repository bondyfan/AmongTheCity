import { el, makePanel } from '../../panel.js';
import { REGIONS } from '../../regions.js';
import { hasPremium, onPremiumChange, premiumStatus } from '../access.js';
import { offerPremium, premiumHint } from '../offers.js';
import { library, openChallenges, removeRoute, saveRoute } from './model.js';
import { DEFAULT_RULES, pointsError, routeName, validateRoute } from './validation.js';
import { button, summary, trapKeys } from './controls.js';
import { editGates, pointLabel } from './gates.js';
import { routeMap } from './map.js';
import { rulesForm, rulesPreview } from './rules.js';
import './style.css';

const note = text => el('p','rt-note',text);
const roomNote = 'Pevný čas, zvolené počasí nebo vypnutí provozu či policie vyžaduje soukromý svět se stejným nastavením.';

export function createEditor(ctx, session) {
  let draft, map, editing = false;
  const paidLabels = [];
  const panel = makePanel({ title: 'Trasy', onClose: clean });
  const { card, body } = panel;
  panel.root.lang = 'cs';
  panel.root.classList.add('atc-routes');
  card.tabIndex = -1;
  trapKeys(card);
  const message = el('p','rt-message');
  message.setAttribute('role','status');
  const footer = el('div', 'rt-footer');
  const actions = el('div', 'rt-row');
  footer.append(message, actions);
  card.append(footer);

  function clean() {
    editing = false;
    paidLabels.length = 0;
    map?.dispose();
    map = null;
    body.replaceChildren();
    actions.replaceChildren();
  }
  function page(title, wide = false) {
    clean();
    card.classList.toggle('rt-wide',wide);
    card.setAttribute('aria-label',title);
    panel.setTitle(title);
    panel.sub.textContent = REGIONS[session.region].name;
    message.textContent = '';
    body.scrollTop = 0;
    card.focus({preventScroll:true});
  }
  function valid() {
    if (session.valid()) return true;
    panel.close();
    return false;
  }
  function canEdit() {
    if (!valid()) return false;
    if (hasPremium()) return true;
    message.textContent = 'K úpravám potřebuješ ověřené Premium. Rozpracovaná trasa zůstane v této hře.';
    return false;
  }
  function paidAction(text, action, cls) {
    const b = button(text, () => {
      if (!valid()) return;
      if (ctx.isBusy?.()) {
        message.textContent = 'Nejdřív dokonči současnou aktivitu.';
        return;
      }
      if (!hasPremium()) {
        if (!premiumStatus().ready) message.textContent = 'Předplatné teď nelze ověřit.';
        else void offerPremium('routes',{source:'routes',anchor:b});
        return;
      }
      action();
    });
    const refresh = active => {
      b.className = 'atc-btn ' + (active && cls ? cls : 'ghost');
      b.textContent = text + (active ? '' : ' · Premium');
      b.title = active ? '' : premiumHint('routes', {source:'routes'});
    };
    refresh(hasPremium());
    paidLabels.push(refresh);
    return b;
  }
  async function challenges(route) {
    if (!valid()) return;
    try {
      if (await openChallenges(session,route)) { panel.close(); return; }
    } catch { /* The challenges module may have been unloaded. */ }
    if (panel.isOpen) message.textContent = 'Výzvy teď nelze otevřít. Zkus to znovu ze seznamu tras.';
  }
  function confirm(text, yes, accept, cancel) {
    message.textContent = text;
    const back = button('Zrušit',cancel);
    actions.replaceChildren(back,button(yes,accept,'danger'));
    back.focus();
  }
  function home(status = '') {
    if (!valid()) return;
    page('Trasy');
    const { routes, error } = library(session);
    const receive = button('Otevřít výzvy', () => challenges(null), 'rt-accent');
    const invites = el('section','rt-invites');
    invites.append(el('h3','','Závod s přáteli'),note('Máš pozvánku? Připojit se můžeš i zdarma.'),receive);
    body.append(invites);
    if (draft) {
      body.append(el('h3','','Rozpracovaná trasa'),note((draft.name || 'Bez názvu') + ' · ' + summary(draft.points)));
      actions.append(paidAction('Pokračovat',edit,'rt-accent'),
        button('Zahodit', () => confirm('Zahodit rozpracovanou trasu?', 'Zahodit trasu',
          () => { draft = null; home(); }, () => home())));
    } else {
      actions.append(paidAction('Vytvořit trasu',() => start(), 'rt-accent'));
    }
    actions.append(button('Mobil', () => { panel.close(); ctx.showPhone(ctx.phoneHome); }));
    body.append(el('h3','','Moje trasy'));
    if (!routes.length && !error) body.append(note('Tady najdeš trasy uložené v tomto profilu na tomto zařízení.'));
    for (const route of routes) {
      const row = button('', () => preview(route,true), 'ghost rt-route');
      row.append(el('strong','',route.name),el('span','',summary(route.points)));
      body.append(row);
    }
    message.textContent = error || status;
    receive.focus({preventScroll:true});
  }
  function start(route) {
    if (draft) { home('Nejdřív dokonči nebo zahoď rozpracovanou trasu.'); return; }
    draft = { v:1, id:crypto.randomUUID(), region:session.region, name:route?.name ?? '',
      points:route?.points.slice() ?? [], rules:{ ...(route?.rules ?? DEFAULT_RULES) } };
    edit();
  }
  function edit() {
    if (!draft || !canEdit()) return;
    page('Upravit trasu', true);
    editing = true;
    const main = el('section','rt-map');
    const side = el('section','rt-side');
    // Let the player finish an open draft even if the entitlement refreshes.
    // A fresh start, save, copy or handoff always rechecks access.
    const { form, name } = rulesForm(draft,valid);
    name.addEventListener('input', () => {
      if (routeName(name.value)) {
        name.removeAttribute('aria-invalid');
        message.textContent = '';
      }
    });
    side.append(el('h3','','Pravidla závodu'), form, note(roomNote));
    body.append(main,side);
    map = editGates(ctx,main,draft,valid, () => {
      if (!name.hasAttribute('aria-invalid')) message.textContent = '';
    });
    actions.append(button('Moje trasy',() => home()), button('Náhled',() => {
      if (!valid()) return;
      if (!routeName(draft.name)) {
        message.textContent = 'Zadej název do 48 znaků bez ostrých závorek.';
        name.setAttribute('aria-invalid','true');
        name.focus();
        return;
      }
      const error = pointsError(draft.points,session.region);
      if (error) {
        message.textContent = error;
        map.canvas.focus();
        return;
      }
      const route = validateRoute(draft);
      if (route) preview(route,false);
      else message.textContent = 'Zkontroluj název a pravidla závodu.';
    },'rt-accent'));
    map.canvas.focus({preventScroll:true});
  }
  function preview(route, saved, status = '') {
    if (!valid()) return;
    page(saved ? 'Uložená trasa' : 'Náhled trasy', true);
    const main = el('section','rt-map');
    const side = el('section','rt-side');
    main.append(el('h3','',route.name),note(summary(route.points) + '. Spojnice ukazují pořadí bodů.'));
    side.append(el('h3','','Pravidla závodu'),rulesPreview(route.rules));
    const { hour, weather, traffic, police } = route.rules;
    if (hour !== null || weather !== 'auto' || !traffic || !police) {
      side.append(note('Pro jízdu otevři soukromý svět se stejným nastavením.'));
    }
    body.append(main,side);
    map = routeMap(ctx,main,route);
    const list = el('ol','rt-gates');
    route.points.forEach((point,i) => {
      const row = el('li');
      const b = button(pointLabel(ctx,route.points,i),() => { map.center(point); map.canvas.focus(); });
      row.append(b);
      list.append(row);
    });
    side.append(list);
    if (saved) {
      actions.append(button('Moje trasy', () => home()),
        button('Smazat', () => confirm('Smazat trasu z tohoto zařízení?', 'Smazat trasu',
          () => home(removeRoute(session,route) ? 'Trasa byla smazána.' : 'Trasu se nepodařilo smazat.'),
          () => preview(route,true))),
        paidAction('Upravit kopii', () => start(route)),
        paidAction('Sdílet ve výzvách',() => challenges(route),'rt-accent'));
    } else {
      actions.append(button('Moje trasy', () => home()),button('Upravit',edit),
        button('Uložit trasu', () => {
          if (!canEdit()) return;
          const savedRoute = saveRoute(session,route);
          if (!savedRoute) {
            message.textContent = 'Uložení selhalo. Zkontroluj volné místo v úložišti prohlížeče.';
            return;
          }
          draft = null;
          preview(savedRoute,true,'Uloženo v tomto profilu na tomto zařízení.');
        },'rt-accent'));
    }
    message.textContent = status;
  }

  const unsubscribe = onPremiumChange((next, previous) => {
    if (!panel.isOpen || !valid()) return;
    for (const refresh of paidLabels) refresh(next.active);
    if (editing && next.active !== previous?.active) {
      message.textContent = next.active ? 'Premium ověřeno.' :
        'Trasu můžeš dokončit. Uložení bude dostupné po ověření Premium.';
    }
  });
  return {
    open() { panel.open(); home(); },
    dispose() { unsubscribe(); panel.close(); panel.root.remove(); draft = null; },
  };
}
