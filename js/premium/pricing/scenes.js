import { world } from './world.js';
import * as props from './vignettes.js';

// Small, decorative illustrations, not screenshots or another game renderer.
// Share a dusk skyline and palette. Only the selected scene enters the DOM.
const defs = `<defs>
  <linearGradient id="pm-dusk" x2="0" y2="1">
    <stop stop-color="#333a6a"/><stop offset=".46" stop-color="#c47577"/>
    <stop offset=".78" stop-color="#ffbc73"/><stop offset="1" stop-color="#ffd698"/>
  </linearGradient>
  <linearGradient id="pm-paint" x2=".1" y2="1">
    <stop stop-color="#ffd492"/><stop offset=".4" stop-color="#fa884c"/><stop offset="1" stop-color="#b74441"/>
  </linearGradient>
  <linearGradient id="pm-glass" x2=".8" y2=".6">
    <stop stop-color="#8ba0c0"/><stop offset="1" stop-color="#1b2646"/>
  </linearGradient>
  <pattern id="pm-light" width="17" height="13" patternUnits="userSpaceOnUse">
    <path d="M1 1h5v4H1z" fill="#ffc775"/><path d="M10 1h4v4h-4z" fill="#ffc775" opacity=".3"/>
  </pattern>
</defs>`;
const sky = `<path fill="url(#pm-dusk)" d="M0 0h360v180H0z"/>
<circle cx="238" cy="82" r="52" fill="#ffbc7a" opacity=".18"/>
<circle cx="238" cy="82" r="38" fill="#ffe59e"/>
<g fill="#ffd7a2" opacity=".5"><path d="M87 49h91l-29-3h-21l-17-5zM247 62h113v-8l-37-4-18 6h-33zM9 33h78L46 29z"/></g>
<path fill="#975370" d="M0 87l38-10 34 8 18-6 44 14 26-8 39 5 41-9 12 4 15-6 14 3 26-16 53 13v73H0z"/>
<path fill="#523955" d="M0 86h35V68h24v30h10V81h15v12h17v-6l12-10 16 11v11h15V73h20v20h28v-6h10v-9h13v20h24V88h14v14h18V78h12V62l5-25 5 25v15h9v13h19V65h22v26h17v67H0z"/>
<path fill="#2c2844" d="M0 97h52v15h24V93h9V74l5-6 3-23 3 23 5 6v20h13v17h12V93h34v10h31V90h8v13h19V93h7l4-16 4 16h9v16h18v-8h32V90h37v9h31v61H0z"/>
<path fill="url(#pm-light)" d="M0 99h44v32H0zM86 78h14v32H86zM128 95h30v32h-30zM174 108h43v27h-43zM299 94h26v29h-26zM336 104h24v18h-24z"/>
<path fill="#181c36" d="M0 123h360v57H0z"/>`;

const home = `<path fill="#121833" d="M0 0h79v122h194V0h87v180H0zM135 0h5v122h-5zM220 0h5v122h-5zM78 85h195v4H78z"/>
<path fill="#67415c" d="M63 0h38l-15 80 13 54H60zM251 0h42l4 130h-36l10-53z"/>
<path fill="#986073" d="M89 0h8L78 91l2 36-9-46zM261 0l17 91-8 34 2-46z"/>
<path fill="#553249" d="M0 159l360-19v40H0z"/><ellipse cx="187" cy="163" rx="131" ry="9" fill="#bd6451"/>
<path fill="none" stroke="#f6ad66" stroke-width="3" d="M46 147V65M19 150h46"/>
<path fill="#ffcc80" d="M18 72l11-29h32l10 29z"/><ellipse fill="#ffedb5" cx="44" cy="72" rx="27" ry="3"/>
<path fill="#261d35" d="M90 140h151v20h-8v-10H98v10h-8z"/>
<rect fill="#a14a4b" x="85" y="95" width="161" height="58" rx="12"/>
<rect fill="url(#pm-paint)" x="91" y="92" width="75" height="44" rx="9"/>
<rect fill="url(#pm-paint)" x="168" y="92" width="73" height="44" rx="9"/>
<rect fill="#ffd497" x="108" y="101" width="32" height="30" rx="6" transform="rotate(-12 124 116)"/>
<rect fill="#375d74" x="202" y="99" width="28" height="29" rx="4" transform="rotate(13 216 114)"/>
<rect fill="#ffb16b" x="87" y="125" width="151" height="11" rx="5"/>
<path fill="#d6604b" d="M80 149v-30q9-9 18 0v30zm150 0v-30q10-9 19 0v30z"/>
<path fill="#172036" d="M143 142h73l5 4v3h-10l4 16h-5l-4-16h-56l-4 16h-5l4-16h-9v-3z"/>
<path fill="#ffdc97" d="M143 141h73l5 4h-85zM183 131h9v10h-9z"/>
<path fill="#468078" d="M312 122q-43-23-33-40 23 5 31 30-28-63-4-61 15 13 8 55 6-37 27-43 8 21-24 49 14-14 34-12-5 18-39 22"/>
<path fill="url(#pm-paint)" d="M292 118h43l-8 34h-27z"/>`;

function coupe(paint = 'url(#pm-paint)', shade = '#a43838') {
  return `<ellipse fill="#0c1022" cx="179" cy="148" rx="157" ry="12"/>
<path fill="${paint}" d="M30 133l4-31 13-9 53-8 47-27q34-9 73-3l47 31 42 13 16 15-1 19-17 8H49z"/>
<path fill="#191933" d="M101 88l51-28q33-7 64-2l44 29z"/>
<path fill="url(#pm-glass)" d="M116 85l39-22 25-2-2 23zm72-24h25l36 23h-63z"/>
<path stroke="#ffdb8d" stroke-width="2" fill="none" d="M40 104l77-12 139-3 54 14"/>
<path fill="${shade}" d="M43 117l95 8h79l41-19-24 30H52zM35 119h26l-12 12H32z"/>
<path fill="#231c39" d="M31 133h194l20-13h79v13l-18 9H41z"/>
<path fill="#fff3ba" d="M274 103l39 4 8 8-34-1z"/><path fill="#fa3855" d="M31 107h27l-5 7H31z"/>
<path fill="#311e36" d="M187 96h15v4h-15zM220 84l10-9h12l4 8-15 4z"/>
${[90,265].map(x => `<g transform="translate(${x} 131)">
  <circle r="26" fill="#0d1226"/><circle r="15" fill="#7787a7"/><circle r="12" fill="#252641"/>
  <path stroke="#a2afbf" stroke-width="3" d="M-12 0h24M-6-10 6 10M6-10-6 10"/><circle r="4" fill="#ffd480"/>
</g>`).join('')}`;
}

const road = `<path fill="#c7584d" d="M0 180l169-72h19l172 72z"/><path fill="#27243c" d="M9 180l162-72h15l160 72z"/>
<path fill="#ffc770" d="M97 180l75-72-60 72zm163 0-77-72 60 72zm-86-5 2-26h4l2 26zM177 139v-15h2v15z"/>
<g fill="#171833"><path d="M72 149V37h211v110h-8V61H81v88z"/></g>
<path stroke="#ffe0a2" stroke-width="10" stroke-dasharray="10" d="M77 44h201M87 54h191"/>
<path stroke="#ff754d" stroke-width="4" d="M72 115V66m211 49V66"/>`;

const train = `<path fill="#142039" d="M0 144h360v17H0z"/>
<path fill="#f3dcc3" d="M0 81h244q31 0 52 24l23 24q5 14-26 14H0z"/>
<path fill="#28405e" d="M0 89h230v21H0zm247 0h25q19 7 28 23h-34z"/>
<path stroke="#df694f" stroke-width="8" d="M0 129h316"/>
<path fill="#ffb55f" d="M302 116l8 8h-11l-9-8z"/>
<path stroke="#f3dcc3" stroke-width="7" d="M38 85v31m38-31v31m38-31v31m38-31v31m38-31v31"/>
<path fill="none" stroke="#83465b" stroke-width="2" d="M0 55h360M72 80l-17-14 22-11 20 11-16 14m260-57v128"/>
<path stroke="#c06a63" stroke-width="2" d="M0 147h360M0 168h360"/>`;

const style = `<path stroke="#23213c" stroke-width="5" d="M53 164V36h247v128" fill="none"/>
${['#54778a', '#fce4b0', 'url(#pm-paint)'].map((color, i) => `<g transform="translate(${96+i*79} 35)">
  <path stroke="#ffde99" stroke-width="3" fill="none" d="M-6 2a6 6 0 1 1 6 5v8l-33 11m33-11 33 11"/>
  <path fill="${color}" d="M-17 15q18 17 34 0l31 14 7 44-21 4-5-26v67h-58V51l-5 26-21-4 7-44z"/>
  <path fill="#151d36" opacity=".2" d="M-29 40v78h58v-11h-45zM-17 15q18 17 34 0-14 37-34 0"/>
  <path fill="#192139" d="M8 41h15v12l-7 3-8-3z"/>
</g>`).join('')}`;

const river = `<path fill="#384266" d="M0 124h360v56H0z"/>
<path stroke="#ffbc7a" stroke-width="3" d="M216 136h54m-37 7h30m-50 8h33m-16 8h16m-28 8h12M16 150h39m11-17h11m13 29h51m153-14h44"/>
<path fill="#141b36" d="M0 113h360v24h-27q-39-29-68 0h-20q-65-43-129 0H95q-33-29-72 0H0z"/>
<path stroke="#ffcf8b" stroke-width="3" stroke-dasharray="4 28" d="M0 111h360"/>`;

const garage = '<path fill="#171c34" d="M0 0h360v180H0z"/><path stroke="#605774" stroke-width="3" d="M21 0v146M339 0v146M28 0v146M332 0v146"/><path stroke="#ffdbac" stroke-width="5" d="M38 31h116m51 0h116"/>';
const car = coupe();
const scenes = {
  ...props, home, car, style, race: road, rail: train,
  boat: river + props.boat,
  visits: home + props.rooms,
  rooms: river + props.rooms,
  garage: garage + car,
  tuning: coupe('#69d6dd', '#238ba5'),
  challenge: road + '<g transform="translate(87 85) scale(.5)">' + car + '</g>',
};
export function illustration(name) {
  const body = name === 'world' ? world : sky + scenes[name];
  return `<svg viewBox="0 0 360 180" preserveAspectRatio="xMidYMid slice" aria-hidden="true">${defs}${body}</svg>`;
}
