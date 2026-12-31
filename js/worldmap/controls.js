import { HALL } from '../anti-strike/hall-site.js';
import { drawMark } from '../mapmarks.js';
import { mountLegend, legendStyles } from './legend.js';
import { searchBox, searchStyles, mountSearch } from './search.js';

const choices = [
  ['atm','Bankomaty','#65edce'],
  ['arena',HALL.label,'#ff994f'], ['stores','Podniky','#fb9eca'], ['fuel','Benzínky','#87b7fe'],
  ['cemetery','Hřbitovy','#dfebd1'], ['public','Veřejné služby','#ffdb70'],
];

export function toolbar(czech) {
  const scale = (factor,label,icon) =>
    `<button class="map-scale" data-factor="${factor}" aria-label="${label}" title="${label}">${icon}</button>`;
  return `<div class="atc-map-head">
    <h2>MAPA</h2>
    <div class="map-zoom">${scale(.5,'Oddálit','−')}${scale(2,'Přiblížit','+')}</div>
    ${searchBox}
    <span class="atc-map-stat"></span>
    ${czech ? `<button class="map-layers-toggle" aria-expanded="true" aria-controls="map-layers">
      <svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
        <path d="M1 5 8 1.5 15 5 8 8.5Z M1 8.5 8 12 15 8.5 M1 12 8 15.5 15 12"/></svg>Vrstvy</button>
    <button class="atc-map-arena" title="Navigovat ke vstupu · ${HALL.town}, ${HALL.street}">⌖ ${HALL.label}</button>` : ''}
    <button class="atc-map-center" title="Vycentrovat mapu na vlastní polohu">Na mě</button>
    <button class="atc-map-close" aria-label="Zavřít mapu" title="Zavřít (Esc)">✕</button>
  </div>
  ${czech ? `<div id="map-layers" role="group" aria-label="Vrstvy mapy">
    <div class="map-land-group">
      <label><input type="checkbox" data-layer="landscape" checked><span class="map-land-label">Krajina</span></label>
      <button class="map-land-info" aria-haspopup="dialog" aria-controls="map-land-legend"
        aria-label="Legenda krajiny" title="Legenda krajiny a výběr plodiny">
        <svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.5" aria-hidden="true">
          <circle cx="9" cy="9" r="7.5"/><path d="M9 8v5M9 5v1.5" stroke-width="2"/>
        </svg>
      </button>
    </div>
    ${choices.map(([id,name,color]) =>
      `<button data-layer="${id}" style="--ink:${color}" aria-pressed="true">${name}</button>`).join('')}
  </div>` : ''}`;
}

export function mountControls(m, refresh) {
  const root = m.root, cv = m.cv;
  m.search = mountSearch(m,refresh);
  m.scales = [...root.querySelectorAll('.map-scale')];
  for (const b of m.scales) b.onclick = () => m._zoomAt(cv.width/2,cv.height/2,Number(b.dataset.factor));
  root.querySelector('.atc-map-center').onclick = () => m._centerOnPlayer();
  root.querySelector('.atc-map-close').onclick = () => m.toggle(false);
  const panel = root.querySelector('#map-layers');
  const arena = root.querySelector('.atc-map-arena');
  m.layers = Object.fromEntries(choices.map(([id]) => [id,!!panel || (id!=='atm' && id!=='arena')]));
  m.layers.landscape = !!panel;
  m.crop = 'all';
  if (!panel) return;
  const toggle = root.querySelector('.map-layers-toggle');
  const fold = hide => {
    panel.hidden = hide;
    toggle.setAttribute('aria-expanded',String(!hide));
  };
  fold(window.innerWidth < 880 || window.innerHeight < 500);
  toggle.onclick = () => {
    fold(!panel.hidden);
    m._layout(true);
    refresh();
  };
  mountLegend(m,refresh);
  const landscape = panel.querySelector('input');
  landscape.onchange = () => {
    m.layers.landscape = landscape.checked;
    refresh();
  };
  for (const button of panel.querySelectorAll('button[data-layer]')) {
    const id = button.dataset.layer;
    button.onclick = () => {
      m.layers[id] = !m.layers[id];
      button.setAttribute('aria-pressed',String(m.layers[id]));
      arena.disabled = !m.layers.arena;
      refresh();
    };
  }
  arena.onclick = () => {
    if (!m.layers.arena) return;
    m.setWaypoint(HALL.door.x,HALL.door.z);
    // Keep the car and entrance in view together on long journeys.
    const dx = (m._px ?? HALL.door.x)-HALL.door.x, dz = (m._pz ?? HALL.door.z)-HALL.door.z;
    m.cx = HALL.door.x + dx/2; m.cz = HALL.door.z + dz/2;
    const k = .76*Math.min(cv.width/Math.max(800,Math.abs(dx)),cv.height/Math.max(600,Math.abs(dz)));
    m.zoom = Math.max(1,Math.min(m._zoomMax(),k/m.k0));
    m._clampView();
    refresh();
  };
}

// Reserve the one entrance before towns and streets get their label slots.
export function reserveHall(m,W,H,k) {
  m.hallPin = null;
  if (!m.layers?.arena) return 0;
  const d = m._dpr;
  const x = W/2+(HALL.door.x-m.cx)*k, y = H/2+(HALL.door.z-m.cz)*k;
  if (x<0 || y<0 || x>W || y>H) return 0;
  const wide = k/d >= .12 && W/d > 450;
  const label = wide ? HALL.label+' · '+HALL.town : HALL.label;
  const w = (wide ? 185 : 96)*d, h = 25*d;
  const l = Math.min(W-w-3*d, Math.max(3*d,x-w/2));
  const top = y>52*d ? y-49*d : y+17*d;
  m.hallPin = {x,y,l,top,w,h,label};
  const b = m._boxes;
  b[0]=l-3*d; b[1]=top-3*d; b[2]=l+w+3*d; b[3]=top+h+3*d;
  b[4]=x-14*d; b[5]=y-19*d; b[6]=x+14*d; b[7]=y+14*d;
  return 2;
}

export function hallHit(m,sx,sy) {
  const p = m.hallPin;
  return !!(m.layers?.arena && p && (Math.hypot(sx-p.x,sy-p.y)<15*m._dpr ||
    (sx>=p.l && sx<=p.l+p.w && sy>=p.top && sy<=p.top+p.h)));
}

export function drawHall(m,g) {
  if (!m.hallPin || !m.layers.arena) return;
  const {x,y,l,top,w,h,label} = m.hallPin, d = m._dpr;
  g.save();
  g.lineWidth = 1.5*d; g.strokeStyle = '#ffab60'; g.fillStyle = '#30221a';
  g.beginPath(); g.moveTo(x,y); g.lineTo(x,top<y ? top+h : top); g.stroke();
  g.beginPath(); g.roundRect(l,top,w,h,7*d); g.fill(); g.stroke();
  g.fillStyle = '#ffd8ad'; g.font = m._pfont; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label,l+w/2,top+h/2,w-12*d);
  drawMark(g,'arena',x,y,8*d);
  g.restore();
}

export const styles = `
#atc-map .atc-map-frame { width:94vw; height:93vh; box-sizing:border-box; }
#atc-map .atc-map-head { flex:none; gap:8px; padding:9px 13px; }
#atc-map .atc-map-head h2 { margin-right:6px; font-size:15px; }
#atc-map .atc-map-stat { flex:1; margin:0 6px; font-variant-numeric:tabular-nums; }
#atc-map button, #atc-map select {
  display:inline-flex; align-items:center; justify-content:center; gap:7px; color:#e4edfa;
  background:#243043; border:1px solid #42506a; border-radius:8px; font:600 13px system-ui;
  cursor:pointer; padding:0 12px; height:38px; white-space:nowrap; touch-action:manipulation;
}
#atc-map button, #atc-map label { -webkit-tap-highlight-color:transparent; }
#atc-map button:hover:enabled, #atc-map select:hover:enabled { background:#344660; }
#atc-map button:active:enabled { background:#496183; }
#atc-map button:disabled, #atc-map select:disabled { opacity:.38; cursor:default; }
#atc-map :focus-visible { outline:2px solid #9edfff; outline-offset:2px; }
#atc-map .map-zoom { display:flex; gap:4px; }
#atc-map .map-scale { width:45px; height:41px; font-size:25px; padding:0; line-height:1; background:#344562; }
#atc-map .atc-map-arena { color:#ffc084; }
#atc-map .map-layers-toggle[aria-expanded=true] { color:#a5dbff; border-color:#698db4; }
#map-layers:not([hidden]) { display:flex; align-items:center; flex-wrap:wrap; gap:5px; padding:8px 13px 0; }
#atc-map #map-layers > button, #atc-map .map-land-group { height:32px; padding:0 9px; font-size:12px; }
#atc-map #map-layers .map-land-group { display:flex; padding:0; }
.map-land-group label {
  display:flex; align-items:center; gap:7px; color:#e4edfa; background:#243043; padding:0 10px;
  cursor:pointer; font:600 12px system-ui; border:1px solid #42506a; border-radius:8px 0 0 8px; touch-action:manipulation;
}
.map-land-group label:has(input:not(:checked)) { color:#99a7bd; background:transparent; }
.map-land-group label:hover { background:#344660; }
.map-land-group input { margin:0; width:15px; height:15px; accent-color:#87d4a0; cursor:pointer; }
#atc-map .map-land-info { height:100%; width:35px; padding:0; color:#a0dbb3; border-radius:0 8px 8px 0; border-left:0; }
#atc-map #map-layers button[data-layer]:before {
  content:'✓'; color:#102333; background:var(--ink); width:14px; height:14px;
  line-height:14px; border-radius:4px; font-size:11px; font-weight:900;
}
#atc-map #map-layers button[aria-pressed=false] { color:#99a7bd; background:transparent; }
#atc-map #map-layers button[aria-pressed=false]:before { background:transparent; box-shadow:inset 0 0 0 1px #8697ad; color:transparent; }
#atc-map .atc-map-body { flex:1; min-height:0; position:relative; margin:10px 12px 0; padding:0; }
#atc-map .atc-map-body canvas { position:absolute; inset:0; border:none; outline:1px solid #ffffff20; }
#atc-map .atc-map-foot { flex:none; gap:5px 13px; padding:9px 14px; font-size:11.5px; }
.atc-map-detail {
  position:absolute; left:10px; bottom:10px; border:1px solid #8a9eb75c; border-radius:9px;
  color:#edf5ff; background:#0b1528f0; box-shadow:0 4px 14px #0004; padding:8px 12px;
  font:600 13px system-ui; pointer-events:none; max-width:calc(100% - 48px);
}
@media (max-width:880px),(max-height:530px) {
  #atc-map .atc-map-frame { height:96vh; width:96vw; }
  #atc-map .atc-map-head { gap:4px; padding:5px; }
  #atc-map .atc-map-body { margin:6px; }
  #atc-map .atc-map-head h2, #atc-map .atc-map-hint { display:none; }
  #atc-map .atc-map-foot { flex-wrap:nowrap; overflow-x:auto; padding:3px 8px 6px; }
  #atc-map .atc-map-key { flex:none; }
  #atc-map button { padding:0 7px; font-size:12px; }
  #atc-map #map-layers { padding:4px 5px 0; max-height:30vh; overflow-y:auto; flex:none; }
  #atc-map #map-layers > button, #atc-map .map-land-group { padding:0 6px; height:38px; }
}
@media (max-width:560px) {
  #atc-map .atc-map-head { flex-wrap:wrap; }
  #atc-map .atc-map-stat { order:1; flex-basis:100%; font-size:12px; }
  #atc-map .atc-map-head button { font-size:11px; padding:0 5px; gap:4px; }
  #atc-map .atc-map-head .map-scale { width:38px; font-size:22px; }
  #atc-map .atc-map-close { margin-left:auto; }
}
${legendStyles}
${searchStyles}
`;
