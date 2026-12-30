import { boardingMode } from './boarding.js';
import { hasPremium } from '../access.js';
import { travelBlocked } from '../runtime.js';

export const FREE_RAIL_POLICY = 'premium-only';

// Instant journeys also require the travel module's safety checks.
export function canTravelByRail() {
  return hasPremium();
}

// The story train owns its boarding. Optional missions in a free slot retain
// the normal ticket rules too. A pursuit only blocks the instant journey.
export function freeRail(ctx) {
  if (ctx.signal?.aborted || ctx.net || !ctx.profileKey() || !ctx.career.isFreePlay()) return false;
  if (ctx.storyTrain?.() || ctx.career.replayOf?.() || ctx.welcome?.filming) return false;
  return !(ctx.missionActive?.() ?? travelBlocked(ctx.welcome?.campaign?.()));
}

export function railMode(ctx) {
  return boardingMode(ctx.net, ctx.storyTrain?.() || ctx.career.replayOf?.(), ctx.welcome?.campaign?.());
}
