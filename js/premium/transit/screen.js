import { el } from '../../panel.js';
import { hasPremium } from '../access.js';
import { CALL_ENTRY_ONLY, CALL_EXIT_ONLY, CALL_OFF_PATH, CALL_ON_DEMAND } from '../../tiledata.js';
import { canExit, connections, direction, distance, modeName, nextExit, resolveCall, stopId, stopName } from './network.js';
import { boardingNow, dueIn } from './service.js';
import { connection, favourites, phoneActions } from './actions.js';

const metres = d => d<1000 ? Math.round(d)+' m' : (d/1000).toFixed(1).replace('.',',')+' km';
const title = line => modeName(line)+' '+line.ref;
const stand = value => value ? ' · stanoviště '+value : '';
const badge = line => el('b','mt-number',line.ref || modeName(line));
function button(text,run,cls='mt-button') {
  const b = el('button',cls,text);
  b.type='button';
  b.addEventListener('click',()=>run(b));
  return b;
}

function stopRow(line,i,active,select) {
  const s = line.stops[i], row = button('',select,'mt-stop');
  const label = s.f & CALL_OFF_PATH ? 'Mimo trasu' : s.f & CALL_ENTRY_ONLY ? 'Jen nástup' :
    s.f & CALL_EXIT_ONLY ? 'Jen výstup' : s.f & CALL_ON_DEMAND ? 'Na znamení' : '';
  row.setAttribute('aria-pressed',String(active));
  row.disabled = !canExit(line,i);
  const copy = el('span','',stopName(line,i));
  if (label) copy.append(el('small','',label));
  row.append(el('i'),copy);
  return row;
}

export function makeTransit(ctx,rides) {
  const act = phoneActions(ctx);
  let body, root, content, status, live, query='', limit=12, savedOnly=false;
  let selection, active, onRide, liveKey, tick, count, timers=[], version=0;

  function note(text) { status.textContent=text; }
  function show(next) {
    selection=next;
    render();
    body.scrollTop=0;
    content.querySelector('button:enabled')?.focus({preventScroll:true});
  }
  function selected({line,at,dest}) {
    return { from:stopId(line,at), to:stopId(line,dest) };
  }
  function choice(source,text,id) {
    return button(text+(active ? '' : ' · Premium'), async anchor=>{
      const before = version;
      const message = await act(source,id,anchor,selection?.from);
      if (before!==version || !root || !message) return;
      if (source==='favorite') {
        anchor.textContent = favouriteLabel()+(active ? '' : ' · Premium');
        anchor.setAttribute('aria-pressed',String(isFavourite()));
      }
      note(message);
    });
  }
  function isFavourite() {
    return favourites(ctx).some(([a,b])=>a===selection.from && b===selection.to);
  }
  function favouriteLabel() { return isFavourite() ? '★ Odebrat z oblíbených' : '☆ Uložit spoj'; }
  function clock(row,line,i) {
    const clock = el('small','mt-time');
    const update = () => {
      const t = dueIn(ctx,line,i);
      clock.textContent = t==null ? '' : t<60 ? 'Dle řádu do minuty' : 'Dle řádu za '+Math.ceil(t/60)+' min';
    };
    timers.push(update);
    update();
    row.append(clock);
  }
  function list() {
    const results = el('div','mt-results');
    content.append(el('p','mt-info','Jízda zdarma. U dveří autobusu stiskni E nebo si tady vyber výstup a klepni na Nastoupit.'));
    const form = el('form','mt-search'), input = el('input');
    input.type='search';
    input.placeholder='Číslo linky nebo zastávka';
    input.setAttribute('aria-label',input.placeholder);
    input.value=query;
    input.maxLength=80;
    input.addEventListener('keydown',e=>{ if (e.key!=='Tab') e.stopPropagation(); });
    const go = el('button','mt-button','Hledat');
    go.type='submit';
    form.append(input,go);
    form.addEventListener('submit',e=>{
      e.preventDefault();
      query=input.value.trim();
      savedOnly=false;
      limit=12;
      show(null);
    });
    const tabs = el('div','mt-tabs');
    tabs.append(button(query || savedOnly ? 'Všechny spoje' : 'Obnovit okolí',()=>{
      savedOnly=false;
      limit=12;
      query='';
      show(null);
    }));
    if (active) {
      const saved = button('Oblíbené',()=>{ savedOnly=!savedOnly; query=''; limit=12; show(null); });
      saved.setAttribute('aria-pressed',String(savedOnly));
      tabs.append(saved);
    }
    content.append(form,tabs,results);
    const pairs = savedOnly ? favourites(ctx) : [];
    const rows = savedOnly ? pairs.map(([a,b])=>connection(ctx,a,b)).filter(Boolean) : connections(ctx,query);
    count=rows.length;
    if (!count) results.append(el('p','mt-info',savedOnly ? 'Zatím tu nemáš žádný oblíbený spoj.' :
      query ? 'V načtených linkách se nic nenašlo.' : 'V okolí zatím nejsou načtené žádné linky.'));
    if (savedOnly && pairs.length>count)
      results.append(el('p','mt-info','Další uložené spoje se zobrazí po načtení jejich oblasti.'));
    for (const row of rows.slice(0,limit)) {
      const {line,at,dest,d} = row;
      const entry = button('',()=>show(selected(row)),'mt-line');
      const info = el('span');
      info.append(el('small','',modeName(line)+' · '+metres(d)+stand(row.stand)),
        el('strong','',stopName(line,at)),el('span','','→ '+direction(line)));
      if (savedOnly || query && dest!==at) info.append(el('small','','Vybráno · '+stopName(line,dest)));
      clock(info,line,at);
      entry.append(badge(line),info);
      results.append(entry);
    }
    if (count>limit) results.append(button('Další spoje',()=>{
      limit+=12;
      render();
      content.querySelectorAll('.mt-line')[limit-12]?.focus();
    }));
  }

  function detail() {
    const a=resolveCall(ctx,selection.from), b=resolveCall(ctx,selection.to);
    content.append(button('‹ Zpět na spoje',()=>show(null),'mt-back'));
    if (!a || !b || a.line!==b.line) {
      content.append(el('p','mt-info','Trasa už není načtená. Obnov seznam spojů.'));
      return;
    }
    const {line,i}=a;
    const hero=el('div','mt-hero');
    hero.append(badge(line),el('strong','',modeName(line)+' → '+direction(line)));
    const from = el('div','mt-place');
    from.append(el('small','','Nástup · '+metres(distance(ctx.player.pos,a))+stand(a.stand)),el('strong','',a.name));
    clock(from,line,i);
    content.append(hero,from,choice('navigate','Navigovat k nástupu',selection.from));
    const to = el('div','mt-place');
    const onward = b.i>i && canExit(line,b.i);
    to.append(el('small','',onward ? 'Automatický výstup'+stand(b.stand) : 'Vybraná zastávka'),el('strong','',b.name));
    content.append(to);
    if (!onward) content.append(el('p','mt-info','Pro jízdu tímto směrem vyber výstup za nástupní zastávkou.'));
    else {
      const fav=choice('favorite',favouriteLabel(),selection.to);
      fav.setAttribute('aria-pressed',String(isFavourite()));
      content.append(fav);
    }
    if (canExit(line,b.i)) content.append(choice('trip','Bez čekání do cíle',selection.to));
    if (selection.from!==selection.to) content.append(choice('navigate','Navigovat k cíli',selection.to));
    content.append(el('h3','','Vyber zastávku'));
    line.stops.forEach((s,j)=>{
      const row = stopRow(line,j,j===b.i,()=>show({ from:selection.from, to:stopId(line,j) }));
      if (j===i) row.lastChild.append(el('small','mt-time','Zde nastupuješ'));
      content.append(row);
    });
  }

  function aboard(ride) {
    const { line,target,service }=ride;
    const deck=el('div','mt-hero');
    deck.append(badge(line),el('strong','',modeName(line)+' → '+direction(line)));
    const at = service.open ? service.i : ride.next;
    content.append(deck,el('div','mt-place','Výstup · '+stopName(line,target)));
    if (ride.walk) {
      content.append(el('p','mt-info',ride.walk.exit ? 'Vystupuješ.' : 'Nastupuješ.'));
      return;
    }
    if (at>=0) content.append(el('p','mt-info',(service.open ? 'Právě stojí · ' : 'Příští · ')+stopName(line,at)));
    const now = ride.stopped>45 || (service.open && canExit(line,at));
    content.append(button(now ? 'Vystoupit tady' : 'Vystoupit na příští zastávce',()=>{
      rides.use();
      ctx.phone.close();
    },'ph-primary'),el('h3','','Změnit výstup'));
    for (let i=ride.next; i>=0 && i<service.limit; i++) {
      if (!canExit(line,i)) continue;
      content.append(stopRow(line,i,target===i,()=>{
        if (rides.choose(i)) ctx.phone.close();
        else note('Tuto zastávku už jsme minuli.');
      }));
    }
  }

  function liveButtons() {
    const services = boardingNow(ctx);
    const key = services.map(s=>s.key+'/'+s.i+'/'+s.limit).join(',');
    if (key===liveKey) return;
    liveKey=key;
    live.replaceChildren();
    for (const {key,line,i,limit} of services) {
      if (selection && selection.from!==stopId(line,i)) continue;
      const dest = selection ? resolveCall(ctx,selection.to)?.i : nextExit(line,i,limit);
      if (!(dest>i && dest<limit) || !canExit(line,dest)) {
        live.append(el('p','mt-info','Vůz je u zastávky. Zvol dostupný výstup dál po trase.'));
        continue;
      }
      const b=button('Nastoupit · '+title(line)+' → '+stopName(line,dest),()=>{
        const error=rides.board(key,dest);
        if (error) note(error);
        else { selection=null; ctx.phone.close(); }
      },'ph-primary');
      live.append(b);
    }
  }

  const rideKey = r => r && [r.key,r.service.i,r.service.open,r.service.limit,r.target,r.next,r.stopped>45,r.walk?.exit].join('/');
  function render() {
    version++;
    timers=[];
    tick=0;
    active=hasPremium();
    if (!active) savedOnly=false;
    onRide=rideKey(rides.current);
    liveKey=null;
    live.replaceChildren();
    content.replaceChildren();
    note('');
    if (rides.current) aboard(rides.current);
    else {
      if (selection) detail();
      else list();
      liveButtons();
    }
  }
  function enter() {
    root=el('div','mt-app');
    live=el('div','mt-live');
    status=el('p','mt-note');
    status.setAttribute('role','status');
    content=el('div');
    const notices=el('div','mt-notices');
    notices.append(live,status);
    root.append(notices,content);
    body.replaceChildren(root);
    render();
  }
  const screen = {
    title:'MHD',
    build(parent) { body=parent; enter(); },
    enter,
    refresh() {
      if (!root || ctx.signal.aborted) return;
      if (active!==hasPremium() || onRide!==rideKey(rides.current)) return render();
      if (rides.current) return;
      liveButtons();
      if (++tick%5) return;
      for (const update of timers) update();
      if (!selection && !query && !savedOnly && !count && !content.contains(document.activeElement) &&
          connections(ctx).length) render();
    },
    leave() {
      version++;
      timers=[];
      root?.remove();
      root=null;
      live=status=content=null;
    },
  };
  return {
    screen,
    dispose() {
      if (ctx.phone.isOpen && ctx.phone.screen===screen) ctx.phone.close();
      screen.leave();
    },
  };
}
