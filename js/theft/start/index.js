import { el, makePanel } from '../../panel.js';
import { needsLandscape } from '../../mobile-screen.js';
import { createMechanism, inZone, interrupt, press, release, tick } from './mechanism.js';
import { bindControls } from './controls.js';
import { padView, tileView } from './instruments.js';
import { instrumentSound } from './sound.js';
import { skin } from './style.js';

const titles = {dial:'Setrvačník', pulse:'Pulzní startér', tiles:'Dekodér'};
const feedback = { dial:'Západka drží', pulse:'Pulz zachycen', tiles:'Dráha spojena' };

/** A self-contained, live-world cabin challenge. The caller owns all car,
 * equipment and crime state. Only an explicit false from onMistake aborts. */
export function openStartGame(options = {}) {
  const { carName, onMistake, onFinish } = options;
  const slow = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const s = createMechanism({ ...options, slow });
  const title = titles[s.mode];
  const previous = document.activeElement;
  const events = new AbortController();
  const sound = instrumentSound();
  let frame, last, closed = false, outcome = 'cancel';
  const panel = makePanel({ title, onClose() {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(frame);
    events.abort();
    unbind();
    sound.stop();
    panel.root.remove();
    if (previous?.isConnected && !document.body.dataset.panelOpen) previous.focus?.({preventScroll:true});
    onFinish?.(outcome);
  } });
  const { root, card, sub, body } = panel;
  root.classList.add('atc-start');
  root.dataset.mode = s.mode;
  root.append(el('style', '', skin));
  card.setAttribute('aria-label', [title,carName].filter(Boolean).join(', '));
  card.tabIndex = -1;
  if (carName) card.querySelector('h2').append(el('span', 'ats-car', carName));
  const stage = el('span');
  const lamps = el('span', 'ats-lights');
  lamps.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < s.total; i++) lamps.append(el('i'));
  sub.append(stage, lamps);
  const strip = el('div', 'ats-instruction');
  const message = el('span', 'ats-message');
  const count = el('span', 'ats-count');
  strip.id = 'ats-guidance';
  strip.setAttribute('role','status');
  strip.setAttribute('aria-atomic','true');
  card.setAttribute('aria-describedby', strip.id);
  strip.append(message, count);
  body.append(strip);
  const view = s.mode === 'tiles' ? tileView(body,s,count) : padView(body,s);

  let previousState, notch = -1, wasInZone = false;
  function paint() {
    const hint = view.render();
    const ready = s.phase === 'ready';
    const zone = ready && s.mode !== 'tiles' && inZone(s);
    if (zone && !wasInZone) sound.play('zone');
    wasInZone = zone;
    const key = [s.phase, s.round, zone, hint].join('/');
    if (s.held != null) {
      const current = Math.floor(s.value * 10);
      if (notch >= 0 && current !== notch) sound.play('tick');
      notch = current;
    } else notch = -1;
    if (previousState === key) return;
    previousState = key;
    root.dataset.zone = String(zone);
    root.dataset.phase = s.phase;
    stage.textContent = (s.round + 1) + ' / ' + s.total;
    sub.setAttribute('aria-label', `Krok ${s.round + 1} z ${s.total}`);
    const ok = s.phase === 'hit' || s.phase === 'success';
    for (const [i, lamp] of [...lamps.children].entries()) {
      lamp.className = i < s.round || (i === s.round && ok) ? 'ats-ok' : i === s.round ? 'ats-now' : '';
    }
    message.textContent = ready ? hint : s.phase === 'error' ? s.reason :
      s.phase === 'success' ? 'Start připraven' : feedback[s.mode];
  }
  function finish(result) {
    if (closed) return;
    outcome = result;
    panel.close();
  }
  function update(event) {
    if (closed) return;
    if (event?.finished) return finish('success');
    if (event?.sound) sound.play(event.sound);
    if (event?.severity != null) {
      try {
        if (onMistake?.({ severity:event.severity }) === false) return finish('fail');
      } catch (error) {
        finish('fail');
        throw error;
      }
    }
    if (!closed) paint();
  }
  const unbind = bindControls(panel, s, view.buttons, {
    press(i) { update(press(s,i)); },
    release() { update(release(s)); },
    interrupt() { interrupt(s); paint(); },
    resetClock() { last = undefined; },
  }, events.signal);
  function animate(now) {
    if (closed) return;
    // Judge the visible hand, not wall time missed while the city streamed.
    const dt = last == null ? 0 : Math.min(.09,Math.max(0,(now-last)/1000));
    last = now;
    if (!needsLandscape && !document.hidden && document.hasFocus()) {
      const event = tick(s,dt);
      if (event || s.mode === 'pulse' || s.held != null) update(event);
    }
    if (!closed) frame = requestAnimationFrame(animate);
  }
  panel.open();
  paint();
  card.focus({preventScroll:true});
  frame = requestAnimationFrame(animate);
  return { card, close() { finish('cancel'); } };
}
