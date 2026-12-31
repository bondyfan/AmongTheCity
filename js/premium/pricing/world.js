// One boulevard in two seasons. The same geometry lines up across the cut.
function boulevard(winter) {
  const [sky, hills, roof, wall, lit, street, curb, glass, tree, leaves] = winter ?
    ['ice', '#6595b6', '#1d4367', '#37688e', '#f8d7a1', '#456993', '#d2eff9', '#8ebbe2', '#134562', '#96c8dd'] :
    ['sun', '#e69361', '#63374a', '#b65643', '#ffec9e', '#644657', '#ffc077', '#ed8957', '#a1402c', '#f78b32'];
  const blocks = Array.from({length:10}, (_,i) => {
    const x = i * 39 - 10;
    const h = [52,33,45,24,17,22,32,55,37,44][i];
    return `<g transform="translate(${x} ${115-h})">
      <path fill="${wall}" d="M0 0h39v${h}H0z"/>
      <path fill="${roof}" d="M-1 0l8-10h24l10 10ZM24-7v-8h4v8M29 0h10v${h}H29Z"/>
      <path fill="${winter ? curb : lit}" d="M6-11h26l2 3H4ZM0 1h32v1H0Z"/>
      <path fill="url(#pm-windows)" d="M1 3h27v${h-4}H1z"/>
    </g>`;
  }).join('');
  const trees = [5,36,64,96,120,240,272,310,345].map(x => {
    const s = .35 + Math.abs(180 - x) / 190;
    return `<g transform="translate(${x} ${113+s*8}) scale(${s})">
      <path fill="#19243b" d="M-2 0v-44h4V0z"/>
      ${winter ? `<path fill="${tree}" d="M-21-9l11-16h-7l10-17h-5l12-25 13 25H8l10 17h-8L21-9z"/>
      <path fill="${leaves}" d="M-15-26l9-16-3 6 6 2zM0-67l9 18-8-4-9 5ZM-19-11l10-15-2 8 8-2Z"/>` :
      `<path fill="${tree}" d="M0-62q14 1 11 12 13 8 7 15 9 23-19 20-29-2-18-23-4-13 9-14z"/>
      <path fill="${leaves}" d="M0-62q14 1 11 12 13 8 7 15-6-4-9-1 0-12-10-12l-8-5z"/>
      <path fill="#472435" d="M1-29l12-8-12 12v15H0l-2-14-10-13 10 8v-15z"/>`}
    </g>`;
  }).join('');
  return `<path fill="url(#pm-${sky})" d="M0 0h360v180H0z"/>
    ${winter ? '' : '<circle fill="#ffb452" opacity=".35" cx="92" cy="61" r="44"/><circle fill="#ffefab" cx="92" cy="61" r="32"/>'}
    <path fill="#fff4e3" opacity=".54" d="M0 44h70L52 37H38L18 31H0zM80 55h68l-19-5h-18l-9-2zm155 9h110l-26-8h-18l-29-5z"/>
    <path fill="${hills}" d="M0 91l33-6 28 8 32-13 37 10 48-7 29-8 25 7 37-12 54 18 37-3v40H0z"/>
    <path fill="${roof}" d="M0 88h61v7h37V74h17v18h26V65h2l5-25 4 25h2v33h27v-8h5l4-13 5 13h5v5h17V70h20v13h9v12h80V77h34v43H0z"/>
    ${blocks}
    <g transform="translate(137 18)">
      <path fill="${roof}" d="M0 98V43h-2v-8h2l4-9 5-24 5 24 4 9h2v8h-2v55z"/>
      <path fill="${wall}" d="M0 44h12v54H0z"/>
      <path stroke="${lit}" d="M0 35h18M-2 43h21M2 57h9M4 67h5"/>
      <circle cx="7" cy="51" r="4" fill="${lit}"/><path stroke="${roof}" d="M7 48v3l2 1"/>
    </g>
    <path fill="${curb}" d="M0 112h360v68H0z"/>
    <path fill="url(#pm-${sky}-road)" d="M0 151l163-39h32l165 39v29H0z"/>
    <path fill="${street}" opacity=".72" d="M0 168l164-56h31l165 52v16H0z"/>
    <path fill="${glass}" d="M7 167l148-51-53 21zm338-1-144-52 60 17zm-174 14 8-57 2 57z"/>
    <path stroke="${lit}" stroke-width="2" d="M15 177l150-64m36 1 143 62"/>
    ${trees}
    <path fill="#141d33" d="M52 133V35h21v3H55v95zm246 0V35h-21v3h18v95zM91 123V70h13v2H93v51zm167 0V70h-14v2h12v51z"/>
    <path stroke="#ffedb9" stroke-width="2.5" d="M62 39h11m204 0h11M98 73h6m140 0h6"/>`;
}

const snow = Array.from({length:90}, (_,i) =>
  `<circle cx="${154+(i*79)%206}" cy="${(i*i*23+i*19)%173}" r="${.5+i%4*.25}"/>`).join('');

export const world = `<defs>
  <linearGradient id="pm-sun" x2="0" y2="1"><stop stop-color="#b54258"/><stop offset=".37" stop-color="#ffac53"/><stop offset=".62" stop-color="#fff5aa"/></linearGradient>
  <linearGradient id="pm-ice" x2="0" y2="1"><stop stop-color="#163761"/><stop offset=".35" stop-color="#63a6ca"/><stop offset=".65" stop-color="#c5f3ff"/></linearGradient>
  <linearGradient id="pm-sun-road" x2=".12" y2="1"><stop stop-color="#ffe3a2"/><stop offset="1" stop-color="#6b3652"/></linearGradient>
  <linearGradient id="pm-ice-road" x2=".12" y2="1"><stop stop-color="#cee8ff"/><stop offset="1" stop-color="#24418a"/></linearGradient>
  <pattern id="pm-windows" width="9" height="12" patternUnits="userSpaceOnUse"><path fill="#ffdf92" d="M3 2h3v7H3z"/></pattern>
  <clipPath id="pm-cold"><path d="M207 0h153v180H145z"/></clipPath>
</defs>
${boulevard(false)}
<g clip-path="url(#pm-cold)">${boulevard(true)}<g fill="white" opacity=".92">${snow}</g></g>
<path stroke="#fff9dc" opacity=".86" d="M207 0l-62 180"/>
<g transform="translate(180 140) scale(.8)">
  <ellipse fill="#141829" opacity=".7" rx="62" ry="7" cy="11"/>
  <path fill="#141527" d="M-46-17h92V13H34l-2-6h-64l-2 6h-12zM-41-22l-5-6h-9l-2 6 18 3m82-3 5-6h9l2 6-18 3"/>
  <path fill="url(#pm-paint)" d="M-47 3v-22l7-5 9-18q31-6 62 0l9 18 7 5V3Z"/>
  <path fill="#171c34" d="M-35-23l7-16q28-3 56 0l7 16zM-47-17h94v12h-94zM-47 2h94l-5 6h-84z"/>
  <path fill="url(#pm-glass)" d="M-32-25l6-12q27-3 52 0L13-25z"/>
  <path fill="#fa3855" d="M-44-16h29l8 9h-35zm88 0H15L7-7h35z"/>
  <path stroke="#fff2b0" stroke-width="2" d="M-41-13h21l4 4m57-4H20l-4 4M-41-20h82"/>
  <path fill="#f3e8c7" d="M-10-5h20v6h-20z"/>
</g>`;
