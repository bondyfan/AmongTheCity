import { el } from '../../panel.js';
import { inZone } from './mechanism.js';

const ns = 'http://www.w3.org/2000/svg';
const icons = [
  'M4 23L16 3l12 20Z', 'M16 2l13 13-13 13L3 15Z',
  'M3 15 15 4v7h14v8H15v7Z', 'M29 15 17 4v7H3v8h14v7Z',
];
const names = ['Trojúhelník', 'Kosočtverec', 'Vlevo', 'Vpravo'];
const angle = v => (v - .5) * 146;
function pt(v, r) {
  const a = angle(v) * Math.PI / 180;
  return (188 + Math.sin(a) * r).toFixed(2) + ' ' + (128 - Math.cos(a) * r).toFixed(2);
}
const arc = (r, a, b) => `M${pt(a,r)} A${r} ${r} 0 0 1 ${pt(b,r)}`;
const mark = (v, r, len) => `M${pt(v,r)}L${pt(v,r-len)}`;

function dial(svg) {
  let graduations = '', numbers = '';
  for (let i = 0; i <= 50; i++) {
    graduations += mark(i / 50, 105, i % 5 === 0 ? 13 : 6);
    if (i % 5 === 0) {
      const [x,y] = pt(i / 50, 81).split(' ');
      numbers += `<text x="${x}" y="${Number(y)+5}">${i / 5}</text>`;
    }
  }
  svg.innerHTML = `
    <defs>
      <radialGradient id="ats-wheel" cy=".38" r=".59">
        <stop stop-color="#343939"/><stop offset=".7" stop-color="#191e20"/>
        <stop offset="1" stop-color="#080c10"/>
      </radialGradient>
      <linearGradient id="ats-hub" x2="0.43" y2="1">
        <stop stop-color="#d5d0bd"/><stop offset=".42" stop-color="#777972"/>
        <stop offset=".5" stop-color="#262a2c"/><stop offset="1" stop-color="#555b60"/>
      </linearGradient>
    </defs>
    <circle cx="188" cy="128" r="118" fill="url(#ats-wheel)" stroke="#464d4c" stroke-width="2"/>
    <path d="${arc(107,0,1)}" fill="none" stroke="#525651" stroke-width="2"/>
    <path class="ats-zone" fill="none" stroke="currentColor" stroke-width="19"/>
    <path class="ats-hatch" fill="none" stroke="#2f1e0a" stroke-width="17" stroke-dasharray="1 5"/>
    <path d="${graduations}" stroke="#ede2c9" stroke-width="1.5"/>
    <g class="ats-digits">${numbers}</g>
    <g class="ats-needle">
      <path d="M183 129 186.5 16h3L193 129Z" fill="#ff8035" stroke="#301800" stroke-width="1"/>
      <path d="M188 110V17" stroke="#fff4cc" stroke-width="1.7"/>
    </g>
    <circle cx="188" cy="128" r="25" fill="#0b0c0e" stroke="url(#ats-hub)" stroke-width="3"/>
    <circle cx="188" cy="128" r="16" fill="url(#ats-hub)" stroke="#080a0b" stroke-width="3"/>
    <path d="M9 85H61M315 85H367" stroke="#485054"/>
    <text class="ats-engraving" x="35" y="46">STAV</text>
    <text class="ats-engraving" x="341" y="46">CÍL</text>
    <text class="ats-actual" x="35" y="75"/>
    <text class="ats-goal" x="341" y="75"/>
    <path d="M35 96l-7 6 7 6m8-12-7 6 7 6M341 96l7 6-7 6m-8-12 7 6-7 6" fill="none" stroke="#818882" stroke-width="2"/>`;
  const needle = svg.querySelector('.ats-needle');
  const actual = svg.querySelector('.ats-actual');
  const goal = svg.querySelector('.ats-goal');
  let last;
  return s => {
    if (last !== s.target) {
      last = s.target;
      for (const path of svg.querySelectorAll('.ats-zone,.ats-hatch'))
        path.setAttribute('d', arc(101,s.target - s.radius,s.target + s.radius));
      goal.textContent = (10 * s.target).toFixed(1);
    }
    needle.setAttribute('transform', `rotate(${angle(s.value)} 188 128)`);
    const value = (10 * s.value).toFixed(1);
    if (actual.textContent !== value) actual.textContent = value;
  };
}

function scope(svg) {
  svg.innerHTML = `
    <defs>
      <pattern id="ats-grid" width="16" height="16" patternUnits="userSpaceOnUse">
        <path d="M16 0H0V16" stroke="#394442" fill="none"/>
      </pattern>
      <pattern id="ats-raster" width="6" height="6" patternUnits="userSpaceOnUse" patternTransform="rotate(32)">
        <path d="M1 0V6" stroke="currentColor" stroke-width="2"/>
      </pattern>
    </defs>
    <path d="M0 0H376V132H0Z" fill="url(#ats-grid)"/>
    <path d="M14 77H362M188 14V118" fill="none" stroke="#545c59" stroke-dasharray="3 4"/>
    <path d="M17 7H359M17 125H359" stroke="#929993" stroke-width="6" stroke-dasharray="1 7"/>
    <path class="ats-wave" fill="none" stroke="#bce6d0" stroke-opacity=".82" stroke-width="2"/>
    <g class="ats-gate">
      <rect y="14" height="104" fill="url(#ats-raster)" fill-opacity=".29" stroke="currentColor" stroke-width="2" rx="3"/>
      <circle cy="39" r="21" fill="#0f1416" stroke="currentColor" stroke-width="2"/>
      <path transform="translate(-16 24)" fill="currentColor"/>
    </g>
    <g class="ats-cursor" fill="#fff9da">
      <path d="M-1 10H1V121H-1Z" stroke="#fff3cd"/>
      <path d="M-8 3H8L0 14ZM-8 129H8L0 118Z"/>
      <circle cy="77" r="5"/>
    </g>`;
  const gate = svg.querySelector('.ats-gate');
  const cursor = svg.querySelector('.ats-cursor');
  let last;
  return s => {
    if (last !== s.target) {
      last = s.target;
      const r = 340 * s.radius;
      gate.setAttribute('transform', `translate(${18 + 340 * s.target} 0)`);
      gate.querySelector('rect').setAttribute('x', -r);
      gate.querySelector('rect').setAttribute('width', 2*r);
      gate.querySelector('path').setAttribute('d', icons[s.pad]);
      let wave = '';
      for (let x = 0; x <= 340; x += 2) {
        const d = (x - 340 * s.target) / 11;
        const y = 77 + Math.sin(d*3) * (4 + 30 * Math.exp(-d*d*.33)) + 2.5 * Math.sin(x*.16);
        wave += (x ? 'L' : 'M') + (18+x) + ' ' + y.toFixed(1);
      }
      svg.querySelector('.ats-wave').setAttribute('d',wave);
    }
    cursor.setAttribute('transform', `translate(${18 + 340 * s.value} 0)`);
  };
}

export function padView(body, s) {
  const analog = s.mode === 'dial';
  const face = el('div', 'ats-face');
  const svg = document.createElementNS(ns,'svg');
  svg.setAttribute('viewBox','0 0 376 132');
  svg.setAttribute('aria-hidden','true');
  face.append(svg);
  const draw = analog ? dial(svg) : scope(svg);
  const row = el('div', 'ats-row');
  const buttons = [0,1].map(i => {
    const b = el('button', 'ats-pad');
    const which = i + (analog ? 2 : 0);
    b.type = 'button';
    b.dataset.pad = i;
    b.setAttribute('aria-label', names[which]);
    b.setAttribute('aria-describedby', 'ats-guidance');
    b.setAttribute('aria-keyshortcuts', i ? 'ArrowRight D' : 'ArrowLeft A');
    b.innerHTML = `<svg viewBox="0 0 32 30" aria-hidden="true"><path fill="currentColor" d="${icons[which]}"/></svg>`;
    b.append(el('span', '', names[which]), el('kbd','', i ? '→' : '←'));
    row.append(b);
    return b;
  });
  body.append(face, row);
  return { buttons, render() {
    draw(s);
    const live = s.phase === 'ready';
    const inBand = live && inZone(s);
    for (const [i,b] of buttons.entries()) {
      b.classList.toggle('ats-aim', s.pad === i);
      b.classList.toggle('ats-held', s.held === i);
    }
    const label = names[s.pad + (analog ? 2 : 0)];
    if (analog) {
      if (inBand) return 'Teď pusť!';
      if (s.held != null) return s.held !== s.pad ? 'Opačný směr!' : 'Pusť šipku v pruhu.';
      return `Drž ${label.toLowerCase()}. V pruhu pusť.`;
    }
    if (inBand) return label + ' teď!';
    return 'Až čára vjede do pruhu, stiskni ' + (s.pad ? '◆' : '▲');
  } };
}

const ports = ['nahoru', 'vpravo', 'dolů', 'vlevo'];
function tileLabel(board, i) {
  const x = i % board.cols, y = Math.floor(i / board.cols);
  const directions = ports.filter((_, n) => board.cells[i] & (1 << n)).join(' a ');
  const flags = [i === board.entry && 'vstup', i === board.exit && 'výstup',
    i === board.jewel && 'krystal', board.path.includes(i) && 'svítí'].filter(Boolean).join(', ');
  return `Řádek ${y+1}, sloupec ${x+1}, ${directions}${flags ? ', ' + flags : ''}. Otočit doprava`;
}

export function tileView(body, s, count) {
  const field = el('div', 'ats-field');
  const { cols } = s.board;
  field.setAttribute('role','group');
  field.setAttribute('aria-label','Světelná dráha. Šipkami vyber dílek, mezerníkem ho otoč.');
  field.style.setProperty('--cols', cols);
  const start = el('i', 'ats-port');
  const end = el('i', 'ats-port ats-end');
  field.append(start, end);
  const buttons = s.board.cells.map((_, i) => {
    const b = el('button', 'ats-cell');
    b.type = 'button';
    b.tabIndex = i === s.board.entry ? 0 : -1;
    b.dataset.pad = i;
    b.setAttribute('aria-keyshortcuts', 'Enter Space');
    b.innerHTML = `<svg viewBox="0 0 64 64" aria-hidden="true">
      <g fill="none"><path stroke="#080c0f" stroke-width="21"/>
      <path stroke="currentColor" stroke-width="13"/>
      <path class="ats-strand" stroke-width="3.5"/></g>
      <path class="ats-crystal" d="M32 18 46 32 32 46 18 32Z" stroke="#171e1d" stroke-width="4" fill="currentColor"/>
    </svg>`;
    field.append(b);
    return b;
  });
  const keys = el('span', 'ats-keys', 'Šipky pro výběr · Mezerník pro otočení');
  keys.setAttribute('aria-hidden', 'true');
  body.append(field, keys);
  let prev, left;
  const rotations = [];
  return { buttons, render() {
    const b = s.board;
    if (prev !== b || left !== b.left) {
      const restart = prev !== b || b.left === b.budget;
      start.style.top = (Math.floor(b.entry / cols) + .5) * 100 / 3 + '%';
      end.style.top = (Math.floor(b.exit / cols) + .5) * 100 / 3 + '%';
      count.textContent = `Tahů ${b.left}`;
      buttons.forEach((button, i) => {
        const mask = b.cells[i];
        const g = button.querySelector('g');
        const straight = mask === 5 || mask === 10;
        if (restart) {
          const d = straight ? 'M32 0V64' : 'M32 0Q32 32 64 32';
          for (const path of g.children) path.setAttribute('d', d);
          rotations[i] = straight ? (mask === 5 ? 0 : 1) : [3,6,12,9].indexOf(mask);
          g.style.transition = 'none';
        } else if (button.dataset.mask !== String(mask)) {
          rotations[i]++;
          g.style.removeProperty('transition');
        }
        g.style.transform = `rotate(${90*rotations[i]}deg)`;
        button.dataset.mask = mask;
        button.setAttribute('aria-label', tileLabel(b,i));
        const order = b.path.indexOf(i);
        const from = order <= 0 ? -1 : b.path[order-1] - i;
        const reverse = from !== [-cols, 1, cols, -1][rotations[i] % 4];
        button.classList.toggle('ats-lit', order >= 0);
        button.classList.toggle('ats-reverse', order >= 0 && reverse);
        button.classList.toggle('ats-jewel', i === b.jewel);
      });
      prev = b;
      left = b.left;
    }
    if (b.bypass) return 'Chybí průchod přes ◆';
    return b.jewel == null ? 'Otáčej dílky. Spoj obě šipky.' : 'Otáčej dílky. Spoj šipky přes ◆';
  } };
}
