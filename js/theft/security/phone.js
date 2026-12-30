import { el } from '../../panel.js';
import { kc, carOffer, showroomOffer } from '../../prices.js';
import { money } from '../../wallet.js';
import { options, priceOf, GPS } from './equipment.js';
import { plate } from './reports.js';

function style() {
  if (document.getElementById('atc-guard-style')) return;
  const tag = el('style');
  tag.id = 'atc-guard-style';
  tag.textContent = `
.atc-phone .guard-id{background:linear-gradient(125deg,#2c5e85,#193751);padding:14px;border:1px solid #a9e3ff35;border-radius:16px;display:grid;gap:7px;line-height:1.3}
.atc-phone .guard-id>strong{font-size:18px;letter-spacing:-.4px}
.atc-phone .guard-id>div,.atc-phone .guard-head{display:flex;justify-content:space-between;align-items:center;gap:6px;flex-wrap:wrap}
.atc-phone .guard-plate{border-left:6px solid #3960c2;border-radius:4px;padding:3px 6px;background:#eff6ff;color:#152239;font:700 14px/1.1 ui-monospace,monospace;letter-spacing:.04em}
.atc-phone .guard-state{font-size:13px;color:var(--ph-mint)}
.atc-phone .guard-state.away{color:#ffdc95}
.atc-phone .guard-log{border-radius:11px;background:#ffffff0b;padding:10px 12px;color:#dfebf7;font-size:13px;overflow-wrap:anywhere}
.atc-phone .guard-head{font-size:14px;margin:17px 0 5px}
.atc-phone .guard-head span{font-weight:500;color:var(--ph-muted)}
.atc-phone .guard-item{display:grid;grid-template-columns:1fr auto;align-items:center;gap:9px;padding:10px 0;border-top:1px solid #ffffff20}
.atc-phone .guard-item small,.atc-phone .guard-help{display:block;color:var(--ph-muted);font-size:13px;line-height:1.4;margin-top:3px}
.atc-phone .guard-item button{border:0;cursor:pointer;min-height:46px;min-width:82px;max-width:112px;padding:7px 10px;border-radius:13px;background:#83f1cc19;color:var(--ph-mint);font:700 13px/1.35 system-ui;-webkit-tap-highlight-color:transparent}
.atc-phone .guard-item button[aria-pressed=true]{color:#102d28;background:var(--ph-mint)}
.atc-phone .guard-item button:disabled{background:transparent;cursor:default}
.atc-phone .guard-item button.guard-online{color:var(--ph-muted);font-weight:500}
.atc-phone .guard-help{margin-bottom:0}
.atc-phone .guard-id [hidden],.atc-phone .guard-log[hidden]{display:none}
`;
  document.head.append(tag);
}

function button(label,cls,act) {
  const b = el('button',cls,label);
  b.type = 'button';
  b.addEventListener('click',act);
  return b;
}

export function securityPhone(ctx,gear,owner) {
  const {phone,phoneHome,notify,owned,enabled,map} = ctx;
  const onlineOnly = item => !ctx.net && item.bit !== GPS;
  let unread = false, log = '', root, car, state, funds, gps, notice, note, chosen;
  let rows = [], pin, next = 0;
  const fix = () => owner.remaining() ? owner.fix() : owned();

  function stopTracking() {
    if (pin && pin === map?.waypoint) map.setWaypoint(null);
    pin = null;
  }

  function step(dt) {
    if (!pin) return;
    if (pin !== map.waypoint) { pin = null; return; }
    next -= dt;
    if (next > 0) return;
    next = 1.5;
    const pos = fix();
    if (!pos || car !== owned() || !(gear.read() & GPS)) return stopTracking();
    if (Math.hypot(pin.x-pos.x,pin.z-pos.z) < 6) return;
    map.setWaypoint(pos.x,pos.z);
    pin = map.waypoint;
  }
  function navigate() {
    const pos = fix();
    if (!enabled() || car !== owned() || !pos || !(gear.read() & GPS) || !map?.setWaypoint) return;
    map.setWaypoint(pos.x,pos.z);
    pin = map.waypoint;
    notify('GPS · Poloha vozu na mapě');
    phone.close();
  }

  function alert(message,c) {
    log = (plate(c) ? plate(c) + ' · ' : '') + message;
    unread = !(phone?.isOpen && phone.screen === screen);
    notify('Mobil › Ochrana · ' + log);
  }

  function choose(option,expected) {
    if (car !== expected || !enabled() || car !== owned() || owner.offer()?.u || onlineOnly(option)) return;
    if (chosen === option) {
      chosen = null;
      note.textContent = gear.buy(car,option) ? option.name + ' · aktivní' :
        money() < priceOf(option) ? 'Nemáš dost peněz.' : 'Nákup se nezdařil.';
    } else {
      chosen = option;
      note.textContent = 'Potvrď výběr druhým klepnutím.';
    }
    refresh();
  }

  function draw() {
    root.replaceChildren();
    rows = [];
    car = owned();
    chosen = null;
    const header = el('div','guard-id');
    const spec = car && (showroomOffer(car.kind) ?? carOffer(car.kind));
    const label = car ? spec?.name ?? car.kind : 'Zatím nemáš vlastní auto';
    header.append(el('strong','',label));
    const line = el('div');
    if (plate(car)) line.append(el('span','guard-plate',plate(car)));
    state = el('span','guard-state');
    line.append(state);
    gps = button('Navigovat k vozu','ph-primary',navigate);
    gps.hidden = true;
    header.append(line,gps);
    notice = el('p','guard-log');
    notice.setAttribute('role','status');
    root.append(header,notice);
    if (!car) {
      root.append(el('p','guard-help','Pořiď si vůz v autosalonu nebo kup zaparkované auto. Pak tu můžeš vybrat jeho ochranu.'));
      return;
    }
    const head = el('h3','guard-head','Výbava');
    funds = el('span');
    head.append(funds);
    root.append(head);
    for (const item of options) {
      const expected = car, row = el('div','guard-item'), copy = el('div');
      copy.append(el('strong','',item.name),el('small','',item.text));
      const b = button('','',() => choose(item,expected));
      rows.push({b,item});
      row.append(copy,b);
      root.append(row);
    }
    note = el('p','guard-help',ctx.net
      ? 'Ochrana platí pro tento vůz. Krádeže mezi hráči jsou dočasné. Náklad a stav auta zůstanou v bezpečí.'
      : 'GPS funguje i ve hře pro jednoho. Ostatní výbava chrání vůz před dalšími hráči v multiplayeru.');
    note.setAttribute('role','status');
    root.append(note);
  }

  function refresh() {
    if (!root) return;
    if (car !== owned()) draw();
    unread = false;
    notice.hidden = !log;
    if (notice.textContent !== log) notice.textContent = log;
    if (!car) return;
    const seconds = owner.remaining(), ready = enabled() && !seconds && !owner.offer()?.u;
    const mask = gear.read();
    if (!ready) chosen = null;
    funds.textContent = kc(money());
    gps.hidden = !(mask & GPS) || !map?.setWaypoint || !fix();
    state.classList.toggle('away',!!seconds);
    state.textContent = seconds ? 'Návrat do ' + seconds + ' s' : 'Aktivní ' + options.filter(o=>mask & o.bit).length + '/4';
    for (const {b,item} of rows) {
      const on = !!(mask & item.bit), confirm = ready && chosen === item;
      const label = on ? '✓ Aktivní' : onlineOnly(item) ? 'Multiplayer' : (confirm ? 'Koupit za ' : '') + kc(priceOf(item));
      b.textContent = label;
      b.disabled = on || !ready || onlineOnly(item);
      b.classList.toggle('guard-online',!on && onlineOnly(item));
      b.setAttribute('aria-label',item.name + ', ' + label);
      b.setAttribute('aria-pressed',String(confirm));
    }
  }

  const screen = {
    title:'Ochrana vozu',
    build(body) { style(); root = body; draw(); refresh(); },
    refresh,
    leave() { chosen = null; },
    key(n) {
      const row = rows[n-1];
      if (!row || row.b.disabled) return false;
      row.b.click();
      return true;
    },
  };
  const dispose = phoneHome?.registerApp?.({id:'security',title:'Ochrana',
    open:()=>phone.show(screen),badge:()=>unread});
  return {screen,alert,step,dispose(){ stopTracking(); dispose?.(); }};
}
