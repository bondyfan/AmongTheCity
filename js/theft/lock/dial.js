// Fixed geometry is built once. During a stroke only the tool and core turn.
const repeat = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join('');
const gradient = (id, colours, axis = 'x2="0.35" y2="1"') =>
  '<linearGradient id="alk-' + id + '" ' + axis + '>' +
  colours.split(' ').map((c, i, a) => '<stop offset="' + i / (a.length - 1) + '" stop-color="#' + c + '"/>').join('') +
  '</linearGradient>';

function bolt(x, y, angle, scale = 1) {
  return `<g transform="translate(${x} ${y}) scale(${scale})">
    <circle r="6" cy=".7" fill="#06080a" stroke="#424c50"/>
    <circle r="4.6" fill="url(#alk-bolt)"/>
    <path d="M-4 0h8" stroke="#111517" stroke-width="1.8" transform="rotate(${angle})"/>
  </g>`;
}

function core() {
  return `<circle r="59" fill="url(#alk-bezel)" stroke="#050606" stroke-width="3"/>
    <circle r="54" fill="url(#alk-body)" stroke="#879093"/>
    ${repeat(34, i => `<circle r="${18 + i}" stroke="#11191b" fill="none" stroke-opacity="${i % 3 ? .11 : .28}" stroke-width=".45"/>`)}
    <g class="alk-core">
      ${repeat(14, i => `<path d="M-1 -54h2v7h-2Z" fill="#161c1e" transform="rotate(${i * 360 / 14})"/>`)}
      <circle r="45" fill="#090d0d" stroke="#abadac" stroke-width=".8"/>
      <circle r="42" fill="url(#alk-brass)"/>
      <circle r="39" fill="url(#alk-steel)" stroke="#4a341a" stroke-width="1.6"/>
      <circle r="35.5" stroke="#f8f2d8" stroke-opacity=".44" fill="none"/>
      <circle r="29" stroke="#39362d" stroke-width=".8" fill="none"/>
      ${bolt(-22, 0, 40, .79)}${bolt(22, 0, -11, .79)}
      <path d="M-7 24v-34a10 10 0 1 1 14 0v34Z" fill="#090e11" stroke="#171a19" stroke-width="3"/>
      <path d="M-9 23v-33M8 25h-16" stroke="#efe1bd" stroke-width="1.4" fill="none"/>
      <path d="M-3 -19h6v5h-6Z" fill="#b99b62"/>
    </g>`;
}

function blade(pro) {
  return `<path d="M-4 -65h8l-1 35 3 19v13h-12v-13l3-19Z" fill="url(#alk-blade)" stroke="#171611"/>
    <path d="M-2 -63v21M-4 -11v5" stroke="white" opacity=".8"/>
    <rect x="-7" y="-8" width="14" height="33" rx="4" fill="url(#alk-blade)" stroke="#171916"/>
    <rect x="-10" y="12" width="20" height="50" rx="5" fill="#07090a" stroke="#060607" stroke-width="3"/>
    <rect x="-10" y="11" width="20" height="49" rx="4" fill="url(#alk-grip)"/>
    ${repeat(8, i => `<path d="M-9 ${25 + 4 * i}h18" stroke="#020507" stroke-opacity=".8" stroke-width="2"/>`)}
    <path d="M-10 15h20v7h-20ZM-9 55h18v3h-18Z" fill="url(#alk-gold)"/>
    <path d="M-4 24v28" stroke="white" opacity=".19"/>
    ${pro ? `<rect x="-7" y="23" width="14" height="31" rx="3" fill="#121919" stroke="#bea774"/>
      <text transform="translate(-3.3 38) rotate(90)" font-size="10" letter-spacing="1.5" fill="#ffda91">PRO</text>
      <path d="M-6 -48h12v5h-12ZM-5 -39h10v3h-10Z" fill="url(#alk-gold)"/>` : ''}`;
}

function display() {
  const wave = repeat(121, i => `${i ? 'L' : 'M'}${i - 60} ${(Math.sin((i - 60) * Math.PI / 26) * 15).toFixed(2)}`);
  return `<circle r="59" fill="url(#alk-bezel)" stroke="#06080a" stroke-width="3"/>
    <circle r="54" fill="#071919"/>
    <g clip-path="url(#alk-screen)">
      <rect x="-54" y="-54" width="108" height="108" fill="url(#alk-grid)"/>
      <path d="M-50 0H50M0-28V28" stroke="#94ebdc" opacity=".35" stroke-dasharray="3 3"/>
      <path d="${wave}" stroke="#f0fcf8" stroke-dasharray="3 2" stroke-width="2" fill="none"/>
      <path d="${wave}" stroke="currentColor" stroke-width="2.8" fill="none" class="alk-wave"/>
      <text y="-30" font-size="13" fill="#89c8bd">SHODA</text>
      <text y="40" font-size="14" fill="currentColor" class="alk-match"></text>
    </g>`;
}

export function dial(digital, pro) {
  const marks = repeat(49, i => {
    const angle = i * 3 - 72, major = angle % 15 === 0;
    return `<path transform="rotate(${angle})" d="M0 -89v${major ? 11 : 5}" stroke="${major ? '#f5ead7' : '#829295'}" stroke-width="${major ? 2 : 1}"/>`;
  });
  const labels = [-60, -30, 0, 30, 60].map(angle =>
    `<text transform="rotate(${angle}) translate(0 -99) rotate(${-angle})" y="4">${angle}</text>`).join('');
  return `<svg viewBox="-121 -112 242 210" aria-hidden="true" focusable="false" text-anchor="middle" fill="#e1e4dc" font-family="ui-monospace, monospace" font-size="13" font-weight="600">
  <defs>
    ${gradient('bolt', 'e0e5e3 5b666c 283234')}
    ${gradient('rim', '7b8583 353b3b 101516 555f5e 252a2c')}
    ${gradient('bezel', 'f4eedc 758083 2f3431 111719 7a8280')}
    ${gradient('body', '353e40 aaa89b 565959 3d403f 747a77')}
    ${gradient('brass', '59452d ffeeaf ae8543 66502a e8bf7b')}
    ${gradient('steel', '6f7270 e3e0cf 827f73 bbb5a5 676962', 'x2=".68" y2="1"')}
    ${gradient('blade', '53554f eceade c5c1b6 686c6c 252a29', '')}
    ${gradient('gold', 'bc792a ffd989 ffbd47 e19737 885011', '')}
    ${gradient('grip', '2b3539 687172 2e3639 141b20 3b4448', '')}
    <clipPath id="alk-screen"><circle r="53"/></clipPath>
    <pattern id="alk-grid" width="9" height="9" patternUnits="userSpaceOnUse">
      <path d="M0 9V0H9" stroke="#2f5a50" stroke-width=".8" fill="none"/>
    </pattern>
  </defs>
  ${bolt(-110, -98, -28)}${bolt(110, -98, 49)}${bolt(-110, 82, 16)}${bolt(110, 82, -64)}
  <path d="M-95 69V0a95 95 0 0 1 190 0v69" fill="none" stroke="#000" opacity=".44" stroke-width="2"/>
  <circle r="93" fill="url(#alk-rim)" stroke="#070809"/>
  <circle r="90" fill="#0c1215"/>
  ${marks}${labels}
  <circle r="73" fill="url(#alk-rim)" stroke="#030506" stroke-width="2"/>
  <circle r="68" fill="#0c1114" stroke="#778182"/>
  ${digital ? display() : core()}
  <g class="alk-pointer">
    ${digital ? '' : blade(pro)}
    <path d="M0 -92l8 18 -8 12 -8-12Z" stroke="#1b1512" stroke-width="2" fill="currentColor"/>
    <path d="M0 -82v11" stroke="#281e12" stroke-width="2"/>
  </g>
  <g class="alk-leds">
    ${repeat(18, i => `<path transform="rotate(${(i < 9 ? -1 : 1) * (24 + (i % 9) * 5.5)})" d="M0 76v10" stroke="currentColor" stroke-width="4.8"/>`)}
  </g>
  <rect x="-31" y="72" width="62" height="23" rx="4" stroke="#495457" fill="#090e11"/>
  <text class="alk-angle" y="90" font-size="19" font-weight="bold" fill="#fff3db"></text>
</svg>`;
}
