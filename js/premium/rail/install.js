import { offerPremium } from '../offers.js';
import { railDestinations, requestTrip } from '../travel/journey.js';
import { connectRail } from './service.js';

export function install(ctx) {
  return connectRail(ctx, { railDestinations, requestTrip, offerPremium });
}
