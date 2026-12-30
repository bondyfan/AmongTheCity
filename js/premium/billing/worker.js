// Standalone local Worker entry. Never imported by the game or deployed Pages handlers.
import { DurableObject } from 'cloudflare:workers';
import { BillingLedger } from './ledger.js';
import { stripeApi } from './stripe.js';
import { handleBilling } from './handler.js';

export class PremiumAccount extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.ledger = new BillingLedger(stripeApi(env), ctx.storage.kv);
  }
  status(uid) { return this.ledger.status(uid); }
  reconcile(uid, customer, id) { return this.ledger.reconcile(uid, customer, id); }
  checkout(uid, plan) { return this.ledger.checkout(uid, plan); }
  portal(uid) { return this.ledger.portal(uid); }
}

export default {
  fetch(request, env) { return handleBilling(request, env); },
};
