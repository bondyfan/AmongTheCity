// The same view across the river in four seasons. Inline paths keep the
// small previews sharp on phones without loading a texture or a scene.
const palettes = {
  // sky, sun, distant town, roofs, foliage, light, river
  spring: ['#87c6db', '#fff0d6', '#6999a5', '#865866', '#d97598', '#ffccdc', '#5a9da8'],
  summer: ['#54b4eb', '#ffefae', '#4f95aa', '#bb674a', '#21816b', '#92c94f', '#277fa3'],
  autumn: ['#f39c69', '#ffdf86', '#be6961', '#814656', '#bc442b', '#ffab32', '#996372'],
  winter: ['#90a4d3', '#fff3d8', '#7889b1', '#536386', '#4c6088', '#f7fbff', '#667fa2'],
  auto:   ['#545b92', '#ffd495', '#52537b', '#363655', '#2c4059', '#697ba1', '#3e527b'],
};

export function cityView(season) {
  const [sky, sun, town, roof, leaves, lit, water] = palettes[season];
  const snow = season === 'winter';
  const crown = snow ? '#f5fbff' : lit;
  return `<svg class="sw-town" aria-hidden="true" viewBox="0 0 120 68" preserveAspectRatio="xMidYMid slice">
    <path fill="${sky}" d="M0 0h120v68H0z"/>
    <circle cx="87" cy="21" r="13" fill="${sun}"/>
    <path fill="#fff" opacity=".46" d="M49 13q4-5 9-4q6-7 14 2l12 2zM75 26l17-4q6-7 14 0l17 4z"/>
    <path fill="${town}" d="M0 40Q30 28 72 35q29-10 48-5v28H0z"/>
    <path fill="${roof}" d="M0 41h29l8-5h12l7 4h13l9-5h16l5 4h21v17H0z"/>
    <path fill="#ffe1b9" d="M31 44h17v9H31zm27-1h10v10H58zm12-2 8-6 7 6v12H70zm16 2h13v10H86z"/>
    <path fill="${roof}" d="M36 47h2v3h-2zm5 0h2v3h-2zm33-4h2v4h-2zm5 0h2v4h-2zm12 2h2v4h-2z"/>
    <path fill="#36435b" d="M47 54V28h-2l3-7 3-2 3-15 3 15 3 2 3 7h-2v26z"/>
    <path fill="#57767b" d="M54 5v21h-7l3-5 2-1z"/>
    <path fill="#ffdb9e" d="M48 30h8v20h-8z"/>
    <circle fill="#24364e" cx="52" cy="35" r="2.7"/>
    <path fill="#293448" d="M0 51h120v7H0z"/>
    <path fill="${water}" d="M0 55h120v14H0z"/>
    <path stroke="${sun}" stroke-width="1.5" opacity=".65" d="M46 57h15m-12 4h6m14-3h28m-21 4h13m-4 3h7"/>
    <path fill="${leaves}" d="M0 68V20a14 14 0 0 1 24 6q18 5 7 24l-8 7 24 11zM92 68l11-12q-19-9 0-19 7-16 17-11v42z"/>
    <path fill="${crown}" d="M0 33V17q6-8 15-3 9 2 9 11 15-1 14 13-9 6-16 0-9 3-10-7zM99 48q-7-8 4-11 0-8 8-7 3-8 9-8v22q-5 3-10-1z"/>
    <path fill="none" stroke="#283449" stroke-width="2.4" d="M16 65l3-27m-1 9-9-8m9 12 9-8m84 22-1-18m1 9-7-5"/>
    ${snow ? '<path stroke="white" stroke-width="2" d="M32 40l5-4h10m23 5 8-6h16M0 55h120"/><path stroke="white" stroke-width="2.5" stroke-linecap="round" d="M12 9h0m18 4h0m9 11h0m25-6h0m9 9h0m28-18h0m-9 20h0"/>' : ''}
    ${season === 'auto' ? '<rect width="120" height="68" fill="#121e37" opacity=".4"/><g transform="translate(43 15)" stroke="#fff4e0" stroke-width="2.8" stroke-linejoin="round"><rect x="1" y="5" width="32" height="29" rx="4" fill="#293452"/><path d="M1 14h32M9 0v9m16-9v9m-15 15 5 4 9-9" fill="none"/></g>' : ''}
  </svg>`;
}

const cloud = 'M6 16a4 4 0 0 1-1-8 6.2 6.2 0 0 1 12 1 3.5 3.5 0 1 1 1 7Z';
const paths = {
  auto: 'M6 15a3 3 0 0 1-1-6 5 5 0 0 1 9.5 1 2.5 2.5 0 0 1 .5 5ZM11 4a4.5 4.5 0 0 1 8 6M16 1v1m5 1-1 1m3 4h-1M7 18l-1 2m6-2-1 2',
  clear: 'M17 12a5 5 0 1 1-10 0 5 5 0 1 1 10 0ZM12 1v2m0 18v2M1 12h2m18 0h2M4 4l1.5 1.5m13 13L20 20M4 20l1.5-1.5m13-13L20 4',
  rain: cloud + 'M8 19l-1 2m6-2-1 3m6-3-1 2',
  fog: 'M3 5h13M7 10h14M2 15h13m4 0h2M6 20h13',
  snow: 'M12 1v22M9 4l3 3 3-3m-6 16 3-3 3 3M3 7l18 10M6 5l1 4-4 1m18 4-4 1 1 4M3 17 21 7M3 14l4 1-1 4m12-14-1 4 4 1',
  lock: 'M7 11V8a5 5 0 0 1 10 0v3M5 11h14v10H5zM12 15v2',
  shield: 'M12 2q4 3 9 3v6q0 7-9 11-9-4-9-11V5q5 0 9-3ZM9 12l2 2 4-5',
};
export function worldIcon(key) {
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor"
    stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="${paths[key]}"/></svg>`;
}
