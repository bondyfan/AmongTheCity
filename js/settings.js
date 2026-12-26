import { CHUNK } from './config.js';
import { MOBILE, RECOVERY } from './mobile.js';
import { fullscreenControl } from './webapp.js';
// ---- Settings: the ⚙️ panel — presets, advanced graphics, game options ----
// Woods-style options panel rebuilt for the city, fully self-contained: every bit of DOM
// and CSS is injected from here so index.html and style.css stay untouched (the v2 contract
// keeps modules in their own files). main.js calls initSettings(apply) once; each change is
// persisted to localStorage AND pushed through apply(settings, changedKey), so toggles take
// effect live without a reload. Quality sets scene features. The resolution
// of the render buffer is an independent choice on every profile.

// The name-tag range ladder comes FROM nametags.js rather than being retyped
// here: this panel is the only thing that moves that number, and two lists
// that must match are one list that will not.
import { NAME_RANGES } from './nametags.js';
// traffic, the crowd and the police: fixed outside ?devmode (js/worldsettings.js)
import { WORLD, WORLD_ROWS, worldValues, storedWorld, forStorage } from './worldsettings.js';
import { SETTINGS_CSS } from './settingsstyle.js';
import { TREE_RANGES, STREET_RANGES, rangeOptions, treeRange, streetRange } from './settings-distance.js';
import { AUTO_SCALE } from './gamedisplay.js';
import { QualityControl, QUALITY_OPTIONS } from './settings-quality.js';
import { streetQuality } from './street-quality.js';
import { climateChoice } from './climate.js';
import { resetDevTime } from './worldclock.js';
import { makeDevDay } from './devday.js';
import { isDevMode, onDevModeChange } from './devaccess.js';

const LS_KEY = MOBILE ? 'atc-settings-mobile' : 'atc-settings';

// The graphics keys a preset owns. mouseLook and volume are personal preferences, not
// performance knobs — presets leave them alone and changing them never forks to custom.
// `ao` and `ortho` belong to the presets now. Both were switchable but neither
// was ever STAMPED by one, so the aerial ground came up off on a fresh profile
// and ambient occlusion only survived because an absent key reads as on — a
// default nobody chose and nothing recorded. The low preset keeps them off:
// SSAO is a full-screen pass and the photo is a texture fetch per cell, which
// is exactly what the low preset exists to skip.
const PRESETS = {
  low:    { shadows: false, shadowRes: 1024, streetDetails: false, viewChunks: 3,
            ortho: false, facades: false, trees: true, grass: false, bloom: false, rays: false,
            ao: false, interiors: false, buildingR: 80, mblur: false, flare: false,
            tramMasts: false, cloudDist: 'medium', facadeFx: false, groundDetail: false },
  medium: { shadows: true,  shadowRes: 2048, streetDetails: false, viewChunks: 4,
            ortho: true,  facades: true,  trees: true, grass: true, bloom: true,  rays: true,
            ao: true,  interiors: true, buildingR: 160, mblur: true, flare: true,
            tramMasts: true, cloudDist: 'medium', facadeFx: true, groundDetail: true },
  high:   { shadows: true,  shadowRes: 4096, streetDetails: true, viewChunks: 6,
            ortho: true,  facades: true,  trees: true, grass: true, bloom: true,  rays: true,
            ao: true,  interiors: true, buildingR: 280, mblur: true, flare: true,
            tramMasts: true, cloudDist: 'far', facadeFx: true, groundDetail: true },
};
// Same features. Ultra extends the near facade budget in street-quality.js.
PRESETS.ultra = { ...PRESETS.high };
if (MOBILE) PRESETS.low.viewChunks = 2;
const LEGACY_KEYS = Object.keys(PRESETS.medium);
for (const [preset, values] of Object.entries(PRESETS)) {
  values.treeDetailR = treeRange(values);
  values.streetDetailR = streetRange({ preset });
}
const RESOLUTIONS = [[AUTO_SCALE, 'Auto (75–100 %)'], [.75, '75 % (rychlé)'],
  [1, '100 % (1×)'], [2, 'Nativní (až 2×)']];

// Bumped when a default changes in a way a saved profile would otherwise hide.
// Applied ONCE, and only to a 'custom' profile — a named preset already gets the
// fresh table above, and someone who deliberately chose 'low' should keep it.
const SCHEMA = 2;
const NEW_ON = ['ao', 'ortho', 'grass'];
// showNames / nameDist are co-op preferences, not performance knobs: a name
// tag is a handful of sprites, so they live in "Hra" beside mouse look and
// never fork the graphics preset. showNames existed as a hardcoded `true` on
// NetGame that nothing could ever flip — this is where the player gets the
// switch. nameDist is metres of visible range (nametags.NAME_RANGES).
// chatter / chatBubbles / chatVoice are three switches and not one because the
// two halves of a spoken line fail for different people. Somebody streaming
// wants the bubbles and not the voices; somebody who reads Czech slowly wants
// the voices and not the bubbles; somebody in an office wants neither and
// still wants the city. `chatter` is the master (off = the crowd goes back to
// being scenery), the other two only say how a line is delivered.
const DEFAULTS = { preset: 'medium', ...PRESETS.medium, resScale: AUTO_SCALE, season: 'auto', weather: 'auto', mouseLook: true, volume: 0.8,
  graphicsApi: 'webgpu', globalIllumination: true, showFps: false, showNames: true, nameDist: NAME_RANGES[1],
  chatter: true, chatBubbles: true, chatVoice: true, ...WORLD };

// The live settings object — handed out by reference so main can keep one pointer to it.
const S = MOBILE
  ? { ...DEFAULTS, preset: 'low', ...PRESETS.low, mouseLook: false }
  : { ...DEFAULTS };
export const quality = new QualityControl(S, PRESETS, MOBILE, LS_KEY);
let recoveryChoice;
export function getSettings() { return S; }
// Older profiles persisted WebGL on every unrelated settings change and
// after device loss. Only an explicit menu choice can opt into it now.
let preferredApi = DEFAULTS.graphicsApi;
// May this session run on a developer's own traffic, crowd and police? Only
// in Dev and never in co-op (shareWorld). `kept` is what storage held.
let free = false, kept = {}, resync = () => {};
/** Co-op: those three numbers are everybody's, so a ?devmode choice is set
 *  aside for the session (kept in storage for the next one). */
let shared = false;
let savedClimate = null;
let roomClimate = {};
export function climateSettings() { return shared ? roomClimate : S; }
export function setRoomSeason(season) {
  roomClimate = { season };
  if (shared) resync();
}
export function shareWorld() {
  shared = true;
  resetDevTime();
  if (free) kept = storedWorld(S);
  free = false;
  Object.assign(S, WORLD);
  resync();
  return S;
}

// Merge the saved blob over defaults, but only keys we know and only matching types — an
// old or hand-edited localStorage entry must never punch a hole in the settings object.
function load() {
  free = isDevMode() && !shared;
  let automatic = true;
  try {
    const raw = localStorage.getItem(LS_KEY);
    const saved = JSON.parse(raw || '{}');
    preferredApi = saved.webglOptIn === true && saved.graphicsApi === 'webgl' ? 'webgl' : DEFAULTS.graphicsApi;
    // Keep personal choices on upgrade without importing desktop graphics.
    if (MOBILE && !raw) {
      const previous = JSON.parse(localStorage.getItem('atc-settings') || '{}');
      for (const k of ['volume', 'showFps', 'showNames', 'nameDist', 'chatter', 'chatBubbles', 'chatVoice', 'season', 'weather'])
        saved[k] = previous[k];
    }
    for (const k of Object.keys(DEFAULTS))
      if (typeof saved[k] === typeof DEFAULTS[k]) S[k] = saved[k];
    // Older versions saved even the default name on unrelated changes.
    // A real manual choice is indistinguishable, so preserve every such name.
    const named = typeof saved.preset === 'string' && Object.hasOwn(PRESETS, saved.preset);
    automatic = saved.preset === 'auto' || (!named && saved.preset !== 'custom'
      && !quality.keys.some(k => typeof saved[k] === typeof DEFAULTS[k]));
    if (!named) S.preset = automatic ? (MOBILE ? 'low' : 'medium') : 'custom';
    // A named preset is the SOURCE OF TRUTH, not a label over stale numbers:
    // when the preset table itself changes between versions (traffic doubled,
    // buildingR added), a profile saved as "medium" must get the new medium —
    // only "custom" keeps hand-tuned values verbatim.
    if (PRESETS[S.preset]) Object.assign(S, PRESETS[S.preset]);
    // …but a CUSTOM profile keeps its values verbatim, which quietly defeats a
    // default that changes underneath it: ambient occlusion and the aerial
    // ground were never in the preset table at all, so every profile that had
    // touched any graphics toggle carried `ortho: false` forever and the new
    // default would have looked like it did nothing. A profile written before
    // this stamp has no opinion about these keys — it only ever recorded the
    // old absence — so they take the new default once, and stay the user's to
    // change afterwards.
    if (!(saved.v >= SCHEMA) && S.preset === 'custom') {
      for (const k of NEW_ON) S[k] = true;
    }
    if (S.preset === 'custom') {
      // Old High and Ultra saves looked identical once the scale change
      // had overwritten their name. Recover their common features only
      // for an exact match, keeping any explicit individual switches.
      const oldHigh = saved.streetDetails === undefined &&
        LEGACY_KEYS.every(k => k === 'streetDetails' || saved[k] === PRESETS.high[k]);
      if (oldHigh) S.streetDetails = true;
      S.customBase = Object.hasOwn(PRESETS, saved.customBase) ? saved.customBase : oldHigh ? 'high' : 'medium';
      S.treeDetailR = treeRange({ buildingR: S.buildingR, treeDetailR: saved.treeDetailR });
      S.streetDetailR = streetRange({ preset: S.customBase, streetDetailR: saved.streetDetailR });
    }
    if (!RESOLUTIONS.some(([value]) => value === saved.resScale)) {
      S.resScale = automatic ? AUTO_SCALE : S.preset === 'low' ? .75 : PRESETS[S.preset]?.streetDetails ? 2 : 1;
    }
    // A range that is not one of the offered steps (an old build, a hand-edited
    // blob) would leave the <select> showing nothing and the value unreachable
    // — snap it to the nearest rung instead of trusting it.
    if (!NAME_RANGES.includes(S.nameDist))
      S.nameDist = NAME_RANGES.reduce((a, b) =>
        Math.abs(b - S.nameDist) < Math.abs(a - S.nameDist) ? b : a, NAME_RANGES[1]);
    // a stored traffic, crowd or police value never leaks into the classic game
    kept = storedWorld(saved);
    Object.assign(S, worldValues(saved, free));
  } catch { /* corrupt blob → keep defaults */ }
  S.v = SCHEMA;
  S.graphicsApi = RECOVERY ? 'webgl' : preferredApi;
  if (RECOVERY) {
    recoveryChoice = Object.fromEntries([...quality.keys, 'customBase', 'resScale'].map(k => [k, S[k]]));
    recoveryChoice.preset = automatic ? 'auto' : S.preset;
    Object.assign(S, PRESETS.low, { preset: 'low', resScale: .75, viewChunks: 1 });
  } else if (automatic) quality.start();
  // Keep Dev previews out of a regular player's saved graphics preferences.
  if (free) {
    savedClimate = { season: S.season, weather: S.weather };
    if (S.weather === 'snow') S.season = 'winter';
  }
}
function save() {
  try {
    localStorage.setItem(LS_KEY, JSON.stringify(quality.store({ ...forStorage(S, kept, free), ...savedClimate,
      graphicsApi: preferredApi, webglOptIn: preferredApi === 'webgl' }, recoveryChoice)));
  } catch { /* private mode etc. */ }
}

const el = (tag, cls, html) => {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (html !== undefined) e.innerHTML = html;
  return e;
};


export function initSettings(apply, proposeDay, graphics) {
  load();
  document.head.appendChild(el('style', '', '')).textContent = SETTINGS_CSS;

  // syncUI re-reads S into every control — one list of closures instead of a key→element
  // map, so preset picks (which rewrite eight keys at once) refresh everything in one call.
  const refreshers = [];
  const syncUI = () => { for (const f of refreshers) f(); };

  quality.onChange = key => { syncUI(); apply(S, key); };
  window.addEventListener('resize', () => quality.recheck());
  document.addEventListener('visibilitychange', () => quality.frame(null));
  function change(key, value) {
    if (quality.keys.includes(key)) {
      recoveryChoice = null;
      quality.pick('custom');
    }
    S[key] = value;
    if (key === 'resScale' && recoveryChoice) recoveryChoice.resScale = value;
    if (key === 'resScale' || key === 'globalIllumination') quality.recheck();
    save(); syncUI(); apply(S, key);
  }
  function pickPreset(name) {
    recoveryChoice = null;
    quality.pick(name);
    save(); syncUI(); apply(S, 'preset');
  }

  // <select> values are strings — recover the typed value (number/string) from the option
  // pair list instead of parsing, so 0.75 stays a number and 'medium' stays a string.
  function selectRow(key, label, options, onPick) {
    const row = el('label', 'atc-opt', `<span class="atc-opt-label">${label}</span>`);
    const sel = el('select');
    sel.name = key;
    for (const [v, text] of options) {
      const o = el('option', '', ''); o.value = String(v); o.textContent = text;
      sel.appendChild(o);
    }
    sel.addEventListener('change', () => {
      const pair = options.find(([v]) => String(v) === sel.value);
      if (pair) (onPick || ((val) => change(key, val)))(pair[0]);
    });
    refreshers.push(() => { sel.value = key === 'preset' ? quality.choice : String(S[key]); });
    row.appendChild(sel);
    return row;
  }
  function climateRow(key, title, opts) {
    const row = selectRow(key, title, opts, value => {
      if (shared) return;
      // Regular profiles remember their preferred season underneath snow.
      if (!free && key === 'weather') S.weather = value;
      else Object.assign(S, climateChoice(S, key, value));
      if (!free) save();
      syncUI();
      apply(S, key);
    });
    refreshers.push(() => {
      const field = row.lastChild;
      field.disabled = shared;
      if (shared) field.value = roomClimate[key] ?? 'auto';
      else if (key === 'season' && S.weather === 'snow') field.value = 'winter';
      field.title = shared ? 'Ve společné hře mají všichni stejné počasí.' : '';
    });
    return row;
  }
  function climateRows() {
    return [
      climateRow('season', 'Roční období', [['auto', 'Podle data'], ['spring', 'Jaro'],
        ['summer', 'Léto'], ['autumn', 'Podzim'], ['winter', 'Zima']]),
      climateRow('weather', 'Počasí', [['auto', 'Proměnlivé'], ['clear', 'Jasno'],
        ['rain', 'Déšť'], ['fog', 'Mlha'], ['snow', 'Sníh']]),
    ];
  }
  function toggleRow(key, label) {
    const row = el('label', 'atc-opt', `<span class="atc-opt-label">${label}</span>`);
    const cb = el('input'); cb.type = 'checkbox';
    cb.name = key;
    cb.addEventListener('change', () => change(key, cb.checked));
    refreshers.push(() => { cb.checked = S[key]; });
    row.appendChild(cb);
    return row;
  }
  // a row that DOES something instead of holding a value: the listener is whoever
  // catches the window event (main.js), so this file needs to know nothing of it
  function actionRow(label, text, event) {
    const row = el('div', 'atc-opt', `<span class="atc-opt-label">${label}</span>`);
    const b = el('button', 'atc-set-act', text); b.type = 'button';
    // the dialog it opens takes the screen: this panel steps aside first
    b.addEventListener('click', () => { closePanel(); window.dispatchEvent(new CustomEvent(event)); });
    row.appendChild(b);
    return row;
  }
  function sliderRow(key, label) { // 0..1 range with a live % readout in the label
    const row = el('label', 'atc-opt');
    const lab = el('span', 'atc-opt-label', label);
    const out = el('output');
    lab.appendChild(out);
    const rng = el('input'); rng.type = 'range';
    rng.min = '0'; rng.max = '1'; rng.step = '0.05';
    rng.addEventListener('input', () => change(key, Number(rng.value)));
    refreshers.push(() => {
      rng.value = String(S[key]); out.textContent = Math.round(S[key] * 100) + '%';
    });
    row.append(lab, rng);
    return row;
  }

  // ---- panel DOM ----
  // Three TABS rather than one long scroll: the graphics list has grown to
  // sixteen rows and the game options were falling off the bottom of it, and
  // the dev tools have no business being in the same list as the volume
  // slider. Tabs also give the dev section somewhere to put a live readout
  // without it hovering over the game.
  const panel = el('div'); panel.id = 'atc-set';
  const head = el('div', 'atc-set-head', '<h2>Nastavení</h2>');
  const fullscreen = fullscreenControl();
  if (fullscreen) head.appendChild(fullscreen);
  const closeBtn = el('button', 'atc-set-close', '✕');
  head.appendChild(closeBtn);
  const tabs = el('div', 'atc-set-tabs');
  const body = el('div', 'atc-set-body');
  const pages = {};
  let devDay;
  function page(id, label) {
    const b = el('button', 'atc-set-tab', label);
    b.type = 'button'; b.dataset.tab = id;
    tabs.appendChild(b);
    const d = el('div', 'atc-set-page');
    d.dataset.tab = id;
    body.appendChild(d);
    pages[id] = d;
    b.addEventListener('click', () => showTab(id));
    return d;
  }
  function showTab(id) {
    devDay?.show(id === 'dev' && panel.classList.contains('atc-open'));
    for (const b of tabs.children) b.classList.toggle('on', b.dataset.tab === id);
    for (const k of Object.keys(pages)) pages[k].classList.toggle('on', k === id);
    // the campaigns page is filled by whoever knows the campaigns (main.js,
    // js/campaignmenu.js), fresh every time it is opened
    if (id === 'story') window.dispatchEvent(new CustomEvent('atc:campaigns', { detail: { box: pages.story, close: closePanel } }));
  }

  const gPage = page('gfx', 'Grafika');
  const hPage = page('game', 'Hra');
  page('story', 'Kampaně');
  const gGrid = el('div', 'atc-set-grid');
  const heading = title => el('h3', 'atc-set-h3', title);
  const detailNote = el('p', 'atc-set-ultra');
  const rangeNote = el('p', 'atc-set-scale');
  rangeNote.id = 'atc-detail-range';
  const trees = selectRow('treeDetailR', 'Detailní 3D stromy', rangeOptions(TREE_RANGES));
  const street = selectRow('streetDetailR', 'Vybavení ulic', rangeOptions(STREET_RANGES));
  for (const row of [trees, street]) row.lastChild.setAttribute('aria-describedby', rangeNote.id);
  const shadowSize = selectRow('shadowRes', 'Rozlišení stínů', [[1024, '1024 (rychlé)'],
    [2048, '2048'], [4096, '4096 (ostré)']]);
  refreshers.push(() => {
    const tier = streetQuality(S);
    detailNote.textContent = tier
      ? 'Fasády, střechy, předzahrádky a povrchy ulic podle místních dat. Detaily domů se načítají do '
        + tier.enter + ' m, nejvýš pro ' + tier.limit + ' domů najednou.'
      : 'Vysoká přidává detailní fasády, střechy, předzahrádky a povrchy ulic. Ultra načítá detaily domů i ve větší vzdálenosti.';
    shadowSize.lastChild.disabled = !S.shadows;
    rangeNote.textContent = 'Stromy až 220 m, značky, lavičky a zastávky až 600 m. '
      + 'Celkový dohled se nemění. V hustém lese nebo mlze může být dosah kratší.'
      + (S.streetDetailR > S.viewChunks * CHUNK ? ' Pro delší dosah vybavení zvyš celkový dohled.' : '')
      + (S.treeDetailR > 96 || S.streetDetailR > 385 ? ' Větší vzdálenost může snížit FPS.' : '');
  });
  const api = selectRow('graphicsApi', 'Vykreslování', [
    ['webgpu', 'WebGPU (výchozí)'], ['webgl', 'WebGL (experimentální)'],
  ], value => chooseApi(value));
  const gi = toggleRow('globalIllumination', 'Globální osvětlení');
  const giNote = el('p', 'atc-set-scale', 'Odrazy denního světla od okolních povrchů. Vyžaduje vržené stíny a může snížit FPS.');
  giNote.id = 'atc-gi-info';
  gi.lastChild.setAttribute('aria-describedby', giNote.id);
  refreshers.push(() => {
    const gpu = S.graphicsApi === 'webgpu';
    gi.style.display = giNote.style.display = gpu ? '' : 'none';
    gi.lastChild.disabled = !gpu || !S.shadows;
  });
  const apiInfo = el('p', 'atc-set-scale');
  apiInfo.id = 'atc-api-info';
  apiInfo.setAttribute('role', 'status');
  api.lastChild.setAttribute('aria-describedby', apiInfo.id);
  function chooseApi(value) {
    preferredApi = S.graphicsApi = value;
    save();
    syncUI();
    graphics?.select(value);
  }
  if (graphics) {
    graphics.onStatus = (message, failed) => {
      apiInfo.textContent = message;
      if (failed) {
        S.graphicsApi = 'webgl';
        syncUI();
      }
    };
    api.lastChild.disabled = !graphics.supported;
    graphics.select(S.graphicsApi);
  }
  const preset = selectRow('preset', 'Kvalita grafiky', QUALITY_OPTIONS, pickPreset);
  const status = el('p', 'atc-set-scale');
  status.id = 'atc-quality-status';
  preset.lastChild.setAttribute('aria-describedby', status.id);
  refreshers.push(() => { status.textContent = quality.description; });
  const reset = el('button', 'atc-set-act', 'Obnovit výchozí kvalitu a rozlišení');
  reset.type = 'button';
  reset.addEventListener('click', () => {
    recoveryChoice = null;
    S.resScale = AUTO_SCALE;
    quality.start(true);
    save(); syncUI(); apply(S, 'preset');
  });
  gGrid.append(
    preset, status,
    selectRow('resScale', 'Rozlišení obrazu', RESOLUTIONS),
    toggleRow('showFps', 'Zobrazit FPS, GPU a rozlišení'),
    heading('Dohled a detaily'),
    selectRow('viewChunks', 'Celkový dohled', [...(MOBILE ? [[1, 'Úsporný'], [2, 'Mobilní']] : []), [3, 'Krátký'], [4, 'Střední'],
      [5, 'Daleký'], [6, 'Nejdelší']]),
    selectRow('buildingR', 'Dohlednost 3D budov', [[80, '80 m'],
      [160, '160 m'], [280, '280 m'], [450, '450 m']]),
    trees, street, rangeNote,
    heading('Město a krajina'),
    toggleRow('streetDetails', 'Detailní ulice a domy'),
    toggleRow('facadeFx', 'Hloubka oken a patina fasád'),
    detailNote,
    selectRow('cloudDist', 'Dohlednost mraků', [['medium', 'Střední'],
      ['far', 'Daleko'], ['furthest', 'Nejdál']]),
    toggleRow('interiors', 'Přednačítat interiéry'),
    toggleRow('ortho', 'Letecký podklad (ČÚZK)'),
    toggleRow('groundDetail', 'Detail povrchů zblízka'),
    toggleRow('grass', 'Tráva (3D stébla)'),
    toggleRow('ao', 'Stíny v koutech (AO)'),
    heading('Světlo a efekty'),
    toggleRow('shadows', 'Vržené stíny'),
    shadowSize, gi, giNote,
    toggleRow('bloom', 'Záře světel'),
    toggleRow('rays', 'Sluneční paprsky'),
    toggleRow('flare', 'Odlesky slunce'),
    toggleRow('mblur', 'Rozmazání při pohybu'),
    heading('Prostředí'),
    ...climateRows(),
    heading('Pokročilé'),
    reset,
    api, apiInfo,
  );
  gPage.appendChild(gGrid);
  const hGrid = el('div', 'atc-set-grid');
  hGrid.append(
    ...(MOBILE ? [] : [toggleRow('mouseLook', 'Mouse look (kurzor v okně)')]),
    // Co-op: the name over a friend's head, and how far away it survives. The
    // labels are distances in the world's own terms — 120 m is the far side of
    // a square, 2 km is the next village.
    toggleRow('showNames', 'Jména hráčů nad hlavou'),
    toggleRow('chatter', 'Lidé ve městě mluví'),
    toggleRow('chatBubbles', 'Bubliny s textem'),
    toggleRow('chatVoice', 'Namluvené hlasy'),
    selectRow('nameDist', 'Dosah jmen', [[NAME_RANGES[0], 'Blízko (120 m)'],
      [NAME_RANGES[1], 'Střední (400 m)'], [NAME_RANGES[2], 'Daleko (900 m)'],
      [NAME_RANGES[3], 'Přes celé město (2 km)']]),
    sliderRow('volume', 'Hlasitost'),
    actionRow('Šatník', 'Otevřít', 'atc:closet'),
    actionRow('Vzhled postavy', 'Změnit…', 'atc:look'),
  );
  hPage.appendChild(hGrid);
  gPage.appendChild(el('p', 'atc-set-note', 'Když výkon zůstane 6 sekund pod 35 FPS, Auto zkusí snížit detaily '
    + 'nebo rozlišení o jeden stupeň. Pokud to nepomůže, změnu vrátí.'));
  gPage.appendChild(el('p', 'atc-set-note', '3D balkony a vchody fungují při každé kvalitě. '
    + 'Bez přednačítání se interiér načte až při příchodu ke dveřím.'));
  gPage.appendChild(el('p', 'atc-set-note', 'Ruční změny detailů a efektů se uloží jako „Vlastní“. '
    + 'Zvolená kvalita nemění rozlišení obrazu.'));
  // Login may arrive after the settings panel was built. Keep the regular
  // tabs and their listeners intact across changes of account.
  const regularRows = refreshers.length;
  function addDevTab() {
    devDay = makeDevDay(el, climateRows(), () => shared, resetClimate => {
      if (resetClimate) {
        S.season = S.weather = 'auto';
        syncUI();
      }
      apply(S, 'weather');
    }, proposeDay, () => roomClimate.season);
    refreshers.push(devDay.refresh);
    const w = el('div', 'atc-set-grid');
    for (const [k, label, rungs] of WORLD_ROWS) {
      const row = w.appendChild(selectRow(k, label, rungs)), sel = row.lastChild;
      refreshers.push(() => { sel.disabled = !free; });
    }
    page('dev', '🛠 Dev').append(devDay.section, el('h3', 'atc-set-h3', 'Provoz a lidé'), w, el('p', 'atc-set-note',
      'V multiplayeru mají všichni stejnou hustotu provozu, počet chodců a policejních hlídek.'));
  }
  if (isDevMode()) addDevTab();
  onDevModeChange(enabled => {
    if (enabled === !!pages.dev) return;
    if (free) kept = storedWorld(S);
    free = enabled && !shared;
    Object.assign(S, worldValues(kept, free));
    if (enabled) {
      if (free) {
        savedClimate = { season: S.season, weather: S.weather };
        if (S.weather === 'snow') S.season = 'winter';
      }
      addDevTab();
    } else {
      if (pages.dev.classList.contains('on')) showTab('gfx');
      devDay.show(false);
      devDay = null;
      pages.dev.remove();
      delete pages.dev;
      tabs.querySelector('[data-tab="dev"]').remove();
      refreshers.length = regularRows;
      if (!shared) {
        resetDevTime();
        Object.assign(S, savedClimate);
        savedClimate = null;
      }
    }
    syncUI();
    if (!shared) apply(S);
  });
  panel.append(head, tabs, body);
  showTab('gfx');

  const gear = el('button', '', '⚙️'); gear.id = 'atc-gear'; gear.title = 'Nastavení';
  const backdrop = el('div', 'atc-set-backdrop');
  document.body.append(gear, panel, backdrop);
  let outside = null;
  backdrop.addEventListener('pointerdown', e => {
    if (e.isPrimary && e.button === 0 && e.target === backdrop) outside = e.pointerId;
  });
  window.addEventListener('pointercancel', e => {
    if (outside === e.pointerId) outside = null;
  }, true);
  window.addEventListener('pointerup', e => {
    if (outside !== e.pointerId) return;
    outside = null;
    // Touch can implicitly capture the pointer on its original target.
    if (e.target === backdrop && document.elementFromPoint(e.clientX, e.clientY) === backdrop) closePanel();
  }, true);

  // body.dataset.panelOpen is the cross-module "a modal owns the mouse" flag — main reads
  // it to skip the pointer-lock re-grab on click, otherwise mouseLook would swallow the
  // very click meant for a checkbox.
  function openPanel() {
    panel.classList.add('atc-open'); document.body.dataset.panelOpen = '1';
    devDay?.show(pages.dev.classList.contains('on'));
    if (pages.story.classList.contains('on')) showTab('story');   // (its list may have changed since)
  }
  function closePanel() {
    devDay?.show(false);
    outside = null;
    // The next key may arrive before the browser blurs the hidden control.
    if (panel.contains(document.activeElement)) document.activeElement.blur();
    panel.classList.remove('atc-open');
    delete document.body.dataset.panelOpen;
  }
  gear.addEventListener('click', () =>
    panel.classList.contains('atc-open') ? closePanel() : openPanel());
  closeBtn.addEventListener('click', closePanel);
  window.addEventListener('atc:close-settings', closePanel);

  // Escape closes the panel — capture phase + stopPropagation so the game's own key
  // handling never sees the press that dismissed a modal. While pointer-locked the browser
  // consumes Escape to release the lock first, so the panel closes on the second press —
  // which is exactly the natural order (free the cursor, then dismiss the dialog).
  window.addEventListener('keydown', (e) => {
    if (e.key !== 'Escape' || !panel.classList.contains('atc-open')) return;
    e.stopPropagation();
    closePanel();
  }, true);

  resync = syncUI;
  syncUI();   // paint the loaded values into the controls before the first open
  return S;
}
