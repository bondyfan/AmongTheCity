import { el } from '../../panel.js';
import { garments, slots, layers, togglePiece } from '../../characters/clothes.js';
import { hasPremium, onPremiumChange } from '../access.js';
import { editions, hasEdition, monthEdition, outfitName, FREE_OUTFITS } from './catalog.js';
import { capacity, firstEmpty, setPieces, used } from './model.js';
import { wardrobeCSS } from './layout.js';

const number = i => String(i + 1).padStart(2, '0');
const pieces = worn => Object.values(layers(worn));
const hex = color => '#' + color.toString(16).padStart(6, '0');

function button(box, cls, label, click, selected) {
  const b = el('button', cls, label);
  b.type = 'button';
  if (selected !== undefined) b.setAttribute('aria-pressed', String(selected));
  b.onclick = click;
  box.append(b);
  return b;
}

export function wardrobeView(root, sub, actions, { preview, dress, directions }) {
  const closet = actions.owner;
  const nav = el('div', 'style-nav');
  const group = el('div', 'style-group');
  const status = el('div', 'fit-status');
  status.setAttribute('role', 'status');
  const main = el('button', 'fit-buy');
  const foot = el('div', 'fit-foot');
  root.append(el('style', '', wardrobeCSS), nav, group, status, main, foot);

  let tab = 0, selected = pieces(closet.worn).find(Boolean) ?? garments[7];
  let trying = false, focus = -1, draft = '', confirm = '', premium;
  const tabs = ['Oblečení', 'Kolekce', 'Outfity'].map((label, index) =>
    button(nav, '', label, () => {
      tab = index;
      trying = false;
      confirm = '';
      focus = -1;
      paint();
    }));
  const block = cls => {
    const node = el('div', cls);
    group.append(node);
    return node;
  };
  function choose(parent, label, hint, active, onClick, color) {
    const b = button(parent, 'fit-piece', '', () => {
      const index = [...parent.children].indexOf(b);
      const scroll = parent.scrollTop;
      onClick();
      paint();
      const list = group.querySelector('.fit-list');
      if (list) {
        list.scrollTop = scroll;
        list.children[index]?.focus({ preventScroll:true });
      }
    }, active);
    if (color) {
      const dot = el('i');
      dot.style.background = hex(color);
      b.append(dot);
    }
    b.append(el('span', '', label), el('small', '', hint));
  }
  function primary(text, fn) {
    main.textContent = text;
    main.disabled = !fn;
    main.onclick = fn || null;
  }
  function commit(action, success, after) {
    const error = actions.apply(action);
    if (!error) after?.();
    paint();
    status.textContent = error || success;
  }
  function clothes() {
    const { worn, owned } = closet;
    const wearing = pieces(worn);
    const slot = selected.slot;
    const on = selected === wearing[slot];
    const mine = !!selected.edition || !!(owned & selected.bit);
    sub.textContent = 'Vlastní oblečení';
    const types = block('fit-tabs');
    slots.forEach((name, i) => button(types, '', name, () => {
      selected = wearing[i] ?? garments.find(g => g.slot === i);
      trying = true;
      paint();
      group.querySelector('.fit-tabs').children[i].focus({preventScroll:true});
    }, i === slot));
    const list = block('fit-list');
    const items = garments.filter(g => g.slot === slot);
    if (slot < 2) for (const edition of editions) {
      if (hasEdition(closet, edition)) items.push(slot ? edition.legs : edition.tee);
    }
    for (const piece of items) {
      const hint = piece === wearing[slot] ? 'Na sobě' : piece.edition || owned & piece.bit ? 'V šatníku' : 'V prodejně';
      choose(list, piece.name, hint, piece === selected, () => { selected = piece; trying = true; }, piece.color);
    }
    const show = trying && !on && mine;
    preview(show ? togglePiece(worn, selected) : worn);
    status.textContent = show ? 'Zkoušíš si · ' + selected.name : on ? 'Na sobě · ' + selected.name :
      mine ? 'V šatníku · ' + selected.name : 'K dostání v prodejně';
    foot.textContent = mine ? 'Každá změna uloží hru.' : directions();
    if (!mine) return primary('Vyzkoušej v kabince');
    primary(on ? 'Sundat' : 'Obléct', () => {
      if (!actions.current()) { status.textContent = 'Otevři šatník znovu.'; return; }
      const error = selected.edition
        ? actions.apply({ kind:'piece', id:selected.edition, slot })
        : dress(selected);
      trying = false;
      paint();
      status.textContent = error || (on ? 'Sundáno · ' : 'Oblečeno · ') + selected.name;
    });
  }

  function collection() {
    const edition = monthEdition();
    const mine = hasEdition(closet, edition);
    const worn = setPieces(closet.worn, edition);
    sub.textContent = mine ? 'V šatníku' : 'Premium';
    const month = new Intl.DateTimeFormat('cs', {month:'long', timeZone:'Europe/Prague'}).format(Date.now());
    group.append(el('div', 'style-label', 'Kolekce · ' + month), el('h3', 'style-title', edition.name));
    const list = block('fit-list');
    for (const piece of [edition.tee, edition.legs]) {
      choose(list, piece.name, mine ? 'Vybrat' : 'Náhled', focus === piece.slot,
        () => { focus = focus === piece.slot ? -1 : piece.slot; }, piece.color);
    }
    const piece = focus === 0 ? edition.tee : focus === 1 ? edition.legs : null;
    const on = piece && pieces(closet.worn)[piece.slot] === piece;
    const show = !piece ? worn : on ? closet.worn : togglePiece(closet.worn, piece);
    const noCoat = focus !== 1 && !!(show & (128 | 256));
    preview(noCoat ? show & ~(128 | 256) : show);
    status.textContent = (piece ? piece.name : 'Triko a kalhoty') + (noCoat ? ' · náhled bez bundy' : '');
    foot.textContent = mine ? 'Oba kousky najdeš také v Oblečení. Můžeš je dál nosit i bez Premium.' :
      'Každý měsíc jiná dvojice. Získané kousky ti zůstanou i po skončení Premium.';
    if (!mine) {
      return primary(premium ? 'Přidat oba kusy do šatníku' : 'Získat s Premium', () => {
        if (!premium) return void actions.offer('collection', main, status);
        commit({kind:'claim', id:edition.id}, 'Oba kusy máš v šatníku.', () => { focus = -1; });
      });
    }
    if (piece) {
      button(block('fit-tabs'), '', 'Ukázat celý komplet', () => { focus = -1; paint(); main.focus(); });
      primary(on ? 'Sundat' : 'Obléct vybraný kus', () => commit(
        {kind:'piece', slot:piece.slot, id:edition.id}, on ? 'Sundáno.' : 'Oblečeno.'));
    } else primary(worn === closet.worn ? 'Máš na sobě' : 'Obléct komplet',
      worn === closet.worn ? null : () => commit({kind:'set', id:edition.id}, 'Komplet máš na sobě.'));
  }

  function outfits() {
    const saved = closet.outfits ?? [];
    const row = saved[focus];
    const full = firstEmpty(closet, premium) < 0;
    const archived = focus >= capacity(premium);
    sub.textContent = 'Uloženo · ' + used(closet);
    const summary = pieces(closet.worn).filter(Boolean).map(g => g.name).join(', ') || 'Původní oblečení';
    const show = row && !confirm ? row.worn : closet.worn;
    preview(show);
    foot.textContent = premium ? 'Máš 20 míst. Účes a vzhled postavy se uložením outfitu nemění.' :
      saved.slice(FREE_OUTFITS).some(Boolean) ? 'První dvě místa můžeš upravit. Ostatní outfity můžeš dál nosit.' :
        'Dvě místa zdarma. S Premium si uložíš až 20 outfitů.';
    if (!confirm) {
      const list = block('fit-list');
      choose(list, 'Aktuální oblečení', 'Na sobě', !row, () => { focus = -1; draft = ''; });
      saved.forEach((item, i) => {
        if (item) choose(list, number(i) + ' · ' + item.name,
          i >= capacity(premium) ? 'K nošení' : item.worn === closet.worn ? 'Na sobě' : 'Náhled',
          focus === i, () => { focus = i; draft = ''; });
      });
      if (row) {
        status.textContent = pieces(show).filter(Boolean).map(g => g.name).join(', ') || 'Původní oblečení';
        if (!archived) {
          const options = block('fit-tabs');
          for (const [mode, title] of [['save','Přepsat aktuálním'],['delete','Smazat']]) {
            button(options, '', title, () => {
              confirm = mode;
              draft = row.name;
              paint();
              (group.querySelector('input') ?? group.querySelector('button')).focus();
            });
          }
        }
        return primary(show === closet.worn ? 'Máš na sobě' : 'Obléct outfit', show === closet.worn ? null :
          () => commit({ kind:'wear', id:focus }, 'Oblečeno · ' + row.name));
      }
      status.textContent = summary;
      if (full) {
        foot.textContent = 'Vyber uložený outfit a můžeš ho přepsat aktuálním oblečením. ' + foot.textContent;
        return primary(premium ? 'Všech 20 míst je obsazeno' : 'Další místo s Premium',
          premium ? null : () => actions.offer('outfit', main, status));
      }
    } else {
      group.append(el('div', 'style-confirm', (confirm === 'save' ? 'Přepsat aktuálním oblečením' : 'Smazat outfit') +
        ' „' + row.name + '“?'));
      button(block('fit-tabs'), '', 'Zrušit', () => { confirm = ''; paint(); tabs[2].focus(); });
      if (confirm === 'delete') {
        status.textContent = 'Oblečení ti zůstane.';
        return primary('Potvrdit smazání', () => commit({kind:'delete', id:focus}, 'Outfit smazán.', reset));
      }
      status.textContent = summary;
    }
    const id = row ? focus : firstEmpty(closet, premium);
    const input = el('input', 'style-name');
    input.type = 'text';
    input.setAttribute('aria-label', 'Název outfitu');
    input.maxLength = 26;
    input.placeholder = 'Outfit ' + number(id);
    input.value = draft;
    input.oninput = () => { draft = input.value; };
    group.append(input);
    primary(row ? 'Potvrdit přepsání' : 'Uložit aktuální outfit', () => {
      const name = outfitName(input.value) || input.placeholder;
      commit({kind:'save', id, name, replace:!!row}, 'Uloženo · ' + name, reset);
    });
  }
  function reset() { focus = -1; draft = confirm = ''; }
  function paint() {
    premium = hasPremium();
    tabs.forEach((b, i) => b.setAttribute('aria-pressed', String(i === tab)));
    group.replaceChildren();
    [clothes, collection, outfits][tab]();
  }
  paint();
  tabs[0].focus({ preventScroll:true });
  return onPremiumChange(() => {
    if (!root.isConnected) return;
    if (confirm && focus >= capacity(hasPremium())) confirm = '';
    paint();
  });
}
