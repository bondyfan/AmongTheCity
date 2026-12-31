import { finalePanel } from './organizer-panel.js';
import { ceremony } from './organizer-ceremony.js';
import { beginCityReveal, markReveal, clearReveal, veil } from './organizer-reveal.js';
import './organizer-finale.css';

export { beginCityReveal };

// Integration: finish/interrupt starter audio, keep both race cars until
// dispose. Call update in visible seconds and compose AFTER the usual rig.
// onContinue returns false on a rejected return, otherwise the destination
// calls beginCityReveal once it has a first real frame at FINISH. A reload
// must cover the initial splash too (see organizer-reveal.js). A synchronous
// dispose inside any callback is safe. Only the integrator settles the bet.
export function createOrganizerFinale({scene,world,game,camera,playerCar,rivalCar,result,onRetry,onLeave,onContinue}) {
  const won=result?.outcome==='win';
  const reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
  let disposed=false, busy=false, film, curtain, exitTime=0, shown=false;
  const panel=finalePanel(result,{
    retry:stake=>invoke(onRetry,stake)===true,
    leave:()=>invoke(onLeave),
    skip:finishFilm,
    proceed,
  });

  function invoke(fn,...args) {
    if (busy || disposed) return false;
    busy=true;
    try {
      const ok=fn(...args);
      if (ok===false) busy=false;
      return ok;
    } catch (error) {
      console.warn('[Dubina] Návrat ze závodu',error);
      busy=false;
      return false;
    }
  }
  function finishFilm() {
    if (disposed || shown) return;
    shown=true;
    try { film?.finish(); }
    catch (error) {
      console.warn('[Dubina] Konec scény',error);
      film?.dispose();
      film=null;
    } finally { panel.show(); }
  }
  function proceed() {
    if (disposed || busy || curtain) return;
    exitTime=0;
    curtain=veil();
    panel.hide();
    if (reduced) leaveRace();
  }
  function leaveRace() {
    curtain.cover(1);
    markReveal();
    if (invoke(onContinue)!==false) return;
    clearReveal();
    if (!disposed) {
      curtain.remove();
      curtain=null;
      panel.show('Návrat se nezdařil. Zkus to znovu.');
    }
  }
  function safeShot(fn) {
    try { fn(); }
    catch (error) {
      console.warn('[Dubina] Dojezd',error);
      film?.dispose();
      film=null;
      finishFilm();
    }
  }

  if (won) safeShot(()=>{
    film=ceremony({scene,world,game,camera,playerCar,rivalCar,result,reduced,caption:panel.caption});
  });
  else finishFilm();
  return {
    update(dt) {
      if (disposed || busy || !(dt>0) || document.hidden) return;
      if (shown && !won) return panel.update(dt);
      dt=Math.min(.1,dt);
      if (curtain) {
        exitTime+=dt;
        curtain.cover(exitTime/.92);
        if (exitTime>=.92) leaveRace();
      } else if (film && !shown) safeShot(()=>{
        if (film.update(dt)) finishFilm();
      });
    },
    compose(view=camera) {
      if (disposed || !film) return;
      safeShot(()=>film.compose(view,reduced ? 0 : Math.min(1,exitTime/.92)));
    },
    dispose() {
      if (disposed) return;
      disposed=true;
      panel.dispose();
      film?.dispose();
      curtain?.remove();
    },
  };
}
