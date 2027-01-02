// The menu can run without a world, a 3D renderer, or a character catalogue.
import { initAudio, audioGraph, setVolume } from './audio.js';
import { MOBILE } from './mobile.js';
import { needsLandscape, waitForLandscape } from './mobile-screen.js';
import { showMenu, welcomeChoice } from './menu.js';
import { stopPreview } from './menu-film.js';
import { initWebApp } from './webapp.js';
import { initSettings, getSettings } from './settings.js';
import { restoreAccount } from './account.js';
import { soloKey, soloStore } from './account-saves.js';
import { freeSlot } from './free-slots.js';
import { arrivalChoice } from './regionboot.js';
import { resumeVisit, welcomeRoute, welcomeStore } from './welcome/return.js';
import { freeFilm } from './welcome/free-menu.js';
import { arrival, regionId, regionKey } from './regions.js';
import { reduceMotion } from './welcome/film/cut.js';
import { resumeMemory } from './welcome/memories/index.js';
import { fillCampaigns } from './campaignmenu.js';
import { loading } from './loading/screen.js';
import { paintBeforeWork } from './loading/mobile-start.js';

// The first gesture usually happens before the world module exists.
window.addEventListener('pointerdown', initAudio, {capture: true, once: true});
window.addEventListener('keydown', initAudio, {capture: true, once: true});
// iOS can require a completed tap to resume audio after an interruption.
if (MOBILE) window.addEventListener('touchend', () => {
  if (!audioGraph()) initAudio();
}, {capture: true, passive: true});

// Settings are live in the menu. Connect their world effects once, on entry.
function menuSettings() {
  let runtime;
  const graphics = {
    supported: !!navigator.gpu,
    select: api => runtime?.graphics.select(api),
  };
  initSettings((settings, key) => {
    if (runtime) runtime.apply(settings, key);
    else if (key === 'volume') setVolume(settings.volume);
  }, (...args) => runtime?.proposeDay(...args), graphics);
  setVolume(getSettings().volume);
  const campaigns = event => fillCampaigns(event.detail.box, { inGame:false }, {});
  window.addEventListener('atc:campaigns', campaigns);
  return (apply, proposeDay, renderer) => {
    window.removeEventListener('atc:campaigns', campaigns);
    runtime = { apply, proposeDay, graphics:renderer };
    renderer.onStatus = graphics.onStatus;
    return renderer.select(getSettings().graphicsApi);
  };
}

function playLoadingMusic() {
  const music = document.getElementById('loading-music');
  music.volume = getSettings().volume ?? 0.8;
  music.play().catch(() => {});
}

function firstFilm(choice) {
  if (choice.mode !== 'single' || !choice.freeroam || arrival() || regionId() !== 'cz') return false;
  if (choice.welcome) {
    const store = welcomeStore();
    const { state } = store.peek();
    return store.key === choice.welcomeOwner && (choice.restartFree || !state.welcome ||
      (state.welcome.phase === 'film' && state.freeCharacter?.initial));
  }
  const mode = freeFilm(choice, regionId(), arrival());
  if (!mode || choice.freeOwner !== soloKey(freeSlot(choice.freeId))) return false;
  if (mode === 'replay') return true;
  const store = soloStore(regionKey(freeSlot(choice.freeId)));
  const { state, reason } = store.peek();
  return choice.restartFree || reason === 'empty' || state.freeCharacter?.initial;
}

let reel;
async function launch() {
  const restoring = restoreAccount();
  initWebApp();
  const connectSettings = menuSettings();
  let choice = arrivalChoice();
  if (choice || history.state?.welcomeRace || history.state?.kubaMemory) await restoring;
  if (!choice && history.state?.kubaMemory) {
    choice = resumeMemory();
    if (choice) initAudio();
  }
  if (!choice && history.state?.welcomeRace && !location.hash) {
    choice = resumeVisit();
    if (choice?.mode==='single' && choice.freeroam && !choice.freeName)
      choice.freeName=soloStore(freeSlot(choice.freeId)).peek().state.freeCharacter?.name;
    if (!choice && welcomeRoute()==='resume') choice=welcomeChoice();
    // A resumed document has no menu click. Keep the gesture listeners
    // above for browsers that require another tap to resume sound.
    if (choice?.mode==='single') initAudio();
  }
  if (choice?.mode!=='single') document.documentElement.classList.remove('db-returning');
  if (needsLandscape) await waitForLandscape();
  if (!choice) choice = await showMenu(playLoadingMusic);

  if (needsLandscape) await waitForLandscape();
  if (getSettings().graphicsApi === 'webgpu' && navigator.gpu && !reduceMotion() && firstFilm(choice)) {
    stopPreview();
    try {
      const { startReel } = await import('./welcome/film/reel.js');
      document.getElementById('loading-music')?.pause();
      reel = await startReel(choice);
    } catch (error) { console.warn('[welcome film] video', error); }
    if (!reel) playLoadingMusic();
  }
  loading.enter(choice);
  await paintBeforeWork();
  // Start fetching the selected renderer alongside the game. GraphicsApi
  // owns device creation and reports failures when it awaits the import.
  if (getSettings().graphicsApi === 'webgpu' && navigator.gpu)
    import('./webgpu/renderer.js').catch(() => {});
  const { startGame } = await import('./main.js');
  loading.step('code');
  await startGame(choice, playLoadingMusic, connectSettings, reel);
}

launch().catch(error => {
  reel?.dispose();
  stopPreview();
  document.getElementById('loading-music')?.pause();
  loading.fail(error);
  console.error(error);
});
