import { ease } from './cut.js';
import { prepareMix } from './montage/mix.js';

// In/out seconds in the compact reel and the original effects bank.
// Desktop chapters each start at zero but keep the same sound cues.
const CUT = [[0,8.7,0,7.8], [8.7,15.3,7.8,14.4], [15.3,17.7,19.2,21.6]];
const CHAPTER = CUT.map(([start,end,from,to]) => [0,end-start,from,to]);
const QHD = [
  new URL('./montage/kratky/Strih-1-1440.mp4', import.meta.url),
  new URL('./montage/kratky/Strih-2-1440.mp4', import.meta.url),
  new URL('./montage/kratky/Strih-3-1440.mp4', import.meta.url),
];
const HD = new URL('./montage/kratky/Strih-720.mp4', import.meta.url);
const SD = new URL('./montage/kratky/Strih-480.mp4', import.meta.url);

function quality(mobile, reduced) {
  const net = globalThis.navigator?.connection;
  if (reduced || net?.saveData) return null;
  // The Internet estimate can be below 2 Mb/s even for files on this Mac.
  // The real buffered range is still required on every connection.
  if (['localhost', '127.0.0.1', '[::1]'].includes(HD.hostname)) return mobile ? SD : QHD;
  if (net?.downlink < 2 || /^(slow-)?2g$/.test(net?.effectiveType)) return null;
  if (mobile || net?.downlink < 5 || net?.effectiveType === '3g') return SD;
  return net?.downlink < 8 ? HD : QHD;
}

function buffered(video, t, seconds = 2) {
  const ranges = video.buffered;
  for (let i = 0; i < ranges.length; i++) {
    if (ranges.start(i) <= t + .02 && ranges.end(i) >= t + seconds) return true;
  }
  return false;
}

export function createMontage({ mobile, reduced } = {}) {
  let reel = quality(mobile, reduced);
  let cuts = reel === QHD ? CHAPTER : CUT;
  const abort = new AbortController();
  let video, layer, mix, requested = -1, active = -1, styled = !import.meta.env;
  let compactUrl, loadingCompact = false;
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

  // The host can return a full 200 response even for a byte range. On such
  // a stream Chrome seeks to zero between chapters despite a full buffer.
  // Give the one compact file a seekable source. The three large desktop
  // files start at zero and continue streaming directly.
  async function loadCompact() {
    loadingCompact = true;
    try {
      const response = await fetch(reel, { signal:abort.signal });
      if (!response.ok) return dispose();
      const blob = await response.blob();
      if (abort.signal.aborted) return;
      compactUrl = URL.createObjectURL(blob);
      loadingCompact = false;
      cue();
    } catch { dispose(); }
  }

  function cue() {
    // The director queues the next chapter while the current one is
    // playing. Only switch the single decoder between chapters.
    if (!video || active !== -1 || abort.signal.aborted) return;
    if (reel !== QHD && !compactUrl && typeof URL.createObjectURL === 'function') {
      if (!loadingCompact) loadCompact();
      return;
    }
    const src = reel === QHD ? reel[requested].href : compactUrl ?? reel.href;
    if (video.src !== src) {
      video.src = src;
      video.load();
      return;
    }
    if (!video.readyState) return;
    const [start] = cuts[requested];
    if (Math.abs(video.currentTime - start) > .015) video.currentTime = start;
  }

  function prepare(index) {
    if (!reel || abort.signal.aborted || typeof document === 'undefined' ||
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
        video.onerror = () => {
          if (reel !== QHD || active !== -1 || abort.signal.aborted) return dispose();
          reel = HD;
          cuts = CUT;
          cue();
        };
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
      }
      cue();
    } catch { dispose(); }
  }

  function sync(t) {
    const [start, end, soundIn, soundOut] = cuts[active];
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
    if (active !== -1 || !video || loadingCompact || !styled || requested !== index || !mix?.ready() ||
        video.readyState < 3 || video.seeking || video.error ||
        Math.abs(video.currentTime - cuts[index][0]) > .02 || !buffered(video, cuts[index][0])) return false;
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
    if (video.ended || t >= cuts[active][1] - .012) return finish();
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
    if (compactUrl) URL.revokeObjectURL(compactUrl);
    video = layer = mix = null;
  }

  return { prepare, play, update, pause, dispose };
}
