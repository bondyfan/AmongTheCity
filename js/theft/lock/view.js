import { dial } from './dial.js';
import { LIMIT } from './mechanism.js';
import { skin } from './style.js';

const pct = n => (n * 100).toFixed(2) + '%';
const icon = d => `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${d}"/></svg>`;
const turns = 'M6 17a8 8 0 1 1 12 0M12 12l5-5M8 21h8';
const pulse = 'M2 12h5l3-9 4 18 3-9h5';
const padlock = 'M5 10h14v11H5zM8 10V7a4 4 0 1 1 8 0v3M12 14v3';

function prompt(lock) {
  const { notice, digital, ready, inZone, held, offset, done } = lock;
  if (done) return ['Odemčeno', 'Zámek povolil.'];
  switch (notice) {
    case 'set': return digital ? ['Zachyceno', 'Další kanál…'] : ['Zapadlo', 'Další západka…'];
    case 'short': return ['Přidrž páku', 'Krátké klepnutí nestačí.'];
    case 'miss': return ['Mimo polohu', digital ? 'Nejdřív srovnej vlny.' : 'Nejdřív najdi správný úhel.'];
    case 'early': return ['Příliš brzy', 'Příště přidrž páku déle.'];
    case 'late': return ['Moc velký tlak', 'Příště pusť páku dřív.'];
    case 'timing': return ['Pulz unikl', 'Klepni až v pruhu.'];
  }
  if (held && !lock.aligned) return ['Povol páku', 'Chybí správný úhel.'];
  if (held) return inZone ? ['Teď pusť!', 'Tlak je v pruhu.'] : ['Ještě drž', 'Pusť v pruhovaném poli.'];
  if (ready && digital) return inZone ? ['Teď klepni!', 'Pulz je v pruhu.'] : ['Sleduj pulz', 'Klepni v pruhovaném poli.'];
  if (ready) return ['Přidrž páku', 'Pusť v pruhovaném poli.'];
  if (lock.aligned) return ['Zastav', 'Poloha sedí.'];
  const verb = lock.signal > .65 ? 'Dolaď' : 'Táhni';
  return [verb + (offset < 0 ? ' doleva' : ' doprava'), digital ? 'Srovnej obě vlny.' : 'Najdi nejsilnější odezvu.'];
}

function write(node, value) {
  if (node.textContent !== value) node.textContent = value;
}

export function mount(panel, lock, carName) {
  const { root, card, body, sub } = panel;
  const { digital, steps } = lock;
  const get = name => root.querySelector('.alk-' + name);
  const title = digital ? 'Dekodér' : 'Zámek dveří';
  const style = document.createElement('style');
  style.textContent = skin;
  root.append(style);
  root.classList.add('atc-lock');
  card.setAttribute('aria-label', [title, carName].filter(Boolean).join(', '));
  card.setAttribute('aria-describedby', 'alk-prompt');
  panel.setTitle(title);
  card.querySelector('h2').insertAdjacentHTML('afterbegin', icon(digital ? pulse : padlock));
  sub.textContent = carName || '';
  sub.title = sub.textContent;
  body.innerHTML = `
    <div class="alk-face" aria-hidden="true">${dial(digital, lock.pro)}</div>
    <div class="alk-status">
      <div class="alk-step">
        <span>${digital ? 'Kanál' : 'Západka'} <b></b></span>
        <div class="alk-cells" aria-hidden="true">${'<i></i>'.repeat(steps.length)}</div>
      </div>
      <div class="alk-hint" role="status" aria-atomic="true" id="alk-prompt">
        <strong></strong> <span></span>
      </div>
    </div>
    <div class="alk-gauge" role="meter" aria-label="${digital ? 'Pulz' : 'Tlak'}" aria-valuemin="0" aria-valuemax="100">
      <div class="alk-values" aria-hidden="true">${digital ? 'Pulz' : 'Tlak'}<span></span></div>
      <div class="alk-bar" aria-hidden="true">
        <i class="alk-fill"></i><i class="alk-zone"></i><i class="alk-mark"></i>
      </div>
    </div>
    <div class="alk-drag" tabindex="0" role="slider" aria-label="${digital ? 'Ladění' : 'Úhel paklíče'}" aria-describedby="alk-prompt"
      aria-valuemin="-${LIMIT}" aria-valuemax="${LIMIT}" aria-keyshortcuts="ArrowLeft ArrowRight A D">
      <div class="alk-rail">
        <span aria-hidden="true">‹</span><span aria-hidden="true">›</span>
        <div class="alk-thumb"></div>
      </div>
      <span class="alk-keys" aria-hidden="true"><kbd>A</kbd> Posun <kbd>D</kbd></span>
    </div>
    <button class="alk-action" type="button" aria-describedby="alk-prompt" aria-keyshortcuts="Space Enter">
      ${icon(digital ? pulse : turns)}<span></span><kbd aria-hidden="true">Mezerník</kbd>
    </button>`;
  const step = get('step').querySelector('b'), cells = [...get('cells').children];
  const hint = get('hint').firstElementChild, detail = hint.nextElementSibling;
  const angleLabel = get('angle'), leds = [...get('leds').children];
  const pointer = get('pointer'), core = get('core'), wave = get('wave'), match = get('match');
  const face = get('face'), slider = get('drag'), rail = get('rail'), thumb = get('thumb');
  const action = get('action'), label = action.querySelector('span');
  const gauge = get('gauge'), value = get('values').querySelector('span');
  const fill = get('fill'), zone = get('zone'), mark = get('mark');
  zone.style.width = pct(lock.width);
  if (digital) fill.hidden = true;

  let lastAngle, lastCursor, lastState, lastBars;
  function paint() {
    const { angle, ready, inZone, held, notice, index, done, cursor } = lock;
    const state = [index, notice, lock.aligned, ready, inZone, held].join();
    const moved = lastAngle !== angle || lastState !== state;
    if (lastState !== state) {
      lastState = state;
      const bad = notice && !['short', 'set'].includes(notice);
      const good = notice === 'set' || inZone || ready && !digital && !held;
      root.dataset.tone = bad || (held && !lock.aligned) ? 'bad' : good ? 'good' : '';
      root.dataset.active = String(held);
      root.dataset.zone = String(inZone);
      write(label, done ? 'Odemčeno' : digital ? 'Zachytit' : held ? (inZone ? 'Pusť!' : 'Drž') : 'Páka');
      write(step, Math.min(steps.length, index + (notice === 'set' ? 0 : 1)) + '/' + steps.length);
      cells.forEach((cell, i) => {
        cell.className = i < index ? 'fixed' : i === index ? 'next' : '';
      });
      if (!digital) action.setAttribute('aria-pressed', held);
      action.setAttribute('aria-label', digital ? 'Zachytit pulz' : held ? 'Pustit páku' : 'Přidržet páku');
      zone.style.left = pct(lock.step.centre - lock.width / 2);
    }
    if (moved) {
      lastAngle = angle;
      const [headline, note] = prompt(lock);
      write(hint, headline);
      write(detail, note);
      const degree = Math.round(angle);
      write(angleLabel, degree + '°');
      slider.setAttribute('aria-valuenow', degree);
      slider.setAttribute('aria-valuetext', degree + '°, odezva ' + Math.round(100 * lock.signal) + ' %');
      thumb.style.left = pct((angle + LIMIT) / (LIMIT * 2));
      pointer.setAttribute('transform', 'rotate(' + angle.toFixed(2) + ')');
      const bars = Math.round(lock.signal * 9);
      if (bars !== lastBars) {
        lastBars = bars;
        leds.forEach((led, i) => { led.style.opacity = i % 9 < bars ? '1' : '.16'; });
      }
      if (digital) {
        const shift = lock.aligned ? 0 : Math.sign(lock.offset) * (1 - lock.signal) * 29;
        wave.setAttribute('transform', 'translate(' + shift.toFixed(1) + ')');
        write(match, Math.round(100 * lock.signal) + '%');
      }
    }
    const pos = pct(cursor);
    if (lastCursor === pos && !moved) return;
    lastCursor = pos;
    mark.style.left = pos;
    if (!digital) {
      fill.style.width = pos;
      const twist = (notice === 'set' ? 52 : cursor * (lock.aligned ? 47 : 12)) + index * 6;
      core.style.transform = 'rotate(' + twist.toFixed(1) + 'deg)';
    }
    const level = Math.round(cursor * 100);
    write(value, level + ' %');
    gauge.setAttribute('aria-valuenow', level);
  }
  paint();
  return { face, slider, rail, action, paint, close: card.querySelector('.atc-pn-close') };
}
