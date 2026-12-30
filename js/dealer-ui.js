import { audioGraph } from './audio.js';
import { ARMS } from './armory.js';
import { el, makePanel } from './panel.js';
import { kc } from './prices.js';
import { distance } from './dealer-place.js';
import { MOBILE } from './mobile.js';

function button(label, fn, cls = '') {
  const b = el('button',cls,label);
  b.type = 'button';
  b.addEventListener('click',fn);
  return b;
}

function ring() {
  const graph = audioGraph();
  if (!graph) return;
  const {ctx,master} = graph, t = ctx.currentTime;
  const osc = ctx.createOscillator(), gain = ctx.createGain();
  osc.frequency.value = 425;
  gain.gain.setValueAtTime(.001,t);
  gain.gain.linearRampToValueAtTime(.06,t+.015);
  gain.gain.setValueAtTime(.06,t+.55);
  gain.gain.linearRampToValueAtTime(0,t+.59);
  osc.connect(gain).connect(master);
  osc.start(); osc.stop(t+.6);
  return () => gain.disconnect();
}

export function contacts(dealer, phone, tickets) {
  let body, call, stop, timer, error, meters, talking, broker;
  function leave() {
    clearTimeout(timer);
    stop?.();
    stop = timer = talking = error = null;
  }
  function dial() {
    const {x,z} = dealer.player.pos;
    stop = ring();
    timer = setTimeout(() => {
      timer = null;
      error = dealer.arrange({x,z});
      talking = !error;
      render();
    },900);
    render();
  }
  function render() {
    const p = dealer.place;
    const screen = el('div','atc-contacts');
    const status = timer ? 'Vytáčím…' : talking ? 'Hovor spojen' : p ? 'Domluvená schůzka' : 'Oblíbený kontakt';
    broker = !timer && !talking && dealer.trade?.contact();
    if (broker) {
      screen.classList.add('dc-trade');
      screen.append(broker);
    }
    screen.append(el('small','',status),el('div','dc-monogram','R'),
      el('strong','','Roman'),el('span','',broker ? 'Zbraně a nářadí · ✱404' : 'Prodejce zbraní · ✱404'));
    meters = call = null;
    if (p) {
      const note = el('div','dc-note');
      meters = el('b');
      const open = MOBILE ? 'otevři kufr' : 'stiskni E';
      note.append(meters,el('div','',talking
        ? '„Poslal jsem ti polohu. Hledej petrolejovou dodávku. Přijď pěšky k zadním dveřím a '+open+'.“'
        : 'Petrolejová dodávka. U zadních dveří '+open+'.'));
      screen.append(note);
      if (talking) screen.append(button('Zavěsit',() => phone.close(),'dc-end'));
      else screen.append(button('Ukázat trasu',() => { dealer.pin(); phone.close(); },'dc-dial'));
      screen.append(button('Zrušit schůzku',() => { dealer.cancel(); leave(); render(); },'dc-link'));
    } else if (timer) {
      screen.append(button('Zavěsit',() => { leave(); render(); },'dc-end'));
    } else {
      if (error) screen.append(el('div','dc-note',error));
      call = button('Zavolat  ✱404',dial,'dc-dial');
      screen.append(call,button('Jízdenky  ·  L',() => phone.show(tickets),'dc-link'));
    }
    body.replaceChildren(screen);
    refresh();
  }
  function refresh() {
    if (meters && dealer.place)
      meters.textContent = dealer.place.name+' · '+Math.round(distance(dealer.place.door,dealer.player.pos))+' m';
  }
  return {
    title:'Kontakty', build(node) { body=node; render(); },
    enter:render, leave, refresh,
    key(n) {
      if (n===1 && call) { call.click(); return true; }
      if (n===2 && broker) { broker.click(); return true; }
    },
  };
}

export function trunkPanel(dealer) {
  const panel = makePanel({ title:'Romanův kufr', onClose() {
    document.body.classList.remove('atc-at-van');
    tools?.reset();
    dealer.close();
  }});
  panel.root.classList.add('atc-trunk');
  const choices = el('div','dv-choices'), controls = el('div','dv-controls');
  const info = el('span'), confirm = button('',() => dealer.take(),'atc-btn');
  const markers = [], tabs = [];
  const models = el('div','dv-models'), nav=el('div','dv-nav');
  const list=el('select');
  list.setAttribute('aria-label','Katalog zbraní');
  const turn=dir=>{
    if(!dealer.ready)return;
    const pages=Math.ceil((ARMS.length-1)/2);
    dealer.selection=1+2*((Math.floor((dealer.selection-1)/2)+dir+pages)%pages);
    refresh();
  };
  nav.append(button('‹',()=>turn(-1)),list,button('›',()=>turn(1)));
  nav.firstChild.setAttribute('aria-label','Předchozí dvojice');
  nav.lastChild.setAttribute('aria-label','Další dvojice');
  list.addEventListener('change',()=>{ if (dealer.ready) { dealer.selection=Number(list.value); refresh(); } });
  for (const [i,g] of ARMS.entries()) if (g) {
    list.add(new Option(g.name+' '+g.label+' · '+kc(g.price),String(i)));
    const select = () => { if (dealer.ready) { dealer.selection=i; refresh(); } };
    const tab = button(g.name+' '+g.label,select);
    tab.append(el('span'));
    choices.append(tab);
    const target = button('',select);
    target.setAttribute('aria-label','Vybrat '+g.label);
    models.append(target);
    markers.push(target);
    tabs.push(tab);
  }
  controls.append(info,confirm);
  panel.body.append(nav,choices,controls);
  panel.card.append(models);
  let last, tools;
  function refresh() {
    tools?.refresh();
    const {selection, ready, arms, balance} = dealer;
    const first=1+2*Math.floor((selection-1)/2);
    const key = [selection,ready,balance,arms.owns(first),arms.owns(first+1)].join('/');
    if (key===last) return;
    last = key;
    list.value=String(selection);
    list.disabled=!ready;
    panel.root.classList.toggle('dv-ready',ready);
    panel.sub.textContent = 'Peněženka  '+kc(balance);
    tabs.forEach((b,i) => {
      const slot=i+1;
      markers[i].hidden=b.hidden=slot!==first && slot!==first+1;
      if(b.hidden)return;
      const offer=dealer.offer(slot);
      b.lastChild.textContent = offer.owned ? 'Ve výbavě' : kc(offer.price);
      b.setAttribute('aria-pressed',String(selection===slot));
      markers[i].disabled = b.disabled = !ready;
    });
    const offer = dealer.offer(selection), gun = ARMS[selection];
    confirm.disabled = !ready || !offer.can;
    confirm.textContent = offer.owned ? 'Vzít do ruky' : 'Koupit za '+kc(offer.price);
    info.textContent = !offer.can ? 'Chybí ti '+kc(offer.price-balance)
      : (gun.rocket ? 'Rakety  ' : 'Náboje  ')+offer.rounds+' + '+offer.reserve+'  ·  Klávesa '+gun.key+(gun.scope?'  ·  '+gun.scope.join('× / ')+'×':'');
    info.classList.toggle('dv-short',!offer.can);
  }
  return {
    panel, refresh,
    installTools(mount) { tools = mount(panel); },
    open() {
      document.body.classList.add('atc-at-van');
      tools?.reset();
      panel.open();
      last=null;
      refresh();
    },
  };
}
