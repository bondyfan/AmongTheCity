import { createTheftActivity } from './activity.js';
import { openLockGame } from './lock/index.js';
import { openStartGame } from './start/index.js';
import { createTheftTrade } from './trade/index.js';
import { createTheftSecurity } from './security/index.js';

export function createCarTheft(host) {
  return createTheftActivity(host, {
    lock:openLockGame, start:openStartGame,
    createTrade:createTheftTrade, createSecurity:createTheftSecurity,
  });
}
