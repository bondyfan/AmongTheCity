import { el, makePanel } from './panel.js';
import { clearVictory } from './mission-passed.js';
import { failureScore } from './mission-sound.js';
import { driftingStreet } from './mission-motion.js';

let current;
export const failureOpen = () => !!current?.panel;
export const failureLocked = () => !!current && current.phase !== 'resume';
export const failureSpeed = () => current?.speed ?? 1;

const floor = .003;
const ease = t => t >= 1 ? 1 : t*t*(3-2*t);
const speedUp = t => floor+(1-floor)*ease(t/.98);

export function clearFailure() {
  const old = current;
  current = null;
  old?.motion?.restore();
  old?.score.stop();
  old?.veil?.remove();
  old?.panel?.close();
  if (old && old.phase !== 'resume') old.cancel?.();
}

function resume(run) {
  run.phase = 'resume';
  run.time = 0;
  run.speed = floor;
  run.score.resume();
}

function invoke(run, action) {
  try { return action?.(); }
  catch (error) {
    console.warn('[mission] návrat', error);
    run.ctx?.hint?.('Návrat se nepodařil. Zkus misi znovu na místě.');
    clearFailure();
  }
}

function choose(run, repeat) {
  run.panel = null;
  const action = repeat ? run.retry : run.free;
  // Menus without a render loop (including an embedding host) must
  // still dispatch the choice exactly once.
  if (!run.ctx?.failureCamera) {
    current = null;
    run.score.stop();
    if (repeat) run.restore?.();
    action?.();
    return;
  }
  if (!repeat) {
    invoke(run,action);
    if (current === run) resume(run);
    return;
  }
  run.phase = 'rewind';
  run.time = 0;
  run.veil = el('div','kb-rewind panel');
  run.veil.append(el('span','','Zpět na začátek mise'));
  document.body.appendChild(run.veil);
}

// Called on visible frames only. Real seconds drive the camera, sounds,
// stream readiness and UI. The city clock resumes after the reveal.
export function failureFrame(dt) {
  const run = current;
  if (!run) return 1;
  run.motion?.restore();
  run.score.tick(dt);
  run.time += dt;
  const {ctx,time,phase,veil} = run;
  if (phase === 'resume') {
    run.speed = speedUp(time);
    if (time >= 1.17) {
      run.veil?.remove();
      current = null;
    }
    return run.speed;
  }
  if (phase === 'hold') {
    run.speed = floor+(1-floor)*Math.exp(-time*9);
    run.drift = (1-Math.exp(-time*9))/9 + .036*(1-Math.exp(-time/12));
    run.motion ??= driftingStreet(ctx);
  } else if (phase === 'rewind') {
    veil.style.opacity = ease(time/.42);
    run.speed = floor;
    run.drift *= Math.exp(-dt*7);
    if (time >= .45) {
      run.motion = null;
      run.phase = 'load';
      run.time = run.drift = 0;
      invoke(run,run.restore);
    }
  } else if (phase === 'load') {
    // At least two presented frames at the destination, even if its
    // tiles were in memory. A failed request must not lock input forever.
    if (time > .25 && ctx.failureReady()) {
      run.phase = 'opening';
      run.time = 0;
      const loaded = invoke(run,run.retry);
      Promise.resolve(loaded).then(() => { run.ready = true; }, err => {
        if (current !== run) return;
        console.warn('[mission] opakování',err);
        ctx.hint?.('Misi se nepodařilo načíst. Zkus ji znovu na místě.');
        clearFailure();
      });
    } else if (time > 30) {
      invoke(run,run.free);
      ctx.hint?.('Místo se nepodařilo načíst. Zkus misi znovu na místě.');
      clearFailure();
    }
  } else if (phase === 'opening' && run.ready) {
    run.phase = 'reveal';
    run.time = 0;
  } else if (phase === 'opening' && time > 30) {
    ctx.hint?.('Misi se nepodařilo načíst. Zkus ji znovu na místě.');
    clearFailure();
  } else if (phase === 'reveal') {
    veil.style.opacity = 1-ease(time/.54);
    if (time >= .62) {
      veil.remove();
      resume(run);
    }
  }
  if (current === run) ctx.failureCamera(dt,run.speed);
  return 0;
}

export function showFailureMotion() {
  const run = current;
  if (!run?.motion) return;
  // Let the accelerating physics catch up before taking off the visual
  // lead. A linear fade here would roll the wheels back on Continue.
  const blend = run.phase === 'resume' ? ease((run.time/.98)**2) : 0;
  run.motion.show(run.drift*(1-blend));
}

export function missionFailed(n, reason, { ctx, retry, free, detail, restore, cancel } = {}) {
  if (!globalThis.document?.body?.appendChild) return;
  clearFailure();
  clearVictory();
  ctx?.phone?.close();
  if (ctx?.worldMap?.open) ctx.worldMap.toggle(false);
  window.dispatchEvent(new Event('atc:close-settings'));
  ctx?.stopMissionInput?.();
  const label = n === 'garage' ? 'Zpátky u Vaška' : 'Mise ' + n;
  let repeat = false;
  const panel = makePanel({
    title:'Mise selhala', narrow:true,
    onClose() {
      panel.root.remove();
      if (current === run && run.panel) choose(run,repeat);
    },
  });
  const run = current = {panel, ctx, retry, free, restore, cancel,
    phase:'hold', time:0, speed:1, drift:0, score:failureScore()};
  panel.card.setAttribute('aria-label',label + ' · Mise selhala');
  panel.root.classList.add('kb-failure');
  panel.sub.textContent = label;
  const why = el('div','kb-failure-reason',reason || 'Misi se nepodařilo dokončit.');
  why.setAttribute('role','alert');
  panel.body.append(why);
  if (detail) panel.body.append(el('div','atc-pn-note',detail));
  const row = el('div','atc-pn-actions');
  const again = el('button','atc-btn','Opakovat misi');
  const leave = el('button','atc-btn ghost','Pokračovat ve volné hře');
  again.type = leave.type = 'button';
  again.addEventListener('click',() => {
    if (current !== run || !run.panel) return;
    repeat = true;
    panel.close();
  });
  leave.addEventListener('click',() => panel.close());
  row.append(again,leave);
  panel.body.append(row);
  panel.open();
  leave.focus({preventScroll:true});
}
