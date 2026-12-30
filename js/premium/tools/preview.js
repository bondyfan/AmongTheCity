// The same shell colours and markings are used on the game instrument.
import { enamel } from './finish.js';

const rib = n => Array.from({ length:n },(_,i) =>
  '<path d="M' + (80 + i * 6) + ' 22v20" stroke="#0007" stroke-width="2"/>').join('');

function handle(pro) {
  return `<path fill="url(#tw-alloy)" d="M8 29h32l10-3h30v12H50l-10-3H8z"/>
    <rect x="57" y="23" width="17" height="18" rx="3" fill="url(#tw-alloy)"/>
    <rect x="68" y="18" width="98" height="28" rx="7" fill="url(#tw-coat)" stroke="#071218" stroke-width="2"/>
    ${rib(13)}
    <path d="M74 20v24M159 20v24" stroke="url(#tw-alloy)" stroke-width="5"/>
    ${pro ? '<rect x="97" y="23" width="39" height="18" rx="3" fill="#101c23"/><text x="104" y="36" fill="#eee7d2" font-family="monospace" font-size="12">PRO</text>' : ''}`;
}

function consoleFace(starter) {
  const icon = starter ? 'M48 33h14l6-10 9 18 7-14 3 6h13' : 'M48 32q7-17 14 0t14 0t14 0t12 0';
  return `<rect x="26" y="5" width="124" height="54" rx="11" fill="url(#tw-coat)" stroke="#0a1117" stroke-width="2"/>
    <rect x="34" y="12" width="108" height="40" rx="6" fill="#0c1a20"/>
    <rect x="40" y="16" width="70" height="32" rx="4" fill="#103139" stroke="#315361"/>
    <path d="M41 32h68M75 17v30" stroke="#9ef8ed" opacity=".22" stroke-dasharray="3 3"/>
    <path d="${icon}" fill="none" stroke="#96ffe7" stroke-width="2"/>
    <circle cx="126" cy="27" r="8" fill="url(#tw-alloy)"/>
    <path d="M126 27l4-4" stroke="#111a24" stroke-width="2"/>
    <path d="M119 41h14" stroke="#faf3c6" stroke-dasharray="3 2" stroke-width="3"/>`;
}

export function preview(node,tool,design) {
  const { light, mid, dark } = design.paint;
  node.style.background = enamel(design);
  node.style.borderColor = mid;
  const device = tool.id === 'starter' || tool.id === 'decoder';
  node.innerHTML = `<svg viewBox="0 0 176 64" aria-hidden="true">
    <defs>
      <linearGradient id="tw-alloy" x2="0" y2="1">
        <stop stop-color="#64747b"/><stop offset=".34" stop-color="#fbf8de"/>
        <stop offset=".51" stop-color="#acaea2"/><stop offset="1" stop-color="#555d60"/>
      </linearGradient>
      <linearGradient id="tw-coat" x2="0" y2="1">
        <stop stop-color="${mid}"/><stop offset=".28" stop-color="${light}"/>
        <stop offset=".55" stop-color="${mid}"/><stop offset=".88" stop-color="${dark}"/>
        <stop offset="1" stop-color="${mid}"/>
      </linearGradient>
    </defs>
    ${device ? consoleFace(tool.id === 'starter') : handle(tool.id === 'pro')}
  </svg>`;
}
