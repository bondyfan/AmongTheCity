import { hasPremium } from '../access.js';

// Story travel owns the fare. A non-story activity or a saved ticket
// does not grant access in a free world.
export function boardingMode(online, story, card, premium = hasPremium()) {
  if (!online && (story || card?.replaying || ['pickup','drive','race'].includes(card?.stage) ||
      Number.isInteger(card?.continuation?.number) && card.continuation.number > 0)) return 'tickets';
  return premium ? 'premium' : 'restricted';
}
