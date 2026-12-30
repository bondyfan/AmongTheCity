import { el } from '../../panel.js';
import { charge } from '../../playrules.js';
import { kc } from '../../prices.js';
import { offerPremium, premiumHint } from '../offers.js';
import { defaultName, drinks, paints, prices, request } from './model.js';
import './phone.css';

const money = n => charge(n) ? kc(n) : 'zdarma';
const boatHint = 'K člunu přejdi po delším rameni mola. Nastup jako obvykle.';

export function portScreen(ctx, port) {
  let page, message, seen, form, last;
  const say = text => { message.textContent = text; };
  function draw(view) {
    const { stand, active, serving, dock, hull, riding, loaded, moored } = view;
    const boat = !!stand?.boat;
    const copy = text => page.append(el('p', '', text));
    const button = (label, run, primary = false, root = page) => {
      const btn = el('button', primary ? 'ph-primary' : 'ph-secondary', label);
      btn.type = 'button';
      btn.addEventListener('click', run);
      root.append(btn);
      return btn;
    };
    const go = target => {
      if (!port.navigate(view, target)) say('Cíl teď není dostupný.');
    };
    const run = (action, input) => {
      const error = port.perform(view, action, input);
      if (error) { say(error); return; }
      form = false;
      refresh(true);
      say(action === 'boat' || action === 'recall' ? 'Vydra čeká u mola.'
        : action === 'serve' ? 'Prodáno · +' + kc(prices.cup) : 'Uloženo');
      message.focus({ preventScroll: true });
    };
    const sign = el('div', 'pv-sign');
    sign.style.setProperty('--pv-paint', paints[stand?.paint ?? 0].color);
    const title = el('strong','',stand?.name ?? 'Káva na Labi');
    sign.append(el('small','','PARDUBICE  /  LABE'), title,
      el('span','',stand ? 'Zásoby ' + stand.stock + ' ze 3  ·  Prodáno ' + stand.sold : 'Volný stánek u mola'));
    page.append(sign);
    if (stand === null) {
      copy('Uložený přístav teď nelze načíst. Původní data zůstanou zachovaná.');
      return;
    }
    if (view.busy) { copy('Do přístavu se vrať po dokončení současné činnosti.'); return; }
    if (!active && !riding && !(loaded && moored)) {
      copy(stand ? 'Stánek i zakoupené vybavení máš uložené.' :
        'Pojmenuj kavárnu, obsluhuj hosty a přivážej zásoby po Labi.');
      if (!view.ready) copy('Stav Premium teď nelze ověřit.');
      else {
        const source = stand ? 'boat' : 'stand';
        button(premiumHint('ventures', { source }) || 'Vlastní podnik · Premium', event => {
          const s = port.status();
          if (!s.busy && !s.active && s.ready && s.raw === view.raw)
            void offerPremium('ventures', { source, anchor: event.currentTarget });
        });
      }
      copy('Běžné plavby jsou zdarma. U břehu stačí nastoupit do volného člunu.');
      button('Navigovat k molu', () => go('pier'), true);
      return;
    }
    if (riding) {
      copy(loaded ? 'Káva je na palubě. U mola zpomal, vystup a vylož zásoby přes Přístav.'
        : stand.ordered ? 'Vjeď do žlutého kruhu u bóje a zpomal pod 8 km/h.'
          : 'Vydra · U mola zpomal a vystup. Člun se sám přiváže.');
      const outward = stand.ordered && !loaded;
      button(outward ? 'Navigovat k bóji' : 'Zpět k molu', () => go(outward ? 'supplier' : 'pier'), true);
      return;
    }
    if (!dock) {
      copy('Přejdi lávku. Stánek stojí na kratším rameni mola, kotviště na delším.');
      button('Navigovat k molu', () => go('pier'), true);
      if (hull) button('Najít Vydru', () => go('boat'));
      return;
    }
    if (form && serving && active) {
      const label = el('label','','Název podniku');
      const name = el('input');
      name.type = 'text';
      name.maxLength = 20;
      name.value = stand?.name ?? defaultName;
      name.addEventListener('keydown', e => { if (e.key !== 'Escape') e.stopPropagation(); });
      name.addEventListener('input', () => { title.textContent = name.value || defaultName; });
      label.append(name);
      page.append(label);
      let paint = stand?.paint ?? 0;
      const row = el('div', 'pv-row');
      const choices = paints.map((p, index) => {
        const btn = button(p.name, () => {
          paint = index;
          sign.style.setProperty('--pv-paint', p.color);
          choices.forEach((b, i) => b.setAttribute('aria-pressed', String(i === paint)));
        }, false, row);
        btn.style.setProperty('--pv-paint', p.color);
        btn.setAttribute('aria-pressed', String(paint === index));
        return btn;
      });
      page.append(row);
      copy('Herní peněženka · ' + kc(ctx.wallet.money()));
      button(stand ? 'Uložit vzhled' : 'Koupit stánek · ' + money(prices.stand),
        () => run(stand ? 'style' : 'stand', { name: name.value, paint }), true);
      button('Zrušit', () => { form = false; refresh(true); });
      name.focus({ preventScroll: true });
      return;
    }
    const edit = () => { form = true; refresh(true); };
    if (!stand) {
      copy('První tři porce jsou v ceně. Pro další musíš vlastním člunem k zásobovací bóji.');
      if (serving) button('Zařídit stánek · ' + money(prices.stand), edit, true);
      else copy('Dojdi ke stánku na kratším rameni mola.');
      return;
    }
    if (loaded && moored) {
      button('Vyložit zásoby', () => run('unload'), true);
      if (!active) return;
    } else if (stand.ordered) {
      copy(loaded ? 'Dovez Vydru blíž k molu. Zásoby můžeš vyložit po vystoupení.'
        : 'Zásoby jsou zaplacené. Vypluj Vydrou ke žluté bóji a zpomal v kruhu.');
    } else if (!serving) copy('Obsluha je u stánku na kratším rameni mola.');
    else if (stand.stock) {
      copy('Host si dá ' + request(stand) + ' · ' + kc(prices.cup));
      for (const drink of drinks) button(drink, () => run('serve', { drink }));
    } else if (stand.dirty) button('Vyčistit kávovar', () => run('clean'), true);
    else if (boat) button('Objednat 3 porce · ' + money(prices.order), () => run('order'), true);
    else copy('Pro nové zásoby potřebuješ člun.');
    page.append(el('h3','','Kotviště 01 · Vydra'));
    if (!boat) {
      copy('Dřevěný motorový člun pro vlastní plavby a zásobování.');
      button('Koupit člun · ' + money(prices.boat), () => run('boat'));
    } else if (moored) copy(boatHint);
    else {
      if (hull) button('Najít člun', () => go('boat'));
      if (!loaded) button(hull ? 'Vrátit člun k molu' : 'Vyzvednout člun', () => run('recall'), true);
    }
    if (serving) button('Změnit jméno a barvu', edit);
    copy('Herní peněženka · ' + kc(ctx.wallet.money()));
  }

  function refresh(force = false) {
    const view = port.status();
    const key = [view.raw, view.hull, view.active, view.ready, view.dock, view.busy,
      view.riding, view.moored, view.loaded, view.serving];
    if (!force && seen && key.every((part,i) => part === seen[i])) return;
    if (!view.serving || !view.active || seen?.[0] !== view.raw) form = false;
    seen = key;
    page.replaceChildren();
    say('');
    draw(view);
  }
  return {
    title: 'Přístav',
    build(root) {
      last = root;
      message = el('div', 'pv-feedback');
      message.tabIndex = -1;
      message.setAttribute('role','status');
      page = el('div', 'pv-port');
      root.append(message, page);
      seen = null;
    },
    refresh,
    leave() { seen = null; form = false; },
    dispose() { if (page?.parentElement === last) last.replaceChildren(); },
  };
}
