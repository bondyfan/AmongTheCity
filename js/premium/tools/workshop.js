import { el } from '../../panel.js';
import { TOOLS } from '../../theft/trade/tools.js';
import { button } from '../../theft/trade/shop.js';
import { onPremiumChange, premiumStatus } from '../access.js';
import { offerPremium } from '../offers.js';
import { paints, patterns, finish } from './finish.js';
import { preview } from './preview.js';
import { style } from './style.js';

const storageError = 'Dílnu se nepodařilo uložit nebo načíst. Výbava se nezměnila.';
const toolName = id => id === 'hands' ? 'Bez nástroje' : TOOLS.find(t => t.id === id)?.name;
const outcome = { success:'Splněno', broken:'Nástroj dosloužil', cancel:'Přerušeno' };

function report(node,data) {
  node.replaceChildren();
  if (!data) {
    node.textContent = storageError;
    return;
  }
  const table = el('table','tw-report');
  table.createCaption().textContent = 'Připravenost výbavy';
  const header = table.createTHead().insertRow();
  for (const title of ['Třída','Zámek','Start']) header.append(el('th','',title));
  const rows = table.createTBody();
  for (const {tier,lock,start} of data.tiers) {
    const row = rows.insertRow();
    row.append(el('th','',String(tier)));
    for (const id of [lock,start]) {
      row.append(el('td',id ? '' : 'tw-absent',toolName(id) || 'Chybí nástroj'));
    }
  }
  node.append(table,el('strong','','Poslední pokusy'));
  if (data.incomplete) node.append(el('small','','Některé pokusy se na tomto zařízení nepodařilo uložit.'));
  if (!data.attempts.length) {
    if (!data.incomplete) node.append(el('small','','Až si ve městě vyzkoušíš zámek nebo start, uvidíš tady výsledek a opotřebení. Trénink se nepočítá.'));
    return;
  }
  const log = el('ol','tw-log');
  for (const a of data.attempts) {
    const row = el('li');
    row.append(el('strong','',(a.phase === 'start' ? 'Start' : 'Zámek') + ' ' + a.tier + ' · ' + outcome[a.result]),
      el('small','',toolName(a.tool) + ' · Počet chyb ' + a.mistakes + (a.tool !== 'hands' ? ' · Opotřebení ' + a.wear + ' %' : '')));
    log.append(row);
  }
  node.append(log,el('small','','Ukládá se posledních 12 pokusů na tomto zařízení. Pokusy ukončené bez výsledku i bez chyb se neukládají.'));
}

function choices(parent,label,options,choose) {
  parent.setAttribute('role','group');
  parent.setAttribute('aria-label',label);
  const buttons = options.map(option => {
    const pick = button(option.name,'',() => choose(option));
    if (option.mid) pick.style.setProperty('--sample','linear-gradient(110deg,' + [option.dark,option.mid,option.light].join(',') + ')');
    parent.append(pick);
    return pick;
  });
  return (selected,disabled = false) => buttons.forEach((b,i) => {
    b.setAttribute('aria-pressed',String(options[i] === selected));
    b.disabled = disabled;
  });
}

export function mount(body,model,busy,showGear) {
  let tool = TOOLS.find(t => model.inspect(t)?.health) || TOOLS[0];
  let design = finish(model.inspect(tool)?.current || 'stock');
  let diagnostic = false, disposed = false;
  const root = el('div','tt-workbench');
  const nav = el('div','tw-row');
  const looks = button('Vzhled','',() => { diagnostic = false; update(); });
  const stats = button('Diagnostika','',() => { diagnostic = true; update(); });
  const badge = el('small');
  nav.append(looks,stats,badge);
  const select = el('select');
  select.setAttribute('aria-label','Nástroj v dílně');
  for (const t of TOOLS) select.add(new Option(t.name,t.id));
  select.value = tool.id;
  select.addEventListener('change',() => {
    tool = TOOLS[select.selectedIndex];
    design = finish(model.inspect(tool)?.current || 'stock');
    update();
  });
  const editor = el('div','tw-stack tw-editor');
  const plate = el('div','tw-preview');
  const swatches = el('div','tw-paints');
  const textures = el('div','tw-row');
  const paint = choices(swatches,'Barva',paints,p => {
    design = finish(p.id === 'stock' ? p.id : p.id + '.' + (design.pattern || patterns[0]).id);
    update();
  });
  const pattern = choices(textures,'Vzor',patterns,p => {
    design = finish(design.paint.id + '.' + p.id);
    update();
  });
  const drawer = el('select');
  drawer.setAttribute('aria-label','Uložené vzhledy');
  drawer.addEventListener('change',() => {
    if (!drawer.value) return;
    design = finish(drawer.value);
    update();
  });
  const caption = el('small','','Nářadí získáš hraním. Vzhled nemění obtížnost ani výdrž.');
  editor.append(select,plate,swatches,textures,drawer,caption);
  const history = el('div','tw-stack');
  const footer = el('div','tw-footer');
  const message = el('span');
  message.setAttribute('role','status');
  const action = button('','tw-action',() => {
    if (disposed || !model.available() || action.disabled) return;
    if (action.dataset.mode === 'gear') return showGear();
    const { active, ready } = premiumStatus();
    if (action.dataset.mode === 'offer') {
      if (!ready || active || busy()) return;
      void offerPremium('tools',{ source:'roman', anchor:action });
      return;
    }
    const result = model.apply(tool,design.id);
    update(result === 'saved' ? 'Vzhled uložen na tomto zařízení.' : result === 'storage' ? storageError : '');
  });
  footer.append(message,action);
  root.append(nav,editor,history,footer);
  body.replaceChildren(el('style','',style),root);

  function update(note = '') {
    if (disposed) return;
    const { active, ready } = premiumStatus();
    looks.setAttribute('aria-pressed',String(!diagnostic));
    stats.setAttribute('aria-pressed',String(diagnostic));
    badge.textContent = active ? 'Premium' : 'Náhled Premium';
    history.hidden = !diagnostic;
    editor.hidden = diagnostic;
    footer.hidden = diagnostic && active;
    const info = model.inspect(tool);
    const missing = !diagnostic && (!info?.health || !info.unlocked);
    const saved = design.id === 'stock' || !!info?.saved.includes(design.id);
    const locked = !active && (diagnostic || !saved);
    const wearing = design.id === info?.current;
    action.dataset.mode = missing ? 'gear' : locked ? 'offer' : 'apply';
    action.textContent = missing ? 'Zobrazit nářadí' : locked ? 'O Premium' : wearing ? 'Nasazeno' : saved ? 'Nasadit' : 'Uložit a nasadit';
    action.disabled = !info || (!missing && (!info.readable || (locked && !ready) || (!diagnostic && wearing)));
    message.textContent = note || (!info ? 'Dílna není pro tento profil dostupná.' : !info.readable ? storageError :
      missing ? 'Nejdřív si nástroj pořiď u Romana.' :
      locked && !ready ? 'Premium teď nelze ověřit.' :
      locked ? (diagnostic ? 'Diagnostiku výbavy odemkneš s Premium.' : 'Vlastní vzhled nářadí uložíš s Premium.') :
      'Nasazeno · ' + finish(info.current).name);
    history.replaceChildren();
    if (diagnostic) {
      if (active) report(history,model.diagnostics());
      else history.append(el('strong','','Diagnostika výbavy'),
        el('small','','S Premium tu uvidíš připravenost pro pět tříd, chyby a opotřebení po pokusu. Stav a opravy najdeš vždy v Nářadí.'));
      return;
    }
    paint(design.paint);
    pattern(design.pattern,!design.pattern);
    preview(plate,tool,design);
    const details = el('div');
    details.append(el('strong','',design.name),el('small','',tool.use + ' · ' +
      (info?.health ? 'Stav ' + info.health + ' %' : info?.unlocked ? 'Bez nástroje' : 'Důvěra od ' + tool.trust)));
    plate.append(details);
    drawer.hidden = !info?.saved.length;
    drawer.replaceChildren(new Option('Uložené vzhledy',''));
    for (const id of info?.saved || []) drawer.add(new Option(finish(id).name,id));
    drawer.value = saved && design.pattern ? design.id : '';
  }
  update();
  const off = onPremiumChange(() => update());
  return () => { disposed = true; off(); };
}
