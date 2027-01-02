import { needsLandscape } from '../../mobile-screen.js';
import { initAudio } from '../../audio.js';
import { ease } from './cut.js';
import { CARDS } from './cards.js';
import { picture, reelLength } from './reel-cut.js';
import { attachReel } from './reel-source.js';
import { titles } from './overlay.js';
import { soundtrack } from './sound.js';
import { prepareMix } from './montage/mix.js';
import './film.css';
import './montage.css';
import './reel.css';

const effects = [[0,7.8], [7.8,14.4], [19.2,21.6]];
const suspended = () => document.hidden || needsLandscape;

// A single decoder owns the picture until the station. The existing
// instrumental and dialogue continue on the game's own volume bus.
export function startReel() {
  let loadStation;
  const ready = new Promise(resolve => { loadStation = resolve; });
  const control = new AbortController();
  const { signal } = control;
  const layer = document.createElement('div');
  layer.className = 'wf-montage wf-reel';
  layer.innerHTML = '<video muted playsinline disablepictureinpicture></video>' +
    '<div class="wf-montage-title" hidden></div><div class="wf-buffer" role="status">Načítám film…</div>' +
    '<button type="button" class="wf-resume" hidden>Pokračovat ve filmu</button>';
  const [video,card,info,resume] = layer.children;
  video.muted = true;
  video.playsInline = true;
  document.body.append(layer);
  const overlay = titles(skip, pause, false);
  overlay.root.classList.add('wf-reel-labels');
  overlay.root.hidden = true;
  const sound = soundtrack(true, false);
  const mix = prepareMix(signal, () => {});
  const reel = { sound, playing:true, skipped:false, dispose };
  let chapter, playingAudio = false, presented = false, blocked = false;
  let timer, message, raf, callback, previous = -1;
  function silence() {
    if (!playingAudio) return;
    playingAudio = false;
    sound.pause();
    sound.pauseScore();
    mix?.stop();
  }
  function pause() {
    clearTimeout(timer);
    clearTimeout(message);
    video.pause();
    silence();
  }
  function closeVideo() {
    if (signal.aborted) return;
    reel.playing = false;
    control.abort();
    cancelAnimationFrame(raf);
    if (callback != null) video.cancelVideoFrameCallback(callback);
    pause();
    overlay.dispose();
    mix?.dispose();
    video.removeAttribute('src');
    video.load();
    layer.remove();
  }
  function dispose() {
    closeVideo();
    sound.dispose();
  }
  function skip() {
    if (!presented || suspended() || signal.aborted) return;
    reel.skipped = true;
    closeVideo();
    loadStation(reel);
  }
  function failed() {
    if (signal.aborted) return;
    // Before the first picture the original film is a safe fallback.
    // Once underway never turn a truncated transfer into a completed film.
    if (!presented) {
      dispose();
      loadStation(null);
      return;
    }
    pause();
    blocked = true;
    info.hidden = false;
    info.textContent = 'Film se nepodařilo načíst.';
    resume.hidden = false;
    resume.textContent = 'Načíst znovu';
    resume.onclick = () => location.reload();
  }
  function waiting() {
    if (signal.aborted || suspended() || blocked) return;
    silence();
    clearTimeout(message);
    clearTimeout(timer);
    message = setTimeout(() => { info.hidden = false; }, 650);
    timer = setTimeout(failed, 20000);
  }
  function play() {
    if (suspended() || signal.aborted || blocked) return;
    waiting();
    video.play().catch(error => {
      if (suspended() || signal.aborted || error.name === 'AbortError') return;
      if (error.name !== 'NotAllowedError') return failed();
      pause();
      info.hidden = true;
      resume.hidden = false;
    });
  }
  function frame(time) {
    if (signal.aborted || blocked || suspended() || video.paused) return;
    if (time === previous && playingAudio) return;
    previous = time;
    clearTimeout(message);
    clearTimeout(timer);
    timer = setTimeout(failed, 20000);
    info.hidden = resume.hidden = true;
    if (!playingAudio) {
      if (presented) sound.resumeScore();
      else sound.startScore();
      playingAudio = true;
    }
    presented = true;
    overlay.root.hidden = false;
    const {name,shot,local,count} = picture(time);
    if (chapter !== name) {
      chapter = name;
      sound.pause();
      mix?.stop();
      card.hidden = true;
      layer.dataset.chapter = shot.chapter ?? '';
      if (shot.chapter != null || shot.after) overlay.insert(name,true);
      // Let the decoder buffer the opening before fetching the station.
      if (time >= 8.7) loadStation(reel);
    }
    if (shot.chapter != null) {
      const n = shot.chapter;
      const duration = count/60;
      const opacity = ease(local,0,n ? .12 : .16) * (n ? 1-ease(local,duration-.16,duration) : 1);
      video.style.opacity = opacity;
      const i = Math.round(local*60);
      const title = CARDS[n].find(c => i >= c.from && i < c.end);
      if (title) {
        if (card.hidden) card.innerHTML = title.html;
        const age = i-title.from;
        card.style.opacity = opacity * Math.min(1,age/12,(title.end-1-i)/15);
        card.style.transform = 'translateX(' + (-.36 * Math.max(0,1-age/22)**2) + 'em)';
      }
      card.hidden = !title;
      const [from,end] = effects[n];
      if (from+local < end && mix?.ready()) mix.sync(from+local,end);
    } else {
      video.style.opacity = 1;
      if (shot.after) {
        if (name === 'hockey') overlay.cheer(local);
        sound.syncInsert(name,local);
      } else {
        const t = shot.start + local;
        overlay.show(t,name,true);
        sound.sync(t);
      }
    }
  }
  function watch() {
    if (signal.aborted) return;
    if (video.requestVideoFrameCallback) {
      callback = video.requestVideoFrameCallback((_,data) => { frame(data.mediaTime); watch(); });
    } else raf = requestAnimationFrame(() => { if (video.readyState >= 2) frame(video.currentTime); watch(); });
  }
  function visibility() {
    if (suspended()) pause();
    else play();
  }
  document.addEventListener('visibilitychange',visibility,{signal});
  document.addEventListener('atc:orientation',visibility,{signal});
  window.addEventListener('keydown',event => {
    if (event.metaKey || event.ctrlKey || event.altKey || event.target === resume) return;
    event.stopImmediatePropagation();
    if (event.key === 'Escape' || event.code === 'Space') {
      event.preventDefault();
      if (!event.repeat) skip();
    }
  },{capture:true,signal});
  resume.onclick = () => { initAudio(); play(); };
  video.addEventListener('waiting',waiting,{signal});
  video.addEventListener('error',failed,{signal});
  video.addEventListener('ended',() => {
    if (!presented || video.currentTime < reelLength-.15) return failed();
    closeVideo();
    loadStation(reel);
  },{signal});
  try {
    attachReel(video,signal,failed);
    watch();
    play();
  } catch { failed(); }
  return ready;
}
