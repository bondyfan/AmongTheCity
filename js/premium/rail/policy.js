import { boardingMode } from './boarding.js';
import { hasPremium } from '../access.js';
import { travelBlocked } from '../runtime.js';

export const FREE_RAIL_POLICY = 'premium-only';

// Access allows buying tickets. A ride still requires the correct fare.
export function canTravelByRail() {
  return hasPremium();
}

// The mission controls its own journey and skip prompt.
export function freeRail(ctx) {
  if (ctx.signal?.aborted || ctx.net || !ctx.profileKey() || !ctx.career.isFreePlay()) return false;
  if (ctx.express?.connection || ctx.storyTrain?.() || ctx.career.replayOf?.() || ctx.welcome?.filming) return false;
  return !(ctx.missionActive?.() ?? travelBlocked(ctx.welcome?.campaign?.()));
}

export function railMode(ctx, train) {
  if (ctx.signal?.aborted || (ctx.profileKey && !ctx.profileKey())) return 'restricted';
  return boardingMode(ctx.net || ctx.career?.multiplayerKey?.(), ctx.express?.connection, train);
}
