// The menu offers four starting points. START_PLACES still indexes the whole
// country for saves, fleets and travel.
import { placeById } from './startplace.js';
import { makePanel, el } from './panel.js';
import { DEFAULT_FREE_REALISTIC } from './playrules.js';
import { FREE_OPEN_SHARE } from './carlocks.js';
import { isDevMode } from './devaccess.js';

// Small skyline drawings in the same dusk palette as the menu background.
const skylines = {
  pardubice: {
    sky: ['#575686', '#f79868'], sun: 136,
    shape: 'M0 81V65l14-10 14 10v-9l16-10 16 10v16h8V46h-3v-6h5V28l5-4 5-22 5 22 5 4v12h5v6h-3v26h6V60l12-12 12 12v4l13-8 13 8v-4h5l4-16 4 16h6v9h13v20H0Z',
    lights: '<circle cx="80" cy="33" r="4"/><path d="M75 69V58a5 5 0 0 1 10 0v11Z"/>',
  },
  praha: {
    sky: ['#335279', '#efad87'], sun: 49,
    shape: 'M0 54h14V42h8v-6l3-12 3 12v4h5l4-18 4 18h5v6h20v7l23 7h16V38h-3l5-17 3 13 12-24 12 24 3-13 5 17h-3v22h41v24h-12a11 11 0 0 0-22 0h-37a12 12 0 0 0-24 0h-8a12 12 0 0 0-24 0h-8a12 12 0 0 0-24 0H0Z',
    lights: '<path d="M113 45h3v7h-3zm7 0h3v7h-3zm7 0h3v7h-3zm-12 25v-6q7-11 14 0v6z"/>',
  },
  brno: {
    sky: ['#544b89', '#e69788'], sun: 55,
    shape: 'M0 84V63l17-10 16 10v6l17-9V44l11-12 11 11V29l4-12 3 11 5-26 5 26 3-11 3 12v11h3V29l3-12 3 11 5-26 5 26 3-11 3 12v25l25 10v7l16-13 19 13v13Z',
    lights: '<path d="M79 35h3v10h-3zm7 0h3v10h-3zm18 0h3v10h-3zm7 0h3v10h-3zM57 47h3v7h-3zm6 0h3v7h-3z"/>',
  },
  zlin: {
    sky: ['#215678', '#8dd6c3'], sun: 52,
    shape: 'M0 85V66h9V54h9v12h9V55l11 6V55l11 6V55l11 6V48h22v20h14V19h9v-6h10V4h2v9h18v6h10v45h10v-7l25 3v25Z',
    lights: '<path d="M100 25h41M100 32h41M100 39h41M100 46h41M100 53h41M100 60h41M100 67h41" fill="none" stroke="#ffd99b" stroke-dasharray="6 3" stroke-width="2.5"/>',
  },
};

function skyline(id) {
  const { sky, sun, shape, lights } = skylines[id];
  return `<svg viewBox="0 0 180 85" aria-hidden="true" focusable="false">
    <defs><linearGradient id="sky-${id}" x2="0%" y2="100%">
      <stop stop-color="${sky[0]}"/><stop offset="1" stop-color="${sky[1]}"/>
    </linearGradient></defs>
    <rect width="180" height="85" fill="url(#sky-${id})"/>
    <circle cx="${sun}" cy="38" r="16" fill="#ffdfaa"/>
    <path d="M0 51Q32 37 60 51T114 55T180 42V85H0Z" fill="#23273f" opacity=".38"/>
    <path d="${shape}" fill="#242640"/><g fill="#ffdb9c">${lights}</g>
    <path d="${id === 'praha' ? 'M0 83Q44 77 94 82T180 79V87H0Z' : 'M0 76l22-6 28 8 20-4 27 2 24-6 18 2 20-5 21 5v15H0Z'}" fill="#171a30"/>
  </svg>`;
}

/** Return the start and rules together, or null when the player closes the dialog. */
export function chooseCity(saved, last, island = null, world = null, lastPlace = '', actions = []) {
  return new Promise(resolve => {
    let choice = null;
    const cities = !!world || isDevMode();
    const title = !cities ? 'Vstup do hry' : world ? 'Kde chceš začít?' : island || actions.length ? 'Volná hra' : 'Vyber město';
    const panel = makePanel({ title, onClose() {
      panel.root.remove();
      resolve(choice);
    } });
    panel.root.classList.add('atc-cities');
    panel.card.setAttribute('aria-label', title);
    for (const action of actions) {
      const b = el('button', 'mp-resume');
      b.type = 'button';
      b.setAttribute('aria-label', action.label);
      b.append(el('strong', '', action.label), el('small', '', action.detail));
      b.addEventListener('click', () => { choice = action.choice; panel.close(); });
      panel.body.append(b);
    }
    const rules = el('label', 'atc-play-rules');
    const check = el('input');
    check.type = 'checkbox';
    check.autocomplete = 'off';
    check.checked = DEFAULT_FREE_REALISTIC;
    const name = el('strong', '', 'Realistická pravidla');
    const note = el('span', '', `Platí se za letenky, palivo i nákupy a zasahuje policie. Asi ${Math.round(FREE_OPEN_SHARE * 100)} % zaparkovaných aut je odemčených. Startovní auto je vždy odemčené.`);
    name.id = 'atc-rules-name';
    note.id = 'atc-rules-note';
    check.setAttribute('aria-labelledby', name.id);
    check.setAttribute('aria-describedby', note.id);
    rules.append(check, name, note);
    if (world) panel.body.append(el('p', 'mp-place', world === 'realistic' ? 'Realistická pravidla' : 'Volný server'));
    else panel.body.appendChild(rules);
    const grid = el('div', 'atc-city-grid');
    const select = id => { choice = { id, realistic: world ? world === 'realistic' : check.checked }; panel.close(); };
    let focus;
    if (world && lastPlace) {
      const resume = el('button', 'mp-resume');
      resume.type = 'button';
      resume.setAttribute('aria-label', 'Pokračovat, kde jsem skončil');
      resume.setAttribute('aria-describedby', 'mp-resume-place');
      const location = el('small', '', lastPlace);
      location.id = 'mp-resume-place';
      resume.append(el('strong', '', 'Pokračovat, kde jsem skončil'), location);
      resume.addEventListener('click', () => {
        choice = { id: null, resume: true, realistic: world === 'realistic' };
        panel.close();
      });
      panel.body.appendChild(resume);
      focus = resume;
    }
    for (const id of island || !cities ? [] : Object.keys(skylines)) {
      const city = placeById(id);
      const b = el('button', 'atc-city');
      b.type = 'button';
      b.innerHTML = skyline(id);
      const label = el('span', 'atc-city-label', city.name);
      b.appendChild(label);
      if (saved === id) {
        const tag = el('small', 'atc-city-tag', 'Pokračovat');
        tag.id = 'atc-city-resume';
        b.setAttribute('aria-label', city.name);
        b.setAttribute('aria-describedby', tag.id);
        b.appendChild(tag);
      }
      b.addEventListener('click', () => select(id));
      grid.appendChild(b);
      if (id === (saved ?? last)) focus = b;
    }
    if (!cities) {
      const start = el('button', lastPlace ? 'atc-resume-position' : 'atc-menu-btn primary',
        lastPlace ? 'Začít znovu v Pardubicích' : 'Začít v Pardubicích');
      start.type = 'button';
      start.onclick = () => select('pardubice');
      panel.body.appendChild(start);
      focus ??= start;
    } else if (island) {
      focus = el('button', 'atc-resume-position', 'Hrát ' + island.at);
      focus.type = 'button';
      focus.addEventListener('click', () => select(null));
      panel.body.appendChild(focus);
    } else panel.body.appendChild(grid);
    // A job can end far from the four starting cities. Keep that save reachable.
    if (cities && !island && saved && !Object.hasOwn(skylines, saved)) {
      const resume = el('button', 'atc-resume-position', 'Pokračovat z uložené pozice');
      resume.type = 'button';
      resume.addEventListener('click', () => select(saved));
      panel.body.appendChild(resume);
      focus = resume;
    }
    const buttons = panel.card.querySelectorAll('button, input');
    const first = buttons[0], end = buttons[buttons.length - 1];
    panel.card.addEventListener('keydown', e => {
      if (e.key !== 'Tab' || e.target !== (e.shiftKey ? first : end)) return;
      e.preventDefault();
      (e.shiftKey ? end : first).focus();
    });
    panel.open();
    (focus ?? grid.firstChild).focus({ preventScroll: true });
  });
}
