// Both pickers and the fitting mirror share a WebGPU portrait. There is one
// device per open stage. Thumbnails reuse its pipeline and a small canvas.
import { avatar, retainHi, releaseHi } from './avatars.js';
import { encodeLook } from './appearance.js';
import { freePortrait } from './free-portrait.js';
import { faceBank, matchesFace } from './face-geometry.js';

export function makeStage(canvas,{fitting=false}={}) {
  const Controller = canvas.ownerDocument?.defaultView?.AbortController ?? AbortController;
  const controller = new Controller();
  const { signal } = controller;
  const cache = new Map(), pending = new Map();
  let renderer, code, worn, face = false, drawing = false, frame;
  function failed() {
    if (signal.aborted) return;
    controller.abort();
    const status = document.createElement('p');
    status.className = 'fp-status atc-cr-error';
    status.setAttribute('role','status');
    status.textContent = 'Náhled WebGPU není dostupný.';
    canvas.parentElement?.replaceChildren(status);
  }
  function show() {
    if (code) renderer?.show(code,face,worn);
  }
  freePortrait(canvas,signal,failed,!fitting).then(api => {
    if (!api || signal.aborted) return;
    renderer = api;
    show();
    schedule();
  }).catch(failed);

  function schedule() {
    if (!drawing && renderer && pending.size && !signal.aborted) {
      drawing = true;
      frame = requestAnimationFrame(next);
    }
  }
  async function next() {
    const [key,job] = pending.entries().next().value;
    const av = avatar(job.id);
    try {
      if (!av || !job.button.isConnected) return;
      const wait = retainHi(av);
      try {
        av.selectStreet?.();
        if (wait || av.streetWait) await Promise.all([wait,av.streetWait]);
        if (signal.aborted || !job.button.isConnected) return;
        const url = await renderer.thumbnail(encodeLook({body:job.id,preset:job.preset}), job.mode === 'face');
        if (signal.aborted || !url) return;
        cache.set(key,url);
        job.button.style.backgroundImage = 'url(' + url + ')';
      } finally {
        // The thumbnail is cached as an image. Rapid paging should not pin
        // sixty 2K atlases for the street's full half-minute grace period.
        releaseHi(av, 1500);
      }
    } catch {
      // A single unavailable portrait must leave the named choice usable.
    } finally {
      pending.delete(key);
      drawing = false;
      schedule();
    }
  }
  signal.addEventListener('abort', () => {
    cancelAnimationFrame(frame);
    pending.clear();
    cache.clear();
  }, {once:true});
  return {
    rewind(previous, duration) { renderer?.rewind(previous, duration); },
    async canShape(id) {
      const bank = await faceBank(id);
      const av = avatar(id);
      return !signal.aborted && !!av && matchesFace(av.geometry,bank?.[av.geometry.userData.hgLevel])
        && (!av.streetGeometry || matchesFace(av.streetGeometry,bank?.[1]))
        && (!av.nearGeometry || matchesFace(av.nearGeometry,bank?.[0]));
    },
    setLook(look) {
      code = typeof look === 'string' ? look : encodeLook(look);
      worn = fitting ? look?.worn : undefined;
      show();
    },
    focus(mode) { face = mode === 'torso' ? mode : mode === 'face'; show(); },
    thumb(button,id,mode,preset) {
      const key = mode + ':' + id + ':' + (preset ?? '');
      if (cache.has(key)) button.style.backgroundImage = 'url(' + cache.get(key) + ')';
      else if (!signal.aborted) {
        const job = pending.get(key);
        if (job) job.button = button;
        else pending.set(key,{button,id,mode,preset});
        schedule();
      }
    },
    dispose() { controller.abort(); },
  };
}
