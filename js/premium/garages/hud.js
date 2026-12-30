import { el } from '../../panel.js';

// Leave the original touch stick and canvas drag available. Hide city
// controls whose actions still belong to the player outside the door.
const css = `
.atc-garage-walk #hud > :not(.touch-controls):not(#toasts),
.atc-garage-walk #hud .touch-controls > :not(.touch-pad) { visibility:hidden !important; pointer-events:none !important }
.atc-garage-bar {
  position:fixed; z-index:26; left:50%; transform:translateX(-50%);
  display:flex; gap:9px; flex-wrap:wrap; justify-content:center; align-items:center;
  text-align:center; box-sizing:border-box; width:max-content; max-width:90vw;
  padding:7px 10px; border:1px solid #ffffff34; border-radius:14px; color:#f3f5f8;
  font:700 14px/1.35 "Trebuchet MS", "Segoe UI", sans-serif;
  background:#101923f0; box-shadow:0 6px 24px #060e1844;
}
.atc-garage-bar[hidden],body[data-panel-open] .atc-garage-bar { display:none }
.atc-garage-bar small { display:block; font-size:12px; color:#bac9d8 }
.atc-garage-bar button.atc-btn { min-height:40px; touch-action:manipulation }
.atc-garage-bar button[hidden] { display:none }
.atc-garage-bar button:focus-visible { outline:2px solid #fff; outline-offset:2px }
.atc-garage-top { top:max(12px,env(safe-area-inset-top)) }
.atc-garage-base { bottom:max(22px,env(safe-area-inset-bottom)) }
.atc-garage-entry { bottom:clamp(115px,21vh,210px); max-width:55vw }
@media (pointer:coarse),(max-width:680px) {
  .atc-garage-base { max-width:calc(100vw - 200px); left:calc(50% + 72px); bottom:max(12px,env(safe-area-inset-bottom)) }
  .atc-garage-entry { top:max(16px,env(safe-area-inset-top)); bottom:auto; max-width:54vw }
  .atc-garage-bar { padding:5px 8px; gap:6px; font-size:13px }
  .atc-garage-bar button.atc-btn { min-height:44px; padding:6px 11px }
}
`;

export function button(text, run, ghost = false) {
  const node = el('button', 'atc-btn' + (ghost ? ' ghost' : ''), text);
  node.type = 'button';
  node.onclick = () => run(node);
  return node;
}

export function bar(where) {
  const node = el('div', 'atc-garage-bar atc-garage-' + where);
  node.setAttribute('role', 'group');
  document.body.appendChild(node);
  return node;
}

export function garageStyle() {
  const style = el('style', '', css);
  document.head.appendChild(style);
  return () => style.remove();
}

export function walkHud(guest, name, leave, invite) {
  const top = bar('top'), base = bar('base');
  const label = el('span', '', guest ? 'Na návštěvě' : 'Moje garáž');
  label.append(el('small', '', name));
  top.append(label);
  const touch = window.matchMedia('(pointer:coarse)').matches;
  const visits = button(touch ? 'Návštěvy' : 'Návštěvy · N', invite, true);
  if (!guest) top.append(visits);
  top.append(button('Odejít', leave, true));
  const status = el('span');
  status.setAttribute('role', 'status');
  const line = el('span'), detail = el('small');
  status.append(line, detail);
  base.append(status);
  document.body.classList.add('atc-garage-walk');
  let previous;
  return {
    access(enabled) { if (visits.hidden === enabled) visits.hidden = !enabled; },
    show(title, info, actions = []) {
      if (line.textContent !== title) line.textContent = title;
      if (detail.textContent !== info) detail.textContent = info;
      const key = actions.map(action => action.id).join('|');
      if (key === previous) return;
      previous = key;
      base.replaceChildren(status, ...actions.map((a, i) => button(touch ? a.title :
        a.title + ' · ' + (actions.length === 1 ? 'E' : i + 1), a.run)));
    },
    primary(index = 0) { base.querySelectorAll('button')[index]?.click(); },
    dispose() {
      top.remove();
      base.remove();
      document.body.classList.remove('atc-garage-walk');
    },
  };
}
