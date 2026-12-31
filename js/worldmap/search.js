import { outside } from '../varin/backdrop.js';
import { region } from '../regions.js';
import { HALL } from '../anti-strike/hall-site.js';
import { clothingPlaces } from '../stores/clothing.js';
import { showPlaces } from '../stores/showplaces.js';
import { mapPlaces } from './places.js';
export { searchBox, searchStyles } from './search-box.js';

// Only a typed query starts this worker. Terminating it with the map releases
// all spellings, decoded street data and any unfinished fetch on mobile.
function start(m,receive) {
  const r = region();
  const url = new URL((r.map ?? r.data)+'map-streets.bin',document.baseURI).href;
  let worker, send, current;
  function connect(post) {
    send = post;
    post({url});
    m.placesReady.then(places => {
      if (send === post) post({rows:places.map(p => [p.n,'',...p.p,p.t]),failed:!places.length});
    });
    mapPlaces().then(places => {
      if (send !== post) return;
      const all = [...places,...showPlaces().places,...clothingPlaces()];
      for (const p of m.markers ?? []) if (p.kind === 'club') all.push(p);
      if (r.id === 'cz') all.push({kind:'arena',label:HALL.label,town:HALL.town,...HALL.door});
      post({rows:all.map(p => [p.label,p.town,p.x,p.z,p.kind]),failed:!places.length});
    });
    if (current) post(current);
  }
  function fallback() {
    worker?.terminate();
    const waiting = send = () => {};
    import('./search-data.js').then(({searchSession}) => {
      if (send === waiting) connect(searchSession(receive));
    }).catch(() => {
      if (send !== waiting) return;
      connect(message => {
        if (message.id) receive({id:message.id,hits:[],missing:true});
      });
    });
  }
  try {
    worker = new Worker(new URL('./search-worker.js',import.meta.url),{type:'module'});
    worker.onmessage = event => receive(event.data);
    worker.onerror = fallback;
    connect(message => worker.postMessage(message));
  } catch { fallback(); }
  return {
    query(message) { send(current = message); },
    close() { send = null; worker?.terminate(); },
  };
}

export function selectDestination(m,hit) {
  const span = ({city:6500,town:3400,village:1900,suburb:1600,quarter:1600,street:800})[hit.kind] ?? 580;
  m.setWaypoint(hit.x,hit.z);
  m.cx = hit.x; m.cz = hit.z;
  m.zoom = Math.max(1,Math.min(m._zoomMax(), Math.max(m.cv.width,m.cv.height)/(span*m.k0)));
  m._clampView();
  m._limits();
}

function option(hit,i,m) {
  const row = document.createElement('div');
  row.id = 'map-hit-'+i;
  row.setAttribute('role','option');
  row.dataset.index = i;
  const label = document.createElement('span');
  label.textContent = hit.name;
  const meta = document.createElement('small');
  meta.textContent = [hit.town,hit.type].filter(Boolean).join(' · ');
  label.append(meta);
  row.append(label);
  if (Number.isFinite(m._px)) {
    const metres = Math.hypot(hit.x-m._px,hit.z-m._pz);
    const dist = document.createElement('small');
    dist.textContent = metres<1000 ? Math.round(metres)+' m' : (metres/1000).toFixed(1).replace('.',',')+' km';
    row.append(dist);
  }
  return row;
}

export function mountSearch(m,refresh,connect=start) {
  const get = selector => m.root.querySelector(selector);
  const input = get('#map-search'), clear = get('.map-search-clear');
  const menu = get('.map-search-menu'), backdrop = get('.map-search-backdrop');
  const list = get('#map-search-results'), status = get('.map-search-status');
  let session, version=0, selection=-1, hits=[], waiting=false, submit=false, moved=false;

  function active(index) {
    list.children[selection]?.setAttribute('aria-selected','false');
    selection = index;
    const item = list.children[index];
    if (!item) return input.removeAttribute('aria-activedescendant');
    input.setAttribute('aria-activedescendant',item.id);
    item.setAttribute('aria-selected','true');
    item.scrollIntoView({block:'nearest'});
  }
  function hide() {
    version++;
    submit = waiting = false;
    menu.hidden = backdrop.hidden = true;
    input.setAttribute('aria-expanded','false');
    input.blur();
    active(-1);
  }
  function pick(hit) {
    if (!hit) return;
    hide();
    input.value = [hit.name,hit.town].filter(Boolean).join(', ');
    selectDestination(m,hit);
    refresh();
  }
  function render({id,hits:rows,pending,missing}) {
    if (id !== version || menu.hidden) return;
    const previous = moved && hits[selection];
    hits = rows;
    waiting = !!pending;
    if (submit && !waiting) {
      submit = false;
      if (hits.length) return pick(hits[0]);
    }
    const kept = previous && hits.findIndex(h => h.x===previous.x && h.z===previous.z);
    list.replaceChildren(...hits.map((h,i) => option(h,i,m)));
    status.textContent = waiting ? 'Hledám…' : missing ? 'Část míst se nepodařilo načíst.'
      : hits.length ? 'Výběrem nastavíš cíl navigace.' : 'Nic nenalezeno. Zkus název ulice nebo obce.';
    active(!hits.length ? -1 : kept>0 ? kept : 0);
  }
  function update() {
    const text = input.value.trim(), id = ++version;
    moved = submit = false;
    hits = [];
    list.replaceChildren();
    active(-1);
    clear.hidden = !input.value;
    menu.hidden = backdrop.hidden = false;
    input.setAttribute('aria-expanded','true');
    waiting = !!text;
    status.textContent = text ? 'Hledám…' : 'Zadej město, ulici nebo název místa.';
    if (!text) return;
    session ??= connect(m,render);
    session.query({id,text,x:m.cx,z:m.cz});
  }
  input.onfocus = input.oninput = update;
  clear.onclick = () => {
    input.value = '';
    if (document.activeElement===input) update();
    else input.focus();
  };
  list.onmousedown = e => e.preventDefault();
  list.onclick = e => {
    const row = e.target.closest('[role="option"]');
    if (row) pick(hits[row.dataset.index]);
  };
  outside(m.root,el => el === backdrop,hide);

  return {
    close() {
      hide();
      session?.close();
      session = null;
      input.value = '';
      clear.hidden = true;
    },
    keydown(e) {
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyF') {
        e.preventDefault();
        e.stopPropagation();
        input.focus();
        input.select();
        return true;
      }
      if (menu.hidden && e.target!==input) return false;
      e.stopPropagation();
      if (e.isComposing) return true;
      if (e.key === 'Tab') {
        hide();
        return true;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        if (!e.repeat) hide();
      } else if (e.key === 'Enter') {
        e.preventDefault();
        if (e.repeat) return true;
        // A temporary suggestion may disappear once the street file lands.
        // Only a deliberate arrow selection may accept an early suggestion.
        if (waiting && !moved) submit = true;
        else pick(hits[selection]);
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        if (hits.length) {
          submit = false;
          moved = true;
          active((selection+(e.key==='ArrowDown' ? 1 : -1)+hits.length)%hits.length);
        }
      }
      return true;
    },
  };
}
