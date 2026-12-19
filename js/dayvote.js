import { el } from './panel.js';
import { nowMs, setRoomClock } from './worldclock.js';

export const seasonNames = { auto: 'Podle data', spring: 'Jaro', summer: 'Léto', autumn: 'Podzim', winter: 'Zima' };
const results = {
  rejected: 'Návrh zamítnut. Svět zůstává beze změny.',
  timeout: 'Čas vypršel. Návrh neprošel.',
  membership: 'Složení hráčů se změnilo. Hlasování zrušeno.',
  busy: 'Jiný návrh měl přednost.',
  accepted: 'Všichni souhlasili. Změna platí.',
};
function description(poll) {
  if (poll.kind === 'season') return 'Roční období · ' + seasonNames[poll.value];
  const pad = n => String(n).padStart(2, '0');
  return 'Čas v Česku · ' + pad(Math.floor(poll.value / 60)) + ':' + pad(poll.value % 60);
}

// A native modal keeps the vote above settings, the map and loading screens
// without closing or confirming any of them.
export function installDayVote(net, seasonChanged, notify) {
  let day, dialog, timer, dismissed, answered, count, remaining;
  function close() {
    clearInterval(timer);
    dialog?.close();
    dialog?.remove();
    dialog = null;
  }

  function dismiss() {
    const poll = day.poll;
    dismissed = poll.id;
    if (answered !== poll.id && !poll.yes.includes(net.uid()) && nowMs() < poll.until)
      net.voteDay(poll.id, false);
    close();
  }

  window.addEventListener('keydown', e => {
    if (!dialog) return;
    e.stopImmediatePropagation();
    if (e.key === 'Escape') { e.preventDefault(); dismiss(); }
  }, true);

  function open(poll) {
    dialog = el('dialog', 'atc-vote');
    dialog.setAttribute('aria-label', 'Hlasování o změně světa');
    const card = el('div', 'atc-pn narrow');
    const head = el('div', 'atc-pn-head');
    remaining = el('span', 'atc-pn-sub');
    head.append(el('h2', '', 'Změna světa'), remaining);
    const body = el('div', 'atc-pn-body');
    const own = poll.yes[0] === net.uid();
    const intro = own ? 'Tvůj návrh pro celý server' : poll.name + ' navrhuje změnu pro celý server';
    count = el('div', 'atc-pn-note');
    count.setAttribute('aria-live', 'polite');
    const row = el('div', 'atc-pn-actions');
    const no = el('button', 'atc-btn ghost', 'Odmítnout');
    const yes = el('button', 'atc-btn', 'Souhlasím');
    const hide = el('button', 'atc-btn ghost', 'Zavřít');
    no.onclick = hide.onclick = dismiss;
    yes.onclick = () => {
      if (day?.poll?.id !== poll.id || answered === poll.id || nowMs() >= poll.until) return;
      answered = poll.id;
      net.voteDay(poll.id, true);
      row.replaceChildren(hide);
      hide.focus();
    };
    if (poll.yes.includes(net.uid())) row.append(hide);
    else row.append(no, yes);
    body.append(el('div', '', intro), el('strong', '', description(poll)), count, row);
    card.append(head, body);
    dialog.append(card);
    // The global mouse handler treats a press on plain text as an attack.
    // Let mouseup through to clear buttons held before the ballot opened.
    dialog.onmousedown = e => e.stopPropagation();
    dialog.onwheel = e => e.stopPropagation();
    let outside = null;
    dialog.onpointerdown = e => {
      outside = e.isPrimary && e.button === 0 && e.target === dialog ? e.pointerId : null;
    };
    dialog.onpointercancel = () => { outside = null; };
    dialog.onpointerup = e => {
      const match = outside === e.pointerId;
      outside = null;
      if (match && e.target === dialog && document.elementFromPoint(e.clientX, e.clientY) === dialog) dismiss();
    };
    dialog.oncancel = e => { e.preventDefault(); dismiss(); };
    document.exitPointerLock?.();
    document.body.append(dialog);
    dialog.showModal();
    const tick = () => {
      const seconds = Math.min(30, Math.ceil((poll.until - nowMs()) / 1000));
      if (seconds <= 0) { dismissed = poll.id; close(); return; }
      remaining.textContent = 'Zbývá ' + seconds + ' s';
    };
    timer = setInterval(tick, 200);
    tick();
  }

  net.onDay = (next, result) => {
    if (next?.poll?.id !== day?.poll?.id || !next?.poll) close();
    if (next) {
      setRoomClock(next.clock);
      if (next.season !== day?.season) seasonChanged(next.season);
    }
    day = next;
    if (results[result]) notify(results[result]);
    const poll = day?.poll;
    if (!poll || dismissed === poll.id || nowMs() >= poll.until) return;
    if (!dialog) open(poll);
    count.textContent = 'Souhlasí ' + poll.yes.length + ' z ' + poll.seats.length + ' hráčů. Je potřeba souhlas všech.';
  };
  return (kind, value) => {
    if (!net.online || !day) return notify('Hlasování není dostupné.');
    if (day.poll) return notify('Už se hlasuje o jiném návrhu.');
    net.proposeDay(day.serial, kind, value);
  };
}
