// ---- Objective tracker: the card in the top-left corner ----
// Only update the introduction fields that changed since the previous frame.

let _el = null, _parts = null;
const _last = { on: null, cls: '', icon: '', title: '', pay: '', where: '', dist: '', keys: '' };

function scan() {
  if (_el?.isConnected) return true;
  if (typeof document === 'undefined') return false;
  _el = document.getElementById('objective');
  if (!_el) return false;
  const q = (c) => _el.querySelector(c);
  _parts = { icon: q('.ob-icon'), title: q('.ob-title'), pay: q('.ob-pay'),
    where: q('.ob-where'), dist: q('.ob-dist'), keys: q('.ob-keys') };
  for (const k of Object.keys(_last)) _last[k] = k === 'on' ? null : '';
  return true;
}

function put(key, text) {
  const t = text ?? '';
  if (_last[key] === t) return;
  _last[key] = t;
  _parts[key].textContent = t;
}

/**
 * setObjective(view) with view = {
 *   cls, icon, title, pay, where, dist   plain text
 *   keys   TRUSTED markup (kbd hints written in js/onboarding.js and
 *          js/career.js, never anything read off the map)
 * } or null to take the card down.
 */
export function setObjective(view) {
  if (!scan()) return;
  const on = !!view;
  if (on !== _last.on) { _last.on = on; _el.classList.toggle('hidden', !on); }
  if (!on) return;
  const cls = view.cls ?? '';
  if (cls !== _last.cls) { _last.cls = cls; _el.className = cls; }
  put('icon', view.icon); put('title', view.title); put('pay', view.pay);
  put('where', view.where); put('dist', view.dist);
  const keys = view.keys ?? '';
  if (keys !== _last.keys) { _last.keys = keys; _parts.keys.innerHTML = keys; }
}
