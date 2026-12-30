import { rooms } from './bus.js';

export const {
  currentRoom, roomPeer, onRoomChange, sendRoomMessage, onRoomMessage, openRooms,
} = rooms.api;
