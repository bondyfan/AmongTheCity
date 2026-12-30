import { challengeId, fields, validId } from './protocol.js';

export function invites(rooms, browser, changed) {
  // At most the current link and the current host's latest invitation.
  // Never open the phone, read a remote route or start driving on receipt.
  let link, invite;
  const hash = () => {
    const id = challengeId(browser.location.hash, browser.location);
    if (link?.id === id || (!id && !link)) return;
    link = id ? { id } : null;
    changed(!!link);
  };
  const offMessage = rooms.onRoomMessage('challenges', ({ roomId, fromId, isHost, payload }) => {
    const room = rooms.currentRoom();
    if (!room || room.id !== roomId || isHost !== true || fromId !== room.hostId ||
        fromId === room.selfId || !room.members.some(m => m.id === fromId) ||
        !fields(payload, ['v', 'id']) || payload.v !== 1 || !validId(payload.id) ||
        invite?.id === payload.id) return;
    invite = { id: payload.id, roomId, fromId };
    changed(true);
  });
  const offRoom = rooms.onRoomChange(room => {
    if (invite && (room?.id !== invite.roomId || room?.hostId !== invite.fromId)) {
      invite = null;
      changed(false);
    }
  });
  browser.addEventListener('hashchange', hash);
  hash();
  return {
    entries: () => [link, invite].filter(Boolean),
    dismiss(entry) {
      if (entry === invite) invite = null;
      if (entry === link) {
        link = null;
        const { location, history } = browser;
        if (challengeId(location.hash, location) === entry.id) {
          try { history.replaceState(history.state, '', location.pathname + location.search); } catch {}
        }
      }
    },
    dispose() {
      browser.removeEventListener('hashchange', hash);
      offMessage();
      offRoom();
      link = invite = null;
    },
  };
}
