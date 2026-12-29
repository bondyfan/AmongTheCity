import { ease } from './cut.js';
import { prepareMix } from './montage/mix.js';

// Original edit at 30 fps. Keep one decoder and seek it during the live shots.
// The new picture reel holds the rain for 45 frames and omits the old chase.
// The last two columns locate the matching sounds in the original effects bank.
const CUT = [[0,8.7,0,7.8], [8.7,15.3,7.8,14.4], [15.3,17.7,19.2,21.6]];
const HD = new URL('./montage/kratky/Strih-720.mp4', import.meta.url);
const SD = new URL('./montage/kratky/Strih-480.mp4', import.meta.url);

function quality(mobile, reduced) {
  const net = globalThis.navigator?.connection;
  if (reduced || net?.saveData) return null;
  // The Internet estimate can be below 2 Mb/s even for files on this Mac.
  // The real buffered range is still required on every connection.
  if (['localhost', '127.0.0.1', '[::1]'].includes(HD.hostname)) return mobile ? SD : HD;
  if (net?.downlink < 2 || /^(slow-)?2g$/.test(net?.effectiveType)) return null;
  return mobile || net?.downlink < 5 || net?.effectiveType === '3g' ? SD : HD;
}

function buffered(video, t, seconds = 2) {
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= t + .02 && ranges.end(i) >= t + seconds) return true;
  }
  return false;
}

export function createMontage({ mobile, reduced } = {}) {
  const url = quality(mobile, reduced);
  const abort = new AbortController();
  let video, layer, mix, requested = -1, active = -1, styled = !import.meta.env;
  let paused = false, playing = false, attempt = 0, lastTime, stalled, stamp, firstTime;

  let onPicture, frameHandle, shownTime;
  function cancelFrame() {
    if (frameHandle != null) video?.cancelVideoFrameCallback?.(frameHandle);
    frameHandle = null;
  }

  // Playing and currentTime can advance with no decoded picture on screen.
  // On supporting browsers use the timestamp submitted to the compositor.
  function watchFrame() {
    if (frameHandle != null || !video?.requestVideoFrameCallback) return;
    const id = attempt;
    frameHandle = video.requestVideoFrameCallback((now, frame) => {
      if (id !== attempt) return;
      frameHandle = null;
      if (active < 0 || paused || document.hidden) return;
      if (playing && !video.seeking && video.readyState >= 2) {
        shownTime = frame.mediaTime;
        sync(shownTime);
      }
      if (active >= 0 && !paused) watchFrame();
    });
  }

  function cue() {
    if (!video?.readyState || active !== -1) return;
    const [start] = CUT[requested];
    if (Math.abs(video.currentTime - start) > .015) video.currentTime = start;
  }

  function prepare(index) {
    if (!url || abort.signal.aborted || typeof document === 'undefined' ||
        !Number.isInteger(index) || index < 0 || index > 2) return;
    requested = index;
    try {
      mix ??= prepareMix(abort.signal, dispose);
      if (!video) {
        if (import.meta.env) import('./montage.css').then(() => { styled = true; }, dispose);
        layer = document.createElement('div');
        layer.className = 'wf-montage';
        layer.setAttribute('aria-hidden', 'true');
        video = document.createElement('video');
        video.muted = video.playsInline = video.disablePictureInPicture = true;
        video.preload = 'auto';
        video.onerror = dispose;
        video.onloadedmetadata = cue;
        video.onwaiting = () => {
          // Chrome can emit waiting/playing pairs while attaching a fully
          // buffered decoder. Do not retrigger its effects on those events.
          if (active === -1 || buffered(video, video.currentTime, .12)) return;
          playing = false;
          cancelFrame();
          mix.stop();
        };
        video.onseeked = video.onplaying = () => {
          if (active === -1 || paused || video.paused || video.seeking || video.readyState < 3) return;
          if (firstTime != null) {
            // A busy renderer can delay the very first playing event while
            // the decoder advances behind black. Recover the opening beat
            // once, before showing any frame or starting the effects.
            const start = firstTime;
            firstTime = null;
            stamp = performance.now();
            stalled = 0;
            if (video.currentTime > start + .06) {
              video.currentTime = start;
              return;
            }
          }
          playing = true;
          if (video.requestVideoFrameCallback) watchFrame();
          else sync(video.currentTime);
        };
        layer.append(video);
        video.src = url.href;
        video.load();
      }
      cue();
    } catch { dispose(); }
  }

  function sync(t) {
    const [start, end, soundIn, soundOut] = CUT[active];
    if (t <= start || t >= end || !layer.isConnected || document.hidden) return;
    const fade = active === 0 ? 1 : 1 - ease(t, end - .16, end);
    video.style.opacity = ease(t, start, start + (active === 0 ? .16 : .12)) * fade;
    onPicture?.();
    const audioTime = soundIn + Math.max(0, t - start);
    if (audioTime < soundOut && mix.ready()) {
      try { mix.sync(audioTime, soundOut); } catch { dispose(); }
    }
  }

  function resume() {
    const id = ++attempt;
    paused = playing = false;
    stalled = 0;
    stamp = performance.now();
    firstTime = lastTime = shownTime = video.currentTime;
    // Take the layer immediately. Start the media clock after the director
    // has released the outgoing set and submitted this frame to WebGPU.
    queueMicrotask(() => {
      if (id !== attempt) return;
      stamp = performance.now();
      try {
        watchFrame();
        video.play()?.catch(() => { if (id === attempt) dispose(); });
      } catch { dispose(); }
    });
    return true;
  }

  function play(index, visible) {
    if (active !== -1 || !video || !styled || requested !== index || !mix?.ready() ||
        video.readyState < 3 || video.seeking || video.error ||
        Math.abs(video.currentTime - CUT[index][0]) > .02 || !buffered(video, CUT[index][0])) return false;
    active = index;
    onPicture = visible;
    layer.dataset.chapter = index;
    video.style.opacity = 0;
    document.body.append(layer);
    return resume();
  }

  function pause() {
    ++attempt;
    cancelFrame();
    paused = true;
    playing = false;
    video?.pause();
    mix?.stop();
  }

  function finish() {
    ++attempt;
    cancelFrame();
    onPicture = null;
    video.pause();
    layer.remove();
    mix.stop();
    playing = false;
    const queued = requested !== active;
    active = -1;
    if (queued) cue();
    return false;
  }

  function update(dt) {
    if (active === -1) return false;
    if (document.hidden) { if (!paused) pause(); return true; }
    const t = video.currentTime, now = performance.now();
    if (video.ended || t >= CUT[active][1] - .012) return finish();
    if (paused) return resume();
    // A throttled game step may be much shorter than the network interruption.
    const elapsed = (now - stamp) / 1000;
    stamp = now;
    const pictureTime = video.requestVideoFrameCallback ? shownTime : t;
    stalled = pictureTime > lastTime ? 0 : stalled + (elapsed > 0 ? elapsed : dt || 0);
    lastTime = pictureTime;
    if (stalled > .55 || !mix.ready()) { dispose(); return false; }
    if (stalled > .08) mix.stop();
    else if (playing && !video.requestVideoFrameCallback) sync(t);
    return active !== -1;
  }

  function dispose() {
    if (abort.signal.aborted) return;
    abort.abort();
    ++attempt;
    cancelFrame();
    onPicture = null;
    active = -1;
    mix?.dispose();
    if (video) {
      video.onerror = video.onloadedmetadata = video.onwaiting = video.onseeked = video.onplaying = null;
      video.pause();
      video.removeAttribute('src');
      video.load();
      layer.remove();
    }
    video = layer = mix = null;
  }

  return { prepare, play, update, pause, dispose };
}
