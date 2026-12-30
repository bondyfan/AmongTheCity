import { CHANNELS, validMessage } from './protocol.js';

function emit(list, data) {
  for (const listener of [...list]) {
    try { listener(data); } catch (error) { console.error('[rooms]', error); }
  }
}

function listen(list, fn) {
  if (!list || typeof fn !== 'function') return () => {};
  list.add(fn);
  return () => list.delete(fn);
}

// Listeners can register before the optional game runtime loads the room app.
export function createBus() {
  let link, room = null;
  const changes = new Set(), messages = new Map(CHANNELS.map(key => [key, new Set()]));
  const other = id => room && id !== room.selfId && room.members.some(m => m.id === id);
  const api = {
    currentRoom: () => room,
    roomPeer: id => other(id) ? link.peer(id) ?? null : null,
    onRoomChange: fn => listen(changes, fn),
    onRoomMessage: (channel, fn) => listen(messages.get(channel), fn),
    openRooms: () => link?.open() ?? false,
    sendRoomMessage(channel, payload, toId = null) {
      if (!room || (toId !== null && !other(toId)) || !validMessage(channel, payload)) return false;
      return link.send({ type: 'message', roomId: room.id, channel, payload, toId });
    },
  };
  function bind(next) {
    if (link) throw Error('Svět už běží.');
    link = next;
    return {
      publish(state) {
        if (link !== next || room === state) return;
        room = state;
        emit(changes, state);
      },
      receive({ roomId, fromId, channel, isHost, payload }) {
        if (link !== next || !room || room.id !== roomId || !other(fromId) ||
            (isHost && fromId !== room.hostId) || !validMessage(channel, payload)) return;
        emit(messages.get(channel), Object.freeze({ roomId, fromId, isHost: isHost === true, payload }));
      },
      dispose() {
        if (link !== next) return;
        link = null;
        if (room) { room = null; emit(changes, null); }
      },
    };
  }
  return { api, bind };
}

export const rooms = createBus();
