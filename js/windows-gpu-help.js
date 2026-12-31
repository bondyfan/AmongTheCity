import { el, makePanel } from './panel.js';

const flag = 'chrome://flags/#force-high-performance-gpu';

export function isChrome(nav) {
  // Many Chromium browsers also send Chrome/ in the legacy user agent.
  const brands = nav.userAgentData?.brands;
  if (brands?.length) return brands.some(({brand}) => brand === 'Google Chrome');
  return /\bChrome\//.test(nav.userAgent) && !/\b(Edg|OPR|Vivaldi|YaBrowser)\//.test(nav.userAgent)
    && !nav.brave;
}

function flagAddress() {
  // Web pages can't navigate directly to chrome://. Keep the address
  // selectable even when clipboard access is unavailable.
  const row = el('div', 'atc-gpu-address');
  const code = el('code', '', flag);
  const copy = el('button', '', 'Kopírovat');
  copy.type = 'button';
  copy.setAttribute('aria-live', 'polite');
  copy.onclick = async () => {
    try {
      await navigator.clipboard.writeText(flag);
      copy.textContent = 'Zkopírováno';
    } catch {
      window.getSelection()?.selectAllChildren(code);
      copy.textContent = 'Stiskni Ctrl+C';
    }
  };
  row.append(code, copy);
  return row;
}

function windowsSteps(chrome) {
  const steps = el('ol');
  const app = chrome ? 'Google Chrome (chrome.exe)' : 'prohlížeč, ve kterém hraješ';
  steps.append(
    el('li', '', 'Ve Windows otevři Nastavení → Systém → Obrazovka → Grafika.'),
    el('li', '', 'Vyber nebo přidej ' + app + '. V možnostech grafiky zvol Vysoký výkon a změnu ulož.'),
    el('li', '', 'Ulož hru, úplně ukonči prohlížeč a znovu ho spusť.'),
  );
  return steps;
}

export function gpuGuide(chrome) {
  const guide = el('div', 'atc-gpu-guide');
  if (chrome) {
    const steps = el('ol');
    const address = el('li', '', 'Zkopíruj adresu, vlož ji do adresního řádku nové karty v Chromu a stiskni Enter.');
    address.append(flagAddress());
    const enable = el('li');
    enable.append('U volby ', el('strong', '', 'Force High Performance GPU'), ' vyber ', el('strong', '', 'Enabled'), '.');
    const restart = el('li');
    restart.append('Ulož hru a klikni na ', el('strong', '', 'Relaunch'), '. Chrome se restartuje.');
    steps.append(address, enable, restart);
    const fallback = el('details');
    fallback.append(el('summary', '', 'Volbu nevidíš nebo se grafika nepřepnula?'), windowsSteps(true));
    guide.append(steps, el('p', '', 'Volba platí pro celý Chrome a může zvýšit spotřebu baterie. Zpět ji přepneš na Default.'), fallback);
  } else {
    guide.append(windowsSteps(false));
  }
  guide.append(el('p', 'atc-gpu-check',
    'Výsledek ověříš ve hře přes Nastavení → Grafika → Zobrazit FPS, GPU a rozlišení.'));
  return guide;
}

export function openGpuGuide(chrome) {
  const title = chrome ? 'Výkonnější grafika v Chromu' : 'Výkonnější grafika ve Windows';
  const panel = makePanel({ title, onClose: () => panel.root.remove() });
  panel.card.setAttribute('aria-label', title);
  panel.body.append(gpuGuide(chrome));
  panel.open();
  panel.card.querySelector('.atc-pn-close').focus({ preventScroll: true });
}
