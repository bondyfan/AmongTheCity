import { el } from '../panel.js';
import { account } from '../account.js';
import { onSocial, socialState } from './channel.js';
import { friendRoom } from './friend-room.js';
import { friendPanel } from './friend-panel.js';

friendRoom.social(socialState());
onSocial(friendRoom.social);

let panel;
export function openFriends(view = 'friends') {
  if (panel) return panel.closed;
  void import('./friends.css');
  panel = friendPanel(view === 'players', () => { panel = null; });
  return panel.closed;
}

// Usable from either account page, even before a character exists.
export function bindFriendButton(button) {
  const title = el('span'), detail = el('span');
  button.append(title, detail);
  button.setAttribute('aria-haspopup', 'dialog');
  const owner = account()?.uid;
  function refresh(state) {
    const ready = state.connected && state.uid === owner;
    button.disabled = !owner || owner !== account()?.uid;
    title.textContent = '★ Přátelé' + (ready && state.incoming.length ? ' (' + state.incoming.length + ')' : '');
    detail.textContent = ready && state.code ? 'Můj kód · ' + state.code : 'Přidat přítele';
  }
  refresh(socialState());
  return onSocial(refresh);
}

export function bindFriendHud(row, count) {
  const button = el('button', 'atc-friend-hud');
  const label = el('span');
  button.append(label, el('kbd', '', '  J'));
  row.append(button);
  count.title = 'Zobrazit hráče na serveru';
  button.title = 'Přátelé (J)';
  for (const b of [button, count]) {
    b.type = 'button';
    b.setAttribute('aria-haspopup', 'dialog');
    b.onkeydown = e => { if (e.key === ' ' || e.key === 'Enter') e.stopPropagation(); };
    b.onclick = () => {
      if (friendRoom.active && !document.body.dataset.panelOpen)
        openFriends(b === count ? 'players' : 'friends');
    };
  }
  function refresh() {
    button.hidden = count.disabled = !friendRoom.active;
    const n = socialState().incoming.length;
    label.textContent = n ? '★ Přátelé (' + n + ')' : '★ Přátelé';
  }
  function shortcut(e) {
    if (e.code !== 'KeyJ' || e.repeat || e.altKey || e.ctrlKey || e.metaKey || e.isComposing ||
        e.target?.closest?.('input, textarea, [contenteditable]') || document.body.dataset.panelOpen ||
        button.hidden || !button.getClientRects().length || getComputedStyle(button).visibility !== 'visible') return;
    e.stopPropagation();
    e.preventDefault();
    button.click();
  }
  refresh();
  const off = friendRoom.subscribe(refresh);
  window.addEventListener('keydown', shortcut, true);
  return {
    self:friendRoom.self, status:friendRoom.status,
    dispose() {
      window.removeEventListener('keydown', shortcut, true);
      off();
      friendRoom.status({ online:false });
      friendRoom.self(null);
    },
  };
}
