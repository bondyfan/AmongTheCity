import { outside } from '../varin/backdrop.js';
import { drawMark } from '../mapmarks.js';
import { placeNames } from './places.js';
import { crops, names, paintSample } from './land.js';

const keys = {
  car:'Tvoje auto', prism:'Dealer LSD', ...placeNames,
  showroom:'Autosalon', clothing:'Oblečení', club:'Hudební klub', airport:'Letiště', story:'Příběh',
};

export function markerLegend(id) {
  const omit = {
    'us-cape':['prism','butcher','station','police','hospital','barber','club','airport','story','showroom','clothing'],
    'be-liege':['barber','club','story','fire_station'],
    mahe:['barber','club','station','story','clothing'],
  }[id];
  return Object.entries(keys).filter(([kind])=>!omit?.includes(kind)).map(([kind,name]) =>
    `<span class="atc-map-key"><canvas aria-hidden="true" data-mark="${kind}" width="44" height="44"></canvas>${name}</span>`).join('');
}

export function paintMarkerLegend(root) {
  for (const cv of root.querySelectorAll('canvas[data-mark]'))
    drawMark(cv.getContext('2d'),cv.dataset.mark,22,22,15);
}

const areas = [
  ['orchard','Řady zelených teček značí stromy.'],
  ['wetland','Tyrkysové trsy značí vlhkou půdu.'],
  ['meadow','Zelené trsy trávy.'],
  ['grassland','Tlumenější odstín trávy.'],
  ['pond','Vlnky mají jen evidované rybníky.'],
  ['water','Zůstává vidět i po vypnutí Krajiny.'],
];

function sample(key,name,detail) {
  return `<li><canvas aria-hidden="true" data-sample="${key}" width="112" height="64"></canvas>
    <div>${name}${detail ? `<small>${detail}</small>` : ''}</div></li>`;
}

export function legendContent() {
  return `<article>
    <header>
      <svg width="32" height="32" viewBox="0 0 32 32" fill="none" stroke="#90d5a5" stroke-width="1.8" aria-hidden="true">
        <circle cx="21" cy="9" r="4" fill="#edc574" stroke="none"/>
        <path d="M2 14Q20 14 29 27M2 20Q11 19 18 27M2 26Q6 25 8 28M18 18Q24 15 30 15M25 22L30 21"/>
      </svg>
      <h3 id="map-land-title">Legenda krajiny</h3>
      <button aria-label="Zavřít legendu" autofocus>✕</button>
    </header>
    <div class="map-legend-body" data-scroll>
      <p>Po přiblížení uvidíš vzory a názvy. Detail zobrazíš najetím myší nebo klepnutím na plochu. Klepnutí zároveň nastaví nebo zruší cíl.</p>
      <h4>Porosty a voda</h4>
      <ul>${areas.map(([key,detail]) => sample(key,names[key] || 'Voda',detail)).join('')}</ul>
      <div class="map-crop-head">
        <h4>Pole a plodiny</h4>
        <select aria-label="Zobrazit na polích">${crops.map(([key,name]) =>
          `<option value="${key}">${name}</option>`).join('')}</select>
      </div>
      <ul class="map-crops">${crops.slice(1).map(([key,name]) => sample(key,name)).join('')}</ul>
      <p>Barva a vzor rozlišují plodiny podle evidence LPIS 2026. Kde chybí přesný druh, mapa uvádí jen skupinu, třeba ozimé obilniny.</p>
    </div>
  </article>`;
}

// Native modality keeps focus, clicks and map gestures out of the frame below.
export function mountLegend(m,refresh) {
  const info = m.root.querySelector('.map-land-info');
  const label = m.root.querySelector('.map-land-label');
  const dialog = m.legend = document.createElement('dialog');
  dialog.id = 'map-land-legend';
  dialog.setAttribute('aria-labelledby','map-land-title');
  m.root.appendChild(dialog);
  outside(dialog,el => el === dialog,() => dialog.close());
  info.onclick = () => {
    if (!dialog.firstChild) {
      dialog.innerHTML = legendContent();
      dialog.querySelector('button').onclick = () => dialog.close();
      for (const canvas of dialog.querySelectorAll('canvas')) paintSample(canvas,canvas.dataset.sample);
      const filter = dialog.querySelector('select');
      filter.onchange = () => {
        m.crop = filter.value;
        label.textContent = m.crop === 'all' ? 'Krajina' : 'Krajina · '+filter.selectedOptions[0].text;
        m._layout(true);
        refresh();
      };
    }
    dialog.querySelector('select').disabled = !m.layers.landscape;
    dialog.showModal();
    dialog.querySelector('.map-legend-body').scrollTop = 0;
  };
}

export const legendStyles = `
#atc-map .atc-map-key:has(canvas) { gap:4px; opacity:1; white-space:nowrap; }
#atc-map .atc-map-key canvas { width:21px; height:21px; }
#map-land-legend {
  position:fixed; inset:0; width:100%; height:100%; max-height:none; max-width:none;
  margin:0; padding:0; background:transparent; color:#edf4ff; border:0; font:14px system-ui;
}
#map-land-legend::backdrop { background:#050b16b8; }
#map-land-legend[open] { display:grid; place-items:center; }
#map-land-legend article {
  display:flex; flex-direction:column; width:min(636px,94vw); max-height:92vh; max-height:92dvh;
  background:linear-gradient(155deg,#1c283b,#141d2c 60%); border:1px solid #536682;
  border-radius:17px; box-shadow:0 12px 64px #01081799; overflow:hidden;
}
#map-land-legend header, .map-crop-head { display:flex; align-items:center; gap:12px; }
#map-land-legend header { padding:13px 20px; border-bottom:1px solid #ffffff20; }
#map-land-legend h3 { margin:0; font-size:19px; flex:1; }
#atc-map #map-land-legend header button { width:36px; height:36px; padding:0; }
.map-legend-body { overflow:auto; overscroll-behavior:contain; padding:16px 21px 19px; touch-action:pan-y; user-select:text; }
#map-land-legend p { color:#bfccde; margin:0; line-height:1.45; font-size:13px; }
#map-land-legend h4 { margin:17px 0 11px; color:#a0dbb3; font-size:13px; letter-spacing:1px; text-transform:uppercase; }
#map-land-legend ul {
  display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:13px 16px;
  list-style:none; padding:0; margin:0;
}
#map-land-legend li { display:flex; align-items:center; gap:11px; font-size:13px; font-weight:600; }
#map-land-legend small { display:block; font-size:12px; margin-top:2px; color:#b0bfd3; font-weight:400; }
#map-land-legend canvas { flex:none; width:56px; height:32px; border-radius:6px; }
#map-land-legend .map-crop-head { justify-content:space-between; margin:18px 0 12px; border-top:1px solid #ffffff20; padding-top:14px; }
#map-land-legend .map-crop-head h4 { color:#f0cd89; margin:0; }
#atc-map #map-land-legend select { height:33px; padding:0 8px; }
#map-land-legend .map-crops { grid-template-columns:repeat(3,minmax(0,1fr)); gap:9px 16px; margin-bottom:14px; }
@media (max-width:560px) {
  #map-land-legend header { padding:8px 13px; }
  .map-legend-body { padding:12px 14px; }
  #map-land-legend ul { grid-template-columns:1fr; gap:9px; }
  #map-land-legend .map-crops { grid-template-columns:1fr 1fr; gap:8px; }
  #map-land-legend .map-crops li { gap:7px; font-size:12px; }
  #map-land-legend .map-crops canvas { width:42px; height:24px; }
}
`;
