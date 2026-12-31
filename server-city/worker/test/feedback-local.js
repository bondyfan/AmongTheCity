// Test entry only. Bind the real account Worker to an isolated entitlement
// fixture. The test process picks a single paid profile between restarts.
import { DurableObject } from 'cloudflare:workers';
import { subscriptionState } from '../../../js/premium/billing/stripe.js';
export { default, CoopRoom, PlayerProfile, SocialHub, RaceBoard } from './social-local.js';

export class TestMembership extends DurableObject {
  status(uid) {
    if (this.env.TEST_ROOMS !== '1') throw Error('Local test only');
    const sub = JSON.parse(this.env.LOCAL_SUBSCRIPTION);
    return subscriptionState({
      prices:{monthly:'price_monthly'},
      call:async () => ({object:'list',has_more:false,data:[sub]}),
    }, uid, sub.customer);
  }
}
